import test from 'node:test'
import assert from 'node:assert/strict'
import { biginRevenueCents, isBiginRevenueDeal } from '../api/_lib/bigin-revenue.js'
import { aggregateBiginFinance } from '../api/_lib/bigin-finance.js'

test('uses the CRM total payable rather than rebuilding it from amount and fees', () => {
  const deal = { id: 'payable', stage: 'PAID', amount: 100, installmentFee: 6, totalPayable: 120.25 }
  assert.equal(biginRevenueCents(deal), 12025)
  assert.equal(biginRevenueCents({ ...deal, totalPayable: 0 }), 0)
  assert.equal(biginRevenueCents({ ...deal, stage: 'Refund' }), -12025)
  assert.throws(() => biginRevenueCents({ ...deal, totalPayable: null }), /Total Amount Payable/)
  const finance = aggregateBiginFinance([{ ...deal, paidDate: '2026-12-02' }], [], [], '2026-12-02')
  assert.equal(finance.totalRevenue, 120.25)
})

test('November reconciliation includes installments, refunds and only the approved exclusions', () => {
  const date = '2026-11-29'
  const paid = [
    { id: 'sale', stage: 'PAID', paidDate: date, amount: 173487.79, installmentFee: 4669.15 , totalPayable: 178156.94 },
    { id: '7692472000003073003', stage: 'PAID', paidDate: date, amount: 1302.99, installmentFee: 126.99 , totalPayable: 1429.98 },
  ]
  const refunds = [{ id: 'refund', stage: 'Refund', paidDate: date, amount: -249, installmentFee: 50 , totalPayable: -249.0 }]
  assert.equal([...paid, ...refunds].reduce((sum, row) => sum + biginRevenueCents(row), 0), 17790794)
  const finance = aggregateBiginFinance(paid, refunds, [], date)
  assert.equal(finance.totalRevenue, 177907.94)
  assert.equal(finance.dealCount, 1)
  assert.equal(finance.refundCount, 1)
  assert.equal(isBiginRevenueDeal({ id: 'other', dealName: 'Vince Code' }), true)
})

test('refunds reduce revenue regardless of the recorded sign and do not charge installment fees', () => {
  for (const amount of [249, -249]) {
    assert.equal(biginRevenueCents({ id: 'refund', stage: 'Refund', amount, totalPayable: amount, installmentFee: 100 }), -24900)
  }
  assert.equal(biginRevenueCents({ id: 'empty', stage: 'PAID', amount: 0, installmentFee: 47.94 , totalPayable: 47.94 }), 4794)
  assert.equal(biginRevenueCents({ id: 'lead', stage: 'New Leads', amount: 999 , totalPayable: 999.0 }), 0)
})

test('finance exclusions also remove associated products and duplicate record contributions', () => {
  const paid = [
    { id: 'sale', stage: 'PAID', paidDate: '2026-11-29', amount: 100, installmentFee: 0.03 , totalPayable: 100.03 },
    { id: 'sale', stage: 'PAID', paidDate: '2026-11-29', amount: 100, installmentFee: 0.03 , totalPayable: 100.03 },
    { id: '7692472000003073003', stage: 'PAID', paidDate: '2026-11-29', amount: 999 , totalPayable: 999.0 },
  ]
  const items = [{ dealId: '7692472000003073003', source: 'Linked product', name: 'Excluded product', itemAmount: 999, quantity: 1 }]
  const result = aggregateBiginFinance(paid, [], items, '2026-11-29')
  assert.equal(result.totalRevenue, 100.03)
  assert.equal(result.rows.some(row => row.product === 'Excluded product'), false)
})
