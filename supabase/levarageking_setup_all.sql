-- LEVARAGEKING ONE-TIME DATABASE SETUP
-- Run this entire script in the Supabase SQL Editor for the LevarageKing project.
-- It installs/refreshes the shared orders foundation and the customer trading-account dashboard tables.
-- Safe to rerun for these objects: tables are created if missing, policies are replaced, and functions are replaced.

-- PART 1: ORDERS, PRODUCTS AND ADMIN FOUNDATION
-- LevarageKing shared orders + admin foundation
-- Run this entire file in Supabase SQL Editor for project nkxlinsuqypxwztsykpq.
create extension if not exists pgcrypto;

create table if not exists public.lk_products (
 id uuid primary key default gen_random_uuid(),
 account_type text not null,
 account_size text not null,
 unit_price_gbp numeric(12,2) not null check (unit_price_gbp >= 0),
 active boolean not null default true,
 unique(account_type, account_size)
);
insert into public.lk_products(account_type,account_size,unit_price_gbp) values
 ('1-Step Challenge','$10,000',80),('1-Step Challenge','$25,000',190),
 ('1-Step Challenge','$50,000',290),('1-Step Challenge','$100,000',360),
 ('1-Step Challenge','$200,000',870)
on conflict(account_type,account_size) do update set unit_price_gbp=excluded.unit_price_gbp;
insert into public.lk_products(account_type,account_size,unit_price_gbp) values
 ('Instant Funding','$5,000',160),('Instant Funding','$10,000',310),
 ('Instant Funding','$25,000',660),('Instant Funding','$50,000',1290),('Instant Funding','$100,000',2550)
on conflict(account_type,account_size) do update set unit_price_gbp=excluded.unit_price_gbp;

create table if not exists public.lk_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.lk_orders (
 id uuid primary key default gen_random_uuid(),
 order_number text not null unique,
 user_id uuid not null references auth.users(id) on delete restrict,
 customer_name text not null,
 customer_email text not null,
 status text not null default 'pending_payment'
   check(status in ('pending_payment','payment_submitted','approved','rejected','fulfilled')),
 payment_method text,
 transfer_reference text,
 admin_note text,
 total_gbp numeric(12,2) not null check(total_gbp >= 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.lk_order_items (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.lk_orders(id) on delete cascade,
 product_id uuid not null references public.lk_products(id),
 account_type text not null,
 account_size text not null,
 quantity int not null check(quantity between 1 and 5),
 unit_price_gbp numeric(12,2) not null check(unit_price_gbp >= 0),
 line_total_gbp numeric(12,2) not null check(line_total_gbp >= 0)
);
create table if not exists public.lk_payment_receipts (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.lk_orders(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null,
 file_name text not null,
 created_at timestamptz not null default now()
);

create or replace function public.lk_is_admin()
returns boolean language sql stable security definer
set search_path=''
as $$ select exists(select 1 from public.lk_admins where user_id=auth.uid()); $$;

create or replace function public.lk_create_order(
 p_order_number text, p_customer_name text, p_customer_email text,
 p_payment_method text, p_transfer_reference text, p_items jsonb
) returns uuid language plpgsql security definer
set search_path=public
as $$
declare v_order uuid; v_total numeric(12,2):=0; v_count int:=0; v_item jsonb; v_product public.lk_products%rowtype; v_qty int;
begin
 if auth.uid() is null then raise exception 'Please sign in before placing an order.'; end if;
 if length(trim(coalesce(p_customer_name,'')))<2 then raise exception 'Customer name is required.'; end if;
 if lower(trim(coalesce(p_customer_email,''))) <> lower((select email from auth.users where id=auth.uid())) then raise exception 'Email must match your signed-in account.'; end if;
 if jsonb_typeof(p_items)<>'array' then raise exception 'Invalid basket.'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
   v_qty := (v_item->>'quantity')::int;
   if v_qty<1 or v_qty>5 then raise exception 'Each quantity must be between 1 and 5.'; end if;
   select * into v_product from public.lk_products where account_type=v_item->>'account_type' and account_size=v_item->>'account_size' and active=true;
   if not found then raise exception 'An account in your basket is unavailable.'; end if;
   v_count:=v_count+v_qty;
   if v_count>5 then raise exception 'Maximum 5 accounts per order.'; end if;
   v_total:=v_total+(v_product.unit_price_gbp*v_qty);
 end loop;
 if v_count<1 then raise exception 'Your basket is empty.'; end if;
 insert into public.lk_orders(order_number,user_id,customer_name,customer_email,payment_method,transfer_reference,total_gbp,status)
 values(p_order_number,auth.uid(),trim(p_customer_name),lower(trim(p_customer_email)),nullif(trim(p_payment_method),''),nullif(trim(p_transfer_reference),''),v_total,'payment_submitted')
 returning id into v_order;
 for v_item in select value from jsonb_array_elements(p_items) loop
   v_qty := (v_item->>'quantity')::int;
   select * into v_product from public.lk_products where account_type=v_item->>'account_type' and account_size=v_item->>'account_size' and active=true;
   insert into public.lk_order_items(order_id,product_id,account_type,account_size,quantity,unit_price_gbp,line_total_gbp)
   values(v_order,v_product.id,v_product.account_type,v_product.account_size,v_qty,v_product.unit_price_gbp,v_product.unit_price_gbp*v_qty);
 end loop;
 return v_order;
end; $$;

alter table public.lk_products enable row level security;
alter table public.lk_admins enable row level security;
alter table public.lk_orders enable row level security;
alter table public.lk_order_items enable row level security;
alter table public.lk_payment_receipts enable row level security;

drop policy if exists "products visible" on public.lk_products;
drop policy if exists "admins see all products" on public.lk_products;
create policy "products visible" on public.lk_products for select to anon, authenticated using(active=true);
create policy "admins see all products" on public.lk_products for select to authenticated using(public.lk_is_admin());
drop policy if exists "admins view own row" on public.lk_admins;
create policy "admins view own row" on public.lk_admins for select to authenticated using(user_id=auth.uid());
drop policy if exists "customers and admins read orders" on public.lk_orders;
create policy "customers and admins read orders" on public.lk_orders for select to authenticated using(user_id=auth.uid() or public.lk_is_admin());
drop policy if exists "admins update orders" on public.lk_orders;
create policy "admins update orders" on public.lk_orders for update to authenticated using(public.lk_is_admin()) with check(public.lk_is_admin());
drop policy if exists "read own order items or admin" on public.lk_order_items;
create policy "read own order items or admin" on public.lk_order_items for select to authenticated using(exists(select 1 from public.lk_orders o where o.id=order_id and (o.user_id=auth.uid() or public.lk_is_admin())));
drop policy if exists "read own receipts or admin" on public.lk_payment_receipts;
create policy "read own receipts or admin" on public.lk_payment_receipts for select to authenticated using(user_id=auth.uid() or public.lk_is_admin());

revoke all on function public.lk_create_order(text,text,text,text,text,jsonb) from public;
grant execute on function public.lk_create_order(text,text,text,text,text,jsonb) to authenticated;
grant select on public.lk_products to anon, authenticated;
grant select on public.lk_admins,public.lk_orders,public.lk_order_items,public.lk_payment_receipts to authenticated;
grant update(status,admin_note,payment_method,transfer_reference) on public.lk_orders to authenticated;

-- After creating your own account, grant admin access by running:
-- insert into public.lk_admins(user_id) values ('YOUR-AUTH-USER-UUID');
-- Only execute this manually as the project owner. Never expose a service-role key in website code.


-- PART 2: CUSTOMER TRADING ACCOUNTS AND DAILY PERFORMANCE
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


-- END OF LEVARAGEKING DATABASE SETUP