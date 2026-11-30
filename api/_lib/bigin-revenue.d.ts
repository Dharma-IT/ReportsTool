import type { BiginTransaction } from './bigin-transactions'
export function isBiginRevenueDeal(deal: Pick<BiginTransaction, 'id'>): boolean
export function biginRevenueCents(deal: Pick<BiginTransaction, 'id' | 'amount' | 'stage' | 'installmentFee'>): number
