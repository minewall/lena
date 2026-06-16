/* Catálogo de relatórios — fonte única do hub e das rotas /relatorios/:slug. */

export interface ReportDef {
  slug: string;
  title: string;
  icon: string;
  blurb: string;
  status: "ativo" | "em_breve";
}

export const REPORTS: ReportDef[] = [
  {
    slug: "operacional",
    title: "Operacional",
    icon: "📊",
    blurb: "Esforço até o desfecho e volume de conversas por horário.",
    status: "ativo",
  },
  {
    slug: "comportamento",
    title: "Comportamento",
    icon: "💬",
    blurb: "Sentimento dos clientes e o que eles mais procuram.",
    status: "ativo",
  },
  {
    slug: "lena",
    title: "Análise da Lena",
    icon: "🤖",
    blurb: "Quanto a Lena automatiza, tempo de resposta e custo de IA.",
    status: "ativo",
  },
  {
    slug: "qualidade",
    title: "Qualidade dos dados",
    icon: "✅",
    blurb: "O que falta preencher pra Lena atender e vender melhor.",
    status: "ativo",
  },
  {
    slug: "performance",
    title: "Performance",
    icon: "🏆",
    blurb: "Resultado por profissional e por serviço.",
    status: "em_breve",
  },
];

export function reportBySlug(slug: string | undefined): ReportDef | undefined {
  return REPORTS.find((r) => r.slug === slug);
}
