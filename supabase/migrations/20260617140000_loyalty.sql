-- ============================================================================
-- 20260617140000 — Fidelidade / pontos (roadmap #13).
-- Programa opt-in: o cliente acumula pontos por valor gasto (serviços realizados
-- + vendas de produto) e sobe de estrela. A Lena cita saldo/benefício quando faz
-- sentido. Crédito AUTOMÁTICO: trigger ao concluir agendamento e ao registrar
-- venda. Genérico.
-- ============================================================================

-- ── Config do programa (1 por tenant) ───────────────────────────────────────
create table public.tenant_loyalty_config (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  enabled boolean not null default false,
  -- pontos por R$1 gasto (ex.: 1 = 1 ponto por real)
  points_per_brl numeric(6, 2) not null default 1,
  -- pontos necessários para 1, 2, 3... estrelas (crescente)
  star_thresholds int[] not null default '{100,300,600,1000,2000}',
  -- o que o cliente ganha (texto livre p/ a Lena citar)
  benefit_note text,
  updated_at timestamptz not null default now()
);

create trigger tenant_loyalty_config_touch_updated_at
  before update on public.tenant_loyalty_config
  for each row execute function public.touch_updated_at();

-- ── Razão de pontos (ledger; saldo = soma) ──────────────────────────────────
create table public.contact_loyalty_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  points int not null,
  source text not null check (source in ('servico', 'produto', 'manual', 'ajuste')),
  ref_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index contact_loyalty_entries_contact_idx
  on public.contact_loyalty_entries (contact_id, created_at desc);
-- evita crédito em dobro pela mesma origem (mesmo agendamento/venda)
create unique index contact_loyalty_entries_ref_uq
  on public.contact_loyalty_entries (tenant_id, source, ref_id)
  where ref_id is not null;

-- ── Vendas de produto (cria o rastro que faltava) ───────────────────────────
create table public.product_sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  product_id uuid not null references public.tenant_products(id) on delete restrict,
  qty int not null default 1 check (qty > 0),
  unit_price_cents int,
  total_cents int,
  sold_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index product_sales_tenant_idx on public.product_sales (tenant_id, sold_at desc);
create index product_sales_contact_idx on public.product_sales (contact_id, sold_at desc);

-- ── Saldo do contato (read-only) ────────────────────────────────────────────
create or replace function public.contact_loyalty_balance(p_contact_id uuid)
returns int
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(sum(points), 0)::int
  from public.contact_loyalty_entries
  where contact_id = p_contact_id;
$$;

-- ── Acúmulo automático: agendamento concluído ───────────────────────────────
create or replace function public.loyalty_accrue_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_rate numeric;
  v_price int;
  v_pts int;
begin
  if new.status = 'done' and old.status is distinct from 'done'
     and new.contact_id is not null then
    select enabled, points_per_brl into v_enabled, v_rate
      from public.tenant_loyalty_config where tenant_id = new.tenant_id;
    if coalesce(v_enabled, false) then
      select price_cents into v_price
        from public.tenant_services where id = new.service_id;
      v_pts := floor(coalesce(v_price, 0) / 100.0 * coalesce(v_rate, 0));
      if v_pts > 0 then
        insert into public.contact_loyalty_entries
          (tenant_id, contact_id, points, source, ref_id, note)
        values (new.tenant_id, new.contact_id, v_pts, 'servico', new.id, 'serviço realizado')
        on conflict (tenant_id, source, ref_id) where ref_id is not null do nothing;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger loyalty_accrue_appointment_trg
  after update of status on public.appointments
  for each row execute function public.loyalty_accrue_appointment();

-- ── Acúmulo automático: venda de produto (+ baixa de estoque) ────────────────
create or replace function public.loyalty_accrue_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_rate numeric;
  v_pts int;
begin
  -- baixa de estoque quando o produto controla estoque
  update public.tenant_products
     set stock = greatest(0, coalesce(stock, 0) - new.qty)
   where id = new.product_id and track_stock = true;

  if new.contact_id is not null then
    select enabled, points_per_brl into v_enabled, v_rate
      from public.tenant_loyalty_config where tenant_id = new.tenant_id;
    if coalesce(v_enabled, false) then
      v_pts := floor(coalesce(new.total_cents, 0) / 100.0 * coalesce(v_rate, 0));
      if v_pts > 0 then
        insert into public.contact_loyalty_entries
          (tenant_id, contact_id, points, source, ref_id, note)
        values (new.tenant_id, new.contact_id, v_pts, 'produto', new.id, 'venda de produto')
        on conflict (tenant_id, source, ref_id) where ref_id is not null do nothing;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger loyalty_accrue_sale_trg
  after insert on public.product_sales
  for each row execute function public.loyalty_accrue_sale();

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.tenant_loyalty_config enable row level security;
alter table public.contact_loyalty_entries enable row level security;
alter table public.product_sales enable row level security;

create policy "loyalty_config: members read"
  on public.tenant_loyalty_config for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "loyalty_config: admin write"
  on public.tenant_loyalty_config for all
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin())
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

create policy "loyalty_entries: members read"
  on public.contact_loyalty_entries for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "loyalty_entries: admin insert"
  on public.contact_loyalty_entries for insert
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

create policy "product_sales: members read"
  on public.product_sales for select
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy "product_sales: admin insert"
  on public.product_sales for insert
  with check (public.is_tenant_admin(tenant_id) or public.is_platform_admin());

comment on table public.tenant_loyalty_config is
  'Config do programa de fidelidade por tenant (opt-in). Pontos por real, faixas de estrela, benefício.';
comment on table public.product_sales is
  'Vendas de produto (rastro p/ fidelidade + baixa de estoque). Inserção dispara acúmulo de pontos.';
