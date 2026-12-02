import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { loadConfigFromFile } from 'vite'
Object.assign(process.env, { VITE_SUPABASE_URL:'https://daily-test.invalid', SUPABASE_SERVICE_ROLE_KEY:'test', BIGIN_API_DOMAIN:'https://www.zohoapis.com', BIGIN_CLIENT_ID:'daily-regression', BIGIN_CLIENT_SECRET:'test', BIGIN_REFRESH_TOKEN:'test' })
const roster={sales:[{display_name:'Yaneth Rodriguez',aliases:['Yaneth Rodriguez']},{display_name:'Carlos Vargas',aliases:['Carlos Vargas']}],cs:[{display_name:'Aline Strelow',aliases:['Aline Strelow']}]}
const deals=[
 {id:'7692472000003150583',Stage:'PAID',Paid_Date:'2026-11-30',Pipeline:'New Leads',Owner:{id:'carolina'},Total_Amount_Payable:499},
 {id:'7692472000003150572',Stage:'PAID',Paid_Date:'2026-11-30',Pipeline:'Customer Service',Owner:{id:'carolina'},Total_Amount_Payable:599},
 {id:'sale',Stage:'PAID',Paid_Date:'2026-11-30',Pipeline:'New Leads',Owner:{id:'yaneth'},Total_Amount_Payable:319.89},
 {id:'alice-sale',Stage:'PAID',Paid_Date:'2026-11-30',Pipeline:'Customer Service',Owner:{id:'alice'},Total_Amount_Payable:634.94},
 {id:'refund',Stage:'Refund',Paid_Date:'2026-11-30',Pipeline:'New Leads',Owner:{id:'yaneth'},Total_Amount_Payable:20},
]
let details=0
let failed=false
const external=[]
globalThis.fetch=async(input,init)=>{
 const url=new URL(String(input));external.push(url.hostname)
 if(url.pathname.includes('/oauth/'))return Response.json({access_token:'private',expires_in:3600})
 if(url.hostname==='daily-test.invalid'){
  assert.equal(init?.method||'GET','GET','Saved report repair must not overwrite stored Doxy/call data')
  const team=url.searchParams.get('team')?.replace('eq.','')||'sales'
  if(url.pathname.endsWith('/daily_report_agents'))return Response.json(roster[team])
  if(url.pathname.endsWith('/daily_reports'))return Response.json([{report_data:{crmSource:'bigin',agents:roster[team].map(a=>({name:a.display_name,sales:0,balance:0,doxyTotalSeconds:987}))}}])
  if(url.pathname.endsWith('/aircall_reporting_calls')||url.pathname.endsWith('/aircall_reporting_syncs'))return Response.json([])
 }
 if(url.pathname.endsWith('/users'))return Response.json({users:[{id:'carolina',full_name:'Carolina Fernandes'},{id:'yaneth',full_name:'Yaneth rodriguez'},{id:'alice',full_name:'Alice Strelow'}]})
 if(url.pathname.endsWith('/Pipelines/search')){
  if(failed)return Response.json({code:'INVALID_QUERY'},{status:400})
  const hasPipeline=url.searchParams.get('fields').split(',').includes('Sub_Pipeline')
  return Response.json({data:deals.map(d=>({...d,Pipeline:hasPipeline?d.Pipeline:undefined})),info:{more_records:false}})
 }
 if(url.pathname.includes('/Pipelines/')){details++;const deal=deals.find(d=>url.pathname.endsWith('/'+d.id));return Response.json({data:[{...deal,Associated_Products:[{id:'item',Product:{name:'Semaglutide'},Quantity:1,List_Price:deal.Total_Amount_Payable,Total:deal.Total_Amount_Payable}]}]})}
 throw Error('Unexpected request '+url.pathname)
}
const{config}=await loadConfigFromFile({command:'serve',mode:'development'})
const handlers=new Map();config.plugins.flat(Infinity).find(p=>p?.name==='aircall-agent-report-api').configureServer({middlewares:{use:(path,handler)=>handlers.set(path,handler)}})
async function request(team){const req=Readable.from([]);req.url=`/?mode=saved&team=${team}&from=2026-11-30&to=2026-11-30`;req.method='GET';let body;const res={statusCode:0,setHeader(){},end(text){body=JSON.parse(text)}};await handlers.get('/api/daily-cs-report')(req,res);return {status:res.statusCode,body}}
const sales=await request('sales');assert.equal(sales.status,200);assert.equal(sales.body.agents[0].sales,319.89);assert.equal(sales.body.agents[0].balance,299.89);assert.equal(sales.body.agents[0].doxyTotalSeconds,987);assert.equal(sales.body.agents[0].injections,1);assert.equal(sales.body.crmVersion,3)
assert.equal(sales.body.agents.find(a=>a.name==='Carlos Vargas').sales,1098,'Both user-confirmed deals belong to Carlos in Daily');
assert.equal(sales.body.agents.find(a=>a.name==='Carlos Vargas').injections,2);
const cs=await request('cs');assert.equal(cs.status,200);assert.equal(cs.body.agents[0].sales,634.94,'Alice Bigin ownership maps to Aline roster');assert.equal(cs.body.agents[0].injections,1)
assert.ok(details>=2,'Products must be loaded from full deal records')
failed=true;const unavailable=await request('sales');assert.equal(unavailable.status,500);assert.ok(!unavailable.body.agents,'Failed CRM lookup must not return an apparent zero-sales report')
assert.ok(external.every(host=>!host.includes('hubapi')))
const {dailySalesOwnerOverride}=await import('../api/_lib/daily-attribution.ts');
assert.equal(dailySalesOwnerOverride('7692472000003150583','2026-12-01'),undefined);
assert.equal(dailySalesOwnerOverride('unrelated-deal','2026-11-30'),undefined);
console.log('Daily regression passed: pipeline projection, full product details, aliases, refunds, saved-zero repair, Doxy preservation, and CRM failure handling')
