-- ============================================================================
-- 20260613180000 — Produtos com estoque.
-- Além de serviços, o negócio vende produtos (cosméticos, rações, kits). A Lena
-- passa a oferecer e a checar disponibilidade pelo estoque. Genérico.
-- ============================================================================
create table public.tenant_products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  description text,
  price_cents int,
  -- controle de estoque opcional: track_stock=false => disponibilidade ilimitada
  track_stock boolean not null default false,
  stock int,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_products_stock_nonneg check (stock is null or stock >= 0)
);
create index tenant_products_tenant_idx on public.tenant_products (tenant_id, position);

create trigger tenant_products_touch_updated_at
  before update on public.tenant_products
  for each row execute function public.touch_updated_at();

alter table public.tenant_products enable row level security;

create policy "products: members or platform admin read"
  on public.tenant_products for select
  using (is_tenant_member(tenant_id) or is_platform_admin());
create policy "products: admin insert"
  on public.tenant_products for insert
  with check (is_tenant_admin(tenant_id) or is_platform_admin());
create policy "products: admin update"
  on public.tenant_products for update
  using (is_tenant_admin(tenant_id) or is_platform_admin())
  with check (is_tenant_admin(tenant_id) or is_platform_admin());
create policy "products: admin delete"
  on public.tenant_products for delete
  using (is_tenant_admin(tenant_id) or is_platform_admin());
