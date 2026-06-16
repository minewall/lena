-- ============================================================================
-- 20260615120000 — Recados da Lena (motor de regras).
-- Superfície de insights proativos no Hoje: a Lena lê os dados da operação e
-- devolve 2-3 "recados" acionáveis. Esta RPC computa os SINAIS (regras); a voz
-- (templates 1ª pessoa) fica no front, e o polimento por Haiku diário virá numa
-- fase seguinte por cima dos mesmos sinais.
--
-- Genérico (salão/clínica/escola/oficina/petshop). security invoker → respeita a
-- RLS de quem chama (admin do tenant vê só o seu).
--
-- Categorias: operacao (urgente/hoje), qualidade (dados faltando), oportunidade.
-- Retorna um array JSON já filtrado (só recados disparados) e ordenado por
-- prioridade (0 = mais urgente).
-- ============================================================================
create or replace function public.lena_recados(p_tenant_id uuid)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  with tz as (
    select coalesce(t.timezone, 'America/Sao_Paulo') as tz
    from public.tenants t
    where t.id = p_tenant_id
  ),
  bounds as (
    -- amanhã, nas fronteiras do dia em horário local do tenant
    select
      (date_trunc('day', now() at time zone tz) + interval '1 day') at time zone tz as tmrw0,
      (date_trunc('day', now() at time zone tz) + interval '2 day') at time zone tz as tmrw1
    from tz
  ),
  sigs as (
    -- 0. conversas esperando um humano (pausadas/assumidas) e ainda abertas
    select 0 as priority, 'conversas_atencao' as kind, 'operacao' as category,
           'attention' as severity, n as count, null::jsonb as sample, null::jsonb as extra
    from (
      select count(*)::int n
      from public.conversations
      where tenant_id = p_tenant_id
        and lifecycle = 'open'
        and state in ('human', 'paused')
    ) q
    where n > 0

    union all
    -- 1. produtos com estoque zerado (a Lena não pode oferecer)
    select 1, 'estoque_zerado', 'operacao', 'attention', n,
           to_jsonb((sample)[1:3]), null::jsonb
    from (
      select count(*)::int n,
             array_agg(name order by position) as sample
      from public.tenant_products
      where tenant_id = p_tenant_id and active and track_stock and stock = 0
    ) q
    where n > 0

    union all
    -- 2. amanhã tem agendamentos ainda sem confirmação
    select 2, 'amanha_sem_confirmar', 'operacao', 'attention', sem_confirmar,
           null::jsonb,
           jsonb_build_object('total', total, 'sem_confirmar', sem_confirmar)
    from (
      select
        count(*)::int as total,
        count(*) filter (where status = 'booked')::int as sem_confirmar
      from public.appointments, bounds
      where tenant_id = p_tenant_id
        and status in ('booked', 'confirmed')
        and starts_at >= bounds.tmrw0
        and starts_at <  bounds.tmrw1
    ) q
    where sem_confirmar > 0

    union all
    -- 3. serviços ativos sem preço (a Lena não consegue informar valor)
    select 3, 'servicos_sem_preco', 'qualidade', 'data', n,
           to_jsonb((sample)[1:3]), null::jsonb
    from (
      select count(*)::int n,
             array_agg(name order by position) filter (where name is not null) as sample
      from public.tenant_services
      where tenant_id = p_tenant_id and active and price_cents is null
    ) q
    where n > 0

    union all
    -- 4. produtos ativos sem preço
    select 4, 'produtos_sem_preco', 'qualidade', 'data', n,
           to_jsonb((sample)[1:3]), null::jsonb
    from (
      select count(*)::int n,
             array_agg(name order by position) filter (where name is not null) as sample
      from public.tenant_products
      where tenant_id = p_tenant_id and active and price_cents is null
    ) q
    where n > 0

    union all
    -- 5. produtos com estoque baixo (1 a 3 unidades)
    select 5, 'estoque_baixo', 'qualidade', 'data', n,
           to_jsonb((sample)[1:3]), null::jsonb
    from (
      select count(*)::int n,
             array_agg(name order by stock, position) as sample
      from public.tenant_products
      where tenant_id = p_tenant_id and active and track_stock
        and stock > 0 and stock <= 3
    ) q
    where n > 0

    union all
    -- 6. clientes que já vieram mas sumiram há +30d, sem nada agendado à frente
    --    (oportunidade de reativação). Só quem efetivamente foi atendido (done).
    select 6, 'clientes_sem_retorno', 'oportunidade', 'opportunity', n,
           to_jsonb((sample)[1:3]), null::jsonb
    from (
      select count(*)::int n,
             array_agg(name order by last_visit desc) filter (where name is not null) as sample
      from (
        select c.id, c.name, max(a.starts_at) as last_visit
        from public.contacts c
        join public.appointments a
          on a.contact_id = c.id and a.tenant_id = p_tenant_id
        where c.tenant_id = p_tenant_id and not c.opted_out
        group by c.id, c.name
        having bool_or(a.status = 'done')
           and max(a.starts_at) < now() - interval '30 days'
           and not exists (
             select 1 from public.appointments f
             where f.contact_id = c.id
               and f.starts_at >= now()
               and f.status in ('booked', 'confirmed')
           )
      ) sumidos
    ) q
    where n > 0
  )
  select coalesce(json_agg(row_to_json(s) order by s.priority), '[]'::json)
  from sigs s;
$$;

comment on function public.lena_recados(uuid) is
  'Recados da Lena: computa os sinais proativos do Hoje (operação/qualidade/oportunidade) a partir dos dados do tenant. Read-only, security invoker.';
