-- Refreshes append new call IDs while retaining every saved row and its edits.
create or replace function public.merge_missed_call_report(p_date date,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare r missed_call_reports; calls jsonb; c jsonb; seen text[]; added integer := 0;
begin
  if jsonb_typeof(p_payload->'calls') is distinct from 'array' then raise exception 'Calls must be an array'; end if;
  insert into missed_call_reports(report_date) values(p_date) on conflict do nothing;
  select * into strict r from missed_call_reports where report_date=p_date for update;
  calls := coalesce(r.payload->'calls','[]'::jsonb);
  select coalesce(array_agg(value->>'id'),array[]::text[]) into seen from jsonb_array_elements(calls);
  for c in select value from jsonb_array_elements(p_payload->'calls') loop
    if c->>'id' is null then raise exception 'Call ID required'; end if;
    if not (c->>'id'=any(seen)) then
      calls := calls || jsonb_build_array(c || jsonb_build_object('status','not-called','assignedTo',''));
      seen := array_append(seen,c->>'id');
      added := added+1;
    end if;
  end loop;
  update missed_call_reports set state='ready',payload=r.payload || p_payload || jsonb_build_object('calls',calls),updated_at=now()
    where report_date=p_date returning * into r;
  return to_jsonb(r) || jsonb_build_object('added_count',added);
end $$;
revoke all on function public.merge_missed_call_report(date,jsonb) from public,anon,authenticated;
grant execute on function public.merge_missed_call_report(date,jsonb) to service_role;
