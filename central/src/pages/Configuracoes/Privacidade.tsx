import { Card } from "../../components/ui";

/* Privacidade & LGPD: política de retenção (informativa) + como pedir exclusão.
   A solicitação formal ainda é por contato (fluxo de DSAR no banco existe, mas a
   tela de autoatendimento fica para depois). */

const RETENCAO = [
  { o: "Transcrição das conversas", prazo: "24 meses", por: "histórico de atendimento" },
  { o: "Registro mínimo (contato, agendamentos)", prazo: "5 anos", por: "prescrição do CDC" },
  { o: "Telemetria de uso (sem conteúdo)", prazo: "agregada", por: "operação e cobrança" },
];

export function ConfiguracoesPrivacidade() {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="font-display text-xl text-cafe">Privacidade & LGPD</h2>
        <p className="mt-2 text-sm text-cafe-soft">
          O que a Central guarda, por quanto tempo e por quê.
        </p>

        <ul className="mt-4 divide-y divide-creme-edge">
          {RETENCAO.map((r) => (
            <li key={r.o} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-cafe">{r.o}</div>
                <div className="text-[12px] text-cafe-soft">{r.por}</div>
              </div>
              <span className="shrink-0 rounded-full bg-creme-edge px-2.5 py-0.5 text-[11px] font-semibold text-cafe-soft">
                {r.prazo}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h3 className="font-display text-[15px] font-bold text-cafe">
          Direitos do titular
        </h3>
        <p className="mt-1.5 text-[13px] text-cafe-soft">
          Um cliente pode pedir acesso, correção ou exclusão dos próprios dados.
          Para registrar uma solicitação, fale com a gente em{" "}
          <a
            href="mailto:contato@lena.ia.br"
            className="font-semibold text-terracota hover:text-terracota-dark"
          >
            contato@lena.ia.br
          </a>
          . O autoatendimento pela Central chega em breve.
        </p>
      </Card>
    </div>
  );
}
