import { EmptyState } from "../../components/EmptyState";
import { IconCalendar } from "../../components/icons";
import { useEffect, useMemo, useState } from "react";
import type { TenantService, TenantServiceCategory } from "@lena/shared/db";
import {
  deleteService as deleteServiceRow,
  insertService,
  loadServices,
  updateService,
} from "../../lib/brain";
import {
  deleteCategory,
  deleteServiceLink,
  insertCategory,
  insertServiceLink,
  loadCategories,
  loadServiceLinks,
  updateCategory,
  updateServiceLink,
  type ServiceLinkKind,
  type ServiceLinkPriceMode,
  type TenantServiceLink,
} from "../../lib/catalogo";
import { useAuth } from "../../store/auth";
import {
  Button,
  Card,
  Field,
  Select,
  StatusPill,
  TextInput,
  Textarea,
} from "../../components/ui";

function priceFromInput(s: string): number | null {
  const trimmed = s.trim().replace(/\./g, "").replace(",", ".");
  if (!trimmed) return null;
  const reais = Number(trimmed);
  if (Number.isNaN(reais) || reais < 0) return null;
  return Math.round(reais * 100);
}

function priceToInput(cents: number | null): string {
  if (cents == null) return "";
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function priceLabel(cents: number | null): string {
  if (cents == null) return "sob consulta";
  return `R$ ${priceToInput(cents)}`;
}

/** Opções de categoria com rótulo hierárquico "Categoria › Subcategoria". */
function categoryOptions(cats: TenantServiceCategory[]) {
  const level1 = cats
    .filter((c) => !c.parent_id)
    .sort((a, b) => a.position - b.position);
  const out: { id: string; label: string }[] = [];
  for (const c1 of level1) {
    out.push({ id: c1.id, label: c1.name });
    cats
      .filter((c) => c.parent_id === c1.id)
      .sort((a, b) => a.position - b.position)
      .forEach((s) => out.push({ id: s.id, label: `${c1.name} › ${s.name}` }));
  }
  return out;
}

export function CerebroServicos() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [items, setItems] = useState<TenantService[]>([]);
  const [cats, setCats] = useState<TenantServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    Promise.all([loadServices(tenantId), loadCategories(tenantId)])
      .then(([svc, cat]) => {
        setItems(svc);
        setCats(cat);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [tenantId]);

  if (!tenantId) return null;

  const opts = categoryOptions(cats);
  const labelFor = (id: string | null) =>
    id ? (opts.find((o) => o.id === id)?.label ?? "Sem categoria") : "Sem categoria";

  async function addService() {
    if (!tenantId) return;
    try {
      const created = await insertService({
        tenant_id: tenantId,
        name: "Novo serviço",
        position: items.length,
      });
      setItems([...items, created]);
      setOpenId(created.id); // já abre o editor do novo
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // ordena por categoria (na ordem das opções) e depois por posição.
  const ordered = useMemo(() => {
    const rank = new Map(opts.map((o, i) => [o.id, i]));
    return [...items].sort((a, b) => {
      const ra = a.category_id ? (rank.get(a.category_id) ?? 9998) : 9999;
      const rb = b.category_id ? (rank.get(b.category_id) ?? 9998) : 9999;
      if (ra !== rb) return ra - rb;
      return a.position - b.position;
    });
  }, [items, opts]);

  return (
    <div className="flex flex-col gap-5">
      <CategoriasCard
        tenantId={tenantId}
        cats={cats}
        onChange={setCats}
        onError={setError}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-sm text-cafe-soft">
          Cada serviço entra na agenda e nas respostas da Lena. Toque numa linha
          para editar.
        </p>
        <Button onClick={addService}>+ Adicionar serviço</Button>
      </div>

      {error ? <StatusPill kind="error">{error}</StatusPill> : null}

      {loading ? (
        <Card className="text-cafe-soft animate-pulse-soft">carregando…</Card>
      ) : items.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={IconCalendar}
            title="Nenhum serviço cadastrado"
            description="Cada serviço (com preço, duração, preparo e sessões) entra na agenda e nas respostas da Lena. Adicione o primeiro para ela começar a oferecer e marcar."
            action={{ label: "+ Adicionar serviço", onClick: addService }}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-col divide-y divide-creme-edge">
            {ordered.map((service, i) => {
              const prevCat = i > 0 ? ordered[i - 1].category_id : "__none__";
              const showHeader = service.category_id !== prevCat;
              return (
                <div key={service.id}>
                  {showHeader ? (
                    <div className="bg-creme-soft px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-cafe-muted">
                      {labelFor(service.category_id)}
                    </div>
                  ) : null}
                  <ServiceListItem
                    service={service}
                    open={openId === service.id}
                    onToggle={() =>
                      setOpenId((cur) => (cur === service.id ? null : service.id))
                    }
                    options={opts}
                    tenantId={tenantId}
                    allServices={items}
                    onUpdated={(u) =>
                      setItems((cur) => cur.map((s) => (s.id === u.id ? u : s)))
                    }
                    onDeleted={(id) => {
                      setItems((cur) => cur.filter((s) => s.id !== id));
                      setOpenId(null);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}

/* ── Linha de serviço (compacta, clicável) + editor inline ─────────────── */

function ServiceListItem({
  service,
  open,
  onToggle,
  options,
  tenantId,
  allServices,
  onUpdated,
  onDeleted,
}: {
  service: TenantService;
  open: boolean;
  onToggle: () => void;
  options: { id: string; label: string }[];
  tenantId: string;
  allServices: TenantService[];
  onUpdated: (s: TenantService) => void;
  onDeleted: (id: string) => void;
}) {
  const meta = [
    service.duration_min ? `${service.duration_min} min` : null,
    (service.default_sessions ?? 1) > 1 ? `${service.default_sessions} sessões` : null,
    service.is_upsell ? "upsell" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={open ? "bg-creme-soft/40" : ""}>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-creme-soft/60"
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${service.active ? "bg-salvia" : "bg-creme-edge"}`}
          title={service.active ? "ativo" : "inativo"}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-cafe">
            {service.name || "Sem nome"}
          </span>
          {meta ? (
            <span className="block truncate text-[12px] text-cafe-muted">{meta}</span>
          ) : null}
        </span>
        <span className="shrink-0 text-sm tabular-nums text-cafe-soft">
          {priceLabel(service.price_cents)}
        </span>
        <span
          className={`shrink-0 text-cafe-muted transition-transform ${open ? "rotate-90" : ""}`}
          aria-hidden
        >
          ›
        </span>
      </button>
      {open ? (
        <div className="border-t border-creme-edge px-4 py-4">
          <ServiceEditor
            service={service}
            options={options}
            tenantId={tenantId}
            allServices={allServices}
            onUpdated={onUpdated}
            onDeleted={onDeleted}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ── Categorias: árvore de 2 níveis, edição inline ─────────────────────── */

function CategoriasCard({
  tenantId,
  cats,
  onChange,
  onError,
}: {
  tenantId: string;
  cats: TenantServiceCategory[];
  onChange: (cats: TenantServiceCategory[]) => void;
  onError: (msg: string) => void;
}) {
  const level1 = cats
    .filter((c) => !c.parent_id)
    .sort((a, b) => a.position - b.position);

  async function add(parentId: string | null) {
    try {
      const siblings = cats.filter((c) => (c.parent_id ?? null) === parentId);
      const created = await insertCategory({
        tenant_id: tenantId,
        parent_id: parentId,
        name: parentId ? "Nova subcategoria" : "Nova categoria",
        position: siblings.length,
      });
      onChange([...cats, created]);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  async function rename(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateCategory(id, { name: trimmed });
      onChange(cats.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
    } catch (e) {
      onError((e as Error).message);
    }
  }

  async function remove(cat: TenantServiceCategory) {
    const hasSubs = cats.some((c) => c.parent_id === cat.id);
    const msg = hasSubs
      ? `Remover "${cat.name}" e suas subcategorias? Os serviços ficam sem categoria.`
      : `Remover "${cat.name}"? Os serviços nessa categoria ficam sem categoria.`;
    if (!confirm(msg)) return;
    try {
      await deleteCategory(cat.id);
      onChange(cats.filter((c) => c.id !== cat.id && c.parent_id !== cat.id));
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-lg text-cafe">Categorias</h2>
          <p className="text-xs text-cafe-muted">
            Dois níveis. Ex.: <em>Tratamento capilar › Tingimento</em>.
            Subcategoria é opcional.
          </p>
        </div>
        <Button variant="ghost" onClick={() => add(null)}>
          + Categoria
        </Button>
      </div>

      {level1.length === 0 ? (
        <p className="text-sm text-cafe-soft">
          Nenhuma categoria ainda. Crie a primeira para agrupar seus serviços.
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-creme-edge">
          {level1.map((c1) => {
            const subs = cats
              .filter((c) => c.parent_id === c1.id)
              .sort((a, b) => a.position - b.position);
            return (
              <div key={c1.id} className="flex flex-col gap-1.5 py-2.5">
                <CategoryLine
                  cat={c1}
                  onRename={rename}
                  onRemove={remove}
                  strong
                />
                {subs.map((s) => (
                  <div key={s.id} className="pl-5">
                    <CategoryLine cat={s} onRename={rename} onRemove={remove} />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => add(c1.id)}
                  className="ml-5 self-start text-xs font-semibold text-terracota hover:text-terracota-dark"
                >
                  + Subcategoria
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function CategoryLine({
  cat,
  onRename,
  onRemove,
  strong,
}: {
  cat: TenantServiceCategory;
  onRename: (id: string, name: string) => void;
  onRemove: (cat: TenantServiceCategory) => void;
  strong?: boolean;
}) {
  const [name, setName] = useState(cat.name);
  return (
    <div className="flex items-center gap-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name !== cat.name && onRename(cat.id, name)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={`flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-cafe transition hover:border-creme-edge focus:border-terracota focus:bg-white focus:outline-none ${
          strong ? "font-semibold" : ""
        }`}
      />
      <button
        type="button"
        onClick={() => onRemove(cat)}
        title="Remover"
        className="shrink-0 rounded-md px-2 py-1 text-xs text-cafe-muted transition hover:bg-terracota-soft hover:text-terracota-dark"
      >
        remover
      </button>
    </div>
  );
}

/* ── Editor de serviço (formulário rico) ───────────────────────────────── */

function ServiceEditor({
  service,
  options,
  tenantId,
  allServices,
  onUpdated,
  onDeleted,
}: {
  service: TenantService;
  options: { id: string; label: string }[];
  tenantId: string;
  allServices: TenantService[];
  onUpdated: (s: TenantService) => void;
  onDeleted: (id: string) => void;
}) {
  const [local, setLocal] = useState(service);
  const [priceStr, setPriceStr] = useState(priceToInput(service.price_cents));
  const [showCare, setShowCare] = useState(
    Boolean(service.prep_instructions || service.aftercare_instructions),
  );
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof TenantService>(key: K, value: TenantService[K]) {
    setLocal((prev) => ({ ...prev, [key]: value }));
    setState("idle");
  }

  const isSeries = (local.default_sessions ?? 1) > 1;

  async function save() {
    setState("saving");
    setError(null);
    try {
      const patch = {
        name: local.name.trim(),
        description: local.description,
        category_id: local.category_id,
        price_cents: priceFromInput(priceStr),
        duration_min: local.duration_min,
        max_parallel: Math.max(1, local.max_parallel ?? 1),
        default_sessions: Math.max(1, local.default_sessions ?? 1),
        session_interval_days: isSeries ? local.session_interval_days : null,
        prep_instructions: local.prep_instructions?.trim() || null,
        aftercare_instructions: local.aftercare_instructions?.trim() || null,
        is_upsell: local.is_upsell,
        active: local.active,
        position: local.position,
      };
      await updateService(service.id, patch);
      const updated = { ...local, ...patch };
      onUpdated(updated);
      setLocal(updated);
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("error");
    }
  }

  async function remove() {
    if (!confirm(`Remover "${local.name}"?`)) return;
    try {
      await deleteServiceRow(service.id);
      onDeleted(service.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
        <Field label="Nome">
          <TextInput value={local.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Categoria">
          <Select
            value={local.category_id ?? ""}
            onChange={(e) => set("category_id", e.target.value || null)}
          >
            <option value="">Sem categoria</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="Descrição (opcional)">
        <Textarea
          value={local.description ?? ""}
          onChange={(e) => set("description", e.target.value || null)}
          rows={2}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Preço (R$)">
          <TextInput
            placeholder="ex.: 180,00"
            value={priceStr}
            onChange={(e) => {
              setPriceStr(e.target.value);
              setState("idle");
            }}
          />
        </Field>
        <Field label="Duração (min)">
          <TextInput
            type="number"
            min={0}
            value={local.duration_min ?? ""}
            onChange={(e) =>
              set("duration_min", e.target.value === "" ? null : Number(e.target.value))
            }
          />
        </Field>
        <Field label="Máx. simultâneos" hint="quantos ao mesmo tempo">
          <TextInput
            type="number"
            min={1}
            value={local.max_parallel ?? 1}
            onChange={(e) => set("max_parallel", Math.max(1, Number(e.target.value) || 1))}
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Sessões previstas" hint="1 = atendimento único">
          <TextInput
            type="number"
            min={1}
            value={local.default_sessions ?? 1}
            onChange={(e) =>
              set("default_sessions", Math.max(1, Number(e.target.value) || 1))
            }
          />
        </Field>
        {isSeries ? (
          <Field label="Intervalo entre sessões (dias)">
            <TextInput
              type="number"
              min={1}
              placeholder="ex.: 15"
              value={local.session_interval_days ?? ""}
              onChange={(e) =>
                set(
                  "session_interval_days",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
          </Field>
        ) : null}
      </div>

      {isSeries ? (
        <p className="-mt-1 text-xs text-cafe-muted">
          A Lena vai propor a série completa ({local.default_sessions} sessões) já
          no agendamento e considerar isso nas remarcações.
        </p>
      ) : null}

      {showCare ? (
        <div className="grid gap-3 sm:grid-cols-2 rounded-[12px] border border-creme-edge bg-creme-soft/60 p-3">
          <Field
            label="Preparo / pré-requisito"
            hint="antes do atendimento. ex.: não secar o cabelo, sem álcool 24h"
          >
            <Textarea
              value={local.prep_instructions ?? ""}
              onChange={(e) => set("prep_instructions", e.target.value || null)}
              rows={2}
            />
          </Field>
          <Field label="Cuidados depois" hint="pós-atendimento. ex.: não lavar por 48h">
            <Textarea
              value={local.aftercare_instructions ?? ""}
              onChange={(e) => set("aftercare_instructions", e.target.value || null)}
              rows={2}
            />
          </Field>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowCare(true)}
          className="self-start text-xs font-semibold text-terracota hover:text-terracota-dark"
        >
          + Preparo e cuidados
        </button>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-cafe">
          <input
            type="checkbox"
            checked={local.is_upsell}
            onChange={(e) => set("is_upsell", e.target.checked)}
          />
          Oferecer como upsell
        </label>
        <label className="flex items-center gap-2 text-sm text-cafe">
          <input
            type="checkbox"
            checked={local.active}
            onChange={(e) => set("active", e.target.checked)}
          />
          Ativo (a Lena oferece)
        </label>
      </div>

      <ServiceLinksSection
        tenantId={tenantId}
        service={service}
        allServices={allServices}
      />

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "salvando…" : "Salvar"}
        </Button>
        <Button variant="danger" onClick={remove}>
          Remover
        </Button>
        {state === "saved" ? <StatusPill kind="saved">salvo</StatusPill> : null}
        {error ? <StatusPill kind="error">{error}</StatusPill> : null}
      </div>
    </div>
  );
}

/* ── Serviços vinculados (requisito/incluído/complemento + preço) ───────── */

const KIND_OPTIONS: { v: ServiceLinkKind; label: string }[] = [
  { v: "requisito", label: "Requisito (obrigatório)" },
  { v: "incluido", label: "Já incluído" },
  { v: "complemento", label: "Complemento (sugestão)" },
];

const PRICE_MODE_OPTIONS: { v: ServiceLinkPriceMode; label: string }[] = [
  { v: "mantem", label: "Cada um seu preço" },
  { v: "desconto", label: "Desconto % no vinculado" },
  { v: "preco_fixo", label: "Preço fixo dos dois" },
];

function ServiceLinksSection({
  tenantId,
  service,
  allServices,
}: {
  tenantId: string;
  service: TenantService;
  allServices: TenantService[];
}) {
  const [links, setLinks] = useState<TenantServiceLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadServiceLinks(service.id)
      .then(setLinks)
      .catch((e) => setError((e as Error).message));
  }, [service.id]);

  const others = allServices.filter((s) => s.id !== service.id);
  const nameOf = (id: string) =>
    allServices.find((s) => s.id === id)?.name ?? "serviço";

  async function add() {
    const target = others.find((o) => !(links ?? []).some((l) => l.linked_service_id === o.id));
    if (!target) return;
    try {
      const created = await insertServiceLink({
        tenant_id: tenantId,
        service_id: service.id,
        linked_service_id: target.id,
        kind: "complemento",
        price_mode: "mantem",
        price_value: null,
        position: (links ?? []).length,
      });
      setLinks((cur) => [...(cur ?? []), created]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function patch(id: string, p: Partial<TenantServiceLink>) {
    setLinks((cur) => (cur ?? []).map((l) => (l.id === id ? { ...l, ...p } : l)));
    try {
      await updateServiceLink(id, p);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(id: string) {
    setLinks((cur) => (cur ?? []).filter((l) => l.id !== id));
    try {
      await deleteServiceLink(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (links === null) {
    return <p className="text-xs text-cafe-muted">carregando vínculos…</p>;
  }

  return (
    <div className="rounded-[12px] border border-creme-edge bg-creme-soft/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h4 className="text-[13px] font-bold text-cafe">Serviços vinculados</h4>
          <p className="text-[11px] text-cafe-muted">
            A Lena oferece o vínculo no momento certo (ex.: "para o {service.name || "serviço"}, a
            limpeza é obrigatória; fecho os dois por R$ X").
          </p>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={others.length <= (links?.length ?? 0)}
          className="shrink-0 rounded-lg border border-creme-edge bg-white px-2.5 py-1 text-xs font-semibold text-terracota hover:bg-creme-soft disabled:opacity-50"
        >
          + Vincular
        </button>
      </div>

      {error ? <p className="mb-2 text-xs text-terracota-dark">{error}</p> : null}

      {links.length === 0 ? (
        <p className="text-[12px] text-cafe-soft">
          Nenhum vínculo. Use para requisitos (limpeza antes do clareamento),
          itens já inclusos ou complementos que combinam.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {links.map((l) => (
            <li
              key={l.id}
              className="grid items-center gap-2 sm:grid-cols-[1.4fr_1.2fr_1.1fr_auto]"
            >
              <Select
                value={l.linked_service_id}
                onChange={(e) => patch(l.id, { linked_service_id: e.target.value })}
              >
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name || "Sem nome"}
                  </option>
                ))}
                {/* o vinculado atual pode ter sumido da lista ativa */}
                {!others.some((o) => o.id === l.linked_service_id) ? (
                  <option value={l.linked_service_id}>{nameOf(l.linked_service_id)}</option>
                ) : null}
              </Select>

              <Select
                value={l.kind}
                onChange={(e) => patch(l.id, { kind: e.target.value as ServiceLinkKind })}
              >
                {KIND_OPTIONS.map((k) => (
                  <option key={k.v} value={k.v}>
                    {k.label}
                  </option>
                ))}
              </Select>

              <Select
                value={l.price_mode}
                onChange={(e) =>
                  patch(l.id, {
                    price_mode: e.target.value as ServiceLinkPriceMode,
                    price_value: null,
                  })
                }
              >
                {PRICE_MODE_OPTIONS.map((m) => (
                  <option key={m.v} value={m.v}>
                    {m.label}
                  </option>
                ))}
              </Select>

              <div className="flex items-center gap-2">
                {l.price_mode !== "mantem" ? (
                  <TextInput
                    type="number"
                    min={0}
                    step={l.price_mode === "desconto" ? 1 : 0.01}
                    placeholder={l.price_mode === "desconto" ? "%" : "R$"}
                    value={
                      l.price_value == null
                        ? ""
                        : l.price_mode === "preco_fixo"
                          ? l.price_value / 100
                          : l.price_value
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") return patch(l.id, { price_value: null });
                      const n = Number(raw);
                      if (Number.isNaN(n)) return;
                      patch(l.id, {
                        price_value:
                          l.price_mode === "preco_fixo" ? Math.round(n * 100) : Math.round(n),
                      });
                    }}
                    className="w-20"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => remove(l.id)}
                  title="Remover vínculo"
                  className="shrink-0 text-cafe-muted hover:text-terracota-dark"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
