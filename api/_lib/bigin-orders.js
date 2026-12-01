import { timingSafeEqual } from 'node:crypto'
import { getBiginTransactions, getBiginItems, validateTransactionQuery } from './bigin-transactions.js'
import { isBiginRevenueDeal } from './bigin-revenue.js'

export function authorizeOrders(authorization, env = process.env) {
  const secret = env.BIGIN_ORDERS_API_KEY
  if (!secret) throw Object.assign(new Error('Orders integration is not configured.'), { status: 503 })
  const actual = Buffer.from(authorization || '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw Object.assign(new Error('Unauthorized'), { status: 401 })
  }
}

export function mapOrderRows(transactions, items) {
  const deals = new Map(transactions.map(deal => [deal.id, deal]))
  const warnings = []
  const rows = items.flatMap(item => {
    const deal = deals.get(item.dealId)
    if (!deal) return []
    if (item.source !== 'Linked product' || !Number.isInteger(item.quantity) || item.quantity <= 0) {
      warnings.push({ id: item.id, dealId: deal.id, message: 'Product quantity is missing or invalid; order item requires review in Bigin.' })
      return []
    }
    return [{
      id: `bigin:${item.id}`, dealId: deal.id, itemId: item.id,
      number: deal.phone, email: deal.email,
      clientName: [deal.firstName, deal.lastName].filter(Boolean).join(' ') || deal.contact || 'Unknown client',
      treatment: `${item.quantity}x ${item.name}`, quantity: item.quantity,
      purchaseDate: deal.paidDate, seller: deal.owner, pipeline: deal.pipeline,
      language: '', address: '', city: '', state: '', zipCode: '',
      unitPrice: item.unitPrice, itemAmount: item.itemAmount,
      transactionAmount: deal.amount, installmentFee: deal.installmentFee,
    }]
  })
  for (const deal of transactions) {
    if (!items.some(item => item.dealId === deal.id)) warnings.push({ id: deal.id, dealId: deal.id, message: 'No products found; order requires review in Bigin.' })
  }
  return { rows, warnings }
}

export async function getBiginOrders(query, env = process.env, services = { getBiginTransactions, getBiginItems }) {
  const date = query.get('date') || ''
  validateTransactionQuery(new URLSearchParams({ from: date, to: date, pipeline: 'New Leads' }))
  const deals = new Map()
  for (const pipeline of ['New Leads', 'Customer Service']) {
    for (let page = 1; page <= 10; page++) {
      const result = await services.getBiginTransactions(new URLSearchParams({ from: date, to: date, pipeline, report: 'paid', page: String(page) }), env)
      for (const deal of result.rows) if (isBiginRevenueDeal(deal) && deal.stage === 'PAID' && deal.paidDate === date) deals.set(deal.id, deal)
      if (!result.more) break
      if (page === 10) throw new Error('Order search exceeds the record limit. No partial report was returned.')
    }
  }
  const ids = [...deals.keys()], items = []
  for (let index = 0; index < ids.length; index += 20) {
    const result = await services.getBiginItems(new URLSearchParams({ ids: ids.slice(index, index + 20).join(',') }), env)
    items.push(...result.items)
  }
  return { source: 'bigin-orders', reportDate: date, timezone: 'America/New_York',
    ...mapOrderRows([...deals.values()], items), transactions: [...deals.values()], items,
    updatedAt: new Date().toISOString() }
}
