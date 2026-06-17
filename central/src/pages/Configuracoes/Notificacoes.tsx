import { Card } from "../../components/ui";

/* Notificações: hoje os alertas operacionais são automáticos (watchdog avisa o
   responsável por WhatsApp se a Lena ficar instável). Preferências configuráveis
   ficam para depois — descrevo o comportamento atual sem fingir toggles. */

const ITENS = [
  {
    titulo: "Alerta de instabilidade",
    desc: "Se a Lena parar de responder no WhatsApp, o responsável é avisado automaticamente.",
    estado: "ativo" as const,
  },
  {
    titulo: "Resumo diário no painel",
    desc: "Os Recados da Lena aparecem no Hoje todo dia de manhã.",
    estado: "ativo" as const,
  },
  {
    titulo: "Notificações por e-mail",
    desc: "Escolher quais eventos chegam por e-mail.",
    estado: "em_breve" as const,
  },
];

export function ConfiguracoesNotificacoes() {
  return (
    <Card>
      <h2 className="font-display text-xl text-cafe">Notificações</h2>
      <p className="mt-2 text-sm text-cafe-soft">Como a Central te avisa do que importa.</p>

      <ul className="mt-4 divide-y divide-creme-edge">
        {ITENS.map((i) => (
          <li key={i.titulo} className="flex items-start justify-between gap-4 py-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-cafe">{i.titulo}</div>
              <div className="text-[12px] text-cafe-soft">{i.desc}</div>
            </div>
            {i.estado === "ativo" ? (
              <span className="shrink-0 rounded-full bg-salvia-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-salvia">
                ativo
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-creme-edge px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cafe-muted">
                em breve
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
