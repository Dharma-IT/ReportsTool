// User-confirmed historical attribution. CRM ownership remains unchanged.
const november30CarlosDeals = new Set(['7692472000003150583', '7692472000003150572'])
export function dailySalesOwnerOverride(dealId: string, paidDate: string | null | undefined): string | undefined {
  return paidDate === '2026-11-30' && november30CarlosDeals.has(dealId) ? 'Carlos Vargas' : undefined
}
