-- Storage used by the Supplements APIs, in addition to supabase-schema.sql.
create table if not exists public.supplements_ads_reports (
  report_date date primary key,
  timezone text not null default 'America/New_York',
  currency text not null default 'USD',
  meta_cost numeric not null default 0,
  google_cost numeric not null default 0,
  tiktok_cost numeric not null default 0,
  cogs numeric not null default 0,
  shipping numeric not null default 0,
  fulfillment numeric not null default 0,
  processing numeric not null default 0,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.shopify_order_line_items (
  shopify_order_id text not null,
  shopify_lineitem_id text not null,
  order_date date not null,
  name text,
  email text,
  financial_status text,
  paid_at timestamptz,
  lineitem_quantity integer not null,
  lineitem_name text not null,
  lineitem_price numeric not null,
  lineitem_compare_at_price numeric,
  lineitem_sku text,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (shopify_order_id, shopify_lineitem_id)
);
create index if not exists shopify_order_line_items_date_idx on public.shopify_order_line_items(order_date);
alter table public.supplements_ads_reports enable row level security;
alter table public.shopify_order_line_items enable row level security;
revoke all on public.supplements_ads_reports, public.shopify_order_line_items from anon, authenticated;
grant all on public.supplements_ads_reports, public.shopify_order_line_items to service_role;
drop trigger if exists set_supplements_ads_reports_updated_at on public.supplements_ads_reports;
create trigger set_supplements_ads_reports_updated_at before update on public.supplements_ads_reports
for each row execute function public.set_updated_at();
drop trigger if exists set_shopify_order_line_items_updated_at on public.shopify_order_line_items;
create trigger set_shopify_order_line_items_updated_at before update on public.shopify_order_line_items
for each row execute function public.set_updated_at();
