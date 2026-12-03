create table if not exists public.missed_call_reports (
  report_date date primary key,
  share_token uuid not null unique default gen_random_uuid(),
  claim_id uuid not null default gen_random_uuid(),
  state text not null default 'fetching' check (state in ('fetching','ready','failed')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.missed_call_report_changes (
  id bigint generated always as identity primary key,
  report_date date not null references public.missed_call_reports(report_date),
  call_id text not null,
  field text not null,
  previous_value text,
  new_value text,
  source text not null,
  changed_at timestamptz not null default now()
);
alter table public.missed_call_reports enable row level security;
alter table public.missed_call_report_changes enable row level security;
revoke all on public.missed_call_reports, public.missed_call_report_changes from anon, authenticated;
grant all on public.missed_call_reports, public.missed_call_report_changes to service_role;
grant usage,select on sequence public.missed_call_report_changes_id_seq to service_role;

create or replace function public.claim_missed_call_report(p_date date)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare r missed_call_reports; claimed boolean := false;
begin
  insert into missed_call_reports(report_date) values(p_date) on conflict do nothing returning * into r;
  if found then claimed := true;
  else
    select * into r from missed_call_reports where report_date=p_date for update;
    if r.state='failed' or (r.state='fetching' and r.updated_at < now()-interval '10 minutes') then
      update missed_call_reports set state='fetching',claim_id=gen_random_uuid(),updated_at=now() where report_date=p_date returning * into r;
      claimed := true;
    end if;
  end if;
  return jsonb_build_object('claimed',claimed,'report',to_jsonb(r));
end $$;

create or replace function public.edit_missed_call_report(p_date date,p_ids text[],p_field text,p_value text,p_source text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare r missed_call_reports; c jsonb; result jsonb := '[]'; old text; changed integer := 0;
begin
  if p_field not in ('status','assignedTo') then raise exception 'Invalid field'; end if;
  select * into strict r from missed_call_reports where report_date=p_date and state='ready' for update;
  for c in select value from jsonb_array_elements(r.payload->'calls') loop
    if c->>'id'=any(p_ids) then
      changed := changed+1;
      old := coalesce(c->>p_field,case when p_field='status' then 'not-called' else '' end);
      if old is distinct from p_value then
        c := jsonb_set(c,array[p_field],to_jsonb(p_value));
        insert into missed_call_report_changes(report_date,call_id,field,previous_value,new_value,source) values(p_date,c->>'id',p_field,old,p_value,p_source);
      end if;
    end if;
    result := result || jsonb_build_array(c);
  end loop;
  if changed <> cardinality(p_ids) then raise exception 'Call no longer exists'; end if;
  update missed_call_reports set payload=jsonb_set(payload,'{calls}',result),updated_at=now() where report_date=p_date returning * into r;
  return to_jsonb(r);
end $$;
revoke all on function public.claim_missed_call_report(date),public.edit_missed_call_report(date,text[],text,text,text) from public,anon,authenticated;
grant execute on function public.claim_missed_call_report(date),public.edit_missed_call_report(date,text[],text,text,text) to service_role;
