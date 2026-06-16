-- ============================================================================
-- 20260615130000 — Recados da Lena, Fase 2: briefing diário com voz do Haiku.
-- Por cima da RPC de regras (lena_recados), uma chamada Haiku diária reescreve
-- 2-3 recados na voz rica da Lena e persiste por dia/tenant. O front mostra os
-- sinais VIVOS (frescor) usando o texto do Haiku como voz quando o sinal não
-- mudou desde a geração — recado novo no meio do dia ainda aparece, nada fica
-- com número defasado.
-- ============================================================================

create table public.lena_recados (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  recado_date date not null,            -- dia local do tenant
  kind text not null,                   -- sinal de origem (servicos_sem_preco, ...)
  category text not null,               -- operacao | qualidade | oportunidade
  severity text not null,               -- attention | data | opportunity
  position int not null default 0,      -- ordem definida pela geração
  text text not null,                   -- a fala da Lena (voz rica do Haiku)
  signal jsonb,                         -- o sinal cru no momento da geração
  created_at timestamptz not null default now(),
  unique (tenant_id, recado_date, kind)
);

create index lena_recados_tenant_date_idx
  on public.lena_recados (tenant_id, recado_date, position);

alter table public.lena_recados enable row level security;

-- leitura pelos membros do tenant (o front lê); escrita só pela service key
-- (edge function via service client bypassa RLS — sem policy de write).
create policy "recados: members or platform admin read"
  on public.lena_recados for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());

comment on table public.lena_recados is
  'Briefing diário de Recados da Lena (voz do Haiku) por tenant/dia. Gerado pela edge function generate-recados via cron.';

-- ── Dispatch diário: gera recados pra cada tenant com cérebro configurado ────
create or replace function public.dispatch_recados_generation()
returns void
language plpgsql
security definer
set search_path = public, vault, net
as $$
declare
  v_key text;
  v_tenant record;
begin
  select decrypted_secret into v_key
    from vault.decrypted_secrets where name = 'service_role_key' limit 1;
  if v_key is null then
    raise warning 'recados: service_role_key ausente no vault';
    return;
  end if;

  for v_tenant in
    select t.id
      from public.tenants t
     where exists (select 1 from public.tenant_brains b where b.tenant_id = t.id)
     limit 200
  loop
    perform net.http_post(
      url := 'https://tirvnwsiokivrswdthge.supabase.co/functions/v1/generate-recados',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_key,
        'apikey', v_key
      ),
      body := jsonb_build_object('tenant_id', v_tenant.id)
    );
  end loop;
end;
$$;

-- 10:00 UTC ≈ 07:00 BRT — briefing da manhã.
select cron.schedule(
  'recados-generator',
  '0 10 * * *',
  $$select public.dispatch_recados_generation()$$
);
