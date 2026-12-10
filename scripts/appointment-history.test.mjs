import test from 'node:test'
import assert from 'node:assert/strict'
import {observeAppointments} from '../api/_lib/appointment-history.js'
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
