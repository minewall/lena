-- ============================================================================
-- 20260617120000 — Vínculos de serviço (roadmap #3).
-- Um serviço pode listar outros serviços vinculados, com TIPO (requisito /
-- incluído / complemento) e AJUSTE DE PREÇO (mantém / desconto% / preço fixo do
-- par). A Lena usa: "para o clareamento, a limpeza é obrigatória; fecho os dois
-- por R$ X". Genérico. Reaproveita o conceito de add-on/bundle do mercado.
-- ============================================================================

create table public.tenant_service_links (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  -- serviço "anfitrião" (o que o cliente pediu) e o serviço vinculado
  service_id uuid not null references public.tenant_services(id) on delete cascade,
  linked_service_id uuid not null references public.tenant_services(id) on delete cascade,
  kind text not null check (kind in ('requisito', 'incluido', 'complemento')),
  -- preço do vínculo: mantem (cada um seu preço) | desconto (% no vinculado) |
  -- preco_fixo (os dois juntos por um valor fechado, em centavos)
  price_mode text not null default 'mantem'
    check (price_mode in ('mantem', 'desconto', 'preco_fixo')),
  price_value int,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tsl_no_self check (service_id <> linked_service_id),
  constraint tsl_desconto_range
    check (price_mode <> 'desconto'
           or (price_value is not null and price_value between 0 and 100)),
  constraint tsl_preco_fixo_pos
    check (price_mode <> 'preco_fixo' or (price_value is not null and price_value >= 0)),
  unique (service_id, linked_service_id)
);

create index tenant_service_links_tenant_idx on public.tenant_service_links (tenant_id);
create index tenant_service_links_service_idx
  on public.tenant_service_links (service_id, position);

-- ambos os serviços precisam ser do mesmo tenant do vínculo (anti cross-tenant)
create or replace function public.tenant_service_links_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.tenant_services s
    where s.id = new.service_id and s.tenant_id = new.tenant_id
  ) or not exists (
    select 1 from public.tenant_services s
    where s.id = new.linked_service_id and s.tenant_id = new.tenant_id
  ) then
    raise exception 'serviços do vínculo precisam pertencer ao mesmo tenant';
  end if;
  return new;
end;
$$;

create trigger tenant_service_links_guard_trg
  before insert or update on public.tenant_service_links
  for each row execute function public.tenant_service_links_guard();

create trigger tenant_service_links_touch_updated_at
  before update on public.tenant_service_links
  for each row execute function public.touch_updated_at();

alter table public.tenant_service_links enable row level security;

create policy "service_links: members or platform admin read"
  on public.tenant_service_links for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "service_links: admin insert"
  on public.tenant_service_links for insert
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());
create policy "service_links: admin update"
  on public.tenant_service_links for update
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin())
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());
create policy "service_links: admin delete"
  on public.tenant_service_links for delete
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

comment on table public.tenant_service_links is
  'Vínculos entre serviços (requisito/incluído/complemento) com ajuste de preço. Alimenta o bloco VÍNCULOS do prompt da Lena.';
