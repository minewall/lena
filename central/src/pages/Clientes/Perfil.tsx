import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  APPT_STATUS,
  CONV_STATE,
  fmtPhone,
  loadClienteDetalhe,
  toggleOptOut,
  updateClienteNotas,
  updateClienteTags,
  waUrl,
  type AgendamentoResumo,
  type ClienteDetalhe,
  type ConversaResumo,
  type MensagemResumo,
} from "../../lib/clientes";
import { useAuth } from "../../store/auth";
import { Button, Card, Select, StatusPill, Textarea, TextInput } from "../../components/ui";
import {
  addManualPoints,
  loadLoyaltyBalance,
  loadLoyaltyConfig,
  loadLoyaltyEntries,
  recordProductSale,
  starsFor,
  type LoyaltyConfig,
  type LoyaltyEntry,
} from "../../lib/fidelidade";
import { loadProducts } from "../../lib/produtos";
import type { TenantProduct } from "@lena/shared/db";

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

// ── Subcomponentes ─────────────────────────────────────────────────────────

function TagEditor({
  tags,
  onSave,
}: {
  tags: string[];
  onSave: (tags: string[]) => Promise<void>;
}) {
  const [input, setInput] = useState("");
  const [current, setCurrent] = useState(tags);
  const [saving, setSaving] = useState(false);

  async function add() {
    const t = input.trim().toLowerCase();
    if (!t || current.includes(t)) return;
    const next = [...current, t];
    setCurrent(next);
    setInput("");
    setSaving(true);
    await onSave(next).finally(() => setSaving(false));
  }

  async function remove(tag: string) {
    const next = current.filter((t) => t !== tag);
    setCurrent(next);
    setSaving(true);
    await onSave(next).finally(() => setSaving(false));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {current.map((t) => (
          <span
            key={t}
            className="flex items-center gap-1 rounded-full bg-creme-edge px-2.5 py-0.5 text-xs text-cafe-soft"
          >
            {t}
            <button
              type="button"
              onClick={() => remove(t)}
              className="text-cafe-muted hover:text-terracota"
            >
              ×
            </button>
          </span>
        ))}
        {current.length === 0 && (
          <span className="text-xs text-cafe-muted">sem tags</span>
        )}
      </div>
      <div className="flex gap-2">
        <TextInput
          placeholder="Nova tag…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          className="text-xs py-1 w-36"
        />
        <Button variant="ghost" onClick={add} className="py-1 text-xs">
          {saving ? "…" : "+ Adicionar"}
        </Button>
      </div>
    </div>
  );
}

function Bubble({ msg }: { msg: MensagemResumo }) {
  const isOut = msg.direction === "out";
  return (
    <div className={`flex ${isOut ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
          isOut
            ? "rounded-br-sm bg-salvia text-white"
            : "rounded-bl-sm bg-creme-edge text-cafe"
        }`}
      >
        {msg.body ?? <span className="italic text-xs opacity-60">[{msg.kind}]</span>}
        <div
          className={`mt-0.5 text-[10px] ${
            isOut ? "text-white/60 text-right" : "text-cafe-muted"
          }`}
        >
          {new Date(msg.created_at).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    </div>
  );
}

function ConversaCard({ conv }: { conv: ConversaResumo }) {
  const [open, setOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open]);

  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-medium text-cafe">Conversa WhatsApp</span>
          <span className="rounded-full bg-creme-edge px-2 py-0.5 text-xs text-cafe-muted">
            {CONV_STATE[conv.state] ?? conv.state}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-cafe-muted">
            {conv.messages.length} mensagens
          </span>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-xs text-cafe-soft hover:text-cafe"
          >
            {open ? "Fechar" : "Ver mensagens"}
          </button>
        </div>
      </div>

      <div className="text-xs text-cafe-muted">
        Desde {fmtDateTime(conv.opened_at)}
        {conv.last_message_at
          ? ` · Última mensagem ${fmtDateTime(conv.last_message_at)}`
          : ""}
      </div>

      {open && (
        <div className="mt-2 flex max-h-80 flex-col gap-2 overflow-y-auto rounded-xl bg-creme p-3">
          {conv.messages.length === 0 ? (
            <p className="text-center text-xs text-cafe-muted">
              Nenhuma mensagem ainda.
            </p>
          ) : (
            conv.messages.map((m) => <Bubble key={m.id} msg={m} />)
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </Card>
  );
}

function AgendamentoCard({ a }: { a: AgendamentoResumo }) {
  const isPast = new Date(a.starts_at) < new Date();
  const status = APPT_STATUS[a.status] ?? a.status;
  const statusColor =
    a.status === "done" || a.status === "confirmed"
      ? "text-salvia"
      : a.status === "cancelled" || a.status === "no_show"
        ? "text-terracota"
        : "text-cafe-soft";

  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border border-creme-edge p-3 text-sm ${
        isPast ? "opacity-60" : ""
      }`}
    >
      <div className="flex flex-col gap-0.5">
        <span className="font-medium text-cafe">
          {a.service_name ?? "Serviço"}
        </span>
        <span className="text-xs text-cafe-muted">
          {fmtDate(a.starts_at)}
          {a.notes ? ` · ${a.notes}` : ""}
        </span>
      </div>
      <span className={`text-xs font-medium ${statusColor}`}>{status}</span>
    </div>
  );
}

// ── Página principal ───────────────────────────────────────────────────────

export function ClientePerfil() {
  const { id } = useParams<{ id: string }>();
  const tenantId = useAuth((s) => s.currentTenantId);
  const [cliente, setCliente] = useState<ClienteDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingNotas, setSavingNotas] = useState(false);

  const reload = useCallback(async () => {
    if (!tenantId || !id) return;
    try {
      setCliente(await loadClienteDetalhe(tenantId, id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [tenantId, id]);

  useEffect(() => {
    setLoading(true);
    reload().finally(() => setLoading(false));
  }, [reload]);

  if (!tenantId) return null;

  if (loading) {
    return <p className="text-cafe-soft animate-pulse-soft">carregando…</p>;
  }

  if (!cliente) {
    return (
      <Card>
        <p className="text-sm text-cafe-soft">Cliente não encontrado.</p>
        <Link to="/clientes" className="mt-2 text-sm text-terracota underline">
          ← Voltar
        </Link>
      </Card>
    );
  }

  const name = cliente.name ?? fmtPhone(cliente.phone_e164);
  const diasSemContato = cliente.last_message_at
    ? Math.floor(
        (Date.now() - new Date(cliente.last_message_at).getTime()) / 86_400_000,
      )
    : null;

  return (
    <div className="flex flex-col gap-5">
      {/* voltar */}
      <Link
        to="/clientes"
        className="text-sm text-cafe-muted hover:text-cafe w-fit"
      >
        ← Clientes
      </Link>

      {error ? <StatusPill kind="error">{error}</StatusPill> : null}

      {/* header */}
      <Card className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-display text-cafe">{name}</h1>
          <a
            href={waUrl(cliente.phone_e164)}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-cafe-soft hover:text-salvia"
          >
            {fmtPhone(cliente.phone_e164)}
          </a>
          <p className="text-xs text-cafe-muted">
            Cliente desde {fmtDate(cliente.created_at)}
          </p>
        </div>

        {/* stats rápidos */}
        <div className="flex flex-wrap gap-4">
          <Stat
            label="Último contato"
            value={
              diasSemContato !== null ? `${diasSemContato}d atrás` : "Nunca"
            }
            alert={diasSemContato !== null && diasSemContato > 30}
          />
          <Stat
            label="Mensagens"
            value={String(cliente.total_messages)}
          />
          <Stat
            label="Agendamentos"
            value={String(cliente.appointments.length)}
          />
          {cliente.opted_out && (
            <span className="self-start rounded-full bg-terracota-soft px-2.5 py-1 text-xs text-terracota-dark font-medium">
              Opt-out
            </span>
          )}
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-[1fr_280px]">
        {/* coluna principal: conversa + agendamentos */}
        <div className="flex flex-col gap-4">
          {cliente.conversation ? (
            <ConversaCard conv={cliente.conversation} />
          ) : (
            <Card>
              <p className="text-sm text-cafe-soft">
                Nenhuma conversa registrada ainda.
              </p>
            </Card>
          )}

          {cliente.appointments.length > 0 && (
            <Card className="flex flex-col gap-3">
              <h2 className="font-display text-lg text-cafe">Agendamentos</h2>
              <div className="flex flex-col gap-2">
                {cliente.appointments.map((a) => (
                  <AgendamentoCard key={a.id} a={a} />
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* sidebar: fidelidade + tags + notas + opt-out */}
        <div className="flex flex-col gap-4">
          {tenantId ? <LoyaltyCard tenantId={tenantId} contactId={cliente.id} /> : null}

          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base text-cafe">Tags</h2>
            <TagEditor
              tags={cliente.tags}
              onSave={(tags) => updateClienteTags(cliente.id, tags)}
            />
          </Card>

          <Card className="flex flex-col gap-2">
            <h2 className="font-display text-base text-cafe">
              Notas internas {savingNotas ? <span className="text-xs font-normal text-cafe-muted">salvando…</span> : null}
            </h2>
            <Textarea
              defaultValue={cliente.notes ?? ""}
              rows={5}
              placeholder="Observações sobre este cliente…"
              onBlur={async (e) => {
                const v = e.target.value;
                if (v !== (cliente.notes ?? "")) {
                  setSavingNotas(true);
                  await updateClienteNotas(cliente.id, v).finally(() =>
                    setSavingNotas(false),
                  );
                }
              }}
            />
          </Card>

          <Card className="flex flex-col gap-2">
            <h2 className="font-display text-base text-cafe">Preferências</h2>
            <label className="flex items-center gap-2 cursor-pointer text-sm text-cafe-soft">
              <input
                type="checkbox"
                checked={cliente.opted_out}
                onChange={(e) => {
                  const v = e.target.checked;
                  setCliente((prev) =>
                    prev ? { ...prev, opted_out: v } : prev,
                  );
                  toggleOptOut(cliente.id, v);
                }}
                className="accent-terracota"
              />
              Opt-out (não recebe mensagens automáticas)
            </label>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ── Fidelidade do cliente: saldo, estrelas, venda e ajuste ────────────── */

const SOURCE_LABEL: Record<string, string> = {
  servico: "serviço",
  produto: "produto",
  manual: "ajuste manual",
  ajuste: "ajuste",
};

function LoyaltyCard({ tenantId, contactId }: { tenantId: string; contactId: string }) {
  const [cfg, setCfg] = useState<LoyaltyConfig | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [entries, setEntries] = useState<LoyaltyEntry[]>([]);
  const [products, setProducts] = useState<TenantProduct[]>([]);
  const [panel, setPanel] = useState<null | "ajuste" | "venda">(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [c, b, e] = await Promise.all([
      loadLoyaltyConfig(tenantId),
      loadLoyaltyBalance(contactId),
      loadLoyaltyEntries(contactId),
    ]);
    setCfg(c);
    setBalance(b);
    setEntries(e);
  }, [tenantId, contactId]);

  useEffect(() => {
    reload().catch((e) => setError((e as Error).message));
    loadProducts(tenantId).then(setProducts).catch(() => {});
  }, [reload, tenantId]);

  if (balance === null) {
    return <Card className="text-sm text-cafe-soft animate-pulse-soft">carregando fidelidade…</Card>;
  }

  const stars = cfg ? starsFor(balance, cfg.star_thresholds) : 0;
  const enabled = cfg?.enabled ?? false;

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base text-cafe">Fidelidade</h2>
        {!enabled ? (
          <Link to="/cerebro/fidelidade" className="text-[11px] font-semibold text-terracota hover:text-terracota-dark">
            ativar
          </Link>
        ) : null}
      </div>

      <div className="flex items-baseline gap-2">
        <span className="font-display text-[28px] font-bold tabular-nums text-cafe">{balance}</span>
        <span className="text-[12px] text-cafe-soft">pontos</span>
        {stars > 0 ? (
          <span className="ml-auto text-[15px] tracking-tight text-salvia" title={`${stars} estrelas`}>
            {"★".repeat(stars)}
            <span className="text-creme-edge">{"★".repeat(Math.max(0, (cfg?.star_thresholds.length ?? 0) - stars))}</span>
          </span>
        ) : null}
      </div>

      {!enabled ? (
        <p className="text-[11.5px] text-cafe-muted">
          Programa desativado — os pontos não acumulam até ativar em Cérebro › Fidelidade.
        </p>
      ) : null}

      {error ? <StatusPill kind="error">{error}</StatusPill> : null}

      {entries.length > 0 ? (
        <ul className="flex flex-col divide-y divide-creme-edge text-[12px]">
          {entries.slice(0, 5).map((e) => (
            <li key={e.id} className="flex items-center justify-between py-1.5">
              <span className="text-cafe-soft">
                {e.note || SOURCE_LABEL[e.source] || e.source}
              </span>
              <span className={`font-semibold tabular-nums ${e.points >= 0 ? "text-salvia" : "text-terracota-dark"}`}>
                {e.points >= 0 ? "+" : ""}
                {e.points}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setPanel(panel === "venda" ? null : "venda")}
          className="rounded-lg border border-creme-edge bg-white px-2.5 py-1 text-xs font-semibold text-cafe hover:bg-creme-soft"
        >
          + Venda de produto
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === "ajuste" ? null : "ajuste")}
          className="rounded-lg border border-creme-edge bg-white px-2.5 py-1 text-xs font-semibold text-cafe hover:bg-creme-soft"
        >
          + Ajustar pontos
        </button>
      </div>

      {panel === "venda" ? (
        <SalePanel
          tenantId={tenantId}
          contactId={contactId}
          products={products.filter((p) => p.active)}
          onDone={() => { setPanel(null); void reload(); }}
        />
      ) : null}
      {panel === "ajuste" ? (
        <AdjustPanel
          tenantId={tenantId}
          contactId={contactId}
          onDone={() => { setPanel(null); void reload(); }}
        />
      ) : null}
    </Card>
  );
}

function SalePanel({
  tenantId,
  contactId,
  products,
  onDone,
}: {
  tenantId: string;
  contactId: string;
  products: TenantProduct[];
  onDone: () => void;
}) {
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (products.length === 0) {
    return <p className="text-[12px] text-cafe-muted">Nenhum produto ativo para vender.</p>;
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const prod = products.find((p) => p.id === productId);
      await recordProductSale({
        tenant_id: tenantId,
        contact_id: contactId,
        product_id: productId,
        qty: Math.max(1, qty),
        unit_price_cents: prod?.price_cents ?? null,
      });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-creme-edge bg-creme-soft/60 p-3">
      <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.price_cents != null ? ` — R$ ${(p.price_cents / 100).toFixed(2)}` : ""}
          </option>
        ))}
      </Select>
      <div className="flex items-center gap-2">
        <TextInput
          type="number"
          min={1}
          value={qty}
          onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
          className="w-20"
        />
        <Button onClick={save} disabled={busy} className="py-1.5 text-sm">
          {busy ? "registrando…" : "Registrar venda"}
        </Button>
      </div>
      <p className="text-[11px] text-cafe-muted">
        Baixa o estoque e credita pontos pelo valor, se o programa estiver ativo.
      </p>
      {error ? <StatusPill kind="error">{error}</StatusPill> : null}
    </div>
  );
}

function AdjustPanel({
  tenantId,
  contactId,
  onDone,
}: {
  tenantId: string;
  contactId: string;
  onDone: () => void;
}) {
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const n = Math.round(Number(points));
    if (!n) return setError("Informe um número (pode ser negativo).");
    setBusy(true);
    setError(null);
    try {
      await addManualPoints(tenantId, contactId, n, note.trim());
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-creme-edge bg-creme-soft/60 p-3">
      <div className="flex items-center gap-2">
        <TextInput
          type="number"
          placeholder="± pontos"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          className="w-24"
        />
        <TextInput
          placeholder="motivo (opcional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <Button onClick={save} disabled={busy} className="py-1.5 text-sm">
        {busy ? "salvando…" : "Lançar ajuste"}
      </Button>
      {error ? <StatusPill kind="error">{error}</StatusPill> : null}
    </div>
  );
}

function Stat({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-creme px-4 py-2 text-center">
      <span
        className={`text-xl font-display ${alert ? "text-terracota" : "text-cafe"}`}
      >
        {value}
      </span>
      <span className="text-xs text-cafe-muted">{label}</span>
    </div>
  );
}
