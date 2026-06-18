import { supabase } from "./supabase";

/* Metas do negócio. Tabela/RPC novas, fora dos tipos gerados → casts locais. */

export type GoalScope = "agenda" | "servico";
export type GoalBase = "receita" | "quantidade" | "horas";

export interface TenantGoal {
  id: string;
  tenant_id: string;
  title: string;
  scope: GoalScope;
  service_id: string | null;
  base: GoalBase;
  /** unidade da base: receita = centavos · quantidade = nº · horas = minutos */
  target_value: number;
  period_start: string; // YYYY-MM-DD
  period_end: string;
  active: boolean;
  position: number;
}

export type TenantGoalInsert = Omit<TenantGoal, "id" | "active"> & { active?: boolean };

/** Meta + realizado computado pela RPC. */
export interface GoalProgress {
  id: string;
  title: string;
  scope: GoalScope;
  service_id: string | null;
  service_name: string | null;
  base: GoalBase;
  target_value: number;
  period_start: string;
  period_end: string;
  position: number;
  current_value: number;
}

const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (t: string) => any;
};
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

export async function loadGoalsProgress(tenantId: string): Promise<GoalProgress[]> {
  const { data, error } = await rpc("tenant_goals_progress", { p_tenant_id: tenantId });
  if (error) throw new Error(error.message);
  return (data ?? []) as GoalProgress[];
}

export async function insertGoal(input: TenantGoalInsert): Promise<TenantGoal> {
  const { data, error } = await db.from("tenant_goals").insert(input).select().single();
  if (error) throw error;
  return data as TenantGoal;
}

export async function updateGoal(id: string, patch: Partial<TenantGoal>): Promise<void> {
  const { error } = await db.from("tenant_goals").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteGoal(id: string): Promise<void> {
  const { error } = await db.from("tenant_goals").delete().eq("id", id);
  if (error) throw error;
}

/* ── formatação por base ──────────────────────────────────────────────── */

export function formatGoalValue(base: GoalBase, value: number): string {
  if (base === "receita") {
    return (value / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    });
  }
  if (base === "horas") {
    const h = value / 60;
    return `${h.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
  }
  return String(value);
}

/** Converte o que o usuário digita (reais / nº / horas) na unidade da base. */
export function toBaseUnit(base: GoalBase, input: number): number {
  if (base === "receita") return Math.round(input * 100);
  if (base === "horas") return Math.round(input * 60);
  return Math.round(input);
}

/** Converte da unidade da base pro que o usuário edita. */
export function fromBaseUnit(base: GoalBase, value: number): number {
  if (base === "receita") return value / 100;
  if (base === "horas") return value / 60;
  return value;
}

export const BASE_LABEL: Record<GoalBase, string> = {
  receita: "Receita",
  quantidade: "Atendimentos",
  horas: "Horas",
};

export const BASE_INPUT_LABEL: Record<GoalBase, string> = {
  receita: "Alvo (R$)",
  quantidade: "Alvo (nº de atendimentos)",
  horas: "Alvo (horas)",
};
