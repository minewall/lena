import { supabase } from "./supabase";

/* Fidelidade: config do programa + saldo/ledger do contato + vendas de produto.
   Tabelas/RPC novas → casts locais. */

const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (t: string) => any;
};
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

export interface LoyaltyConfig {
  tenant_id: string;
  enabled: boolean;
  points_per_brl: number;
  star_thresholds: number[];
  benefit_note: string | null;
}

export interface LoyaltyEntry {
  id: string;
  points: number;
  source: "servico" | "produto" | "manual" | "ajuste";
  note: string | null;
  created_at: string;
}

export async function loadLoyaltyConfig(tenantId: string): Promise<LoyaltyConfig | null> {
  const { data, error } = await db
    .from("tenant_loyalty_config")
    .select("*")
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as LoyaltyConfig | null;
}

export async function upsertLoyaltyConfig(cfg: LoyaltyConfig): Promise<void> {
  const { error } = await db
    .from("tenant_loyalty_config")
    .upsert(cfg, { onConflict: "tenant_id" });
  if (error) throw error;
}

export async function loadLoyaltyBalance(contactId: string): Promise<number> {
  const { data, error } = await rpc("contact_loyalty_balance", { p_contact_id: contactId });
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

export async function loadLoyaltyEntries(contactId: string): Promise<LoyaltyEntry[]> {
  const { data, error } = await db
    .from("contact_loyalty_entries")
    .select("id, points, source, note, created_at")
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  return (data ?? []) as LoyaltyEntry[];
}

export async function addManualPoints(
  tenantId: string,
  contactId: string,
  points: number,
  note: string,
): Promise<void> {
  const { error } = await db.from("contact_loyalty_entries").insert({
    tenant_id: tenantId,
    contact_id: contactId,
    points,
    source: "manual",
    note: note || null,
  });
  if (error) throw error;
}

export async function recordProductSale(input: {
  tenant_id: string;
  contact_id: string;
  product_id: string;
  qty: number;
  unit_price_cents: number | null;
}): Promise<void> {
  const total = input.unit_price_cents != null ? input.unit_price_cents * input.qty : null;
  const { error } = await db.from("product_sales").insert({
    tenant_id: input.tenant_id,
    contact_id: input.contact_id,
    product_id: input.product_id,
    qty: input.qty,
    unit_price_cents: input.unit_price_cents,
    total_cents: total,
  });
  if (error) throw error;
}

/** Estrelas a partir do saldo e das faixas (crescentes). */
export function starsFor(points: number, thresholds: number[]): number {
  return (thresholds ?? []).filter((t) => points >= t).length;
}
