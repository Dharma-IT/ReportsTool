import type { BiginTransaction } from './bigin-transactions'
export function isBiginRevenueDeal(deal: Pick<BiginTransaction, 'id'>): boolean
export function biginRevenueCents(deal: Pick<BiginTransaction, 'id' | 'totalPayable' | 'stage'>): number
