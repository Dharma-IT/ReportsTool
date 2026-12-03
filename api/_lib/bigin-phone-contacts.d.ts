export type MatchedBiginContact = { id: string; name: string; email: string }
export function normalizeContactPhone(value: string): string
export function matchBiginContacts(numbers: string[], env: Record<string, string | undefined>): Promise<{ matches: Map<string, MatchedBiginContact[] | null>; failed: number }>
