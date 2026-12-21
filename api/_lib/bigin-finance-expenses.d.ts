export type BiginExpenseValues = Partial<Record<'operationCost' | 'adsCostMeta' | 'adsCostTiktok', number>>
export function getBiginFinanceExpenses(from: string, to: string, env?: Record<string, string>): Promise<{ from: string; to: string; expenses: BiginExpenseValues }>
export function saveBiginFinanceExpenses(body: unknown, env?: Record<string, string>): Promise<{ from: string; to: string; expenses: BiginExpenseValues }>
