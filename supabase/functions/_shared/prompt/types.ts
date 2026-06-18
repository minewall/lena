// ==========================================================================
// GERADO POR scripts/sync-edge-shared.mjs — NÃO EDITAR À MÃO.
// Fonte: packages/shared/src/<subpkg>/<file>.ts
// ==========================================================================
export type Tone = "Acolhedor" | "Profissional" | "Descontraído";

export interface BrainService {
  /** nome */
  n?: string;
  /** preço formatado (R$ ...) */
  p?: string;
  /** rótulo de categoria hierárquico ("Categoria › Subcategoria") */
  cat?: string;
  /** duração em minutos */
  dur?: number;
  /** preparo / pré-requisito antes do atendimento */
  prep?: string;
  /** nº de sessões previstas (>1 = série) */
  sessions?: number;
  /** intervalo recomendado entre sessões, em dias */
  interval?: number;
}

export interface BrainProduct {
  name?: string;
  /** preço formatado (R$ ...) */
  price?: string;
  /** controla estoque? */
  tracked?: boolean;
  /** unidades em estoque (quando tracked) */
  stock?: number | null;
}

export interface BrainCombo {
  name?: string;
  kind?: "pacote" | "condicional";
  desc?: string;
  /** pacote: preço fechado formatado */
  price?: string;
  /** condicional: desconto em % */
  discount?: number;
  /** condicional: nome do serviço-gatilho */
  trigger?: string;
  /** serviços do combo, já com quantidade no texto (ex.: "Hidratação x2") */
  items?: string[];
}

/** Vínculo entre serviços: requisito/incluído/complemento + preço já em texto. */
export interface BrainServiceLink {
  /** serviço anfitrião (o que o cliente pediu) */
  host?: string;
  /** serviço vinculado */
  linked?: string;
  kind?: "requisito" | "incluido" | "complemento";
  /** frase de preço pronta (ex.: "os dois por R$ 200,00"), ou vazio */
  price?: string;
}

export interface TeamMember {
  name?: string;
  role?: string;
  /** especialidades, texto livre (ex.: "botox, preenchimento, laser") */
  spec?: string;
}

/** Fidelidade: config do programa + saldo/estrelas do contato atual. */
export interface BrainLoyalty {
  enabled?: boolean;
  /** saldo de pontos do cliente desta conversa */
  points?: number;
  /** estrelas do cliente (derivado das faixas) */
  stars?: number;
  /** o que o cliente ganha (texto livre) */
  benefit?: string;
  /** pontos por real gasto */
  perReal?: number;
}

export interface BrainPayments {
  methods?: string[];
  pixKeyType?: string;
  pixKey?: string;
  bank?: string;
  agency?: string;
  account?: string;
  holder?: string;
  note?: string;
}

export interface TenantBrain {
  name?: string;
  segment?: string;
  hours?: string;
  /** Endereço completo da unidade principal (rua, número, bairro, cidade). */
  address?: string;
  /** Estacionamento: tem/não tem, manobrista, conveniado etc. */
  parking?: string;
  /** Ponto de referência para chegar. */
  landmark?: string;
  /** Andar da unidade principal (ex.: "Térreo", "3º andar"). */
  floor?: string;
  /** Comodidades da unidade principal, em rótulos legíveis (ex.: "café"). */
  amenities?: string[];
  /** Outras unidades ativas, para a Lena citar quando perguntarem. */
  otherUnits?: { name: string; address?: string }[];
  services?: BrainService[];
  /** produtos à venda (com estoque) */
  products?: BrainProduct[];
  /** combos: pacotes fechados e ofertas condicionais */
  combos?: BrainCombo[];
  /** vínculos entre serviços (requisito/incluído/complemento + preço) */
  links?: BrainServiceLink[];
  /** fidelidade: programa + saldo do contato atual (setado por mensagem) */
  loyalty?: BrainLoyalty;
  promo?: string;
  extras?: string;
  tone?: Tone | string;
  /** Idade/persona da Lena (anos). Molda sutilmente o jeito de falar. */
  personaAge?: number;
  /** Formas de pagamento que a Lena pode informar. */
  payments?: BrainPayments;
  /** Temas/condutas proibidas para a Lena. */
  restrictions?: string;
  /** Palavras-gatilho que disparam transferência imediata para humano. */
  escalationTriggers?: string[];
  /** Profissionais que a Lena PODE citar pelo nome. */
  teamPublic?: TeamMember[];
  /** Info interna que a Lena conhece mas nunca cita ao cliente. */
  teamPrivate?: string;
}
