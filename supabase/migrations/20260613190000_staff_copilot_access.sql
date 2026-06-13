-- ============================================================================
-- 20260613190000 — Acesso da equipe ao copiloto da Lena (via WhatsApp).
-- Cada profissional pode ter um número de WhatsApp + código de segurança e um
-- nível de acesso. Quando esse número manda mensagem, a Lena entra em modo
-- interno (pede o código) e responde conforme o nível.
--   profissional: a própria agenda e seus números
--   gestor/dono:  tudo da operação + financeiro
-- ============================================================================
alter table public.tenant_staff
  add column whatsapp_e164 text,
  add column access_code text,
  add column access_level text not null default 'profissional'
    check (access_level in ('profissional','gestor','dono'));

-- lookup rápido do remetente no msg-processor (número -> staff)
create index tenant_staff_whatsapp_idx
  on public.tenant_staff (whatsapp_e164) where whatsapp_e164 is not null;
