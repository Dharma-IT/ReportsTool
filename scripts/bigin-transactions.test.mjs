import test from 'node:test'
import assert from 'node:assert/strict'
import { getBiginTransactions, validateTransactionQuery, mapBiginItems } from '../api/_lib/bigin-transactions.js'
import { biginRevenueCents, isBiginRevenueDeal } from '../api/_lib/bigin-revenue.js'
const query = overrides => new URLSearchParams({ from: '2026-11-01', to: '2026-11-21', pipeline: 'New Leads', ...overrides })

test('new native Bigin deals appear on refresh without an import mapping or double-counted installments', async () => {
  const original = globalThis.fetch
  const env = { BIGIN_API_DOMAIN: 'https://www.zohoapis.com', BIGIN_CLIENT_ID: 'native-record-test', BIGIN_CLIENT_SECRET: 'secret', BIGIN_REFRESH_TOKEN: 'refresh' }
  const native = { id: 'new-bigin-only-record', Stage: 'PAID', Paid_Date: '2026-11-20', Amount: 100, Total_Amount_Payable: 106, Installments: 6, Owner: { name: 'New agent' }, Contact_Name: { id: 'existing-contact' } }
  let saved = false
  globalThis.fetch = async url => {
    if (String(url).includes('/oauth/')) return Response.json({ access_token: 'private-token', expires_in: 3600 })
    if (String(url).includes('/Contacts?')) return Response.json({ data: [{ id: 'existing-contact', Full_Name: 'Existing Contact' }] })
    return Response.json({ data: saved ? [native] : [], info: { more_records: false } })
  }
  try {
    assert.equal((await getBiginTransactions(query({}), env)).rows.length, 0)
    saved = true
    const result = await getBiginTransactions(query({}), env)
    assert.equal(result.rows.length, 1)
    assert.equal(isBiginRevenueDeal(result.rows[0]), true)
    assert.equal(biginRevenueCents(result.rows[0]), 10600)
    assert.deepEqual(result.rows[0].dataIssues, [])
  } finally { globalThis.fetch = original }
})

test('blank data is flagged, explicit zero is valid, and malformed money stops inaccurate totals', async () => {
  const original = globalThis.fetch
  const env = { BIGIN_API_DOMAIN: 'https://www.zohoapis.com', BIGIN_CLIENT_ID: 'record-quality-test', BIGIN_CLIENT_SECRET: 'secret', BIGIN_REFRESH_TOKEN: 'refresh' }
  let amount = null, installments = 6, totalPayable = 6
  globalThis.fetch = async url => {
    if (String(url).includes('/oauth/')) return Response.json({ access_token: 'private-token', expires_in: 3600 })
    return Response.json({ data: [{ id: 'native', Stage: 'PAID', Paid_Date: '2026-11-20', Amount: amount, Total_Amount_Payable: totalPayable, Installments: installments }], info: { more_records: false } })
  }
  try {
    const blank = (await getBiginTransactions(query({}), env)).rows[0]
    assert.equal(blank.dataIssues.length, 3)
    assert.equal(biginRevenueCents(blank), 600)
    totalPayable = 0
    amount = 0
    assert.equal((await getBiginTransactions(query({}), env)).rows[0].dataIssues.length, 2)
    assert.equal(biginRevenueCents((await getBiginTransactions(query({}), env)).rows[0]), 0)
    totalPayable = null
    await assert.rejects(getBiginTransactions(query({}), env), /Total Amount Payable/)
    totalPayable = 'invalid'
    await assert.rejects(getBiginTransactions(query({}), env), /Total Amount Payable/)
    totalPayable = 106
    amount = 'not money'
    await assert.rejects(getBiginTransactions(query({}), env), /invalid Amount/)
    amount = 100
    installments = 'not money'
    await assert.rejects(getBiginTransactions(query({}), env), /invalid Installments/)
  } finally { globalThis.fetch = original }
})
test('validates dates, pipeline allowlist, and search page limit', () => {
  for (const overrides of [{from:'2026-02-30'},{from:'2026-11-22'},{pipeline:'Other'},{page:'11'},{page:'1.5'}]) assert.throws(() => validateTransactionQuery(query(overrides)))
  assert.equal(validateTransactionQuery(query({})).page, 1)
})
test('keeps only PAID deals in range and enriches associated contacts without exposing OAuth tokens', async () => {
  const original = globalThis.fetch
  const env = {BIGIN_API_DOMAIN:'https://www.zohoapis.com',BIGIN_CLIENT_ID:'test',BIGIN_CLIENT_SECRET:'secret',BIGIN_REFRESH_TOKEN:'refresh'}
  globalThis.fetch = async url => {
    if (String(url).includes('/oauth/')) return Response.json({access_token:'private-token',expires_in:3600})
    if (String(url).includes('/Contacts?')) return Response.json({data:[{id:'contact',Full_Name:'Test Contact',Phone:'123',Email:'test@example.com'}]})
    assert.equal(new URL(url).searchParams.get('criteria'), '(((Pipeline:equals:New Leads)and(Stage:equals:PAID))and(Paid_Date:between:2026-11-01,2026-11-21))')
    return Response.json({data:[{id:'1',Stage:'PAID',Paid_Date:'2026-11-01',Amount:100.25,Total_Amount_Payable:100.25,Contact_Name:{id:'contact'}},{id:'2',Stage:'LOST',Paid_Date:'2026-11-01'},{id:'3',Stage:'PAID',Paid_Date:'2026-10-31'},{id:'4',Stage:'PAID',Paid_Date:null}],info:{more_records:false}})
  }
  try {
    const result = await getBiginTransactions(query({}), env)
    assert.equal(result.rows.length,1)
    assert.equal(result.rows[0].phone,'123')
    assert.equal(result.rows[0].amount,100.25)
    assert.equal(JSON.stringify(result).includes('private-token'),false)
    globalThis.fetch = async () => Response.json({data:[],info:{more_records:true}})
    await assert.rejects(getBiginTransactions(query({page:'10'}),env), /2,000-record/)
  } finally {globalThis.fetch = original}
})

test('maps linked product rows and discounts without inventing missing item details', () => {
  const deal = {id:'1',Paid_Date:'2026-11-20',Amount:40,Installments:15,Associated_Products:[{id:'a',Product:{name:'Product A'},List_Price:20,Quantity:2,Discount:10,Total:36},{id:'b',Product:{name:'Product B'},List_Price:4,Quantity:1,Discount_Amount:0,Total:4}]}
  const items = mapBiginItems(deal,{First_Name:'Test',Last_Name:'Contact'})
  assert.equal(items.length,2)
  assert.equal(items[0].discount,4)
  assert.equal(items[0].installmentFee,15)
  assert.equal(items[0].firstName,'Test')
  assert.equal(items[1].amount,40)
  const fallback = mapBiginItems({id:'2',Product:'Vitamins, daily'})
  assert.equal(fallback.length,1)
  assert.equal(fallback[0].quantity,null)
  assert.equal(fallback[0].unitPrice,null)
  assert.equal(mapBiginItems({id:'3'}).length,0)
  assert.throws(()=>mapBiginItems({id:'4',$has_more:{Associated_Products:true}}),/incomplete/)
})

test('separates semicolon-delimited Product fields into individual rows with shared deal details', () => {
  const rows = mapBiginItems({
    id: 'subscriptions', Paid_Date: '2026-11-23', Deal_Name: 'Subscription sale',
    Owner: { name: 'Agent' }, Amount: 149.31, Installments: 8.96,
    Product: ' Subscription - Apple Cider Vinegar; Subscription - Berberine; ; ',
  }, { First_Name: 'Test', Last_Name: 'Contact' })
  assert.deepEqual(rows.map(row => row.name), ['Subscription - Apple Cider Vinegar', 'Subscription - Berberine'])
  assert.equal(new Set(rows.map(row => row.id)).size, 2)
  for (const row of rows) {
    assert.equal(row.dealId, 'subscriptions')
    assert.equal(row.paidDate, '2026-11-23')
    assert.equal(row.owner, 'Agent')
    assert.equal(row.firstName, 'Test')
    assert.equal(row.amount, 149.31)
    assert.equal(row.installmentFee, 8.96)
    assert.equal(row.unitPrice, null)
    assert.equal(row.quantity, null)
    assert.equal(row.discount, null)
    assert.equal(row.itemAmount, null)
  }
  assert.deepEqual(mapBiginItems({ id: 'empty', Product: ' ; ; ' }), [])
  const linked = mapBiginItems({ id: 'linked', Product: 'Ignore; fallback', Associated_Products: [{ id: 'p', Product: { name: 'Single; product, name' }, List_Price: 10, Quantity: 1, Total: 10 }] })
  assert.equal(linked.length, 1)
  assert.equal(linked[0].name, 'Single; product, name')
})
