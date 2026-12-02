-- Run once in Supabase Dashboard > SQL Editor.
-- Stores one private heartbeat row for the scheduled GitHub Actions check.

create table if not exists public.keepalive (
  id smallint primary key check (id = 1),
  checked_at timestamptz not null default now()
);

alter table public.keepalive enable row level security;
revoke all on table public.keepalive from anon, authenticated;
grant all on table public.keepalive to service_role;
