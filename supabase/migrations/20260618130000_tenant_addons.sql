-- ============================================================================
-- 20260618130000 — Marketplace de add-ons / integrações (frente 3, v1).
-- Estado por tenant de cada add-on. v1 = diretório curado: o dono registra
-- INTERESSE em cada integração (a Averse usa pra priorizar o que construir).
-- 'enabled'/'disabled' já ficam no enum p/ quando a integração virar ativável.
-- O catálogo em si é estático no front (central/src/lib/addons.ts).
-- ============================================================================
create table public.tenant_addons (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  addon_key text not null,
  status text not null default 'interesse'
    check (status in ('interesse', 'enabled', 'disabled')),
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, addon_key)
);
create index tenant_addons_tenant_idx on public.tenant_addons (tenant_id);

create trigger tenant_addons_touch_updated_at
  before update on public.tenant_addons
  for each row execute function public.touch_updated_at();

alter table public.tenant_addons enable row level security;

create policy "addons: members read"
  on public.tenant_addons for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "addons: admin write"
  on public.tenant_addons for all
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin())
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

comment on table public.tenant_addons is
  'Estado por tenant dos add-ons/integrações do marketplace. v1: interesse (vitrine curada).';
