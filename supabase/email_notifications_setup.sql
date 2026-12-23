-- Run once in Supabase SQL Editor to enable one email per order status.
create table if not exists public.lk_email_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.lk_orders(id) on delete cascade,
  status text not null check (status in ('payment_submitted','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (order_id, status)
);

alter table public.lk_email_notifications enable row level security;
revoke all on public.lk_email_notifications from public, anon, authenticated;
grant all on public.lk_email_notifications to service_role;
