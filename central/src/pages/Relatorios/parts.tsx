import type { FunnelRow } from "../../lib/relatorios";

/* Primitivos compartilhados dos relatórios (hub + visões). */

export const PERIODS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
];

export const SENTIMENT_META: Record<string, { label: string; color: string }> = {
  positivo: { label: "Positivo", color: "#599372" },
  neutro: { label: "Neutro", color: "#897866" },
  negativo: { label: "Negativo", color: "#E35B2E" },
};

export const DESFECHO_LABEL: Record<string, string> = {
  agendamento: "Agendou",
  transferencia: "Foi para humano",
  finalizada: "Finalizada",
  em_andamento: "Em andamento",
};

export const TIPO_LABEL: Record<string, string> = {
  agendamento: "Agendamento",
  remarcacao_cancelamento: "Remarcar/cancelar",
  preco_planos: "Preço / planos",
  duvida_info: "Dúvida / info",
  reclamacao: "Reclamação",
  outro: "Outro",
  nao_classificado: "Não classificado",
};

export function PeriodSelector({
  days,
  onChange,
}: {
  days: number;
  onChange: (d: number) => void;
}) {
  return (
    <div className="flex gap-1 rounded-full border border-creme-edge bg-creme-soft p-1">
      {PERIODS.map((p) => (
        <button
          key={p.days}
          type="button"
          onClick={() => onChange(p.days)}
          className={`rounded-full px-3 py-1 text-sm transition ${
            days === p.days
              ? "bg-terracota text-white"
              : "text-cafe-soft hover:text-cafe"
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft p-5 shadow-[0_18px_44px_-32px_rgba(36,27,21,0.3)]">
      <div className="mb-3">
        <h3 className="font-display text-[14.5px] font-bold text-cafe">{title}</h3>
        {hint ? <p className="text-[11.5px] text-cafe-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-4 text-sm text-cafe-soft">{children}</p>;
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft p-5 ${className}`}
    >
      {children}
    </div>
  );
}

/* ── Heatmap hora × tipo ──────────────────────────────────────────────── */

export function FunnelHeatmap({ rows }: { rows: FunnelRow[] }) {
  const tipos = Array.from(new Set(rows.map((r) => r.tipo)));
  const horas = Array.from(new Set(rows.map((r) => r.hora))).sort((a, b) => a - b);
  const max = Math.max(...rows.map((r) => r.n), 1);
  const get = (hora: number, tipo: string) =>
    rows.find((r) => r.hora === hora && r.tipo === tipo)?.n ?? 0;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr>
            <th className="w-28" />
            {horas.map((h) => (
              <th
                key={h}
                className="text-center text-[10px] font-semibold text-cafe-muted tabular-nums"
              >
                {String(h).padStart(2, "0")}h
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tipos.map((tipo) => (
            <tr key={tipo}>
              <td className="pr-2 text-right text-[11.5px] text-cafe-soft">
                {TIPO_LABEL[tipo] ?? tipo}
              </td>
              {horas.map((h) => {
                const n = get(h, tipo);
                const intensity = n === 0 ? 0 : 0.18 + 0.82 * (n / max);
                return (
                  <td key={h} className="text-center">
                    <div
                      title={`${n} conversa(s)`}
                      className="grid h-8 w-full place-items-center rounded-md text-[11px] font-semibold tabular-nums"
                      style={{
                        backgroundColor:
                          n === 0
                            ? "var(--color-creme-edge)"
                            : `rgba(227,91,46,${intensity})`,
                        color: intensity > 0.55 ? "#fff" : "var(--color-cafe-soft)",
                      }}
                    >
                      {n || ""}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[11.5px] text-cafe-muted">
        Mais escuro = mais conversas. Use para ver os picos fora do horário
        comercial — exatamente onde a Lena trabalha sozinha.
      </p>
    </div>
  );
}
