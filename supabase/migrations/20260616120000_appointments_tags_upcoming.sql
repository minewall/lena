-- ============================================================================
-- 20260616120000 — Agenda futura + tags (roadmap #9).
-- Uma visão de próximos compromissos com tags por tipo: derivadas (1ª vez,
-- retorno, sessão N/X via default_sessions do catálogo) + manuais (livres por
-- agendamento). Genérico (retorno, encaixe, noiva, vip, ...).
-- ============================================================================

-- tags manuais por agendamento
alter table public.appointments
  add column tags text[] not null default '{}';

-- ── RPC: próximos agendamentos já com os dados derivados de tag ──────────────
-- security invoker → respeita a RLS de quem chama. Retorna JSON pronto pro front.
create or replace function public.upcoming_appointments(
  p_tenant_id uuid,
  p_days int default 30
)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  with upcoming as (
    select
      a.id, a.tenant_id, a.contact_id, a.service_id, a.staff_id,
      a.starts_at, a.ends_at, a.status, a.origin, a.customer_name,
      a.notes, a.tags, a.reschedule_requested_at,
      c.name as contact_name, c.phone_e164 as contact_phone,
      s.name as service_name, s.duration_min, coalesce(s.default_sessions, 1) as default_sessions,
      st.id as staff_id2, st.name as staff_name, st.color as staff_color, st.role as staff_role
    from public.appointments a
    left join public.contacts c on c.id = a.contact_id
    left join public.tenant_services s on s.id = a.service_id
    left join public.tenant_staff st on st.id = a.staff_id
    where a.tenant_id = p_tenant_id
      and a.status in ('booked', 'confirmed')
      and a.ends_at >= now()
      and a.starts_at < now() + make_interval(days => p_days)
  ),
  derived as (
    select
      u.*,
      -- 1ª vez: o contato não tem agendamento anterior (não cancelado) antes deste
      case when u.contact_id is null then false
        else not exists (
          select 1 from public.appointments p
          where p.contact_id = u.contact_id and p.tenant_id = p_tenant_id
            and p.status <> 'cancelled' and p.starts_at < u.starts_at
        )
      end as is_first_visit,
      -- sessão N de um tratamento em série (só quando default_sessions > 1)
      case when u.contact_id is null or u.service_id is null or u.default_sessions <= 1
        then null
        else (
          select count(*)::int from public.appointments p
          where p.contact_id = u.contact_id and p.service_id = u.service_id
            and p.tenant_id = p_tenant_id and p.status <> 'cancelled'
            and p.starts_at <= u.starts_at
        )
      end as session_number
    from upcoming u
  )
  select coalesce(json_agg(row_to_json(d) order by d.starts_at), '[]'::json)
  from derived d;
$$;

comment on function public.upcoming_appointments(uuid, int) is
  'Próximos agendamentos (booked/confirmed) com tags derivadas: is_first_visit e session_number (sobre default_sessions). Read-only, security invoker.';
