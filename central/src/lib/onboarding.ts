// ============================================================================
// onboarding — dados de apoio do wizard de configuração inicial da Lena.
// Sugestões de serviços por segmento (padrão "auto-gerar o cardápio", evita a
// tela vazia) + helpers de preço/pagamento. Sem schema novo: o wizard só
// escreve nas tabelas que já existem (tenant_brains, tenant_services).
// ============================================================================

import type { SegmentValue } from "./segments";
import { supabase } from "./supabase";

export interface SuggestedService {
  name: string;
  /** null = sob consulta */
  price_cents: number | null;
  duration_min: number | null;
}

/** Cardápio inicial sugerido por segmento. O dono edita/remove no wizard. */
export const SUGGESTED_SERVICES: Record<SegmentValue, SuggestedService[]> = {
  salao: [
    { name: "Corte", price_cents: 6000, duration_min: 45 },
    { name: "Escova", price_cents: 5000, duration_min: 40 },
    { name: "Coloração", price_cents: 15000, duration_min: 120 },
    { name: "Manicure", price_cents: 4500, duration_min: 45 },
  ],
  clinica: [
    { name: "Consulta", price_cents: 25000, duration_min: 40 },
    { name: "Retorno", price_cents: null, duration_min: 30 },
    { name: "Avaliação", price_cents: 18000, duration_min: 30 },
  ],
  petshop: [
    { name: "Banho", price_cents: 6000, duration_min: 60 },
    { name: "Tosa", price_cents: 8000, duration_min: 90 },
    { name: "Banho e tosa", price_cents: 13000, duration_min: 120 },
  ],
  escola: [
    { name: "Visita guiada", price_cents: null, duration_min: 40 },
    { name: "Reunião de matrícula", price_cents: null, duration_min: 30 },
  ],
  outro: [{ name: "Atendimento", price_cents: null, duration_min: 60 }],
};

export const PAYMENT_METHODS = [
  "Dinheiro",
  "Pix",
  "Cartão de crédito",
  "Cartão de débito",
  "Transferência",
] as const;

export const PIX_KEY_TYPES = ["CPF/CNPJ", "E-mail", "Telefone", "Aleatória"] as const;

/** "R$ 60,00" | "60" | "60,5" | "" → centavos (null se vazio/invalido). */
export function parseBRLToCents(raw: string): number | null {
  const cleaned = raw.replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** centavos → "60,00" (string vazia para null, p/ deixar o campo limpo). */
export function centsToBRLInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

// ── "Lena entrevista o dono" — rascunho gerado por IA (edge function) ────────

export interface OnboardingSuggestion {
  hours?: string;
  promo?: string;
  tone?: string;
  services?: { name: string; price_cents?: number | null; duration_min?: number | null }[];
}

/** Chama a edge function onboarding-suggest com a descrição livre do negócio. */
export async function suggestOnboarding(input: {
  segment: string;
  name: string;
  description: string;
}): Promise<OnboardingSuggestion> {
  const { data, error } = await supabase.functions.invoke("onboarding-suggest", {
    body: input,
  });
  if (error) throw error;
  const d = data as { ok?: boolean; suggestion?: OnboardingSuggestion; error?: string };
  if (!d?.ok || !d.suggestion) throw new Error(d?.error ?? "não consegui sugerir agora");
  return d.suggestion;
}
