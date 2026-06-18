-- ============================================================================
-- 20260617130000 — Metas (roadmap #10).
-- O negócio define metas (receita, quantidade ou horas) por período, no escopo
-- da agenda inteira ou de um serviço específico. A Central mostra cards de
-- progresso. O realizado vem dos agendamentos (não cancelados/faltas).
-- Produto e "eficiência" ficam de fora por ora (sem fonte de venda de produto).
-- ============================================================================

create table public.tenant_goals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  title text not null,
  scope text not null check (scope in ('agenda', 'servico')),
  service_id uuid references public.tenant_services(id) on delete cascade,
  base text not null check (base in ('receita', 'quantidade', 'horas')),
  -- alvo na unidade da base: receita = centavos | quantidade = nº | horas = minutos
  target_value bigint not null check (target_value > 0),
  period_start date not null,
  period_end date not null,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goals_period_order check (period_end >= period_start),
  constraint goals_servico_needs_service
    check (scope <> 'servico' or service_id is not null)
);

create index tenant_goals_tenant_idx on public.tenant_goals (tenant_id, position);

create trigger tenant_goals_touch_updated_at
  before update on public.tenant_goals
  for each row execute function public.touch_updated_at();

alter table public.tenant_goals enable row level security;

create policy "goals: members or platform admin read"
  on public.tenant_goals for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "goals: admin insert"
  on public.tenant_goals for insert
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());
create policy "goals: admin update"
  on public.tenant_goals for update
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin())
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());
create policy "goals: admin delete"
  on public.tenant_goals for delete
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

comment on table public.tenant_goals is
  'Metas do negócio (receita/quantidade/horas) por período e escopo. Progresso via tenant_goals_progress.';

-- ── RPC: metas ativas + realizado computado dos agendamentos ────────────────
create or replace function public.tenant_goals_progress(p_tenant_id uuid)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  with tz as (
    select coalesce(t.timezone, 'America/Sao_Paulo') as tz
    from public.tenants t where t.id = p_tenant_id
  )
  select coalesce(json_agg(row_to_json(r) order by r.position), '[]'::json)
  from (
    select
      g.id, g.title, g.scope, g.service_id, g.base, g.target_value,
      g.period_start, g.period_end, g.position,
      s.name as service_name,
      coalesce((
        select case g.base
          when 'receita' then sum(coalesce(svc.price_cents, 0))
          when 'quantidade' then count(*)
          when 'horas' then sum(extract(epoch from (a.ends_at - a.starts_at)) / 60)::bigint
        end
        from public.appointments a
        left join public.tenant_services svc on svc.id = a.service_id
        where a.tenant_id = p_tenant_id
          and a.status in ('booked', 'confirmed', 'done')
          and ((a.starts_at at time zone (select tz from tz))::date
                between g.period_start and g.period_end)
          and (g.scope <> 'servico' or a.service_id = g.service_id)
      ), 0)::bigint as current_value
    from public.tenant_goals g
    left join public.tenant_services s on s.id = g.service_id
    where g.tenant_id = p_tenant_id and g.active
  ) r;
$$;

comment on function public.tenant_goals_progress(uuid) is
  'Metas ativas do tenant com o realizado (current_value) computado dos agendamentos do período. Read-only, security invoker.';
