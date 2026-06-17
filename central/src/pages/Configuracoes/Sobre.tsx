import { Card } from "../../components/ui";
import { env } from "../../lib/env";

const VERSION = "0.1.0 (beta)";

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function ConfiguracoesSobre() {
  const rows: { label: string; value: string }[] = [
    { label: "Versão", value: VERSION },
    { label: "Ambiente", value: import.meta.env.DEV ? "desenvolvimento" : "produção" },
    { label: "Banco de dados", value: host(env.supabaseUrl) },
  ];

  return (
    <Card>
      <h2 className="font-display text-xl text-cafe">Sobre</h2>
      <p className="mt-2 text-sm text-cafe-soft">
        A Central é o backoffice da Lena, a sua recepcionista virtual no WhatsApp.
      </p>

      <dl className="mt-4 divide-y divide-creme-edge">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between py-2.5 text-sm">
            <dt className="text-cafe-soft">{r.label}</dt>
            <dd className="font-medium text-cafe tabular-nums">{r.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <a
          href="https://lena.ia.br"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-terracota hover:text-terracota-dark"
        >
          lena.ia.br ↗
        </a>
        <a
          href="mailto:contato@lena.ia.br"
          className="font-semibold text-terracota hover:text-terracota-dark"
        >
          contato@lena.ia.br
        </a>
      </div>
    </Card>
  );
}
