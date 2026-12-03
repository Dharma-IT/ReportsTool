import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { databaseQuery } from './aircall-ledger-admin.mjs'

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:5179'
const date = '2099-12-29'
const existing = await databaseQuery(`select report_date from missed_call_reports where report_date='${date}'`,true)
assert.equal(existing.length,0,'Test date must be unoccupied')
let browser
try {
  await databaseQuery(`insert into missed_call_reports(report_date,state,payload) values('${date}','ready','{"calls":[{"id":990001,"clientNumber":"+15550000001","contacts":[{"id":"123","name":"Test Client","email":"test@example.com"}]},{"id":990002,"clientNumber":"+15550000002"}],"leadManagementMembers":["William Carcamo","Laura Sanchez"]}')`)
  browser = await chromium.launch({headless:true})
  const dashboard = await browser.newPage({viewport:{width:1440,height:1000}})
  await dashboard.addInitScript(() => sessionStorage.setItem('dharma-dashboard-unlocked','true'))
  let aircallFetches=0
  dashboard.on('request',request=>{if(request.url().includes('/api/aircall-unanswered')) aircallFetches++})
  await dashboard.goto(`${base}/missed-calls`)
  await dashboard.getByRole('button',{name:'Fetch',exact:true}).waitFor()
  assert.equal(aircallFetches,0,'No automatic Aircall fetch')
  await dashboard.locator('input[type=date]').fill(date)
  await dashboard.getByRole('button',{name:'View',exact:true}).click()
  await dashboard.getByText('Test Client',{exact:false}).waitFor()
  await dashboard.getByLabel('Assign all calls to',{exact:true}).selectOption('William Carcamo')
  await dashboard.getByText('Saved to shared report',{exact:true}).waitFor()
  await dashboard.getByRole('button',{name:'Task Link',exact:true}).click()
  const url = await dashboard.getByLabel('Shared table link',{exact:true}).inputValue()
  const context = await browser.newContext()
  const shared = await context.newPage({viewport:{width:1440,height:1000}})
  await shared.goto(url)
  const statusLabel = 'Follow-up status for +15550000001, call 990001'
  await shared.getByLabel(statusLabel,{exact:true}).waitFor()
  assert.equal(await shared.getByRole('navigation').count(),0,'Shared page must omit navigation')
  assert.equal(await shared.getByRole('button',{name:'Fetch',exact:true}).count(),0)
  assert.equal(await shared.getByLabel('Assigned to for +15550000001, call 990001',{exact:true}).inputValue(),'William Carcamo')
  await shared.getByLabel(statusLabel,{exact:true}).selectOption('called')
  await shared.getByText('Saved to shared report',{exact:true}).waitFor()
  await dashboard.waitForFunction(label=>document.querySelector(`select[aria-label="${label}"]`)?.value==='called',statusLabel,{timeout:15000})
  await dashboard.getByLabel('Assigned to for +15550000001, call 990001',{exact:true}).selectOption('Laura Sanchez')
  await shared.waitForFunction(()=>document.querySelector('select[aria-label="Assigned to for +15550000001, call 990001"]')?.value==='Laura Sanchez',null,{timeout:15000})
  const saved = await (await fetch(`${base}/api/aircall-unanswered?date=${date}`,{method:'POST'})).json()
  assert.equal(saved.calls[0].status,'called','Viewing date must preserve status')
  assert.equal(saved.calls[0].assignedTo,'Laura Sanchez','Viewing date must preserve assignment')
  const token = new URLSearchParams(new URL(url).hash.slice(1)).get('token')
  const scoped = await (await fetch(`${base}/api/missed-call-reports?token=${token}&date=2099-01-01`)).json()
  assert.equal(scoped.reportDate,date,'Token must stay scoped to original report')
  assert.equal(scoped.shareToken,undefined,'Shared response must not disclose admin sharing metadata')
  const blocked = await fetch(`${base}/api/missed-call-reports?token=${token}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:['990001'],field:'clientNumber',value:'wrong'})})
  assert.equal(blocked.status,400,'Shared editor cannot change immutable columns')
  const bad = await fetch(`${base}/api/missed-call-reports?token=00000000-0000-0000-0000-000000000000`)
  assert.equal(bad.status,404)
  await dashboard.getByRole('button',{name:'Change history',exact:true}).click()
  await dashboard.getByText('shared link',{exact:true}).waitFor()
  await dashboard.reload()
  await dashboard.locator('input[type=date]').fill(date)
  await dashboard.getByRole('button',{name:'View',exact:true}).waitFor()
  console.log('Passed: manual fetching, View saved date, bulk assignments, shared table scope, two-way sync, immutable data, edit history, persistence.')
} finally {
  await browser?.close()
  await databaseQuery(`delete from missed_call_report_changes where report_date='${date}'; delete from missed_call_reports where report_date='${date}';`)
}
