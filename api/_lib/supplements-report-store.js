function connection() {
  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) throw new Error('Supabase is not configured')
  return { url: `${url.endsWith('/rest/v1') ? url : `${url}/rest/v1`}/shopify_sales_reports`,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } }
}

export async function readSupplementSnapshot(date) {
  const { url, headers } = connection()
  const response = await fetch(`${url}?report_date=eq.${date}&select=report_data,updated_at&limit=1`, { headers })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.message || 'Unable to read supplement report')
  return payload[0] ?? null
}

export async function listTikTokSnapshots() {
  const { url, headers } = connection()
  const snapshots = []
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({ select: 'report_date,report_data', 'report_data->tiktok': 'not.is.null',
      order: 'report_date.asc', limit: '1000', offset: String(offset) })
    const response = await fetch(`${url}?${params}`, { headers })
    const rows = await response.json()
    if (!response.ok) throw new Error(rows.message || 'Unable to read TikTok orders')
    snapshots.push(...rows)
    if (rows.length < 1000) return snapshots
  }
}

// Optimistic writes preserve imports when a Shopify fetch finishes concurrently.
export async function updateSupplementSnapshot(date, update) {
  const { url, headers } = connection()
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readSupplementSnapshot(date)
    const report = update(current?.report_data ?? { date, rows: [] })
    const response = await fetch(current
      ? `${url}?report_date=eq.${date}&updated_at=eq.${encodeURIComponent(current.updated_at)}`
      : `${url}?on_conflict=report_date`, {
      method: current ? 'PATCH' : 'POST',
      headers: { ...headers, Prefer: current ? 'return=representation' : 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({ report_date: date, report_data: report, fetched_at: new Date().toISOString() }),
    })
    const payload = await response.json()
    if (!response.ok) throw new Error(payload.message || 'Unable to save supplement report')
    if (payload.length) return report
  }
  throw new Error('The report was updated simultaneously. Please retry the import.')
}

export function combinedSales(report) {
  // Legacy Shopify snapshots may still contain TikTok relay orders.
  const shopify = (report.rows ?? []).filter((row) => !/tiktok/i.test(row.sales_channel ?? ''))
  return [...shopify, ...(report.tiktok?.sales ?? [])]
}

export function combinedCosts(rows, report) {
  const legacyIds = new Set([...(report?.tiktok?.excludedShopifyIds ?? []),
    ...(report?.rows ?? []).filter((row) => /tiktok/i.test(row.sales_channel ?? '')).map((row) => row.id)])
  return [...rows.filter((row) => !String(row.id).startsWith('tiktok:') && !legacyIds.has(row.id)), ...(report?.tiktok?.cogs ?? [])]
}

export async function assertTikTokOrdersNotOnOtherDates(date, orderIds) {
  const { url, headers } = connection()
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({ select: 'report_date,order_ids:report_data->tiktok->orderIds',
      report_date: `neq.${date}`, 'report_data->tiktok': 'not.is.null', order: 'report_date.asc', limit: '1000', offset: String(offset) })
    const response = await fetch(`${url}?${params}`, { headers })
    const reports = await response.json()
    if (!response.ok) throw new Error(reports.message || 'Unable to check existing TikTok imports')
    for (const report of reports) {
      const duplicate = (report.order_ids ?? []).find((id) => orderIds.has(id))
      if (duplicate) throw new Error(`TikTok order ${duplicate} is already saved on ${report.report_date}. Select that date to update it.`)
    }
    if (reports.length < 1000) break
  }
}
