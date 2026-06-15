alter table public.tenant_brains
  add column persona_age int
  check (persona_age is null or (persona_age between 18 and 80));
