-- modelo de IA escolhido por tenant para o diálogo da Lena.
-- valores válidos validados no app; default sonnet 4.6.
alter table public.tenant_brains
  add column ai_model text not null default 'claude-sonnet-4-6';

comment on column public.tenant_brains.ai_model is
  'Modelo Anthropic usado no diálogo da Lena. claude-sonnet-4-6 (qualidade) ou claude-haiku-4-5 (econômico). Tarefas leves (notas) sempre usam Haiku.';
