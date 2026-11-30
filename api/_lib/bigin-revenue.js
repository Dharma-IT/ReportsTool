// These seven reconciled records are excluded from reporting, not deleted from Bigin.
const excludedDealIds = new Set([
  '7692472000003073003', '7692472000003117298', '7692472000003040002',
  '7692472000003024004', '7692472000003024011', '7692472000003118262',
  '7692472000003071050',
])

export const isBiginRevenueDeal = deal => !excludedDealIds.has(deal.id)

export function biginRevenueCents(deal) {
  if (!isBiginRevenueDeal(deal)) return 0
  const amount = Math.round(deal.amount * 100)
  if (deal.stage === 'Refund') return -Math.abs(amount)
  if (deal.stage !== 'PAID') return 0
  return amount + (Number.isFinite(deal.installmentFee) ? Math.round(deal.installmentFee * 100) : 0)
}
