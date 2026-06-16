import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { recadoFrom, type RecadoSeverity, type RecadoSignal } from "../lib/recados";

/* Recados da Lena: a Lena lê a operação e deixa 2-3 recados acionáveis no topo
   do Hoje. Superfície única (1 avatar + lista) em vez de vários balões soltos.
   Dispensar é por recado e por dia (localStorage) — amanhã ela fala de novo. */

const MAX_VISIBLE = 3;

const DOT: Record<RecadoSeverity, string> = {
  attention: "bg-terracota",
  data: "bg-amber-400",
  opportunity: "bg-salvia",
};

const ACTION: Record<RecadoSeverity, string> = {
  attention:
    "bg-terracota-soft text-terracota-dark hover:bg-terracota hover:text-white",
  data: "bg-amber-50 text-amber-700 hover:bg-amber-400 hover:text-white",
  opportunity: "bg-salvia-soft text-salvia hover:bg-salvia hover:text-white",
};

function dismissKey(tenantId: string) {
  const today = new Date().toISOString().slice(0, 10);
  return `lena.recados.dismissed.${tenantId}.${today}`;
}

function readDismissed(tenantId: string): Set<string> {
  try {
    const raw = localStorage.getItem(dismissKey(tenantId));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function RecadosLena({
  tenantId,
  signals,
}: {
  tenantId: string;
  signals: RecadoSignal[];
}) {
  const [dismissed, setDismissed] = useState<Set<string>>(() =>
    readDismissed(tenantId),
  );

  const recados = useMemo(
    () =>
      signals
        .filter((s) => !dismissed.has(s.kind))
        .slice(0, MAX_VISIBLE)
        .map(recadoFrom),
    [signals, dismissed],
  );

  if (recados.length === 0) return null;

  function dismiss(kind: string) {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(kind);
      try {
        localStorage.setItem(dismissKey(tenantId), JSON.stringify([...next]));
      } catch {
        /* localStorage indisponível — dispensa só nesta sessão */
      }
      return next;
    });
  }

  return (
    <div className="overflow-hidden rounded-[14px] border border-creme-edge border-l-[3px] border-l-terracota bg-creme-soft">
      <div className="flex items-center gap-2.5 px-4 pt-3 pb-2">
        <img
          src="/lena-avatar.png"
          alt="Lena"
          className="h-8 w-8 shrink-0 rounded-full object-cover"
        />
        <span className="font-display text-[13.5px] font-bold text-cafe">
          Recados da Lena
        </span>
        <span className="rounded-full bg-creme-edge px-2 py-0.5 text-[10.5px] font-bold text-cafe-soft">
          {recados.length}
        </span>
      </div>
      <ul>
        {recados.map((r) => (
          <li
            key={r.kind}
            className="flex items-center gap-3 border-t border-creme-edge px-4 py-2.5"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[r.severity]}`} />
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-cafe-soft">
              {r.text}
            </p>
            <Link
              to={r.action.to}
              className={`shrink-0 rounded-[9px] px-3 py-1.5 text-[12px] font-semibold transition ${ACTION[r.severity]}`}
            >
              {r.action.label}
            </Link>
            <button
              type="button"
              onClick={() => dismiss(r.kind)}
              title="Dispensar"
              className="shrink-0 text-cafe-muted transition hover:text-cafe"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
