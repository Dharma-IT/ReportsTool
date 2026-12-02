import { talkSeconds, type LedgerCall } from './aircall-ledger.ts'
import { normalizedContactName } from './weekly-contact.ts'

type Activity = { name: string; messages: number; calls: number; bookings: number; callSeconds: number }
type Period = { fromDate: string; toDate: string; agents: Activity[]; days: Array<{ date: string; messages: number; calls: number; bookings: number; callSeconds: number }>; totals: Omit<Activity, 'name'> }
export function applyWeeklyAircall(period: Period, calls: LedgerCall[], roster: Array<{ name: string; aliases: string[] }>) {
  const agents = roster.map(agent => ({ ...(period.agents.find(row => normalizedContactName(row.name) === normalizedContactName(agent.name)) ?? { messages: 0, bookings: 0 }), name: agent.name, calls: 0, callSeconds: 0 }))
  const days = period.days.map(day => ({ ...day, calls: 0, callSeconds: 0 }))
  const seen = new Set<number>()
  for (const call of calls) {
    if (seen.has(call.id)) continue
    const key = normalizedContactName(call.user?.name ?? '')
    const agent = roster.find(row => [row.name, ...row.aliases].some(alias => normalizedContactName(alias) === key))
    if (!key || !agent) continue
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(call.started_at * 1000))
    const day = days.find(row => row.date === date)
    if (!day || date < period.fromDate || date > period.toDate) continue
    seen.add(call.id)
    const seconds = talkSeconds(call)
    const row = agents.find(row => row.name === agent.name)!
    row.calls++; row.callSeconds += seconds
    day.calls++; day.callSeconds += seconds
  }
  const totals = agents.reduce((sum, row) => ({ messages: sum.messages + row.messages, bookings: sum.bookings + row.bookings, calls: sum.calls + row.calls, callSeconds: sum.callSeconds + row.callSeconds }), { messages: 0, bookings: 0, calls: 0, callSeconds: 0 })
  return { ...period, agents, days, totals, callSource: 'aircall-ledger' as const }
}
