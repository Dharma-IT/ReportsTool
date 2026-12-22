import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.addInitScript(() => sessionStorage.setItem('dharma-dashboard-unlocked', 'true'))
  page.setDefaultTimeout(10000)
  const errors = []; const writes = []; let override = null; let fail = false
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/**', async (route) => {
    const request = route.request(); const url = new URL(request.url())
    if (url.pathname.startsWith('/api/_lib/')) return route.continue()
    let payload = { rows: [] }
    if (url.searchParams.has('dates')) payload = { dates: ['2026-12-20'] }
    else if (url.searchParams.has('month')) payload = { monthly: {
      qty: 2, sales: 1500, shopifyQty: 2, shopifySales: 1500, tiktokQty: 0, tiktokSales: 0,
      meta: 0, google: 0, tiktok: 0, cogs: 30, shipping: 10, fulfillment: 0,
      processingSupliful: 0, processingShopify: 22.57 + (override ?? 17.43),
    } }
    else if (url.pathname === '/api/shopify/sales' && request.method() === 'POST') {
      const body = request.postDataJSON(); writes.push(body)
      assert.equal(body.mode, 'processing-fee-override'); assert.equal(body.date, '2026-12-20')
      if (fail) return route.fulfill({ status: 502, json: { message: 'Unable to save processing fee' } })
      override = Number(body.value)
      payload = { date: body.date, processingFeeOverride: override }
    } else if (url.pathname === '/api/shopify/sales') payload = { rows: [{ id: '1', qty: 1, total_sales: 1000, sales_channel: 'web' }], processingFeeOverride: override }
    else if (url.pathname === '/api/shopify/cogs') payload = { rows: [{ id: '1', subtotal: 20, shipping: 5, fulfillment_supliful: 0, processing_supliful: 0, processing_shopify: 17.43 }] }
    return route.fulfill({ json: payload })
  })
  await page.goto(process.env.TEST_BASE_URL || 'http://127.0.0.1:5190/supplements')
  await page.locator('#supplements-date').fill('2026-12-20')
  const load = page.getByRole('button', { name: 'View saved', exact: true })
  await load.click()
  const amount = page.getByRole('button', { name: 'Edit Processing Fee', exact: true })
  const editor = page.getByRole('textbox', { name: 'Processing Fee amount', exact: true })
  await amount.waitFor()
  assert.equal(await amount.innerText(), '$17.43')
  assert.equal(await amount.evaluate((el) => getComputedStyle(el).borderTopWidth), '0px')
  await amount.click()
  await editor.fill('50')
  assert.equal(await editor.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
  await editor.press('Enter')
  await page.waitForFunction(() => document.querySelector('[aria-label="Edit Processing Fee"]')?.textContent === '$50.00')
  assert.match(await page.getByRole('row').filter({ hasText: /^Net Profit Daily/ }).innerText(), /\$925\.00/)
  assert.match(await page.getByRole('row').filter({ hasText: /^Net Profit Monthly/ }).innerText(), /\$1,387\.43/)
  await load.click()
  await amount.waitFor()
  assert.equal(await amount.innerText(), '$50.00')
  await amount.click(); await editor.fill('75'); await editor.press('Escape')
  assert.equal(writes.length, 1); assert.equal(await amount.innerText(), '$50.00')
  fail = true
  await amount.click(); await editor.fill('99'); await editor.press('Enter')
  await page.getByRole('alert').filter({ hasText: 'Unable to save processing fee' }).waitFor()
  assert.equal(await amount.innerText(), '$50.00')
  fail = false
  await amount.click(); await editor.fill('0')
  await page.getByRole('rowheader', { name: 'Processing Fee', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Edit Processing Fee"]')?.textContent === '$0.00')
  assert.match(await page.getByRole('row').filter({ hasText: /^Net Profit Daily/ }).innerText(), /\$975\.00/)
  await load.click(); await amount.waitFor()
  assert.equal(await amount.innerText(), '$0.00')
  await amount.click(); await editor.fill(''); await editor.press('Enter')
  await page.getByRole('alert').filter({ hasText: 'Enter a valid processing fee amount.' }).waitFor()
  assert.equal(writes.length, 3); assert.equal(await amount.innerText(), '$0.00')
  assert.deepEqual(errors, [])
  console.log('Processing fee browser check passed: plain amount styling, Enter/blur save, persistence, zero, cancellation, failed saves, and daily/monthly profit.')
} finally { await browser.close() }
