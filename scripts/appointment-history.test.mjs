import test from 'node:test'
import assert from 'node:assert/strict'
import {observeAppointments,appointmentOccurrences} from '../api/_lib/appointment-history.js'
test('first date stays immutable and new dates are stored as reschedules',async()=>{
 const original=globalThis.fetch,rows=[]
 globalThis.fetch=async(url,options)=>{
  if(options.method==='GET')return Response.json(rows.slice(0,1))
  const row=JSON.parse(options.body)[0]
  if(!rows.some(r=>r.deal_id===row.deal_id&&r.evaluation_at===row.evaluation_at))rows.push(row)
  return new Response(null,{status:201})
 }
 try {
  const env={VITE_SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'test'}
  await observeAppointments(env,[{id:'1',Evaluation_date_and_hour:'2026-12-09T10:00:00-05:00'}])
  await observeAppointments(env,[{id:'1',Evaluation_date_and_hour:'2026-12-11T11:00:00-05:00'}])
  await observeAppointments(env,[{id:'1',Evaluation_date_and_hour:'2026-12-11T11:00:00-05:00'}])
  assert.equal(rows.length,2);assert.equal(rows[0].kind,'baseline');assert.equal(rows[1].kind,'reschedule')
 }finally{globalThis.fetch=original}
})

test('every recorded date contributes an appointment to its own selected range',()=>{
 const deals=[{id:'1',Source:'Facebook'}]
 const history=[{deal_id:'1',evaluation_at:'2026-12-09T15:00:00Z',kind:'baseline'},{deal_id:'1',evaluation_at:'2026-12-12T15:00:00Z',kind:'reschedule'},{deal_id:'1',evaluation_at:'2026-12-15T15:00:00Z',kind:'reschedule'}]
 assert.equal(appointmentOccurrences(deals,history).length,3)
 for(const day of ['09','12','15']) assert.equal(appointmentOccurrences(deals,history.filter(row=>row.evaluation_at.startsWith('2026-12-'+day))).length,1)
 assert.equal(appointmentOccurrences([],history).length,0)
})
