import assert from 'node:assert/strict'
import {weeklyMessageDeals} from '../api/_lib/weekly-messages.ts'
const deal=(id,channel='Message',agent='William Carcamo',createdate='2026-11-25T12:00:00-05:00')=>({id,properties:{channel,agent_lead_management:agent,createdate,hubspot_owner_id:'different-sales-owner'}})
const rows=weeklyMessageDeals([deal('one'),deal('one'),deal('two',' Message '),deal('call','Call'),deal('unassigned','Message',''),deal('outside','Message','William Carcamo','2026-11-23T01:00:00Z'),deal('inside','Message','William Carcamo','2026-11-29T01:00:00Z')],'2026-11-23','2026-11-28')
assert.equal(rows.length,3)
assert.ok(rows.every(r=>r.agent==='William Carcamo'))
assert.equal(rows.find(r=>r.id==='inside').date,'2026-11-28')
console.log('Message-channel deals: one per distinct deal, lead-agent attribution, channel filtering and Eastern created-date boundaries passed')
