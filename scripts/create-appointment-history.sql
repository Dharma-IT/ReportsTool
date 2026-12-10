-- Run once in the shared Supabase SQL editor before deploying.
create table if not exists public.appointment_occurrences (
 deal_id text not null,
 evaluation_at timestamptz not null,
 first_observed_at timestamptz not null default now(),
 kind text not null check (kind in ('baseline','reschedule')),
 primary key (deal_id,evaluation_at)
);
alter table public.appointment_occurrences enable row level security;
revoke all on public.appointment_occurrences from anon,authenticated;
grant select,insert on public.appointment_occurrences to service_role;
