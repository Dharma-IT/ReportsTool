import assert from 'node:assert/strict'
import test from 'node:test'
import ExcelJS from 'exceljs'
import { parseTikTokFees, applyTikTokFees, importTikTokFeeFiles } from '../api/_lib/tiktok-fees.js'
import { importTikTokCsv } from '../api/_lib/tiktok-import.js'
import { getSavedShopifyCogs } from '../api/_lib/shopify-cogs.js'
import { getSavedShopifyMonth, getSavedShopifySales, saveProcessingFeeOverride } from '../api/_lib/shopify-sales.js'

const id = '577776178240721267'
const other = '577776178240721268'
const layouts = {
  settled: { sheet: 'Order details', header: 1, type: 'F', id: 'G', date: 'L', sku: 'H', shipping: 'U', fee: 'BR' },
  unsettled: { sheet: 'Unsettled order and adjustment', header: 5, type: 'A', id: 'B', date: 'G', sku: 'J', shipping: 'T', fee: 'AP' },
}
async function workbook(source, rows) {
  const layout = layouts[source]; const w = new ExcelJS.Workbook(); const s = w.addWorksheet(layout.sheet)
  const header = s.getRow(layout.header)
  for (const [key, label] of Object.entries({ type: 'Transaction type', id: 'Order/Adjustment ID', date: 'Order created date',
    shipping: source === 'settled' ? 'Shipping' : 'Est. shipping', fee: source === 'settled' ? 'Fees' : 'Est. fees' })) header.getCell(layout[key]).value = label
  rows.forEach((input, i) => {
    const row = s.getRow(layout.header + i + 1)
    const data = { type: 'Order', id, date: '2026/12/20', sku: '1732511222146699601', shipping: '-4.48', fee: '-29.20', ...input }
    for (const [key, col] of Object.entries(layout)) if (!['sheet', 'header'].includes(key)) row.getCell(col).value = data[key]
  })
  return Buffer.from(await w.xlsx.writeBuffer())
}
const file = async (source, rows) => ({ base64: (await workbook(source, rows)).toString('base64') })
const pair = async (settled, unsettled) => ({ settled: await file('settled', settled), unsettled: await file('unsettled', unsettled) })

test('reads mapped columns and different header rows; preserves long IDs and signs', async () => {
  for (const source of Object.keys(layouts)) {
    const result = await parseTikTokFees(await workbook(source, [{}, { sku: '22', shipping: '1.00', fee: '2' },
      { type: 'Logistics reimbursement', id: '99' }]), source)
    assert.deepEqual(result.orders.get(id), { source, createdDate: '2026-12-20', shipping: 3.48, processing: 27.2 })
    assert.equal(result.orders.size, 1); assert.equal(result.skipped, 1)
  }
})

test('skips identical rows, accepts zero, and rejects malformed data and wrong workbooks', async () => {
  const result = await parseTikTokFees(await workbook('unsettled', [{ shipping: 0, fee: 0 }, { shipping: 0, fee: 0 }]), 'unsettled')
  assert.equal(result.skipped, 1); assert.equal(result.orders.get(id).shipping, 0)
  for (const [input, pattern] of [[{ fee: 'oops' }, /Invalid fees/], [{ shipping: null }, /Missing shipping/],
    [{ id: Number(id) }, /rounded order ID/], [{ date: '2026/02/30' }, /Invalid order created date/]]) {
    await assert.rejects(parseTikTokFees(await workbook('settled', [input]), 'settled'), pattern)
  }
  await assert.rejects(parseTikTokFees(await workbook('settled', [{}]), 'unsettled'), /must contain/)
  const w = new ExcelJS.Workbook(); w.addWorksheet('Order details')
  await assert.rejects(parseTikTokFees(Buffer.from(await w.xlsx.writeBuffer()), 'settled'), /expected order/)
  await assert.rejects(parseTikTokFees(Buffer.from('not excel'), 'settled'), /Unable to read/)
})

test('charges each order once across multiple products and recalculates totals', () => {
  const row = { id: `tiktok:${id}:1`, subtotal: 10, shipping: 4.2, fulfillment_supliful: 2, processing_supliful: 1, processing_shopify: 0 }
  const rows = applyTikTokFees([row, { ...row, id: `tiktok:${id}:2`, subtotal: 5, shipping: 0 }], { [id]: { shipping: 3.48, processing: 27.2 } })
  assert.deepEqual(rows.map((r) => r.shipping), [3.48, 0])
  assert.deepEqual(rows.map((r) => r.processing_shopify), [27.2, 0])
  assert.deepEqual(rows.map((r) => r.total), [43.68, 8])
})

function database(t) {
  const original = { ...process.env }
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://database.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test' })
  t.after(() => { for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key]; Object.assign(process.env, original) })
  const snapshots = new Map(); let revision = 0; const failDates = new Set()
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input); const method = options.method ?? 'GET'; const table = url.pathname.split('/').at(-1)
    if (table === 'supplement_products' || table === 'shopify_cogs_reports' || table === 'supplements_ads_reports') return Response.json([])
    assert.equal(table, 'shopify_sales_reports')
    const filter = url.searchParams.get('report_date')
    if (method === 'GET') {
      if (filter?.startsWith('eq.')) return Response.json(snapshots.has(filter.slice(3)) ? [snapshots.get(filter.slice(3))] : [])
      if (filter?.startsWith('neq.')) return Response.json([...snapshots.values()].filter((r) => r.report_date !== filter.slice(4))
        .map((r) => ({ report_date: r.report_date, order_ids: r.report_data.tiktok?.orderIds })))
      return Response.json([...snapshots.values()])
    }
    const body = JSON.parse(options.body)
    if (failDates.has(body.report_date)) return Response.json({ message: 'Simulated database outage' }, { status: 500 })
    snapshots.set(body.report_date, { ...body, updated_at: `v${++revision}` })
    return Response.json([snapshots.get(body.report_date)])
  })
  return { snapshots, failDates }
}
const csv = (orderId = id, extra = false) => 'Order ID,SKU ID,Product Name,Variation,Quantity,Order Amount,Order Status,SKU Subtotal After Discount\n'
  + `${orderId},11,Berberine,BUY 1,1,80,Completed,80\n` + (extra ? `${orderId},22,Detox Tea,BUY 1,1,80,Completed,0` : '')

test('two files match across saved dates; settled wins; reruns and order reimports preserve fees', async (t) => {
  const { snapshots } = database(t)
  await importTikTokCsv('2026-12-19', csv(id, true))
  await importTikTokCsv('2026-12-20', csv(other))
  const files = await pair([{}], [{ fee: '-99' }, { id: other, shipping: '0', fee: '-5' }, { id: '999' }])
  const result = await importTikTokFeeFiles(files)
  assert.equal(result.updatedOrders, 2); assert.deepEqual(result.updatedDates, ['2026-12-19', '2026-12-20'])
  assert.deepEqual(result.unmatched, ['999']); assert.deepEqual(result.failures, [])
  assert.deepEqual(result.dateMismatches, [{ orderId: id, reportDate: '2026-12-19', createdDate: '2026-12-20' }])
  const costs = (await getSavedShopifyCogs('2026-12-19')).rows
  assert.deepEqual(costs.map((r) => r.shipping), [4.48, 0])
  assert.deepEqual(costs.map((r) => r.processing_shopify), [29.2, 0])
  await importTikTokFeeFiles(files)
  await importTikTokCsv('2026-12-19', csv(id, true))
  assert.deepEqual((await getSavedShopifyCogs('2026-12-19')).rows, costs)
  const month = (await getSavedShopifyMonth('2026-12-20')).monthly
  assert.equal(month.shipping, 4.48); assert.equal(month.processingShopify, 34.2)
  assert.equal(month.sales, 160)
  assert.equal(snapshots.size, 2)
  // A later export must not downgrade an already settled order to an estimate.
  const later = await importTikTokFeeFiles(await pair([{ id: '888' }], [{ fee: '-100' }]))
  assert.equal(later.preservedSettled, 1)
  assert.equal((await getSavedShopifyCogs('2026-12-19')).rows[0].processing_shopify, 29.2)
})

test('estimates are replaced when settled data arrives, including zero amounts', async (t) => {
  database(t); await importTikTokCsv('2026-12-20', csv())
  await importTikTokFeeFiles(await pair([{ id: '888' }], [{}]))
  assert.equal((await getSavedShopifyCogs('2026-12-20')).rows[0].processing_shopify, 29.2)
  await importTikTokFeeFiles(await pair([{ shipping: 0, fee: 0 }], [{ fee: '-100' }]))
  const cost = (await getSavedShopifyCogs('2026-12-20')).rows[0]
  assert.equal(cost.processing_shopify, 0); assert.equal(cost.shipping, 0); assert.equal(cost.total, 5.04)
})

test('either file alone updates matching orders, and an empty upload is rejected', async (t) => {
  database(t)
  await importTikTokCsv('2026-12-20', csv())
  await assert.rejects(importTikTokFeeFiles({}), /at least one/)
  await assert.rejects(importTikTokFeeFiles(), /at least one/)
  const estimate = await importTikTokFeeFiles({ unsettled: await file('unsettled', [{ fee: '-8' }]) })
  assert.equal(estimate.updatedOrders, 1); assert.equal(estimate.settledOrders, 0)
  assert.equal((await getSavedShopifyCogs('2026-12-20')).rows[0].processing_shopify, 8)
  const settled = await importTikTokFeeFiles({ settled: await file('settled', [{ fee: '-5' }]) })
  assert.equal(settled.updatedOrders, 1); assert.equal(settled.unsettledOrders, 0)
  assert.equal((await getSavedShopifyCogs('2026-12-20')).rows[0].processing_shopify, 5)
})

test('daily processing fee overrides persist through imports, replace monthly fees once, and accept zero', async (t) => {
  const { snapshots } = database(t)
  await importTikTokCsv('2026-12-19', csv())
  await importTikTokCsv('2026-12-20', csv(other))
  await importTikTokFeeFiles(await pair([{}], [{ id: other, fee: '-5' }]))
  await saveProcessingFeeOverride('2026-12-19', '17.43')
  assert.equal((await getSavedShopifySales('2026-12-19')).processingFeeOverride, 17.43)
  assert.equal((await getSavedShopifyMonth('2026-12-20')).monthly.processingShopify, 22.43)
  await importTikTokCsv('2026-12-19', csv())
  await importTikTokFeeFiles({ settled: await file('settled', [{ fee: '-99' }]) })
  assert.equal((await getSavedShopifyMonth('2026-12-20')).monthly.processingShopify, 22.43)
  assert.equal((await getSavedShopifyCogs('2026-12-19')).rows[0].processing_shopify, 99)
  await saveProcessingFeeOverride('2026-12-19', 0)
  assert.equal((await getSavedShopifyMonth('2026-12-20')).monthly.processingShopify, 5)
  assert.equal((await getSavedShopifySales('2026-12-19')).processingFeeOverride, 0)
  for (const bad of ['', 'invalid', null, Infinity, {}, []]) await assert.rejects(saveProcessingFeeOverride('2026-12-19', bad), /valid processing fee/)
  assert.equal(snapshots.get('2026-12-19').report_data.processingFeeOverride, 0)
})

test('unmatched imports create no orders; invalid second file saves nothing; partial failures are explicit', async (t) => {
  const { snapshots, failDates } = database(t)
  const files = await pair([{}], [{ id: other }])
  assert.equal((await importTikTokFeeFiles(files)).unmatched.length, 2)
  assert.equal(snapshots.size, 0)
  await importTikTokCsv('2026-12-19', csv()); await importTikTokCsv('2026-12-20', csv(other))
  await assert.rejects(importTikTokFeeFiles({ ...files, unsettled: { base64: 'invalid' } }), /Unable to read/)
  assert.equal(snapshots.get('2026-12-19').report_data.tiktok.fees[id], undefined)
  failDates.add('2026-12-20')
  const result = await importTikTokFeeFiles(files)
  assert.equal(result.updatedOrders, 1); assert.deepEqual(result.updatedDates, ['2026-12-19'])
  assert.deepEqual(result.failures, [{ date: '2026-12-20', message: 'Simulated database outage' }])
  failDates.clear()
  assert.equal((await importTikTokFeeFiles(files)).updatedOrders, 2)
})
