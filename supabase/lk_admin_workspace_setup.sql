-- LevarageKing admin workspace: owner-managed team access, catalog controls, audit trail.
-- Run once in Supabase SQL Editor for project nkxlinsuqypxwztsykpq.
-- Promotes the existing site owner account and does not create access for anyone else.

begin;

alter table public.lk_admins
  add column if not exists role text not null default 'admin',
  add column if not exists granted_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'lk_admins_role_check'
      and conrelid = 'public.lk_admins'::regclass
  ) then
    alter table public.lk_admins
      add constraint lk_admins_role_check check (role in ('owner', 'admin'));
  end if;
end;
$$;

-- The dashboard account is the only current admin, confirmed before this migration.
update public.lk_admins a
set role = 'owner'
from auth.users u
where a.user_id = u.id
  and lower(u.email) = 'damianbroton386@gmail.com'
  and not exists (select 1 from public.lk_admins where role = 'owner');

create table if not exists public.lk_admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  created_at timestamptz not null default now()
);

alter table public.lk_admin_audit_log enable row level security;
drop policy if exists "admins read admin audit" on public.lk_admin_audit_log;
create policy "admins read admin audit"
  on public.lk_admin_audit_log for select to authenticated
  using (public.lk_is_admin());
revoke all on public.lk_admin_audit_log from anon, authenticated;
grant select on public.lk_admin_audit_log to authenticated;

-- Let admins edit price and visibility for the existing storefront products.
alter table public.lk_products
  add column if not exists updated_at timestamptz not null default now();
drop policy if exists "products visible" on public.lk_products;
create policy "products visible" on public.lk_products for select to anon, authenticated
  using (active = true or (auth.uid() is not null and public.lk_is_admin()));
drop policy if exists "admins update products" on public.lk_products;
create policy "admins update products"
  on public.lk_products for update to authenticated
  using (public.lk_is_admin()) with check (public.lk_is_admin());
grant update(unit_price_gbp, active, updated_at) on public.lk_products to authenticated;
grant select on public.lk_products to anon, authenticated;

create or replace function public.lk_audit_product_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_email text;
  v_summary text;
begin
  if old.unit_price_gbp is distinct from new.unit_price_gbp or old.active is distinct from new.active then
    select u.email into v_actor_email from auth.users u where u.id = auth.uid();
    v_summary := new.account_type || ' ' || new.account_size || ' updated';
    if old.unit_price_gbp is distinct from new.unit_price_gbp then
      v_summary := v_summary || ' · price ' || old.unit_price_gbp || ' → ' || new.unit_price_gbp;
    end if;
    if old.active is distinct from new.active then
      v_summary := v_summary || case when new.active then ' · made visible' else ' · hidden from storefront' end;
    end if;
    insert into public.lk_admin_audit_log(actor_id, actor_email, action, entity_type, entity_id, summary)
    values (auth.uid(), v_actor_email, 'product_updated', 'product', new.id, v_summary);
  end if;
  return new;
end;
$$;

drop trigger if exists lk_products_admin_audit on public.lk_products;
create trigger lk_products_admin_audit
  after update on public.lk_products
  for each row execute function public.lk_audit_product_change();

create or replace function public.lk_admin_list_team()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.lk_admins a
    where a.user_id = auth.uid() and a.role = 'owner'
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  return query
  select a.user_id, u.email::text,
    coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''),
             nullif(u.raw_user_meta_data ->> 'name', ''), '')::text,
    a.role, a.created_at
  from public.lk_admins a
  join auth.users u on u.id = a.user_id
  order by case when a.role = 'owner' then 0 else 1 end, a.created_at;
end;
$$;

create or replace function public.lk_admin_add_team_member(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.lk_admins a
    where a.user_id = auth.uid() and a.role = 'owner'
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if v_email = '' then raise exception 'Enter the team member email.'; end if;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = v_email and u.email_confirmed_at is not null;
  if v_user_id is null then
    raise exception 'No verified account exists for that email. Ask them to register and confirm their email first.';
  end if;
  if exists (select 1 from public.lk_admins a where a.user_id = v_user_id and a.role = 'owner') then
    raise exception 'That account is already the owner.';
  end if;

  insert into public.lk_admins(user_id, role, granted_by)
  values (v_user_id, 'admin', auth.uid())
  on conflict (user_id) do update set role = 'admin', granted_by = auth.uid();

  insert into public.lk_admin_audit_log(actor_id, actor_email, action, entity_type, entity_id, summary)
  values (auth.uid(), (select u.email from auth.users u where u.id = auth.uid()),
          'team_member_added', 'team_member', v_user_id,
          'Admin access granted to ' || v_email);
  return v_user_id;
end;
$$;

create or replace function public.lk_admin_remove_team_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.lk_admins a
    where a.user_id = auth.uid() and a.role = 'owner'
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'You cannot remove your own owner access.';
  end if;

  select u.email into v_email
  from public.lk_admins a join auth.users u on u.id = a.user_id
  where a.user_id = p_user_id and a.role = 'admin';
  if v_email is null then raise exception 'Admin member not found.'; end if;

  delete from public.lk_admins where user_id = p_user_id and role = 'admin';
  insert into public.lk_admin_audit_log(actor_id, actor_email, action, entity_type, entity_id, summary)
  values (auth.uid(), (select u.email from auth.users u where u.id = auth.uid()),
          'team_member_removed', 'team_member', p_user_id,
          'Admin access removed for ' || v_email);
end;
$$;

revoke all on function public.lk_admin_list_team() from public, anon;
revoke all on function public.lk_admin_add_team_member(text) from public, anon;
revoke all on function public.lk_admin_remove_team_member(uuid) from public, anon;
grant execute on function public.lk_admin_list_team() to authenticated;
grant execute on function public.lk_admin_add_team_member(text) to authenticated;
grant execute on function public.lk_admin_remove_team_member(uuid) to authenticated;

create or replace function public.lk_audit_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_email text;
  v_summary text;
begin
  if tg_op = 'UPDATE' and
     (old.status is distinct from new.status or old.admin_note is distinct from new.admin_note or
      old.payment_method is distinct from new.payment_method or old.transfer_reference is distinct from new.transfer_reference) then
    select u.email into v_actor_email from auth.users u where u.id = auth.uid();
    v_summary := case
      when old.status is distinct from new.status then
        'Order ' || new.order_number || ' changed from ' || old.status || ' to ' || new.status
      else 'Order ' || new.order_number || ' details updated'
    end;
    insert into public.lk_admin_audit_log(actor_id, actor_email, action, entity_type, entity_id, summary)
    values (auth.uid(), v_actor_email, 'order_updated', 'order', new.id, v_summary);
  end if;
  return new;
end;
$$;

drop trigger if exists lk_orders_admin_audit on public.lk_orders;
create trigger lk_orders_admin_audit
  after update on public.lk_orders
  for each row execute function public.lk_audit_order_change();

create or replace function public.lk_audit_trading_account_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.lk_trading_accounts%rowtype;
  v_actor_email text;
  v_action text;
  v_summary text;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  select u.email into v_actor_email from auth.users u where u.id = auth.uid();
  v_action := case when tg_op = 'INSERT' then 'account_assigned'
                   when tg_op = 'DELETE' then 'account_removed'
                   else 'account_updated' end;
  v_summary := 'Trading account ' || coalesce(v_row.account_size, 'account') ||
    ' · ' || coalesce(v_row.account_status, 'unknown status');
  insert into public.lk_admin_audit_log(actor_id, actor_email, action, entity_type, entity_id, summary)
  values (auth.uid(), v_actor_email, v_action, 'trading_account', v_row.id, v_summary);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists lk_trading_accounts_admin_audit on public.lk_trading_accounts;
create trigger lk_trading_accounts_admin_audit
  after insert or update or delete on public.lk_trading_accounts
  for each row execute function public.lk_audit_trading_account_change();

commit;

