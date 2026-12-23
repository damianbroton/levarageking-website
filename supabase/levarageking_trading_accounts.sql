-- LevarageKing trading-account assignment and performance extension
-- Run AFTER supabase/levarageking_orders.sql in the Supabase SQL Editor.
create table if not exists public.lk_trading_accounts (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.lk_orders(id) on delete cascade,
 order_item_id uuid references public.lk_order_items(id) on delete set null,
 user_id uuid not null references auth.users(id) on delete restrict,
 account_type text not null,
 account_size text not null,
 account_number_in_order integer not null default 1,
 platform text not null default 'MT5',
 trading_login text,
 trading_password text,
 trading_server text,
 account_status text not null default 'awaiting_assignment'
   check (account_status in ('awaiting_assignment','active','paused','breached','completed')),
 profit_target_pct numeric(8,3),
 daily_loss_limit_pct numeric(8,3),
 max_loss_limit_pct numeric(8,3),
 consistency_rule_pct numeric(8,3),
 minimum_trading_days integer,
 starting_balance numeric(14,2),
 current_balance numeric(14,2),
 current_equity numeric(14,2),
 total_profit numeric(14,2) not null default 0,
 total_loss numeric(14,2) not null default 0,
 trades_count integer not null default 0,
 winning_trades integer not null default 0,
 losing_trades integer not null default 0,
 performance_note text,
 performance_updated_at timestamptz,
 assigned_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(order_item_id, account_number_in_order)
);
create index if not exists lk_trading_accounts_user_idx on public.lk_trading_accounts(user_id);
create index if not exists lk_trading_accounts_order_idx on public.lk_trading_accounts(order_id);

alter table public.lk_trading_accounts enable row level security;
drop policy if exists "customers and admins read trading accounts" on public.lk_trading_accounts;
create policy "customers and admins read trading accounts"
 on public.lk_trading_accounts for select to authenticated
 using (user_id=auth.uid() or public.lk_is_admin());
drop policy if exists "admins insert trading accounts" on public.lk_trading_accounts;
create policy "admins insert trading accounts"
 on public.lk_trading_accounts for insert to authenticated
 with check (public.lk_is_admin());
drop policy if exists "admins update trading accounts" on public.lk_trading_accounts;
create policy "admins update trading accounts"
 on public.lk_trading_accounts for update to authenticated
 using (public.lk_is_admin()) with check (public.lk_is_admin());
drop policy if exists "admins delete trading accounts" on public.lk_trading_accounts;
create policy "admins delete trading accounts"
 on public.lk_trading_accounts for delete to authenticated
 using (public.lk_is_admin());
revoke select on public.lk_trading_accounts from anon, authenticated;
grant select (id, order_id, order_item_id, user_id, account_number_in_order, account_type,
  account_size, client_name, account_status, breach_reason, breach_notice_id,
  starting_balance, current_balance, daily_profit_loss, daily_profit_date,
  profit_target_text, daily_loss_limit_text, max_loss_limit_text,
  challenge_pass_status, challenge_target_reached_at, instant_funding_account_id,
  instant_funding_approved_at, instant_funding_approved_by, challenge_source_account_id,
  assigned_at, created_at, daily_updated_at, performance_updated_at, updated_at) on public.lk_trading_accounts to authenticated;
grant insert,update,delete on public.lk_trading_accounts to authenticated;

-- Allow the admin workflow to mark an order payment verified and then fulfilled.
-- Existing lk_orders status values already include approved and fulfilled.

-- Fields used by the compact My Accounts daily dashboard
alter table public.lk_trading_accounts
 add column if not exists client_name text,
 add column if not exists daily_profit_loss numeric(14,2) not null default 0,
 add column if not exists daily_updated_at timestamptz,
 add column if not exists profit_target_text text,
 add column if not exists daily_loss_limit_text text,
 add column if not exists max_loss_limit_text text;
