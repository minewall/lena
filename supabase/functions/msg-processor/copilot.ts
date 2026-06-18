// ============================================================================
// Copiloto da equipe — runtime (Fase C). Roda dentro do msg-processor.
//
// Quando um número de staff manda mensagem, entra em modo interno: pede código
// (2º fator), abre sessão (~30min), e responde consultas via tool-use (Haiku),
// limitado ao que o nível permite (matriz da Fase B). Só consulta. Mede o uso
// no ai_usage (purpose=copilot) para faturar excedente (Fase D).
// ============================================================================

import { getServiceClient } from "../_shared/supabase.ts";
import { MetaCloudProvider, type MetaCloudProviderOpts } from "../_shared/wa/meta-cloud.ts";
import {
  can,
  LEVEL_LABEL,
  TOOLS,
  toolsForLevel,
  type AccessLevel,
  type Capability,
} from "../_shared/copilot/index.ts";

type SB = ReturnType<typeof getServiceClient>;

const MODEL = "claude-haiku-4-5";
const SESSION_TTL_MS = 30 * 60_000;
const MAX_TOOL_ROUNDS = 4;
const MAX_TOKENS = 700;
const PRICE_IN = 1000; // micro-USD / 1k tokens
const PRICE_OUT = 5000;

export interface CopilotStaff {
  id: string;
  name: string;
  role: string | null;
  access_level: AccessLevel;
  access_code: string | null;
}

/** Procura um staff do tenant pelo número (com código configurado). */
export async function findCopilotStaff(
  sb: SB,
  tenantId: string,
  phone: string,
): Promise<CopilotStaff | null> {
  const { data } = await sb
    .from("tenant_staff")
    .select("id, name, role, access_level, access_code")
    .eq("tenant_id", tenantId)
    .eq("whatsapp_e164", phone)
    .eq("active", true)
    .maybeSingle();
  if (!data) return null;
  const s = data as CopilotStaff;
  if (!s.access_code) return null; // sem código => copiloto não habilitado
  return s;
}

const CAP_BY_TOOL = new Map<string, Capability>(TOOLS.map((t) => [t.name, t.capability]));

function firstName(n: string): string {
  return (n || "").trim().split(/\s+/)[0] || "";
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Offset do fuso do tenant agora (ex.: "-03:00"). Brasil não tem mais DST. */
function tzOffset(tz: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT-03:00";
    const m = part.match(/([+-])(\d{2}):?(\d{2})/);
    return m ? `${m[1]}${m[2]}:${m[3]}` : "-03:00";
  } catch {
    return "-03:00";
  }
}

function localDateStr(tz: string, offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86400000).toLocaleDateString("en-CA", {
    timeZone: tz,
  });
}
function dayStartIso(tz: string, dateStr: string): string {
  return `${dateStr}T00:00:00${tzOffset(tz)}`;
}
function dayEndIso(tz: string, dateStr: string): string {
  return `${dateStr}T23:59:59${tzOffset(tz)}`;
}
function fmtTime(iso: string, tz: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  });
}

const APPT_SEL =
  "id, starts_at, ends_at, status, staff_id, " +
  "service:tenant_services(name, price_cents, duration_min), " +
  "staff:tenant_staff(name), contact:contacts(name), customer_name";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Appt = any;

interface ToolCtx {
  sb: SB;
  tenantId: string;
  tz: string;
  staff: CopilotStaff;
  name: string;
  input: Record<string, unknown>;
}

async function apptsInPeriod(
  c: ToolCtx,
  periodo: string,
  staffId?: string,
): Promise<Appt[]> {
  const today = localDateStr(c.tz, 0);
  const fromIso =
    periodo === "semana"
      ? new Date(Date.now() - 7 * 86400000).toISOString()
      : dayStartIso(c.tz, today);
  let q = c.sb
    .from("appointments")
    .select(APPT_SEL)
    .eq("tenant_id", c.tenantId)
    .gte("starts_at", fromIso);
  if (periodo !== "semana") q = q.lte("starts_at", dayEndIso(c.tz, today));
  if (staffId) q = q.eq("staff_id", staffId);
  const { data } = await q;
  return (data ?? []) as Appt[];
}

function clienteOf(a: Appt): string {
  return a.contact?.name ?? a.customer_name ?? "cliente";
}

async function executeCopilotTool(c: ToolCtx): Promise<unknown> {
  // defesa em profundidade: a tool exige a capacidade do nível
  const cap = CAP_BY_TOOL.get(c.name);
  if (!cap || !can(c.staff.access_level, cap)) {
    return { erro: "sem permissão para essa consulta" };
  }
  const level = c.staff.access_level;
  const periodo = c.input.periodo === "semana" ? "semana" : "hoje";

  try {
    if (c.name === "consultar_agenda") {
      const dia = c.input.dia === "amanha" ? "amanha" : "hoje";
      const date = localDateStr(c.tz, dia === "amanha" ? 1 : 0);
      const todos = c.input.de_quem === "todos" && can(level, "agenda_todos");
      let q = c.sb
        .from("appointments")
        .select(APPT_SEL)
        .eq("tenant_id", c.tenantId)
        .gte("starts_at", dayStartIso(c.tz, date))
        .lte("starts_at", dayEndIso(c.tz, date))
        .neq("status", "cancelled")
        .order("starts_at", { ascending: true });
      if (!todos) q = q.eq("staff_id", c.staff.id);
      const { data } = await q;
      return {
        dia,
        de: todos ? "todos" : c.staff.name,
        agendamentos: (data ?? []).map((a: Appt) => ({
          hora: fmtTime(a.starts_at, c.tz),
          cliente: clienteOf(a),
          servico: a.service?.name ?? "—",
          profissional: a.staff?.name ?? "—",
          status: a.status,
        })),
      };
    }

    if (c.name === "proximo_cliente") {
      const today = localDateStr(c.tz, 0);
      const { data } = await c.sb
        .from("appointments")
        .select(APPT_SEL)
        .eq("tenant_id", c.tenantId)
        .eq("staff_id", c.staff.id)
        .gte("starts_at", new Date().toISOString())
        .lte("starts_at", dayEndIso(c.tz, today))
        .in("status", ["booked", "confirmed"])
        .order("starts_at", { ascending: true })
        .limit(1);
      const a = (data ?? [])[0] as Appt | undefined;
      return a
        ? { proximo: { hora: fmtTime(a.starts_at, c.tz), cliente: clienteOf(a), servico: a.service?.name ?? "—" } }
        : { proximo: null, nota: "nada mais agendado hoje" };
    }

    if (c.name === "horarios_livres") {
      const dia = c.input.dia === "amanha" ? "amanha" : "hoje";
      const date = localDateStr(c.tz, dia === "amanha" ? 1 : 0);
      const from = dia === "hoje" ? new Date().toISOString() : dayStartIso(c.tz, date);
      const { data, error } = await c.sb.rpc("find_free_slots", {
        p_tenant_id: c.tenantId,
        p_from: from,
        p_to: dayEndIso(c.tz, date),
        p_duration_min: null,
        p_limit: 16,
      });
      if (error) return { erro: error.message };
      return {
        dia,
        horarios: ((data ?? []) as { slot_start: string }[]).map((s) => fmtTime(s.slot_start, c.tz)),
      };
    }

    if (c.name === "meus_indicadores") {
      const appts = await apptsInPeriod(c, periodo, c.staff.id);
      return {
        periodo,
        realizados: appts.filter((a) => a.status === "done").length,
        agendados: appts.filter((a) => ["booked", "confirmed"].includes(a.status)).length,
      };
    }

    if (c.name === "faturamento") {
      const appts = await apptsInPeriod(c, periodo);
      const valid = appts.filter((a) => ["booked", "confirmed", "done"].includes(a.status));
      const cents = valid.reduce((s, a) => s + (a.service?.price_cents ?? 0), 0);
      return {
        periodo,
        receita: brl(cents),
        atendimentos: valid.length,
        ticket_medio: valid.length ? brl(Math.round(cents / valid.length)) : brl(0),
      };
    }

    if (c.name === "faltas") {
      const appts = await apptsInPeriod(c, periodo);
      return {
        periodo,
        faltas: appts.filter((a) => a.status === "no_show").length,
        cancelados: appts.filter((a) => a.status === "cancelled").length,
      };
    }

    if (c.name === "ocupacao") {
      const appts = await apptsInPeriod(c, periodo);
      const by = new Map<string, number>();
      for (const a of appts.filter((a) => ["booked", "confirmed", "done"].includes(a.status))) {
        const n = a.staff?.name ?? "sem profissional";
        by.set(n, (by.get(n) ?? 0) + 1);
      }
      return {
        periodo,
        por_profissional: [...by.entries()].map(([nome, atendimentos]) => ({ nome, atendimentos })),
      };
    }

    if (c.name === "recados") {
      const { data } = await c.sb.rpc("lena_recados", { p_tenant_id: c.tenantId });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { recados: ((data ?? []) as any[]).map((r) => ({ tipo: r.kind, quantidade: r.count })) };
    }

    if (c.name === "estoque_baixo") {
      const { data } = await c.sb
        .from("tenant_products")
        .select("name, stock")
        .eq("tenant_id", c.tenantId)
        .eq("active", true)
        .eq("track_stock", true)
        .lte("stock", 3)
        .order("stock", { ascending: true });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { produtos: ((data ?? []) as any[]).map((p) => ({ nome: p.name, estoque: p.stock })) };
    }

    return { erro: "consulta desconhecida" };
  } catch (e) {
    return { erro: String((e as Error).message ?? e) };
  }
}

function capListForLevel(level: AccessLevel): string {
  const labels: Record<Capability, string> = {
    minha_agenda: "sua agenda",
    meus_numeros: "seus números",
    agenda_todos: "a agenda de todos",
    faturamento: "faturamento",
    faltas: "faltas",
    ocupacao: "ocupação",
    recados: "recados do dia",
    estoque: "estoque",
  };
  const caps = toolsForLevel(level).map((t) => labels[t.capability]);
  return [...new Set(caps)].join(", ");
}

function buildCopilotSystem(staff: CopilotStaff): string {
  return (
    `Você é a Lena em MODO INTERNO, falando com ${staff.name}` +
    `${staff.role ? ` (${staff.role})` : ""}, nível ${LEVEL_LABEL[staff.access_level]}, da equipe deste negócio.\n` +
    `Ajude com consultas sobre a operação usando as ferramentas disponíveis.\n` +
    `REGRAS:\n` +
    `- Responda curto e direto, em 1ª pessoa, sem travessões e sem emoji.\n` +
    `- Use as ferramentas para buscar dados reais. Nunca invente números, horários ou nomes.\n` +
    `- Você só CONSULTA. Não marca, cancela nem altera nada.\n` +
    `- Nunca exponha dados sensíveis do cliente (documentos, pagamento).\n` +
    `- Se pedirem algo fora da sua permissão, explique gentilmente o que você pode ver.\n` +
    `- Valores em R$ e horários no formato HH:MM.`
  );
}

interface AnthropicBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

/** Ponto de entrada: trata UMA mensagem de um número de staff. */
export async function handleCopilotMessage(
  sb: SB,
  tenantId: string,
  opts: {
    staff: CopilotStaff;
    phone: string;
    text: string;
    secret: MetaCloudProviderOpts;
    anthropicKey: string;
    tz: string;
  },
): Promise<void> {
  const provider = new MetaCloudProvider(opts.secret);
  const send = (t: string) =>
    provider.sendText(opts.phone, t).catch((e) => console.error("copilot send:", e));
  const text = (opts.text ?? "").trim();
  const now = new Date().toISOString();

  // sessão
  const { data: sess } = await sb
    .from("staff_copilot_sessions")
    .select("last_active_at")
    .eq("staff_id", opts.staff.id)
    .maybeSingle();
  const active =
    sess &&
    Date.now() - new Date((sess as { last_active_at: string }).last_active_at).getTime() <
      SESSION_TTL_MS;

  // não autenticado: espera o código
  if (!active) {
    if (text && text === opts.staff.access_code) {
      await sb.from("staff_copilot_sessions").upsert(
        {
          staff_id: opts.staff.id,
          tenant_id: tenantId,
          phone_e164: opts.phone,
          authenticated_at: now,
          last_active_at: now,
        },
        { onConflict: "staff_id" },
      );
      await send(
        `Oi, ${firstName(opts.staff.name)}. Modo interno liberado (você é ${LEVEL_LABEL[opts.staff.access_level]}). ` +
          `Pode me perguntar sobre ${capListForLevel(opts.staff.access_level)}. ` +
          `Quando terminar, é só mandar "sair".`,
      );
    } else {
      await send(
        `Oi, ${firstName(opts.staff.name)}. Aqui é o modo interno da Lena. ` +
          `Me manda o seu código de acesso para eu liberar.`,
      );
    }
    return;
  }

  // autenticado: refresca a sessão
  await sb.from("staff_copilot_sessions").update({ last_active_at: now }).eq("staff_id", opts.staff.id);

  if (/^(sair|encerrar|logout|fechar|tchau)$/i.test(text)) {
    await sb.from("staff_copilot_sessions").delete().eq("staff_id", opts.staff.id);
    await send("Sessão encerrada. Quando voltar, é só mandar o código de novo.");
    return;
  }

  // loop tool-use
  const tools = toolsForLevel(opts.staff.access_level).map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema,
  }));
  const system = buildCopilotSystem(opts.staff);
  const convo: { role: "user" | "assistant"; content: unknown }[] = [
    { role: "user", content: text },
  ];

  let totalIn = 0;
  let totalOut = 0;
  let finalText = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": opts.anthropicKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system,
        messages: convo,
        tools,
      }),
    });
    if (!resp.ok) {
      console.error(`copilot anthropic ${resp.status}: ${await resp.text()}`);
      await send("Tive um problema para consultar agora. Tenta de novo em instantes.");
      return;
    }
    const data = (await resp.json()) as {
      content?: AnthropicBlock[];
      usage?: { input_tokens?: number; output_tokens?: number };
      stop_reason?: string;
    };
    totalIn += data.usage?.input_tokens ?? 0;
    totalOut += data.usage?.output_tokens ?? 0;
    const blocks = data.content ?? [];
    finalText = blocks
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("")
      .trim();

    if (data.stop_reason === "tool_use") {
      convo.push({ role: "assistant", content: blocks });
      const results: unknown[] = [];
      for (const b of blocks) {
        if (b.type !== "tool_use") continue;
        const out = await executeCopilotTool({
          sb,
          tenantId,
          tz: opts.tz,
          staff: opts.staff,
          name: b.name ?? "",
          input: (b.input ?? {}) as Record<string, unknown>,
        });
        results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out) });
      }
      convo.push({ role: "user", content: results });
      continue;
    }
    break;
  }

  if (finalText) await send(finalText);

  // Fase D: mede o uso interno para faturar excedente depois
  const costMicro = Math.round((totalIn * PRICE_IN) / 1000 + (totalOut * PRICE_OUT) / 1000);
  await sb.from("ai_usage").insert({
    tenant_id: tenantId,
    model: MODEL,
    input_tokens: totalIn,
    output_tokens: totalOut,
    cost_micro_usd: costMicro,
    meta: { purpose: "copilot", staff_id: opts.staff.id, level: opts.staff.access_level },
  });
}
