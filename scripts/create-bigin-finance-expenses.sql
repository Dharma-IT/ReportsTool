create table if not exists public.bigin_finance_expenses (
  from_date date not null,
  to_date date not null,
  operation_cost numeric(14,2) check (operation_cost >= 0),
  ads_cost_meta numeric(14,2) check (ads_cost_meta >= 0),
  ads_cost_tiktok numeric(14,2) check (ads_cost_tiktok >= 0),
  updated_at timestamptz not null default now(),
  primary key (from_date, to_date),
  check (from_date <= to_date)
);
alter table public.bigin_finance_expenses enable row level security;
revoke all on public.bigin_finance_expenses from anon, authenticated;
grant all on public.bigin_finance_expenses to service_role;
notify pgrst, 'reload schema';
