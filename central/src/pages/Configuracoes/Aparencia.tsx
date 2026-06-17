import { Card } from "../../components/ui";

/* Aparência: por ora o tema é fixo (claro). Escuro fica para depois — deixo a
   escolha visível mas honesta (sem fingir que persiste). */

const TEMAS = [
  { key: "claro", label: "Claro", desc: "Creme e café — o tema da Lena.", active: true },
  { key: "escuro", label: "Escuro", desc: "Em breve.", active: false },
];

export function ConfiguracoesAparencia() {
  return (
    <Card>
      <h2 className="font-display text-xl text-cafe">Aparência</h2>
      <p className="mt-2 text-sm text-cafe-soft">Como a Central se apresenta pra você.</p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TEMAS.map((t) => (
          <div
            key={t.key}
            className={`rounded-[var(--radius-card)] border p-4 ${
              t.active
                ? "border-terracota bg-terracota-soft"
                : "border-creme-edge bg-white opacity-70"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-cafe">{t.label}</span>
              {t.active ? (
                <span className="rounded-full bg-terracota px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  ativo
                </span>
              ) : (
                <span className="rounded-full bg-creme-edge px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cafe-muted">
                  em breve
                </span>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-cafe-soft">{t.desc}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
