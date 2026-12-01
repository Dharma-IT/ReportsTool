import test from 'node:test'
import assert from 'node:assert/strict'
import { authorizeOrders, getBiginOrders, mapOrderRows } from '../api/_lib/bigin-orders.js'

test('orders requires a configured matching bearer key', () => {
  assert.throws(() => authorizeOrders('', {}), { status: 503 })
  assert.throws(() => authorizeOrders('Bearer wrong', { BIGIN_ORDERS_API_KEY: 'secret' }), { status: 401 })
  authorizeOrders('Bearer secret', { BIGIN_ORDERS_API_KEY: 'secret' })
})
test('orders loads both pipelines and all pages, deduplicates deals and preserves item quantities', async () => {
  const calls = []
  const deal = { id: '123', stage: 'PAID', paidDate: '2026-11-30', contact: 'Jane', phone: '555', owner: 'Agent', amount: 100 }
  const result = await getBiginOrders(new URLSearchParams({ date: deal.paidDate }), {}, {
    async getBiginTransactions(query) { calls.push([query.get('pipeline'), query.get('page')]); return { rows: [deal], more: query.get('page') === '1' } },
    async getBiginItems(query) { assert.equal(query.get('ids'), '123'); return { items: [{ id: '123:p', dealId: '123', name: 'Medication', quantity: 2, source: 'Linked product' }] } },
  })
  assert.equal(calls.length, 4)
  assert.equal(result.transactions.length, 1)
  assert.equal(result.rows[0].treatment, '2x Medication')
  assert.equal(result.rows[0].address, '')
  assert.equal(result.rows[0].id, 'bigin:123:p')
})
test('unknown quantities and missing products are flagged instead of becoming fabricated orders', () => {
  const result = mapOrderRows([{ id: '1' }, { id: '2' }], [{ id: 'p', dealId: '1', quantity: null, source: 'Product field only' }])
  assert.equal(result.rows.length, 0)
  assert.equal(result.warnings.length, 2)
})
