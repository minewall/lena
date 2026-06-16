import { supabase } from "./supabase";

/* Recados da Lena — insights proativos do Hoje. A RPC `lena_recados` computa os
   SINAIS (regras) a partir dos dados do tenant; aqui damos a VOZ (1ª pessoa) e a
   ação de cada recado. A fase seguinte (Haiku diário) reescreve por cima dos
   mesmos sinais. */

export type RecadoKind =
  | "conversas_atencao"
  | "estoque_zerado"
  | "amanha_sem_confirmar"
  | "servicos_sem_preco"
  | "produtos_sem_preco"
  | "estoque_baixo"
  | "clientes_sem_retorno";

export type RecadoCategory = "operacao" | "qualidade" | "oportunidade";
export type RecadoSeverity = "attention" | "data" | "opportunity";

/** Sinal cru devolvido pela RPC (já filtrado e ordenado por prioridade). */
export interface RecadoSignal {
  priority: number;
  kind: RecadoKind;
  category: RecadoCategory;
  severity: RecadoSeverity;
  count: number;
  sample: string[] | null;
  extra: Record<string, unknown> | null;
}

/** Recado pronto pra exibir: a fala da Lena + 1 ação. */
export interface Recado {
  kind: RecadoKind;
  category: RecadoCategory;
  severity: RecadoSeverity;
  text: string;
  action: { to: string; label: string };
}

async function loadSignals(tenantId: string): Promise<RecadoSignal[]> {
  const { data, error } = await (
    supabase.rpc as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>
  )("lena_recados", { p_tenant_id: tenantId });
  if (error) {
    // RPC ainda não publicada no banco → degrada pra vazio (não quebra o Hoje).
    if (error.code === "PGRST202" || /lena_recados/.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as RecadoSignal[];
}

/** Briefing diário do Haiku persistido (public.lena_recados) para hoje. */
interface PersistedRecado {
  kind: RecadoKind;
  text: string;
  signal: RecadoSignal | null;
}

async function loadPersistedToday(tenantId: string): Promise<PersistedRecado[]> {
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD local
  const db = supabase as unknown as { from: (t: string) => any }; // tabela nova, fora dos tipos
  try {
    const { data, error } = await db
      .from("lena_recados")
      .select("kind, text, signal")
      .eq("tenant_id", tenantId)
      .eq("recado_date", today)
      .order("position", { ascending: true });
    if (error) return []; // tabela ainda não publicada → sem voz Haiku, usa template
    return (data ?? []) as PersistedRecado[];
  } catch {
    return [];
  }
}

/** O sinal mudou desde a geração do briefing? Se mudou, o texto do Haiku pode
    estar com número defasado → preferimos o template (vivo). */
function signalChanged(live: RecadoSignal, gen: RecadoSignal | null): boolean {
  if (!gen) return true;
  if (live.count !== gen.count) return true;
  const a = Number(live.extra?.sem_confirmar ?? -1);
  const b = Number(gen.extra?.sem_confirmar ?? -1);
  return a !== b;
}

/** Recados do Hoje: sinais VIVOS (frescor) com a voz do Haiku quando o sinal
    não mudou desde a geração; template como base e fallback. */
export async function loadRecados(tenantId: string): Promise<Recado[]> {
  const [signals, persisted] = await Promise.all([
    loadSignals(tenantId),
    loadPersistedToday(tenantId),
  ]);
  const voiceByKind = new Map(persisted.map((p) => [p.kind, p]));

  return signals.map((sig) => {
    const base = recadoFrom(sig);
    const p = voiceByKind.get(sig.kind);
    if (p && !signalChanged(sig, p.signal)) {
      return { ...base, text: p.text };
    }
    return base;
  });
}

/* ── Voz da Lena (1ª pessoa, sem travessões, sem emoji) ───────────────────── */

const plural = (n: number, sing: string, plur: string) => (n === 1 ? sing : plur);

/** Lista nomes de forma natural: "A", "A e B", "A, B e C". */
function nomes(sample: string[] | null, max = 3): string {
  const xs = (sample ?? []).slice(0, max);
  if (xs.length === 0) return "";
  if (xs.length === 1) return xs[0];
  return `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`;
}

export function recadoFrom(sig: RecadoSignal): Recado {
  const n = sig.count;
  const lista = nomes(sig.sample);
  const base = { kind: sig.kind, category: sig.category, severity: sig.severity };

  switch (sig.kind) {
    case "conversas_atencao":
      return {
        ...base,
        text:
          n === 1
            ? "1 conversa está esperando uma pessoa agora. Pausei e estou segurando o cliente."
            : `${n} conversas estão esperando uma pessoa agora. Pausei e estou segurando os clientes.`,
        action: { to: "/conversas", label: "Abrir conversas" },
      };

    case "estoque_zerado":
      return {
        ...base,
        text: lista
          ? `${plural(n, "Zerou", "Zeraram")} no estoque: ${lista}. Parei de oferecer até você repor.`
          : `${n} ${plural(n, "produto zerou", "produtos zeraram")} no estoque. Parei de oferecer até repor.`,
        action: { to: "/cerebro/produtos", label: "Ver estoque" },
      };

    case "amanha_sem_confirmar": {
      const total = Number(sig.extra?.total ?? n);
      const semc = Number(sig.extra?.sem_confirmar ?? n);
      return {
        ...base,
        text: `Amanhã tem ${total} ${plural(
          total,
          "agendamento",
          "agendamentos",
        )}, ${semc} ainda sem confirmação. Posso confirmar com os clientes?`,
        action: { to: "/agenda", label: "Ver amanhã" },
      };
    }

    case "servicos_sem_preco":
      return {
        ...base,
        text: lista
          ? `${plural(n, "Tem 1 serviço ativo", `Tem ${n} serviços ativos`)} sem preço: ${lista}. Sem isso eu não consigo passar valor pra quem pergunta.`
          : `${n} ${plural(n, "serviço ativo está", "serviços ativos estão")} sem preço. Sem isso eu não consigo passar valor pra quem pergunta.`,
        action: { to: "/cerebro/servicos", label: "Definir preço" },
      };

    case "produtos_sem_preco":
      return {
        ...base,
        text: lista
          ? `${plural(n, "Tem 1 produto ativo", `Tem ${n} produtos ativos`)} sem preço: ${lista}. Eu não ofereço o que não sei quanto custa.`
          : `${n} ${plural(n, "produto ativo está", "produtos ativos estão")} sem preço. Eu não ofereço o que não sei quanto custa.`,
        action: { to: "/cerebro/produtos", label: "Definir preço" },
      };

    case "estoque_baixo":
      return {
        ...base,
        text: lista
          ? `Estoque baixo em ${lista}. Vale repor antes de acabar.`
          : `${n} ${plural(n, "produto está", "produtos estão")} com estoque baixo. Vale repor antes de acabar.`,
        action: { to: "/cerebro/produtos", label: "Ver estoque" },
      };

    case "clientes_sem_retorno":
      return {
        ...base,
        text: lista
          ? `${plural(n, "1 cliente que já veio sumiu", `${n} clientes que já vieram sumiram`)} faz mais de 30 dias (${lista}). Quer que eu prepare uma reativação?`
          : `${n} ${plural(n, "cliente sumiu", "clientes sumiram")} faz mais de 30 dias. Quer que eu prepare uma reativação?`,
        action: { to: "/clientes", label: "Ver clientes" },
      };
  }
}
