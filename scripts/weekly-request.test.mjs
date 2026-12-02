import assert from 'node:assert/strict'
import { fetchWeeklyReport } from '../src/lib/weekly-request.ts'
const payload={lastWeek:{revenue:123},twoWeeksAgo:{revenue:100},insights:[]}
let requests=0
globalThis.fetch=async()=>{requests++;if(requests===1)throw new TypeError('Failed to fetch');if(requests===2)return new Response('Unavailable',{status:503});return Response.json(payload)}
assert.deepEqual(await fetchWeeklyReport('/api/weekly-report'),payload);assert.equal(requests,3)
requests=0;globalThis.fetch=async()=>{requests++;return Response.json({message:'Invalid report week'},{status:400})}
await assert.rejects(fetchWeeklyReport('/api/weekly-report'),/Invalid report week/);assert.equal(requests,1)
requests=0;globalThis.fetch=async()=>{requests++;throw new TypeError('Failed to fetch')}
await assert.rejects(fetchWeeklyReport('/api/weekly-report'),/reporting server could not be reached/);assert.equal(requests,3)
const controller=new AbortController();globalThis.fetch=async()=>{controller.abort();throw controller.signal.reason}
await assert.rejects(fetchWeeklyReport('/api/weekly-report',controller.signal),{name:'AbortError'})
globalThis.fetch=async()=>new Response('<html>Offline</html>',{status:200,headers:{'content-type':'text/html'}})
await assert.rejects(fetchWeeklyReport('/api/weekly-report'),/unexpected response/)
console.log('Weekly requests: transient network recovery, service recovery, bounded retries, cancellation and server error messages passed')
