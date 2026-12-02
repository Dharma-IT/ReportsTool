export function weeklyMessageDeals(deals: Array<{ id: string; properties: Record<string, string | null | undefined> }>, fromDate: string, toDate: string) {
  const counted = new Set<string>()
  return deals.flatMap((deal) => {
    const p = deal.properties
    if (counted.has(deal.id) || p.channel?.trim().toLowerCase() !== 'message' || !p.agent_lead_management?.trim() || !p.createdate) return []
    const timestamp = new Date(p.createdate)
    if (!Number.isFinite(timestamp.getTime())) return []
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(timestamp)
    if (date < fromDate || date > toDate) return []
    counted.add(deal.id)
    return [{ id: deal.id, agent: p.agent_lead_management.trim(), date }]
  })
}
