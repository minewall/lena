import { Link } from "react-router-dom";
import { REPORTS } from "./catalog";

/* Hub de relatórios: cada card abre um relatório na sua rota. */

export function Relatorios() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl text-cafe">Relatórios</h1>
        <p className="mt-1 text-sm text-cafe-soft">
          Escolha um relatório. Os dados aparecem conforme as conversas e os
          agendamentos acontecem.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((r) => {
          const inner = (
            <>
              <div className="flex items-start justify-between">
                <span className="text-2xl" aria-hidden>
                  {r.icon}
                </span>
                {r.status === "em_breve" ? (
                  <span className="rounded-full bg-creme-edge px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cafe-muted">
                    em breve
                  </span>
                ) : (
                  <span className="text-terracota opacity-0 transition group-hover:opacity-100">
                    →
                  </span>
                )}
              </div>
              <h3 className="mt-3 font-display text-[16px] font-bold text-cafe">
                {r.title}
              </h3>
              <p className="mt-1 text-[12.5px] leading-snug text-cafe-soft">
                {r.blurb}
              </p>
            </>
          );

          const base =
            "rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft p-5 shadow-[0_18px_44px_-32px_rgba(36,27,21,0.3)]";

          if (r.status === "em_breve") {
            return (
              <div key={r.slug} className={`${base} opacity-70`}>
                {inner}
              </div>
            );
          }
          return (
            <Link
              key={r.slug}
              to={`/relatorios/${r.slug}`}
              className={`group ${base} transition hover:border-terracota hover:shadow-[0_22px_50px_-30px_rgba(36,27,21,0.45)]`}
            >
              {inner}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
