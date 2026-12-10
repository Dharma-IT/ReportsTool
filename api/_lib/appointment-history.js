// Immutable observed evaluation times. A baseline is not asserted to be the
// original booking time for a deal that predates history tracking.
export async function occurrenceStore(env, query = '', rows) {
 const base = (env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
 const key = env.SUPABASE_SERVICE_ROLE_KEY
 if (!base || !key) throw new Error('Appointment history requires shared Supabase storage.')
 const rest = base.endsWith('/rest/v1') ? base : base + '/rest/v1'
 const response = await fetch(rest + '/appointment_occurrences?' + query, {
  method: rows ? 'POST' : 'GET',
  headers: {apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:rows?'resolution=ignore-duplicates,return=minimal':'count=exact'},
  ...(rows ? {body:JSON.stringify(rows)} : {}), signal:AbortSignal.timeout(20000)
 })
 if (!response.ok) throw new Error('Appointment history storage needs scripts/create-appointment-history.sql. No original dates were overwritten.')
 return rows ? [] : response.json()
}
export async function observeAppointments(env, deals) {
 for (const deal of deals) {
  if (!deal.Evaluation_date_and_hour || !Number.isFinite(Date.parse(deal.Evaluation_date_and_hour))) continue
  const existing = await occurrenceStore(env, new URLSearchParams({deal_id:'eq.'+deal.id,select:'evaluation_at',limit:'1'}))
  await occurrenceStore(env,'on_conflict=deal_id,evaluation_at',[{deal_id:String(deal.id),evaluation_at:deal.Evaluation_date_and_hour,kind:existing.length?'reschedule':'baseline'}])
 }
}

// One row per recorded evaluation time, including repeated reschedules in a range.
export function appointmentOccurrences(deals, occurrences) {
 const byId = new Map(deals.map(deal => [String(deal.id), deal]))
 return occurrences.filter(row => byId.has(row.deal_id)).map(row => ({...byId.get(row.deal_id), occurrenceAt:row.evaluation_at, occurrenceKind:row.kind}))
}
