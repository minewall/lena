// ==========================================================================
// GERADO POR scripts/sync-edge-shared.mjs — NÃO EDITAR À MÃO.
// Fonte: packages/shared/src/<subpkg>/<file>.ts
// ==========================================================================
// ============================================================================
// Copiloto da equipe — matriz de permissões (Fase B).
//
// Define o que cada NÍVEL de acesso pode consultar e o catálogo de TOOLS que o
// modo interno (Fase C, no msg-processor) expõe ao modelo. As implementações das
// tools vivem no lado Deno; aqui só a especificação + o gate por papel.
//
// Princípios (decisões do Roberto):
// - profissional vê só a PRÓPRIA agenda e os PRÓPRIOS números.
// - gestor e dono veem tudo, incluindo financeiro (faturamento, ticket, no-show).
// - nada destrutivo por aqui (só consulta); dados sensíveis de cliente nunca.
// ============================================================================

export type AccessLevel = "profissional" | "gestor" | "dono";

export type Capability =
  | "minha_agenda" // própria agenda: dia, próximo cliente, horários livres
  | "meus_numeros" // próprios indicadores (atendimentos realizados, etc.)
  | "agenda_todos" // agenda de todos os profissionais
  | "faturamento" // faturamento (dia/semana), ticket médio
  | "faltas" // faltas / no-show
  | "ocupacao" // ocupação por profissional
  | "recados" // recados da Lena
  | "estoque"; // estoque baixo

const COMMON: Capability[] = ["minha_agenda", "meus_numeros"];
const FULL: Capability[] = [
  ...COMMON,
  "agenda_todos",
  "faturamento",
  "faltas",
  "ocupacao",
  "recados",
  "estoque",
];

/** Capacidades por nível de acesso. */
export const MATRIX: Record<AccessLevel, Capability[]> = {
  profissional: COMMON,
  gestor: FULL,
  dono: FULL,
};

export function can(level: AccessLevel, cap: Capability): boolean {
  return MATRIX[level]?.includes(cap) ?? false;
}

/** Especificação de uma tool (formato Anthropic tool-use). */
export interface CopilotTool {
  name: string;
  /** capacidade exigida para a tool ser exposta ao modelo */
  capability: Capability;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

const PERIODO = {
  type: "string",
  enum: ["hoje", "semana"],
  description: "janela de tempo",
};
const DIA = {
  type: "string",
  enum: ["hoje", "amanha"],
  description: "dia da agenda",
};

/** Catálogo completo de tools do copiloto. Cada tool exige uma capacidade. */
export const TOOLS: CopilotTool[] = [
  {
    name: "consultar_agenda",
    capability: "minha_agenda",
    description:
      "Lista os agendamentos de um dia. Profissional vê só os seus; gestor/dono podem ver de todos (de_quem='todos').",
    input_schema: {
      type: "object",
      properties: {
        dia: DIA,
        de_quem: {
          type: "string",
          description: "'eu' (padrão) ou 'todos' (só gestor/dono)",
        },
      },
      required: ["dia"],
    },
  },
  {
    name: "proximo_cliente",
    capability: "minha_agenda",
    description: "Quem é o próximo cliente do profissional hoje e a que horas.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "horarios_livres",
    capability: "minha_agenda",
    description: "Horários ainda livres do profissional num dia.",
    input_schema: { type: "object", properties: { dia: DIA }, required: ["dia"] },
  },
  {
    name: "meus_indicadores",
    capability: "meus_numeros",
    description:
      "Indicadores do próprio profissional no período (atendimentos realizados, agendados).",
    input_schema: { type: "object", properties: { periodo: PERIODO } },
  },
  {
    name: "faturamento",
    capability: "faturamento",
    description:
      "Faturamento e ticket médio do negócio no período (receita dos atendimentos).",
    input_schema: { type: "object", properties: { periodo: PERIODO } },
  },
  {
    name: "faltas",
    capability: "faltas",
    description: "Faltas e cancelamentos (no-show) no período.",
    input_schema: { type: "object", properties: { periodo: PERIODO } },
  },
  {
    name: "ocupacao",
    capability: "ocupacao",
    description: "Ocupação por profissional no período (quão cheia está a agenda).",
    input_schema: { type: "object", properties: { periodo: PERIODO } },
  },
  {
    name: "recados",
    capability: "recados",
    description: "Os recados/insights do dia que a Lena prepara para a gestão.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "estoque_baixo",
    capability: "estoque",
    description: "Produtos com estoque baixo ou zerado.",
    input_schema: { type: "object", properties: {} },
  },
];

/** Tools que um nível pode usar. */
export function toolsForLevel(level: AccessLevel): CopilotTool[] {
  return TOOLS.filter((t) => can(level, t.capability));
}

/** Rótulo legível do nível (para UI e mensagens). */
export const LEVEL_LABEL: Record<AccessLevel, string> = {
  profissional: "Profissional",
  gestor: "Gestor",
  dono: "Dono",
};
