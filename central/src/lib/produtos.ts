import type { TenantProduct, TenantProductInsert } from "@lena/shared/db";
import { supabase } from "./supabase";

export async function loadProducts(tenantId: string) {
  const { data, error } = await supabase
    .from("tenant_products")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []) as TenantProduct[];
}

export async function insertProduct(input: TenantProductInsert) {
  const { data, error } = await supabase
    .from("tenant_products")
    .insert(input)
    .select()
    .single();
  if (error) throw error;
  return data as TenantProduct;
}

export async function updateProduct(id: string, patch: Partial<TenantProduct>) {
  const { error } = await supabase.from("tenant_products").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteProduct(id: string) {
  const { error } = await supabase.from("tenant_products").delete().eq("id", id);
  if (error) throw error;
}
