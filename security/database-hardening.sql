-- LevarageKing staged security hardening
-- Review and apply through a controlled Supabase migration after testing.
-- This file is intentionally staged separately from the live website.

begin;

-- Customer and admin UI queries need only these non-credential fields.
-- Remove table-wide SELECT (which also exposed trading_login/password/server)
-- and grant the exact fields used by the current UI. RLS continues to decide
-- which rows each signed-in user can see.
revoke select on table public.lk_trading_accounts from anon, authenticated;

grant select (
  id,
  order_id,
  order_item_id,
  user_id,
  account_number_in_order,
  account_type,
  account_size,
  client_name,
  account_status,
  breach_reason,
  breach_notice_id,
  starting_balance,
  current_balance,
  daily_profit_loss,
  daily_profit_date,
  profit_target_text,
  daily_loss_limit_text,
  max_loss_limit_text,
  challenge_pass_status,
  challenge_target_reached_at,
  instant_funding_account_id,
  instant_funding_approved_at,
  instant_funding_approved_by,
  challenge_source_account_id,
  assigned_at,
  created_at,
  daily_updated_at,
  performance_updated_at,
  updated_at
) on table public.lk_trading_accounts to authenticated;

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
