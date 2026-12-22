import ExcelJS from 'exceljs'
import { listTikTokSnapshots, updateSupplementSnapshot } from './supplements-report-store.js'

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100
const layouts = {
  settled: { sheet: 'Order details', type: 'F', id: 'G', date: 'L', shipping: 'U', fee: 'BR', shippingLabel: 'Shipping', feeLabel: 'Fees' },
  unsettled: { sheet: 'Unsettled order and adjustment', type: 'A', id: 'B', date: 'G', shipping: 'T', fee: 'AP', shippingLabel: 'Est. shipping', feeLabel: 'Est. fees' },
}

function value(cell) {
  const v = cell.value
  if (v && typeof v === 'object' && 'formula' in v) return v.result
  if (v && typeof v === 'object' && 'richText' in v) return v.richText.map((part) => part.text).join('')
  return v
}

function amount(cell, label) {
  const v = value(cell)
  if (v == null || String(v).trim() === '') throw new Error(`Missing ${label}`)
  const n = Number(String(v).replace(/[$,]/g, '').trim())
  if (!Number.isFinite(n)) throw new Error(`Invalid ${label}`)
  return n
}

export async function parseTikTokFees(buffer, source) {
  const layout = layouts[source]
  if (!layout) throw new Error('Invalid TikTok fee source')
  const workbook = new ExcelJS.Workbook()
  try { await workbook.xlsx.load(buffer) } catch { throw new Error(`Unable to read ${source} XLSX file`) }
  const sheet = workbook.getWorksheet(layout.sheet)
  if (!sheet) throw new Error(`The ${source} file must contain the sheet "${layout.sheet}"`)
  let header = 0
  for (let n = 1; n <= Math.min(sheet.rowCount, 30); n++) {
    const row = sheet.getRow(n)
    if (value(row.getCell(layout.id)) === 'Order/Adjustment ID'
      && value(row.getCell(layout.date)) === 'Order created date'
      && value(row.getCell(layout.shipping)) === layout.shippingLabel
      && value(row.getCell(layout.fee)) === layout.feeLabel
      && value(row.getCell(layout.type)) === 'Transaction type') { header = n; break }
  }
  if (!header) throw new Error(`The ${source} file does not have the expected order, date, shipping and fee columns`)
  const orders = new Map(); const seen = new Set(); let skipped = 0
  for (let n = header + 1; n <= sheet.rowCount; n++) {
    const row = sheet.getRow(n)
    if (value(row.getCell(layout.type)) !== 'Order') { skipped++; continue }
    const rawId = value(row.getCell(layout.id))
    const id = String(rawId ?? '').trim()
    if (!/^\d+$/.test(id) || (typeof rawId === 'number' && !Number.isSafeInteger(rawId))) {
      throw new Error(`Invalid or rounded order ID in ${source} row ${n}. Export IDs as text.`)
    }
    const rawDate = value(row.getCell(layout.date))
    const date = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : String(rawDate ?? '').replaceAll('/', '-').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))
      || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error(`Invalid order created date in ${source} row ${n}`)
    const fingerprint = JSON.stringify(row.values)
    if (seen.has(fingerprint)) { skipped++; continue }
    seen.add(fingerprint)
    const previous = orders.get(id)
    if (previous && previous.createdDate !== date) throw new Error(`Conflicting dates for TikTok order ${id}`)
    // Exports use negative deductions and positive credits. Keep credits signed.
    const shipping = -amount(row.getCell(layout.shipping), `shipping in ${source} row ${n}`)
    const processing = -amount(row.getCell(layout.fee), `fees in ${source} row ${n}`)
    orders.set(id, { source, createdDate: date, shipping: round((previous?.shipping ?? 0) + shipping),
      processing: round((previous?.processing ?? 0) + processing) })
  }
  if (!orders.size) throw new Error(`No order fee rows found in the ${source} file`)
  return { orders, skipped }
}

export function applyTikTokFees(rows, fees) {
  const charged = new Set()
  return rows.map((row) => {
    const id = String(row.id).split(':')[1]
    const fee = fees[id]
    if (!fee) return row
    const first = !charged.has(id); charged.add(id)
    const updated = { ...row, shipping: first ? fee.shipping : 0, processing_shopify: first ? fee.processing : 0 }
    updated.total = round((updated.subtotal ?? 0) + updated.shipping + (updated.fulfillment_supliful ?? 0)
      + (updated.processing_supliful ?? 0) + updated.processing_shopify)
    return updated
  })
}

export async function importTikTokFeeFiles(files) {
  if (!files?.settled && !files?.unsettled) throw new Error('Choose at least one TikTok fee XLSX file')
  const parsed = { settled: { orders: new Map(), skipped: 0 }, unsettled: { orders: new Map(), skipped: 0 } }
  for (const source of ['settled', 'unsettled']) {
    const file = files?.[source]
    if (!file) continue
    if (typeof file.base64 !== 'string' || !file.base64.length || file.base64.length > 20_000_000
      || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64)) throw new Error(`Choose a valid ${source} XLSX file under 15 MB`)
    parsed[source] = await parseTikTokFees(Buffer.from(file.base64, 'base64'), source)
  }
  const incoming = new Map([...parsed.unsettled.orders, ...parsed.settled.orders])
  const snapshots = await listTikTokSnapshots()
  const datesByOrder = new Map()
  for (const snapshot of snapshots) for (const row of snapshot.report_data?.tiktok?.cogs ?? []) {
    const id = String(row.id).split(':')[1]
    if (datesByOrder.has(id) && datesByOrder.get(id) !== snapshot.report_date) throw new Error(`TikTok order ${id} exists on multiple report dates. Resolve the duplicate before importing fees.`)
    datesByOrder.set(id, snapshot.report_date)
  }
  const byDate = new Map(); const unmatched = []
  for (const [id, fee] of incoming) {
    const date = datesByOrder.get(id)
    if (!date) { unmatched.push(id); continue }
    if (!byDate.has(date)) byDate.set(date, [])
    byDate.get(date).push([id, fee])
  }
  const updatedDates = []; const failures = []; const dateMismatches = []; let updatedOrders = 0; let preservedSettled = 0
  for (const [date, entries] of byDate) {
    try {
      let count = 0; let preserved = 0; let mismatches = []
      await updateSupplementSnapshot(date, (current) => {
        count = 0; preserved = 0; mismatches = []
        if (!current.tiktok) throw new Error('TikTok orders no longer exist; reload and retry')
        const fees = { ...current.tiktok.fees }
        const ids = new Set((current.tiktok.cogs ?? []).map((row) => String(row.id).split(':')[1]))
        for (const [id, fee] of entries) {
          if (!ids.has(id)) throw new Error(`TikTok order ${id} was removed; reload and retry`)
          if (fees[id]?.source === 'settled' && fee.source === 'unsettled') { preserved++; continue }
          fees[id] = { ...fee, importedAt: new Date().toISOString() }; count++
          if (fee.createdDate !== date) mismatches.push({ orderId: id, reportDate: date, createdDate: fee.createdDate })
        }
        return { ...current, tiktok: { ...current.tiktok, fees, cogs: applyTikTokFees(current.tiktok.cogs, fees) } }
      })
      updatedDates.push(date); updatedOrders += count; preservedSettled += preserved; dateMismatches.push(...mismatches)
    } catch (error) { failures.push({ date, message: error instanceof Error ? error.message : 'Unable to save fees' }) }
  }
  return { updatedOrders, updatedDates, unmatched, preservedSettled, dateMismatches, failures,
    settledOrders: parsed.settled.orders.size, unsettledOrders: parsed.unsettled.orders.size,
    skippedRows: parsed.settled.skipped + parsed.unsettled.skipped }
}
