// ============================================================================
// addons — catálogo do marketplace de integrações (estático) + estado por
// tenant (tenant_addons). v1 = diretório curado: cada add-on "em breve" pode
// receber INTERESSE do dono. Quando uma integração virar ativável, é só mudar
// availability p/ "disponivel" e plugar o fluxo de conexão.
// ============================================================================

import { supabase } from "./supabase";

// tenant_addons é tabela nova → ainda fora dos tipos gerados; cast local
// (mesmo padrão de lib/fidelidade.ts).
const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (t: string) => any;
};

export type AddonCategory = "Agenda" | "Pagamentos" | "Reputação" | "Produtividade";
export type AddonAvailability = "disponivel" | "em_breve";

export interface AddonDef {
  key: string;
  name: string;
  category: AddonCategory;
  description: string;
  availability: AddonAvailability;
}

/** Ordem segue a prioridade por atrito de integração (menor → maior). */
export const ADDON_CATALOG: AddonDef[] = [
  {
    key: "google_calendar",
    name: "Google Agenda",
    category: "Agenda",
    availability: "em_breve",
    description:
      "Sincroniza os agendamentos da Lena com o Google Agenda do negócio, nos dois sentidos.",
  },
  {
    key: "outlook_calendar",
    name: "Microsoft Outlook",
    category: "Agenda",
    availability: "em_breve",
    description: "A mesma sincronização de agenda para quem usa Outlook / Microsoft 365.",
  },
  {
    key: "mercadopago_pix",
    name: "Pix / Mercado Pago",
    category: "Pagamentos",
    availability: "em_breve",
    description: "A Lena gera cobranças Pix e links de pagamento direto na conversa.",
  },
  {
    key: "google_reviews",
    name: "Google Avaliações",
    category: "Reputação",
    availability: "em_breve",
    description: "Convida o cliente a avaliar no Google no momento certo, depois do atendimento.",
  },
  {
    key: "google_sheets",
    name: "Google Planilhas",
    category: "Produtividade",
    availability: "em_breve",
    description: "Exporta agendamentos e vendas para uma planilha, automaticamente.",
  },
  {
    key: "webhook",
    name: "Webhook / n8n",
    category: "Produtividade",
    availability: "em_breve",
    description:
      "Dispara um webhook a cada novo agendamento ou venda, para Zapier, n8n ou o seu sistema.",
  },
];

export type AddonStatus = "interesse" | "enabled" | "disabled";

export async function loadTenantAddons(
  tenantId: string,
): Promise<Record<string, AddonStatus>> {
  const { data, error } = await db
    .from("tenant_addons")
    .select("addon_key, status")
    .eq("tenant_id", tenantId);
  if (error) throw error;
  const out: Record<string, AddonStatus> = {};
  for (const r of (data ?? []) as { addon_key: string; status: AddonStatus }[]) {
    out[r.addon_key] = r.status;
  }
  return out;
}

export async function registerAddonInterest(tenantId: string, addonKey: string) {
  const { error } = await db
    .from("tenant_addons")
    .upsert(
      { tenant_id: tenantId, addon_key: addonKey, status: "interesse" },
      { onConflict: "tenant_id,addon_key" },
    );
  if (error) throw error;
}

export async function removeAddon(tenantId: string, addonKey: string) {
  const { error } = await db
    .from("tenant_addons")
    .delete()
    .eq("tenant_id", tenantId)
    .eq("addon_key", addonKey);
  if (error) throw error;
}
