-- LevarageKing staged security hardening
-- Review and apply through a controlled Supabase migration after testing.
-- This file is intentionally staged separately from the live website.

begin;

-- Trading credentials must never be readable through the public client API.
-- The service_role and database owner retain server-side access.
revoke select (trading_login, trading_password, trading_server)
  on table public.lk_trading_accounts
  from anon, authenticated;

-- SECURITY DEFINER functions keep their existing application permissions and
-- internal authorization checks. Restrict name resolution to avoid an unsafe
-- writable search_path.
alter function public.lk_create_order(
  text, text, text, text, text, jsonb
) set search_path = '';

alter function public.lk_is_admin()
  set search_path = '';

commit;

-- Deliberately do not add permissive RLS policies to the two notification
-- deduplication tables. They have RLS enabled and no client grants; service_role
-- is the only application role intended to access them.
