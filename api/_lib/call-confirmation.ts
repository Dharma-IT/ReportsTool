type Call = { id: number; direction: string; status: string; answered_at: number | null; started_at: number; ended_at: number; raw_digits: string; user?: { name?: string | null } | null }

export function verifyMissedCalls(inbound: Call[], outbound: Call[]) {
  const normalize = (phone: string) => {
    const digits = phone.replace(/\D/g, '')
    return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
  }
  const groups = new Map<string, Call[]>()
  for (const call of inbound) {
    if (call.direction !== 'inbound' || call.answered_at !== null || call.status !== 'done') continue
    // Retain private/unknown numbers as unresolved calls rather than silently dropping them.
    const key = normalize(call.raw_digits) || `unknown-${call.id}`
    groups.set(key, [...(groups.get(key) ?? []), call])
  }
  return [...groups.values()].map(calls => {
    const latest = calls.reduce((a, b) => a.started_at > b.started_at ? a : b)
    const matches = outbound.filter(call => call.direction === 'outbound' && Boolean(normalize(latest.raw_digits)) && normalize(call.raw_digits) === normalize(latest.raw_digits) && call.started_at > Math.max(latest.started_at, latest.ended_at || 0)).sort((a, b) => a.started_at - b.started_at)
    return {
      phone: latest.raw_digits || 'Unknown / private number',
      missedCount: calls.length,
      lastMissedAt: new Date(latest.started_at * 1000).toISOString(),
      called: matches.length > 0,
      firstCallbackAt: matches.length ? new Date(matches[0].started_at * 1000).toISOString() : null,
      calledBy: [...new Set(matches.map(call => call.user?.name || 'Unknown agent'))],
      callCount: matches.length,
    }
  }).sort((a, b) => Number(a.called) - Number(b.called) || a.phone.localeCompare(b.phone))
}
