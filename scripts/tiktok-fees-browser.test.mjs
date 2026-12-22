import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { buildTikTokImport, importRows } from '../api/_lib/tiktok-import.js'
import { applyTikTokFees } from '../api/_lib/tiktok-fees.js'

const id = '577776178240721267'
const csv = `Order ID,SKU ID,Product Name,Variation,Quantity,Order Amount,Order Status,SKU Subtotal After Discount\n${id},11,Berberine,BUY 1,1,80,Completed,80`
const imported = importRows(buildTikTokImport(csv, '2026-12-20'))
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.addInitScript(() => sessionStorage.setItem('dharma-dashboard-unlocked', 'true'))
  page.setDefaultTimeout(10000)
  const errors = []; const writes = []; let saved = false; let fail = false
  page.on('pageerror', (error) => errors.push(error.message))
  const costs = () => saved ? applyTikTokFees(imported.cogs, { [id]: { shipping: 3.89, processing: 4.45 } }) : imported.cogs
  await page.route('**/api/**', async (route) => {
    const request = route.request(); const url = new URL(request.url())
    if (url.pathname.startsWith('/api/_lib/')) return route.continue()
    let payload = { rows: [] }
    if (url.searchParams.has('dates')) payload = { dates: ['2026-12-20'] }
    else if (url.searchParams.has('month')) payload = { monthly: {
      qty: 1, sales: 80, shopifyQty: 0, shopifySales: 0, tiktokQty: 1, tiktokSales: 80,
      meta: 0, google: 0, tiktok: 0, cogs: 5.04, shipping: saved ? 3.89 : 4.2,
      fulfillment: 0, processingSupliful: 0, processingShopify: saved ? 4.45 : 0,
    } }
    else if (url.pathname === '/api/shopify/sales' && request.method() === 'POST') {
      const body = request.postDataJSON(); writes.push(body)
      assert.equal(body.mode, 'tiktok-fees'); assert.equal(body.date, undefined)
      assert(body.files.settled || body.files.unsettled)
      if (body.files.settled) assert.equal(Buffer.from(body.files.settled.base64, 'base64').toString(), 'settled workbook')
      if (body.files.unsettled) assert.equal(Buffer.from(body.files.unsettled.base64, 'base64').toString(), 'unsettled workbook')
      if (fail) return route.fulfill({ status: 502, json: { message: 'Invalid settled workbook' } })
      saved = true
      payload = { updatedOrders: 1, updatedDates: ['2026-12-20'], unmatched: ['999'], preservedSettled: 0, dateMismatches: [], failures: [] }
    } else if (url.pathname === '/api/shopify/sales') payload = { rows: imported.sales }
    else if (url.pathname === '/api/shopify/cogs') payload = { rows: costs() }
    else if (url.pathname === '/api/shopify/orders') payload = { rows: imported.orders }
    return route.fulfill({ json: payload })
  })
  await page.goto(process.env.TEST_BASE_URL || 'http://127.0.0.1:5190/supplements')
  await page.locator('#supplements-date').fill('2026-12-20')
  await page.getByRole('button', { name: 'View saved', exact: true }).click()
  await page.getByText('Saved sales, orders, COGS data', { exact: false }).waitFor()
  const button = page.getByRole('button', { name: 'Import TikTok fees', exact: true })
  assert.equal(await button.isDisabled(), true)
  assert.match(await page.locator('#tiktok-fee-file-status').innerText(), /0 files selected/)
  await page.getByLabel('TikTok settled fees XLSX').setInputFiles({ name: 'income.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('settled workbook') })
  assert.equal(await button.isEnabled(), true)
  assert.match(await page.locator('#tiktok-fee-file-status').innerText(), /1 file selected/)
  await page.getByLabel('TikTok unsettled fees XLSX').setInputFiles({ name: 'onhold.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('unsettled workbook') })
  assert.equal(await button.isEnabled(), true)
  await page.getByLabel('TikTok settled fees XLSX').setInputFiles([])
  assert.equal(await button.isEnabled(), true)
  await page.getByLabel('TikTok settled fees XLSX').setInputFiles({ name: 'income.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('settled workbook') })
  await page.getByLabel('TikTok unsettled fees XLSX').setInputFiles([])
  assert.equal(await button.isEnabled(), true)
  await page.getByLabel('TikTok unsettled fees XLSX').setInputFiles({ name: 'onhold.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('unsettled workbook') })
  assert.match(await page.locator('#tiktok-fee-file-status').innerText(), /2 files selected/)
  assert.equal(writes.length, 0)
  await button.click()
  await page.getByText('1 orders updated across 1 saved dates.', { exact: false }).waitFor()
  assert.match(await page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Processing Fee', exact: true }) }).innerText(), /\$4\.45/)
  assert.match(await page.getByRole('row').filter({ hasText: /^Net Profit Daily/ }).innerText(), /\$66\.62/)
  await page.getByText('View import details (1)', { exact: true }).click()
  assert.match(await page.locator('.supplements-fee-details pre').innerText(), /Not found: 999/)
  await page.getByRole('button', { name: /COGS & FEE Costs and fees/ }).click()
  assert.equal(await page.getByRole('columnheader', { name: 'Processing Fee', exact: true }).count(), 1)
  assert.equal(await page.getByRole('spinbutton', { name: 'Processing Fee', exact: true }).inputValue(), '4.45')
  await page.screenshot({ path: `${process.env.TEMP}/tiktok-fees-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await button.isVisible(), true)
  await page.getByLabel('TikTok settled fees XLSX').setInputFiles([])
  await button.click()
  await page.waitForFunction(() => !document.querySelector('input[aria-label="TikTok unsettled fees XLSX"]').disabled)
  assert.equal(writes[1].files.settled, undefined)
  assert(writes[1].files.unsettled)
  await page.getByLabel('TikTok settled fees XLSX').setInputFiles({ name: 'income.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('settled workbook') })
  await page.getByLabel('TikTok unsettled fees XLSX').setInputFiles([])
  fail = true; await button.click()
  await page.getByRole('alert').filter({ hasText: 'Invalid settled workbook' }).waitFor()
  assert.equal(writes.length, 3)
  assert(writes[2].files.settled)
  assert.equal(writes[2].files.unsettled, undefined)
  assert.deepEqual(errors, [])
  console.log('TikTok fee browser check passed: either or both files, matched fees, refreshed profit, COGS column, unmatched details, mobile, and failed upload.')
} finally { await browser.close() }
