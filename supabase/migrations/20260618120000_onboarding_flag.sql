-- ============================================================================
-- 20260618120000 — flag de onboarding concluído no tenant_brains.
-- O wizard /comecar marca onboarding_completed=true ao finalizar; o Dashboard
-- mostra um banner "Configurar a Lena" enquanto for false.
-- Backfill: tenants que JÁ têm serviços ativos são considerados configurados
-- (não devem ver o banner). Genérico.
-- ============================================================================
alter table public.tenant_brains
  add column if not exists onboarding_completed boolean not null default false;

update public.tenant_brains b
   set onboarding_completed = true
 where exists (
   select 1 from public.tenant_services s
   where s.tenant_id = b.tenant_id and s.active = true
 );
