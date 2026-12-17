-- LevarageKing: secure list of customers who verified their email.
-- Run this file in Supabase Dashboard > SQL Editor.
-- The function returns no rows to non-admin users and never exposes unverified accounts.

create or replace function public.lk_admin_verified_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  registered_at timestamptz,
  email_verified_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.lk_admins a
    where a.user_id = auth.uid()
  ) then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  return query
  select
    u.id,
    u.email::text,
    coalesce(
      nullif(u.raw_user_meta_data ->> 'full_name', ''),
      nullif(u.raw_user_meta_data ->> 'name', ''),
      nullif(trim(concat_ws(' ',
        u.raw_user_meta_data ->> 'first_name',
        u.raw_user_meta_data ->> 'last_name'
      )), ''),
      ''
    )::text,
    u.created_at,
    u.email_confirmed_at
  from auth.users u
  where u.email_confirmed_at is not null
  order by u.created_at desc;
end;
$$;

revoke all on function public.lk_admin_verified_users() from public, anon;
grant execute on function public.lk_admin_verified_users() to authenticated;
