import assert from 'node:assert/strict'
import { configureBiginReporting, biginReportSearch, biginReportPost, biginReportOwners } from '../api/_lib/bigin-reporting.js'
configureBiginReporting({ BIGIN_API_DOMAIN: 'https://www.zohoapis.com', BIGIN_CLIENT_ID: 'test', BIGIN_CLIENT_SECRET: 'test', BIGIN_REFRESH_TOKEN: 'test' })
const calls = []
globalThis.fetch = async (url) => {
  calls.push(String(url))
  if (String(url).includes('/oauth/')) return Response.json({access_token:'test', expires_in:3600})
  const parsed = new URL(url)
  if (parsed.pathname.endsWith('/users')) return Response.json({users:[{id:'owner',full_name:'Test Seller'}]})
  if (parsed.pathname.endsWith('/Pipelines/search')) {
    assert.ok(parsed.searchParams.get('fields').split(',').includes('Sub_Pipeline'), 'Bigin only returns Pipeline when Sub_Pipeline is requested')
    return Response.json({data:[
    {id:'paid', Owner:{id:'owner'}, Stage:'PAID', Pipeline:'New Leads', Paid_Date:'2026-12-02', Amount:100, Installments:5, Total_Amount_Payable:105, Associated_Products:[{Product_Name:{name:'Semaglutide'}, Quantity:2, List_Price:50}]},
    {id:'refund', Owner:{id:'owner'}, Stage:'Refund', Pipeline:'Customer Service', Paid_Date:'2026-12-02', Total_Amount_Payable:20},
    {id:'outside', Stage:'PAID', Pipeline:'New Leads', Paid_Date:'2026-12-01', Total_Amount_Payable:500},
  ],info:{more_records:false}})
  }
  if (parsed.pathname.endsWith('/Events/search')) {
    assert.match(parsed.searchParams.get('criteria'), /\+00:00/)
    return Response.json({data:[{id:'meeting', Owner:{id:'owner'}, Event_Title:'Canceled consultation',Participants:[{type:'contact',participant:'contact-1'}],Start_DateTime:'2026-12-02T12:00:00+00:00',Created_Time:'2026-12-02T10:00:00+00:00'}],info:{more_records:false}})
  }
  throw new Error('Unexpected external request: '+url)
}
const query = {filterGroups:[{filters:[{propertyName:'paid_date_all_pipelines', value:String(Date.parse('2026-12-02')),highValue:String(Date.parse('2026-12-02'))}]}]}
const deals = await biginReportSearch('deals',query)
assert.equal(deals.length,2)
assert.equal(deals[0].properties.amount,'105')
assert.equal(deals[1].properties.amount,'-20')
assert.equal(deals[1].properties.value_refund,'20')
const associations=await biginReportPost('/associations/deals/line_items/batch/read',{inputs:[{id:'paid'},{id:'refund'}]})
assert.equal(associations.results[0].to.length,1)
assert.equal(associations.results[1].to.length,0)
const item=await biginReportPost('/objects/line_items/batch/read',{inputs:[{id:associations.results[0].to[0].toObjectId}]})
assert.equal(item.results[0].properties.quantity,'2')
assert.equal((await biginReportOwners())[0].firstName,'Test Seller')
const meetings=await biginReportSearch('meetings',query)
assert.equal(meetings[0].properties.hs_meeting_outcome,'CANCELED')
const meetingContacts=await biginReportPost('/associations/meetings/contacts/batch/read',{inputs:[{id:'meeting'}]})
assert.equal(meetingContacts.results[0].to[0].toObjectId,'contact-1')
assert.ok(calls.every(url=>!url.includes('hubapi')))
console.log('Bigin reporting: revenue, refunds, date bounds, products, owners, activities and source isolation passed')
