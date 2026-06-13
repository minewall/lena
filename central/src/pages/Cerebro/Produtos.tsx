import { EmptyState } from "../../components/EmptyState";
import { IconBuilding } from "../../components/icons";
import { useEffect, useState } from "react";
import type { TenantProduct } from "@lena/shared/db";
import {
  deleteProduct as deleteProductRow,
  insertProduct,
  loadProducts,
  updateProduct,
} from "../../lib/produtos";
import { useAuth } from "../../store/auth";
import { Button, Card, Field, StatusPill, TextInput, Textarea } from "../../components/ui";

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
  return cents == null ? "sob consulta" : `R$ ${priceToInput(cents)}`;
}

export function CerebroProdutos() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [items, setItems] = useState<TenantProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    loadProducts(tenantId)
      .then(setItems)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [tenantId]);

  if (!tenantId) return null;

  async function add() {
    if (!tenantId) return;
    try {
      const created = await insertProduct({
        tenant_id: tenantId,
        name: "Novo produto",
        position: items.length,
      });
      setItems([...items, created]);
      setOpenId(created.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-sm text-cafe-soft">
          Produtos que você vende. A Lena oferece e confere o estoque antes de
          fechar. Toque numa linha para editar.
        </p>
        <Button onClick={add}>+ Adicionar produto</Button>
      </div>

      {error ? <StatusPill kind="error">{error}</StatusPill> : null}

      {loading ? (
        <Card className="text-cafe-soft animate-pulse-soft">carregando…</Card>
      ) : items.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={IconBuilding}
            title="Nenhum produto cadastrado"
            description="Cadastre os produtos que você vende (com preço e estoque) para a Lena oferecer e checar disponibilidade na conversa."
            action={{ label: "+ Adicionar produto", onClick: add }}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-col divide-y divide-creme-edge">
            {items.map((p) => (
              <ProductItem
                key={p.id}
                product={p}
                open={openId === p.id}
                onToggle={() => setOpenId((cur) => (cur === p.id ? null : p.id))}
                onUpdated={(u) =>
                  setItems((cur) => cur.map((x) => (x.id === u.id ? u : x)))
                }
                onDeleted={(id) => {
                  setItems((cur) => cur.filter((x) => x.id !== id));
                  setOpenId(null);
                }}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function stockBadge(p: TenantProduct) {
  if (!p.track_stock) return null;
  if ((p.stock ?? 0) <= 0)
    return <span className="text-[12px] font-semibold text-terracota-dark">esgotado</span>;
  return <span className="text-[12px] text-cafe-muted">{p.stock} em estoque</span>;
}

function ProductItem({
  product,
  open,
  onToggle,
  onUpdated,
  onDeleted,
}: {
  product: TenantProduct;
  open: boolean;
  onToggle: () => void;
  onUpdated: (p: TenantProduct) => void;
  onDeleted: (id: string) => void;
}) {
  return (
    <div className={open ? "bg-creme-soft/40" : ""}>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-creme-soft/60"
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${product.active ? "bg-salvia" : "bg-creme-edge"}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-cafe">
            {product.name || "Sem nome"}
          </span>
          <span className="block truncate">{stockBadge(product)}</span>
        </span>
        <span className="shrink-0 text-sm tabular-nums text-cafe-soft">
          {priceLabel(product.price_cents)}
        </span>
        <span className={`shrink-0 text-cafe-muted transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>
          ›
        </span>
      </button>
      {open ? (
        <div className="border-t border-creme-edge px-4 py-4">
          <ProductEditor product={product} onUpdated={onUpdated} onDeleted={onDeleted} />
        </div>
      ) : null}
    </div>
  );
}

function ProductEditor({
  product,
  onUpdated,
  onDeleted,
}: {
  product: TenantProduct;
  onUpdated: (p: TenantProduct) => void;
  onDeleted: (id: string) => void;
}) {
  const [local, setLocal] = useState(product);
  const [priceStr, setPriceStr] = useState(priceToInput(product.price_cents));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof TenantProduct>(key: K, value: TenantProduct[K]) {
    setLocal((prev) => ({ ...prev, [key]: value }));
    setState("idle");
  }

  async function save() {
    setState("saving");
    setError(null);
    try {
      const patch = {
        name: local.name.trim(),
        description: local.description?.trim() || null,
        price_cents: priceFromInput(priceStr),
        track_stock: local.track_stock,
        stock: local.track_stock ? Math.max(0, local.stock ?? 0) : null,
        active: local.active,
        position: local.position,
      };
      await updateProduct(product.id, patch);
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
      await deleteProductRow(product.id);
      onDeleted(product.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label="Nome">
        <TextInput value={local.name} onChange={(e) => set("name", e.target.value)} />
      </Field>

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
            placeholder="ex.: 79,90"
            value={priceStr}
            onChange={(e) => {
              setPriceStr(e.target.value);
              setState("idle");
            }}
          />
        </Field>
        {local.track_stock ? (
          <Field label="Estoque (unidades)">
            <TextInput
              type="number"
              min={0}
              value={local.stock ?? 0}
              onChange={(e) => set("stock", Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        ) : null}
      </div>

      <label className="flex items-center gap-2 text-sm text-cafe">
        <input
          type="checkbox"
          checked={local.track_stock}
          onChange={(e) => set("track_stock", e.target.checked)}
        />
        Controlar estoque (a Lena avisa quando esgota)
      </label>

      <label className="flex items-center gap-2 text-sm text-cafe">
        <input
          type="checkbox"
          checked={local.active}
          onChange={(e) => set("active", e.target.checked)}
        />
        Ativo (a Lena oferece)
      </label>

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
