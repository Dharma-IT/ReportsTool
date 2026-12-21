import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { buildTikTokImport, importRows } from '../api/_lib/tiktok-import.js'

const csv = 'Order ID,SKU ID,Product Name,Variation,Quantity,Order Amount,Order Status,SKU Subtotal After Discount,SKU Subtotal Before Discount\n577776178240721267,1732511222146699601,Berberine,BUY 3 + 2 FREE,2,80,Completed,80,90'
const rows = importRows(buildTikTokImport(csv, '2026-12-20'))
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.addInitScript(() => sessionStorage.setItem('dharma-dashboard-unlocked', 'true'))
  page.setDefaultTimeout(10000)
  const errors = []; const writes = []; let imported = false
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/**', async (route) => {
    const request = route.request(); const url = new URL(request.url())
    if (url.pathname.startsWith('/api/_lib/')) return route.continue()
    let payload = { rows: [] }
    if (url.searchParams.has('dates')) payload = { dates: ['2026-12-20'] }
    else if (url.searchParams.has('month')) payload = { monthly: {
      qty: imported ? 10 : 0, sales: imported ? 80 : 0, shopifyQty: 0, shopifySales: 0,
      tiktokQty: imported ? 10 : 0, tiktokSales: imported ? 80 : 0, meta: 0, google: 0, tiktok: 0,
      cogs: imported ? 50.4 : 0, shipping: imported ? 4.2 : 0, fulfillment: 0, processingSupliful: 0, processingShopify: 0,
    } }
    else if (url.pathname === '/api/shopify/sales' && request.method() === 'POST') {
      const body = request.postDataJSON(); writes.push(body)
      assert.equal(body.mode, 'tiktok-import'); assert.equal(body.date, '2026-12-20'); assert.equal(body.csv, csv)
      imported = true
      payload = { orderCount: 1, quantity: 10, skipped: 0, missingCosts: [] }
    } else if (url.pathname === '/api/shopify/sales') payload = { rows: imported ? rows.sales : [] }
    else if (url.pathname === '/api/shopify/cogs') payload = { rows: imported ? rows.cogs : [] }
    else if (url.pathname === '/api/shopify/orders') payload = { rows: imported ? rows.orders : [] }
    return route.fulfill({ json: payload })
  })
  await page.goto(process.env.TEST_BASE_URL || 'http://127.0.0.1:5190/supplements')
  await page.locator('#supplements-date').fill('2026-12-20')
  await page.getByRole('button', { name: 'View saved', exact: true }).click()
  await page.getByText('No saved report data exists for 2026-12-20.', { exact: true }).waitFor()
  await page.getByLabel('TikTok orders CSV').setInputFiles({ name: 'tiktok.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Import TikTok CSV', exact: true }).click()
  await page.getByText('1 TikTok orders (10 product units) saved for 2026-12-20.', { exact: false }).waitFor()
  assert.equal(writes.length, 1)
  const salesRow = await page.getByRole('row').filter({ hasText: 'TikTok Shop Sales Daily' }).innerText()
  assert.match(salesRow, /10/); assert.match(salesRow, /\$80\.00/)
  const shippingRow = await page.getByRole('row').filter({ hasText: /^Shipping/ }).first().innerText()
  assert.match(shippingRow, /\$4\.20/)
  assert.deepEqual(errors, [])
  console.log('TikTok CSV import browser check passed: selected date, upload, saved rows, quantity, sales, and shipping.')
} finally { await browser.close() }
