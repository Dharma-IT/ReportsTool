import assert from 'node:assert/strict'
import {applyWeeklyAircall} from '../api/_lib/weekly-aircall.ts'
const period={fromDate:'2026-11-23',toDate:'2026-11-28',agents:[{name:'William Carcamo',messages:5,bookings:3,calls:999,callSeconds:99999}],days:[{date:'2026-11-23',messages:5,bookings:3,calls:999,callSeconds:99999}],totals:{messages:5,bookings:3,calls:999,callSeconds:99999}}
const call=(id,seconds,extra={})=>({id,started_at:Date.parse('2026-11-23T12:00:00-05:00')/1000,answered_at:1,ended_at:500,talk_seconds:seconds,user:{name:'William Carcamo'},...extra})
const result=applyWeeklyAircall(period,[call(1,120),call(1,120),call(2,60,{user:{name:'WILLIAM CÁRCAMO'}}),call(3,50,{finalized:false}),call(4,800,{user:{name:'Other agent'}}),call(5,500,{started_at:Date.parse('2026-11-23T01:00:00Z')/1000})],[{name:'William Carcamo',aliases:[]},{name:'Laura Sanchez',aliases:['Laura Alejandra Sanchez Pinto']}])
assert.equal(result.totals.callSeconds,180)
assert.equal(result.totals.calls,3)
assert.equal(result.days[0].callSeconds,180)
assert.equal(result.agents[0].messages,5)
assert.equal(result.agents[0].bookings,3)
assert.equal(result.agents[1].calls,0)
assert.equal(result.callSource,'aircall-ledger')
assert.equal(period.totals.calls,999,'Cached snapshot remains untouched')
assert.equal(applyWeeklyAircall(period,[],[{name:'William Carcamo',aliases:[]}]).totals.callSeconds,0,'Never reuse stale Bigin or saved daily call time')
console.log('Weekly Aircall: fresh ledger replaces cached totals, deduplicates calls, matches aliases, excludes unfinished talk time, preserves Bigin metrics and groups by Eastern date')
