import assert from 'node:assert/strict'
import test from 'node:test'
import { bundleSize, parseCsv, buildTikTokImport, importRows, importTikTokCsv } from '../api/_lib/tiktok-import.js'
import { getSavedShopifySales, syncShopifySales, getSavedShopifyMonth, saveProcessingFeeOverride } from '../api/_lib/shopify-sales.js'
import { getSavedShopifyCogs, saveShopifyCogs } from '../api/_lib/shopify-cogs.js'
import { getSavedShopifyOrders } from '../api/_lib/shopify-orders.js'

const headers = ['Order ID', 'SKU ID', 'Product Name', 'Variation', 'Quantity', 'Order Amount', 'Order Status',
  'SKU Subtotal After Discount', 'SKU Subtotal Before Discount', 'Order Refund Amount']
const csv = (rows) => '\uFEFF' + [headers, ...rows.map((row) => headers.map((header) => row[header] ?? ''))]
  .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n')
const line = (overrides = {}) => ({ 'Order ID': '577776178240721267', 'SKU ID': '1732511222146699601',
  'Product Name': 'Berberine Plus', Variation: 'BUY 3 + 2 FREE', Quantity: '2', 'Order Amount': '80',
  'Order Status': 'Completed', 'SKU Subtotal After Discount': '80', 'SKU Subtotal Before Discount': '90', ...overrides })

test('bundle sizes add arbitrary offers and multiply purchased bundles only once', () => {
  for (const [title, variation, expected] of [
    ['Berberine', 'BUY 3 + 2 FREE', 5], ['Berberine', '3 + 1', 4], ['Berberine', '2 + 3 + 1', 6],
    ['Berberine Pack of 3', 'Default', 3], ['Berberine', 'BUY 2 + 1 FREE (Pack of 3)', 3],
    ['Berberine Pack of 5', '1 Botella', 1], ['Berberine', '3 Botellas', 3], ['Berberine', '5 Botella', 5],
    ['Berberine', '2 pack', 2], ['Berberine', 'PACK OF 3', 3], ['Berberine Buy 3, Get 1 FREE', 'Default', 4],
    ['Berberine 1.200mg 60 capsules', 'Default', 1], ['Berberine', 'BUY 1', 1],
  ]) assert.equal(bundleSize(title, variation), expected, `${title} / ${variation}`)
  const result = importRows(buildTikTokImport(csv([line()]), '2026-12-20'))
  assert.equal(result.sales[0].qty, 10)
  assert.equal(result.orders[0].lineitem_quantity, 10)
  assert.equal(result.cogs[0].qty, 10)
  assert.equal(result.cogs[0].subtotal, 50.4)
})

test('CSV preserves large IDs, quoted commas, quotes, and multiline product names', () => {
  const product = 'Berberine, "Plus"\nPack of 3'
  const parsed = parseCsv(csv([line({ 'Product Name': product, Variation: 'Default' })]))
  assert.equal(parsed[0]['Order ID'], '577776178240721267')
  assert.equal(parsed[0]['Product Name'], product)
  assert.equal(importRows(buildTikTokImport(csv([line({ 'Product Name': product, Variation: 'Default' })]), '2026-12-20')).sales[0].qty, 6)
})

test('multi-product TikTok orders get exactly one shipping charge and one order total', () => {
  const result = importRows(buildTikTokImport(csv([line(), line({ 'SKU ID': '22', 'Product Name': 'Detox Tea',
    Variation: 'Pack of 3', Quantity: '4', 'SKU Subtotal After Discount': '0' })]), '2026-12-20'))
  assert.deepEqual(result.sales.map((row) => row.qty), [10, 12])
  assert.deepEqual(result.cogs.map((row) => row.shipping), [4.2, 0])
  assert.equal(result.sales.reduce((sum, row) => sum + (row.total_sales ?? 0), 0), 80)
  assert.equal(result.sales.reduce((sum, row) => sum + row.line_total_sales, 0), 80)
  assert(result.cogs.every((row) => row.processing_shopify === 0 && row.fulfillment_supliful === 0))
})

test('invalid files fail before saving; canceled, fully refunded, and exact duplicate lines are skipped', () => {
  assert.throws(() => parseCsv('wrong,columns\na,b'), /Missing TikTok CSV/)
  assert.throws(() => buildTikTokImport(csv([line({ Quantity: '-1' })]), '2026-12-20'), /quantity/i)
  assert.throws(() => buildTikTokImport(csv([line()]), '2026-02-30'), /date/i)
  assert.throws(() => buildTikTokImport(csv([line(), line({ Quantity: '4' })]), '2026-12-20'), /Conflicting duplicate/)
  const parsed = buildTikTokImport(csv([line(), line(), line({ 'Order ID': '22', 'Order Status': 'Canceled' }),
    line({ 'Order ID': '33', 'Order Refund Amount': '80' })]), '2026-12-20')
  assert.equal(parsed.orders.length, 1)
  assert.equal(parsed.skipped, 3)
})

test('imports persist, reimports do not duplicate, Shopify refreshes preserve TikTok, and all saved views agree', async (t) => {
  const originalEnv = { ...process.env }
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key]
    Object.assign(process.env, originalEnv)
  })
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://database.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test',
    SHOPIFY_STORE_DOMAIN: 'test.myshopify.com', SHOPIFY_API_VERSION: 'test', SHOPIFY_CLIENT_ID: 'test', SHOPIFY_CLIENT_SECRET: 'test' })
  const snapshots = new Map(); let revision = 0; const savedCosts = new Map()
  const shopifyRow = { id: 'shopify:1', qty: 1, total_sales: 10, sales_channel: 'web' }
  snapshots.set('2026-12-20', { report_date: '2026-12-20', updated_at: 'v0', report_data: { rows: [shopifyRow] } })
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input); const method = options.method ?? 'GET'
    if (url.pathname.includes('/oauth/')) return Response.json({ access_token: 'test', expires_in: 3600 })
    if (url.pathname.endsWith('graphql.json')) return Response.json({ data: { orders: { nodes: [], pageInfo: { hasNextPage: false } } } })
    const table = url.pathname.split('/').at(-1)
    if (table === 'supplement_products') return Response.json([{ name: 'Berberine', match_name: 'berberine', unit_cost: 5.04 }])
    if (table === 'shopify_order_line_items') return Response.json([])
    if (table === 'supplements_ads_reports') return Response.json([{ report_date: '2026-12-20' }])
    if (table === 'shopify_cogs_reports') {
      if (method === 'POST') { const body = JSON.parse(options.body); savedCosts.set(body.report_date, body); return new Response(null, { status: 201 }) }
      return Response.json([...savedCosts.values()])
    }
    assert.equal(table, 'shopify_sales_reports')
    const dateFilter = url.searchParams.get('report_date')
    if (method === 'GET') {
      if (dateFilter?.startsWith('eq.')) return Response.json(snapshots.has(dateFilter.slice(3)) ? [snapshots.get(dateFilter.slice(3))] : [])
      if (dateFilter?.startsWith('neq.')) return Response.json([...snapshots.values()].filter((row) => row.report_date !== dateFilter.slice(4))
        .map((row) => ({ report_date: row.report_date, order_ids: row.report_data.tiktok?.orderIds })))
      return Response.json([...snapshots.values()])
    }
    const body = JSON.parse(options.body); const current = snapshots.get(body.report_date)
    if ((method === 'POST' && current) || (method === 'PATCH' && url.searchParams.get('updated_at') !== `eq.${current.updated_at}`)) return Response.json([])
    const record = { ...body, updated_at: `v${++revision}` }; snapshots.set(body.report_date, record)
    return Response.json([record])
  })
  const text = csv([line(), line({ 'SKU ID': '22', 'Product Name': 'Detox Tea', Variation: 'Default', Quantity: '1', 'SKU Subtotal After Discount': '0' })])
  await importTikTokCsv('2026-12-20', text)
  await importTikTokCsv('2026-12-20', text)
  assert.equal(snapshots.get('2026-12-20').report_data.rows.length, 1)
  assert.equal(snapshots.get('2026-12-20').report_data.tiktok.sales.length, 2)
  const sales = await getSavedShopifySales('2026-12-20')
  assert.equal(sales.rows.length, 3)
  assert(sales.rows.every((row) => !row.day || row.day === '2026-12-20'))
  const costs = await getSavedShopifyCogs('2026-12-20')
  assert.equal(costs.rows.reduce((sum, row) => sum + row.shipping, 0), 4.2)
  assert.equal((await getSavedShopifyOrders('2026-12-20')).rows.reduce((sum, row) => sum + row.lineitem_quantity, 0), 11)
  // Imported COGS edits remain saved with the import.
  costs.rows[0].unit_price = 6; costs.rows[0].subtotal = 60
  await saveShopifyCogs('2026-12-20', costs.rows)
  assert.equal((await getSavedShopifyCogs('2026-12-20')).rows[0].unit_price, 6)
  // The source fetch returns no Shopify orders, yet the TikTok data survives.
  assert.equal((await syncShopifySales('2026-12-20')).rows.length, 2)
  assert.equal(snapshots.get('2026-12-20').report_data.tiktok.sales.length, 2)
  const month = await getSavedShopifyMonth('2026-12-20')
  assert.equal(month.monthly.tiktokQty, 11)
  assert.equal(month.monthly.tiktokSales, 80)
  assert.equal(month.monthly.shipping, 4.2)
  await saveProcessingFeeOverride('2026-12-20', 17.43)
  assert.equal((await syncShopifySales('2026-12-20')).processingFeeOverride, 17.43)
  assert.equal((await getSavedShopifyMonth('2026-12-20')).monthly.processingShopify, 17.43)
  await assert.rejects(importTikTokCsv('2026-12-21', text), /already saved on 2026-12-20/)
  assert.equal(snapshots.has('2026-12-21'), false)
  // A later canceled export removes an order imported while it was active.
  await importTikTokCsv('2026-12-20', csv([line({ 'Order Status': 'Canceled' })]))
  assert.equal((await getSavedShopifySales('2026-12-20')).rows.length, 0)
  assert.equal((await getSavedShopifyCogs('2026-12-20')).rows.length, 0)
  assert.equal((await getSavedShopifyOrders('2026-12-20')).rows.length, 0)
})
