import { getSupplementProducts, findSupplementProductCost } from './supplement-products.js'
import { updateSupplementSnapshot, assertTikTokOrdersNotOnOtherDates } from './supplements-report-store.js'
import { tikTokOrderShipping } from './supplements-channel.js'
import { applyTikTokFees } from './tiktok-fees.js'

const money = (value) => Math.round((value + Number.EPSILON) * 100) / 100

export function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false
  text = String(text).replace(/^\uFEFF/, '')
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++ }
      else if (!field || quoted) quoted = !quoted
      else throw new Error('Invalid CSV quoting')
    } else if (char === ',' && !quoted) { row.push(field.trim()); field = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field.trim()); if (row.some(Boolean)) rows.push(row)
      row = []; field = ''
    } else field += char
  }
  if (quoted) throw new Error('CSV contains an unfinished quoted field')
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row)
  const headers = rows.shift() ?? []
  for (const required of ['Order ID', 'SKU ID', 'Product Name', 'Variation', 'Quantity', 'Order Amount', 'Order Status', 'SKU Subtotal After Discount']) {
    if (!headers.includes(required)) throw new Error(`Missing TikTok CSV column: ${required}`)
  }
  return rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`CSV row ${index + 2} has the wrong number of columns`)
    return Object.fromEntries(headers.map((header, i) => [header, values[i]]))
  })
}

function bundleIn(value) {
  const text = String(value || '')
  const addition = text.match(/\b\d+\s*\+\s*\d+(?:\s*\+\s*\d+)*/)
  if (addition) return addition[0].split('+').reduce((sum, n) => sum + Number(n.trim()), 0)
  const buyGet = text.match(/\bbuy\s*(\d+)\s*,?\s*get\s*(\d+)/i)
  if (buyGet) return Number(buyGet[1]) + Number(buyGet[2])
  const pack = text.match(/\bpack\s*of\s*(\d+)\b/i) || text.match(/\b(\d+)\s*(?:packs?|bottles?|botellas?|units?)\b/i)
  if (pack) return Number(pack[1])
  const buy = text.match(/\bbuy\s*(\d+)\b/i)
  return buy ? Number(buy[1]) : null
}

export function bundleSize(product, variation) {
  // The selected SKU variation takes precedence over the listing title.
  const size = bundleIn(variation) ?? bundleIn(product) ?? 1
  if (!Number.isSafeInteger(size) || size < 1 || size > 1000) throw new Error('Invalid product bundle size')
  return size
}

function number(value, label, optional = false) {
  if (optional && !value) return 0
  const result = Number(String(value).replace(/[$,]/g, ''))
  if (!String(value).trim() || !Number.isFinite(result) || result < 0) throw new Error(`Invalid ${label}`)
  return result
}

export function buildTikTokImport(csv, date, products = []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '2026-09-01'
    || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Choose a valid report date')
  const orders = new Map(); const seen = new Map(); const excludedOrders = new Set(); let skipped = 0
  for (const row of parseCsv(csv)) {
    if (/cancel|unpaid|awaiting payment/i.test(`${row['Order Status']} ${row['Order Substatus']}`)) {
      if (!/^\d+$/.test(row['Order ID'])) throw new Error('Each row needs a valid order ID')
      excludedOrders.add(row['Order ID']); skipped++; continue
    }
    const orderId = row['Order ID']; const sku = row['SKU ID']; const product = row['Product Name']
    if (!/^\d+$/.test(orderId) || !/^\d+$/.test(sku) || !product) throw new Error('Each row needs a valid order ID, SKU ID, and product name')
    const id = `tiktok:${orderId}:${sku}`
    const fingerprint = JSON.stringify(row)
    if (seen.has(id)) {
      if (seen.get(id) !== fingerprint) throw new Error(`Conflicting duplicate SKU rows in TikTok order ${orderId}`)
      skipped++; continue
    }
    seen.set(id, fingerprint)
    const quantity = number(row.Quantity, 'quantity')
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Quantity must be a positive whole number')
    const qty = quantity * bundleSize(product, row.Variation)
    const gross = number(row['SKU Subtotal Before Discount'], 'SKU gross sales', true)
    const net = number(row['SKU Subtotal After Discount'], 'SKU net sales')
    const total = number(row['Order Amount'], 'order amount')
    const refund = number(row['Order Refund Amount'], 'refund amount', true)
    const unitCost = /\bberberine\b/i.test(product) ? 5.04 : /\bslim\s*boost\b/i.test(product) ? 16
      : /\bdetox tea\b/i.test(product) ? 3 : findSupplementProductCost(product, products)
    const item = { id, orderId, sku, product, variation: row.Variation, quantity, qty, gross, net, total, refund, unitCost }
    const order = orders.get(orderId) ?? []
    if (order.some((line) => line.total !== total)) throw new Error(`Inconsistent totals in TikTok order ${orderId}`)
    order.push(item); orders.set(orderId, order)
  }
  const eligible = [...orders.values()].filter((lines) => {
    const refunded = lines[0].total > 0 && Math.max(...lines.map((line) => line.refund)) >= lines[0].total
    if (refunded || excludedOrders.has(lines[0].orderId)) {
      skipped += lines.length; excludedOrders.add(lines[0].orderId); return false
    }
    return true
  })
  if (!eligible.length && !excludedOrders.size) throw new Error('No eligible TikTok orders found in the CSV')
  return { orders: eligible, excludedOrders: [...excludedOrders], skipped, date }
}

export function importRows(parsed) {
  const sales = []; const cogs = []; const orders = []; const missing = new Set()
  for (const lines of parsed.orders) for (const [index, item] of lines.entries()) {
    const first = index === 0
    const { id, orderId, sku, product, qty, gross, net, unitCost } = item
    const name = `TikTok ${orderId}`
    const shipping = tikTokOrderShipping(first)
    const subtotal = unitCost == null ? null : money(unitCost * qty)
    const orderRefund = Math.max(...lines.map((line) => line.refund))
    if (unitCost == null) missing.add(product)
    sales.push({ id, day: parsed.date, sale_id: orderId, order_name: name, product_title: product,
      product_name: product, variation: item.variation, source_quantity: item.quantity, qty, sales_channel: 'tiktok',
      line_gross_sales: gross, line_discounts: money(net - gross), line_returns: 0, line_net_sales: net,
      line_shipping_charges: 0, line_return_fees: 0, line_taxes: 0,
      line_total_sales: money(net + (first ? Math.max(0, item.total - orderRefund) - lines.reduce((sum, line) => sum + line.net, 0) : 0)),
      name: first ? name : '', gross_sales: first ? money(lines.reduce((sum, line) => sum + line.gross, 0)) : null,
      discounts: first ? money(lines.reduce((sum, line) => sum + line.net - line.gross, 0)) : null,
      returns: first ? -orderRefund : null, net_sales: first ? money(lines.reduce((sum, line) => sum + line.net, 0) - orderRefund) : null,
      shipping_charges: first ? 0 : null, total_sales: first ? money(Math.max(0, item.total - orderRefund)) : null, sales: net })
    cogs.push({ id, date: parsed.date, order: name, product, qty, unit_price: unitCost, subtotal, shipping,
      fulfillment_supliful: 0, processing_supliful: 0, processing_shopify: 0, payout_received: 0,
      total: money((subtotal ?? 0) + shipping) })
    orders.push({ shopify_order_id: orderId, shopify_lineitem_id: sku, order_date: parsed.date, name,
      email: null, financial_status: 'PAID', paid_at: null, lineitem_quantity: qty,
      lineitem_name: product, lineitem_price: qty ? money(net / qty) : 0,
      lineitem_compare_at_price: null, lineitem_sku: sku })
  }
  return { sales, cogs, orders, missingCosts: [...missing] }
}

export async function importTikTokCsv(date, csv) {
  if (typeof csv !== 'string' || csv.length > 40_000_000) throw new Error('Choose a TikTok CSV under 40 MB')
  const { products } = await getSupplementProducts()
  const parsed = buildTikTokImport(csv, date, products)
  const incoming = importRows(parsed)
  const orderIds = new Set(incoming.sales.map((row) => row.sale_id))
  await assertTikTokOrdersNotOnOtherDates(date, orderIds)
  const replacedIds = new Set([...orderIds, ...parsed.excludedOrders])
  const report = await updateSupplementSnapshot(date, (current) => {
    const previous = current.tiktok ?? {}
    // Replace whole orders so changed bundles and row order cannot duplicate fees.
    const merge = (key, getOrder) => [...(previous[key] ?? []).filter((row) => !replacedIds.has(getOrder(row))), ...incoming[key]]
    return { ...current, tiktok: { importedAt: new Date().toISOString(),
      orderIds: [...new Set([...(previous.orderIds ?? []).filter((id) => !replacedIds.has(id)), ...orderIds])],
      excludedShopifyIds: [...new Set([...(previous.excludedShopifyIds ?? []),
        ...(current.rows ?? []).filter((row) => /tiktok/i.test(row.sales_channel ?? '')).map((row) => row.id)])],
      fees: previous.fees ?? {},
      sales: merge('sales', (row) => row.sale_id), cogs: applyTikTokFees(merge('cogs', (row) => row.order.replace(/^TikTok /, '')), previous.fees ?? {}),
      orders: merge('orders', (row) => row.shopify_order_id) } }
  })
  return { date, orderCount: parsed.orders.length, lineCount: incoming.sales.length,
    quantity: incoming.sales.reduce((sum, row) => sum + row.qty, 0), skipped: parsed.skipped,
    missingCosts: incoming.missingCosts, savedOrderCount: report.tiktok.orderIds.length }
}
