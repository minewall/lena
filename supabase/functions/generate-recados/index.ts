// ============================================================================
// generate-recados — briefing diário dos Recados da Lena.
//
// Chamada pelo pg_cron (dispatch_recados_generation) com a service key, 1x por
// tenant. Pega os sinais da RPC lena_recados (regras) e faz UMA chamada de Haiku
// que reescreve 2-3 recados na voz rica da Lena. Persiste em public.lena_recados
// (por tenant/dia). O front mostra os sinais vivos usando este texto como voz.
// ============================================================================

import { getServiceClient } from "../_shared/supabase.ts";

const MODEL = "claude-haiku-4-5";
const PRICE_IN = 1000; // micro-USD / 1k tokens
const PRICE_OUT = 5000;

const KINDS = new Set([
  "conversas_atencao",
  "estoque_zerado",
  "amanha_sem_confirmar",
  "servicos_sem_preco",
  "produtos_sem_preco",
  "estoque_baixo",
  "clientes_sem_retorno",
]);

interface Signal {
  priority: number;
  kind: string;
  category: string;
  severity: string;
  count: number;
  sample: string[] | null;
  extra: Record<string, unknown> | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function nomes(sample: string[] | null, max = 3): string {
  return (sample ?? []).slice(0, max).join(", ");
}

/** Fato neutro por sinal — o material que o Haiku transforma na voz da Lena. */
function fato(s: Signal): string {
  const l = nomes(s.sample);
  switch (s.kind) {
    case "conversas_atencao":
      return `${s.count} conversa(s) aguardando atendimento humano (a Lena pausou e está segurando).`;
    case "estoque_zerado":
      return `Produto(s) zerado(s) no estoque: ${l || s.count}.`;
    case "amanha_sem_confirmar":
      return `Amanhã: ${Number(s.extra?.total ?? s.count)} agendamento(s), ${Number(s.extra?.sem_confirmar ?? s.count)} ainda sem confirmação.`;
    case "servicos_sem_preco":
      return `${s.count} serviço(s) ativo(s) sem preço cadastrado${l ? `: ${l}` : ""}.`;
    case "produtos_sem_preco":
      return `${s.count} produto(s) ativo(s) sem preço${l ? `: ${l}` : ""}.`;
    case "estoque_baixo":
      return `Estoque baixo (1 a 3 unidades)${l ? `: ${l}` : ""}.`;
    case "clientes_sem_retorno":
      return `${s.count} cliente(s) que já vieram e não voltam há mais de 30 dias${l ? ` (ex.: ${l})` : ""}.`;
    default:
      return "";
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const srk = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const auth = req.headers.get("authorization");
  const apikey = req.headers.get("apikey");
  if (auth !== `Bearer ${srk}` && apikey !== srk) {
    return json({ error: "forbidden" }, 403);
  }

  let body: { tenant_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.tenant_id) return json({ error: "tenant_id required" }, 400);
  const tenantId = body.tenant_id;

  const sb = getServiceClient();

  // dia local do tenant
  const { data: tnt } = await sb
    .from("tenants")
    .select("timezone")
    .eq("id", tenantId)
    .maybeSingle();
  const tz = (tnt as { timezone: string | null } | null)?.timezone ?? "America/Sao_Paulo";
  const recadoDate = new Date().toLocaleDateString("en-CA", { timeZone: tz }); // YYYY-MM-DD

  // sinais (service role bypassa RLS → vê os dados do tenant)
  const { data: sigData, error: sigErr } = await sb.rpc("lena_recados", {
    p_tenant_id: tenantId,
  });
  if (sigErr) {
    console.error("lena_recados rpc:", sigErr.message);
    return json({ error: "rpc_failed" }, 500);
  }
  const signals = ((sigData ?? []) as Signal[]).filter((s) => KINDS.has(s.kind));

  // sem sinais → limpa o dia (não deixa briefing velho) e sai
  if (signals.length === 0) {
    await sb.from("lena_recados").delete()
      .eq("tenant_id", tenantId).eq("recado_date", recadoDate);
    return json({ ok: true, count: 0 });
  }

  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) return json({ error: "no anthropic key" }, 500);

  const lista = signals
    .map((s) => `- [${s.kind}] ${fato(s)}`)
    .join("\n");

  const prompt =
    `Você é a Lena, recepcionista virtual de um negócio de serviço. No painel do dono, você deixa "recados" curtos sobre a operação.\n\n` +
    `FATOS DE HOJE (já apurados, não invente nada além disto):\n${lista}\n\n` +
    `Escreva um recado para CADA fato acima, na sua voz.\n\n` +
    `REGRAS DE VOZ:\n` +
    `- 1ª pessoa (você é a Lena falando com o dono).\n` +
    `- 1 a 2 frases por recado, curtas e práticas.\n` +
    `- Tom acolhedor mas direto. Sem travessões. Sem emoji. Sem markdown.\n` +
    `- Mantenha os números e nomes EXATOS dos fatos.\n` +
    `- Recados de oportunidade ou de dados faltando: termine oferecendo ajuda ("quer que eu...", "posso...").\n` +
    `- Recados de operação urgente: seja objetiva e tranquilizadora.\n\n` +
    `Responda APENAS com JSON válido, sem markdown, no formato:\n` +
    `{"recados":[{"kind":"<o kind exato>","text":"<o recado>"}]}`;

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 700,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!resp.ok) {
    console.error(`anthropic ${resp.status}: ${await resp.text()}`);
    return json({ error: "anthropic_failed" }, 500);
  }

  const data = (await resp.json()) as {
    content?: { type: string; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const raw = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("")
    .trim();

  let parsed: { recados?: { kind?: string; text?: string }[] } = {};
  try {
    parsed = JSON.parse(raw.replace(/^```json?\s*|\s*```$/g, ""));
  } catch {
    console.error("parse falhou:", raw);
    return json({ error: "parse_failed" }, 500);
  }

  const byKind = new Map(signals.map((s) => [s.kind, s]));
  const rows = (parsed.recados ?? [])
    .map((r) => {
      const sig = byKind.get(r.kind ?? "");
      const text = String(r.text ?? "").trim();
      if (!sig || text.length < 8) return null;
      return {
        tenant_id: tenantId,
        recado_date: recadoDate,
        kind: sig.kind,
        category: sig.category,
        severity: sig.severity,
        position: sig.priority,
        text,
        signal: sig as unknown as Record<string, unknown>,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  // substitui o briefing do dia
  await sb.from("lena_recados").delete()
    .eq("tenant_id", tenantId).eq("recado_date", recadoDate);
  if (rows.length > 0) {
    const { error: insErr } = await sb.from("lena_recados").insert(rows);
    if (insErr) console.error("insert recados:", insErr.message);
  }

  const usage = data.usage ?? {};
  const costMicro = Math.round(
    ((usage.input_tokens ?? 0) * PRICE_IN) / 1000 +
      ((usage.output_tokens ?? 0) * PRICE_OUT) / 1000,
  );
  await sb.from("ai_usage").insert({
    tenant_id: tenantId,
    model: MODEL,
    input_tokens: usage.input_tokens ?? 0,
    output_tokens: usage.output_tokens ?? 0,
    cost_micro_usd: costMicro,
    meta: { purpose: "generate_recados", recado_date: recadoDate, count: rows.length },
  });

  return json({ ok: true, count: rows.length });
});
