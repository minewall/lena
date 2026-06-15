alter table public.tenant_staff
  add column whatsapp_e164 text,
  add column access_code text,
  add column access_level text not null default 'profissional'
    check (access_level in ('profissional','gestor','dono'));

create index tenant_staff_whatsapp_idx
  on public.tenant_staff (whatsapp_e164) where whatsapp_e164 is not null;
