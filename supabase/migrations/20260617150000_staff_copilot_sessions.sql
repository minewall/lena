-- ============================================================================
-- 20260617150000 — Sessão do copiloto da equipe (Fase C).
-- Quando um número de staff manda mensagem, a Lena entra em modo interno e pede
-- o código (2º fator). Acertando, abre uma sessão que expira por inatividade
-- (~30min). Esta tabela guarda a sessão por profissional. Escrita só pela edge
-- function (service role) — sem policies de membro.
-- ============================================================================
create table public.staff_copilot_sessions (
  staff_id uuid primary key references public.tenant_staff(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  phone_e164 text not null,
  authenticated_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);

create index staff_copilot_sessions_tenant_idx
  on public.staff_copilot_sessions (tenant_id, last_active_at desc);

alter table public.staff_copilot_sessions enable row level security;

-- só plataforma lê (debug); a edge function usa service role e bypassa RLS.
create policy "copilot_sessions: platform admin read"
  on public.staff_copilot_sessions for select
  using (public.is_platform_admin());

comment on table public.staff_copilot_sessions is
  'Sessão do copiloto interno por profissional (2º fator + expiração por inatividade). Gerida pelo msg-processor.';
