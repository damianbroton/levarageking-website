-- LevarageKing account performance controls and confirmed Instant Funding progression.
-- Run in Supabase SQL Editor for nkxlinsuqypxwztsykpq.
begin;

alter table public.lk_trading_accounts
  add column if not exists daily_profit_date date,
  add column if not exists challenge_pass_status text not null default 'in_progress',
  add column if not exists challenge_target_reached_at timestamptz,
  add column if not exists instant_funding_account_id uuid references public.lk_trading_accounts(id) on delete set null,
  add column if not exists instant_funding_approved_at timestamptz,
  add column if not exists instant_funding_approved_by uuid references auth.users(id) on delete set null,
  add column if not exists challenge_source_account_id uuid references public.lk_trading_accounts(id) on delete set null,
  add column if not exists breach_reason text,
  add column if not exists breach_notice_id uuid;

update public.lk_trading_accounts
set daily_profit_date = (daily_updated_at at time zone current_setting('TIMEZONE'))::date
where daily_profit_date is null and daily_updated_at is not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'lk_trading_accounts_challenge_pass_status_check'
      and conrelid = 'public.lk_trading_accounts'::regclass
  ) then
    alter table public.lk_trading_accounts
      add constraint lk_trading_accounts_challenge_pass_status_check
      check (challenge_pass_status in ('in_progress','target_reached','approved'));
  end if;
end;
$$;

create table if not exists public.lk_account_email_notifications (
  account_id uuid not null references public.lk_trading_accounts(id) on delete cascade,
  event text not null,
  sent_at timestamptz not null default now(),
  primary key (account_id, event)
);
alter table public.lk_account_email_notifications enable row level security;
revoke all on public.lk_account_email_notifications from public, anon, authenticated;

create or replace function public.lk_admin_save_trading_account(
  p_order_id uuid,
  p_order_item_id uuid,
  p_account_number integer,
  p_client_name text,
  p_account_status text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.lk_orders%rowtype;
  v_item public.lk_order_items%rowtype;
  v_account public.lk_trading_accounts%rowtype;
  v_id uuid;
  v_start numeric(14,2);
  v_target text;
  v_daily text := '3%';
  v_max text := '10%';
  v_consistency numeric(8,3);
begin
  if auth.uid() is null or not public.lk_is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_account_status not in ('awaiting_assignment','active','paused','completed') then
    raise exception 'Choose a valid trading account status.';
  end if;
  select * into v_order from public.lk_orders where id = p_order_id;
  if not found then raise exception 'Order not found.'; end if;
  select * into v_item from public.lk_order_items where id = p_order_item_id and order_id = p_order_id;
  if not found then raise exception 'Order item not found.'; end if;
  if p_account_number < 1 or p_account_number > v_item.quantity then
    raise exception 'Account number is outside the purchased quantity.';
  end if;

  select * into v_account from public.lk_trading_accounts
  where order_item_id = p_order_item_id and account_number_in_order = p_account_number
  for update;

  if found then
    update public.lk_trading_accounts
      set client_name = coalesce(nullif(btrim(p_client_name),''), v_order.customer_name),
          account_status = p_account_status,
          updated_at = now()
      where id = v_account.id;
    return v_account.id;
  end if;

  if v_order.status not in ('approved','fulfilled') then
    raise exception 'Approve payment before assigning a new account.';
  end if;
  v_start := nullif(regexp_replace(coalesce(v_item.account_size,''), '[^0-9.]', '', 'g'), '')::numeric;
  if v_start is null or v_start <= 0 then raise exception 'The account size does not contain a valid starting balance.'; end if;
  if v_item.account_type = '1-Step Challenge' then
    v_target := '10%';
    v_consistency := 50;
  elsif v_item.account_type = 'Instant Funding' then
    v_target := 'None';
    v_consistency := 30;
  else
    raise exception 'This account type does not have configured trading rules.';
  end if;

  insert into public.lk_trading_accounts (
    order_id, order_item_id, user_id, account_number_in_order, account_type, account_size,
    client_name, account_status, starting_balance, current_balance,
    profit_target_text, daily_loss_limit_text, max_loss_limit_text, consistency_rule_pct,
    assigned_at, performance_updated_at, updated_at
  ) values (
    v_order.id, v_item.id, v_order.user_id, p_account_number, v_item.account_type, v_item.account_size,
    coalesce(nullif(btrim(p_client_name),''), v_order.customer_name), p_account_status, v_start, v_start,
    v_target, v_daily, v_max, v_consistency, now(), now(), now()
  ) returning id into v_id;
  return v_id;
end;
$$;

drop function if exists public.lk_admin_update_account_performance(uuid,text,text,numeric,boolean);

create or replace function public.lk_admin_update_account_performance(
  p_account_id uuid,
  p_client_name text,
  p_account_status text,
  p_daily_profit_loss numeric,
  p_apply_daily_profit_loss boolean,
  p_breach_reason text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.lk_trading_accounts%rowtype;
  v_new_balance numeric(14,2);
  v_delta numeric(14,2) := 0;
  v_target numeric(14,2);
  v_target_raw numeric(14,4);
  v_target_met boolean := false;
begin
  if auth.uid() is null or not public.lk_is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_account_status not in ('awaiting_assignment','active','paused','breached','completed') then
    raise exception 'Choose a valid trading account status.';
  end if;
  if p_account_status = 'breached' and nullif(btrim(p_breach_reason), '') is null then
    raise exception 'Add a clear breach reason for the customer before saving this status.';
  end if;
  if p_apply_daily_profit_loss and p_daily_profit_loss is null then
    raise exception 'Enter today’s net profit or loss.';
  end if;

  select * into v_account from public.lk_trading_accounts where id = p_account_id for update;
  if not found then raise exception 'Trading account not found.'; end if;
  if v_account.challenge_pass_status = 'approved' and
     (p_apply_daily_profit_loss or p_account_status is distinct from v_account.account_status) then
    raise exception 'This challenge has passed. Update its Instant Funding account instead.';
  end if;

  v_new_balance := coalesce(v_account.current_balance, v_account.starting_balance, 0);
  if p_apply_daily_profit_loss then
    if v_account.daily_profit_date = current_date then
      v_delta := p_daily_profit_loss - coalesce(v_account.daily_profit_loss, 0);
    else
      v_delta := p_daily_profit_loss;
    end if;
    v_new_balance := v_new_balance + v_delta;
    if lower(v_account.account_type) like '%challenge%' then
      v_target_raw := nullif(regexp_replace(coalesce(v_account.profit_target_text,''), '[^0-9.]', '', 'g'), '')::numeric;
      if v_target_raw is not null and v_target_raw > 0 and v_account.starting_balance is not null then
        v_target := case when position('%' in coalesce(v_account.profit_target_text,'')) > 0
          then v_account.starting_balance * v_target_raw / 100
          else v_target_raw end;
        v_target_met := v_new_balance >= v_account.starting_balance + v_target;
      end if;
    end if;
  end if;

  update public.lk_trading_accounts set
    client_name = coalesce(nullif(btrim(p_client_name),''), v_account.client_name),
    account_status = p_account_status,
    breach_reason = case when p_account_status = 'breached' then nullif(btrim(p_breach_reason), '') else v_account.breach_reason end,
    breach_notice_id = case
      when p_account_status <> 'breached' then null
      when v_account.account_status = 'breached' then coalesce(v_account.breach_notice_id, gen_random_uuid())
      else gen_random_uuid()
    end,
    current_balance = v_new_balance,
    daily_profit_loss = case when p_apply_daily_profit_loss then p_daily_profit_loss else v_account.daily_profit_loss end,
    daily_profit_date = case when p_apply_daily_profit_loss then current_date else v_account.daily_profit_date end,
    daily_updated_at = case when p_apply_daily_profit_loss then now() else v_account.daily_updated_at end,
    performance_updated_at = case when p_apply_daily_profit_loss then now() else v_account.performance_updated_at end,
    challenge_pass_status = case
      when p_apply_daily_profit_loss and lower(v_account.account_type) like '%challenge%'
        then case when v_target_met then 'target_reached' else 'in_progress' end
      else v_account.challenge_pass_status end,
    challenge_target_reached_at = case
      when p_apply_daily_profit_loss and lower(v_account.account_type) like '%challenge%' then
        case when v_target_met then coalesce(v_account.challenge_target_reached_at, now()) else null end
      else v_account.challenge_target_reached_at end,
    updated_at = now()
  where id = p_account_id;
end;
$$;

create or replace function public.lk_admin_confirm_challenge_pass(p_account_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.lk_trading_accounts%rowtype;
  v_order_item public.lk_order_items%rowtype;
  v_target_raw numeric(14,4);
  v_target numeric(14,2);
  v_start numeric(14,2);
  v_next_number integer;
  v_new_id uuid;
begin
  if auth.uid() is null or not public.lk_is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  select * into v_source from public.lk_trading_accounts where id = p_account_id for update;
  if not found then raise exception 'Trading account not found.'; end if;
  if v_source.instant_funding_account_id is not null then
    return v_source.instant_funding_account_id;
  end if;
  if lower(v_source.account_type) not like '%challenge%' then
    raise exception 'Only a challenge account can be moved to Instant Funding.';
  end if;
  v_target_raw := nullif(regexp_replace(coalesce(v_source.profit_target_text,''), '[^0-9.]', '', 'g'), '')::numeric;
  if v_target_raw is null or v_target_raw <= 0 or v_source.starting_balance is null then
    raise exception 'A valid challenge profit target is required before approval.';
  end if;
  v_target := case when position('%' in coalesce(v_source.profit_target_text,'')) > 0
    then v_source.starting_balance * v_target_raw / 100 else v_target_raw end;
  if coalesce(v_source.current_balance,0) < v_source.starting_balance + v_target then
    raise exception 'The saved current balance has not reached the challenge profit target.';
  end if;
  select * into v_order_item from public.lk_order_items where id = v_source.order_item_id for update;
  if not found then raise exception 'The original order item could not be found.'; end if;
  select coalesce(max(account_number_in_order),0) + 1 into v_next_number
  from public.lk_trading_accounts where order_item_id = v_source.order_item_id;
  v_start := nullif(regexp_replace(coalesce(v_source.account_size,''), '[^0-9.]', '', 'g'), '')::numeric;
  if v_start is null or v_start <= 0 then raise exception 'The account size does not contain a valid starting balance.'; end if;

  insert into public.lk_trading_accounts (
    order_id, order_item_id, user_id, account_number_in_order, account_type, account_size,
    platform, client_name, account_status, starting_balance, current_balance, current_equity,
    daily_profit_loss, profit_target_text, daily_loss_limit_text, max_loss_limit_text,
    consistency_rule_pct, assigned_at, daily_updated_at, performance_updated_at, updated_at,
    challenge_source_account_id
  ) values (
    v_source.order_id, v_source.order_item_id, v_source.user_id, v_next_number, 'Instant Funding', v_source.account_size,
    v_source.platform, v_source.client_name, 'active', v_start, v_start, v_start,
    0, 'None', '3%', '10%', 30, now(), now(), now(), now(), v_source.id
  ) returning id into v_new_id;

  update public.lk_trading_accounts set
    challenge_pass_status = 'approved',
    account_status = 'completed',
    instant_funding_account_id = v_new_id,
    instant_funding_approved_at = now(),
    instant_funding_approved_by = auth.uid(),
    updated_at = now()
  where id = v_source.id;
  return v_new_id;
end;
$$;

revoke all on function public.lk_admin_save_trading_account(uuid,uuid,integer,text,text) from public, anon;
revoke all on function public.lk_admin_update_account_performance(uuid,text,text,numeric,boolean,text) from public, anon;
revoke all on function public.lk_admin_confirm_challenge_pass(uuid) from public, anon;
grant execute on function public.lk_admin_save_trading_account(uuid,uuid,integer,text,text) to authenticated;
grant execute on function public.lk_admin_update_account_performance(uuid,text,text,numeric,boolean,text) to authenticated;
grant execute on function public.lk_admin_confirm_challenge_pass(uuid) to authenticated;

-- Account fields are only editable through the admin-only routines above.
revoke insert, update, delete on public.lk_trading_accounts from authenticated;
revoke select on public.lk_trading_accounts from anon, authenticated;
grant select (id, order_id, order_item_id, user_id, account_number_in_order, account_type,
  account_size, client_name, account_status, breach_reason, breach_notice_id,
  starting_balance, current_balance, daily_profit_loss, daily_profit_date,
  profit_target_text, daily_loss_limit_text, max_loss_limit_text,
  challenge_pass_status, challenge_target_reached_at, instant_funding_account_id,
  instant_funding_approved_at, instant_funding_approved_by, challenge_source_account_id,
  assigned_at, created_at, daily_updated_at, performance_updated_at, updated_at) on public.lk_trading_accounts to authenticated;

commit;

