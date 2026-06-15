-- Restrições (o que a Lena NÃO pode falar) e política de identificação
-- de equipe (público vs interno), responsabilidade do contratante.

alter table public.tenant_brains
  add column restrictions text,
  add column escalation_triggers text[] not null default '{}',
  add column team_public jsonb not null default '[]'::jsonb,
  add column team_private text;

comment on column public.tenant_brains.restrictions is
  'Temas/condutas proibidas para a Lena (ex.: diagnóstico médico, parecer jurídico vinculante, garantia de resultado). Vira bloco RESTRIÇÕES OBRIGATÓRIAS no prompt.';
comment on column public.tenant_brains.escalation_triggers is
  'Palavras/frases-gatilho que disparam transferência imediata para humano (ex.: reclamação, advogado, Procon).';
comment on column public.tenant_brains.team_public is
  'Lista [{name, role}] de profissionais que a Lena PODE citar pelo nome. Responsabilidade do contratante autorizar.';
comment on column public.tenant_brains.team_private is
  'Informações internas da equipe que a Lena conhece mas NUNCA cita ao cliente (ramais, e-mails internos, escala).';
