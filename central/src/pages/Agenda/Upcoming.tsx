import { useEffect, useMemo, useState } from "react";
import {
  fmtHHMM,
  loadUpcoming,
  setAppointmentTags,
  type UpcomingAppointment,
} from "../../lib/agenda";

/* Próximos: lista dos compromissos à frente com tags por tipo — derivadas
   (1ª vez, retorno, sessão N/X) e manuais (livres por agendamento) — e filtros.
   Operacional: o dono se prepara (atenção a quem chega pela 1ª vez, série em
   andamento, encaixes marcados). */

type Filtro = "todos" | "primeira" | "retorno" | "serie" | "tag";

const FILTROS: { key: Filtro; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "primeira", label: "1ª vez" },
  { key: "retorno", label: "Retorno" },
  { key: "serie", label: "Em série" },
  { key: "tag", label: "Com tag" },
];

const HORIZONTES = [15, 30, 60];

const STATUS_PILL: Record<string, { label: string; cls: string }> = {
  booked: { label: "aguardando", cls: "bg-amber-50 text-amber-700" },
  confirmed: { label: "confirmado", cls: "bg-salvia-soft text-salvia" },
};

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function matches(a: UpcomingAppointment, f: Filtro): boolean {
  switch (f) {
    case "primeira": return a.is_first_visit;
    case "retorno": return !a.is_first_visit && !!a.contact_id;
    case "serie": return a.session_number != null;
    case "tag": return a.tags.length > 0;
    default: return true;
  }
}

export function AgendaUpcoming({ tenantId }: { tenantId: string }) {
  const [days, setDays] = useState(30);
  const [appts, setAppts] = useState<UpcomingAppointment[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try {
      setError(null);
      setAppts(await loadUpcoming(tenantId, days));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    setAppts(null);
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, days]);

  const filtered = useMemo(
    () => (appts ?? []).filter((a) => matches(a, filtro)),
    [appts, filtro],
  );

  const groups = useMemo(() => {
    const m = new Map<string, UpcomingAppointment[]>();
    for (const a of filtered) {
      const k = dayKey(a.starts_at);
      (m.get(k) ?? m.set(k, []).get(k)!).push(a);
    }
    return [...m.entries()];
  }, [filtered]);

  async function updateTags(id: string, tags: string[]) {
    setAppts((prev) =>
      (prev ?? []).map((a) => (a.id === id ? { ...a, tags } : a)),
    );
    try {
      await setAppointmentTags(id, tags);
    } catch (e) {
      setError((e as Error).message);
      void reload();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Filtros + horizonte */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTROS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFiltro(f.key)}
              className={`rounded-full px-3 py-1 text-[13px] transition ${
                filtro === f.key
                  ? "bg-cafe text-creme"
                  : "border border-creme-edge bg-white text-cafe-soft hover:bg-creme-soft"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 rounded-full border border-creme-edge bg-white p-0.5 text-[13px]">
          {HORIZONTES.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setDays(h)}
              className={`rounded-full px-2.5 py-1 transition ${
                days === h ? "bg-terracota text-white" : "text-cafe-soft hover:bg-creme-soft"
              }`}
            >
              {h}d
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg bg-terracota-soft px-3 py-2 text-sm text-terracota-dark">
          {error}
        </div>
      ) : null}

      {appts === null ? (
        <div className="px-1 py-8 text-sm text-cafe-soft">carregando…</div>
      ) : groups.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft px-5 py-10 text-center text-sm text-cafe-soft">
          {filtro === "todos"
            ? "Nada agendado nos próximos dias."
            : "Nenhum compromisso com esse filtro."}
        </div>
      ) : (
        groups.map(([label, items]) => (
          <section key={label} className="flex flex-col gap-2">
            <h3 className="text-[12px] font-bold uppercase tracking-wide text-cafe-muted capitalize">
              {label}
            </h3>
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft">
              {items.map((a) => (
                <Row key={a.id} a={a} onTags={(t) => updateTags(a.id, t)} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function Row({
  a,
  onTags,
}: {
  a: UpcomingAppointment;
  onTags: (tags: string[]) => void;
}) {
  const name =
    a.contact_name?.trim() || a.customer_name?.trim() || a.contact_phone || "Cliente";
  const pill = STATUS_PILL[a.status] ?? STATUS_PILL.booked;
  const sub = [a.service_name, a.staff_name].filter(Boolean).join(" · ") || "—";

  return (
    <div className="flex items-start gap-3 border-b border-creme-edge px-5 py-3 last:border-b-0">
      <span className="w-11 shrink-0 pt-0.5 font-display font-bold tabular-nums text-cafe">
        {fmtHHMM(new Date(a.starts_at))}
      </span>
      <span
        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: a.staff_color ?? "#897866" }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-cafe">{name}</span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${pill.cls}`}
          >
            {pill.label}
          </span>
        </div>
        <div className="truncate text-[12px] text-cafe-muted">{sub}</div>
        <TagRow a={a} onTags={onTags} />
      </div>
    </div>
  );
}

const DERIVED_PILL = "rounded-full px-2 py-0.5 text-[10.5px] font-semibold";

function TagRow({
  a,
  onTags,
}: {
  a: UpcomingAppointment;
  onTags: (tags: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  function add() {
    const t = draft.trim().toLowerCase();
    if (t && !a.tags.includes(t)) onTags([...a.tags, t]);
    setDraft("");
    setAdding(false);
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {a.is_first_visit ? (
        <span className={`${DERIVED_PILL} bg-salvia-soft text-salvia`}>1ª vez</span>
      ) : a.contact_id ? (
        <span className={`${DERIVED_PILL} bg-creme-edge text-cafe-soft`}>retorno</span>
      ) : null}

      {a.session_number != null ? (
        <span className={`${DERIVED_PILL} bg-amber-50 text-amber-700`}>
          sessão {a.session_number}/{a.default_sessions}
        </span>
      ) : null}

      {a.tags.map((t) => (
        <span
          key={t}
          className={`${DERIVED_PILL} flex items-center gap-1 bg-terracota-soft text-terracota-dark`}
        >
          {t}
          <button
            type="button"
            onClick={() => onTags(a.tags.filter((x) => x !== t))}
            title="Remover tag"
            className="text-terracota-dark/60 hover:text-terracota-dark"
          >
            ✕
          </button>
        </span>
      ))}

      {adding ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
            if (e.key === "Escape") { setDraft(""); setAdding(false); }
          }}
          onBlur={add}
          placeholder="tag…"
          className="w-24 rounded-full border border-creme-edge bg-white px-2 py-0.5 text-[10.5px] text-cafe outline-none focus:border-terracota"
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-full border border-dashed border-creme-edge px-2 py-0.5 text-[10.5px] text-cafe-muted hover:border-terracota hover:text-terracota"
        >
          + tag
        </button>
      )}
    </div>
  );
}
