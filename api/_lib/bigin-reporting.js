import { appointmentOccurrences, occurrenceStore, observeAppointments } from './appointment-history.js'
﻿import { biginGet, mapBiginItems } from './bigin-transactions.js'
import { biginRevenueCents, isBiginRevenueDeal } from './bigin-revenue.js'
import { appointmentSyncCheckpoint } from './appointment-sync-checkpoint.js'

// Keep the existing report aggregate contract while reading only Bigin records.
let environment = process.env
export function configureBiginReporting(env) { environment = env }
const records = new Map()
const items = new Map()
const contacts = new Map()
const pending = new Map()
const text = value => typeof value === 'object' ? value?.name || '' : String(value ?? '')
const source = row => text(row.Source || row.Creation_Source || row.Data_Source)
const datetime = value => new Date(Number(value)).toISOString().replace(/\.\d{3}Z$/, '+00:00')
const day = value => new Date(Number(value)).toISOString().slice(0, 10)

async function list(module, criteria, fields) {
  const key = JSON.stringify([module, criteria, fields])
  if (pending.has(key)) return pending.get(key)
  const promise = (async () => {
    const rows = []
    let pageToken
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({ fields, per_page: '200', ...(criteria ? { criteria } : {}), ...(pageToken ? { page_token: pageToken } : { page: String(page) }) })
      const result = await biginGet(`/${module}${criteria ? '/search' : ''}?${query}`, environment)
      rows.push(...(result.data || []))
      if (!result.info?.more_records) return rows
      if (criteria && page >= 10) {
        const match = criteria.match(/^\((\w+):between:([^,]+),(.+)\)$/)
        if (!match) throw new Error('Bigin reporting search limit reached.')
        const [, field, start, end] = match
        const dateOnly = start.length === 10
        const first = Date.parse(start), last = Date.parse(end)
        const step = dateOnly ? 86400000 : 1000
        if (last - first < step) throw new Error('Bigin has over 2,000 records in the smallest reporting interval.')
        const middle = first + Math.floor((last - first) / step / 2) * step
        const format = value => dateOnly ? new Date(value).toISOString().slice(0, 10) : datetime(value)
        return [...await list(module, `(${field}:between:${start},${format(middle)})`, fields), ...await list(module, `(${field}:between:${format(middle + step)},${end})`, fields)]
      }
      pageToken = result.info?.next_page_token
    }
  })()
  pending.set(key, promise)
  try { return await promise } finally { pending.delete(key) }
}

let historySync
export async function syncAppointmentHistory() {
  if (historySync) return historySync
  historySync = (async () => {
    const checkpoint = appointmentSyncCheckpoint(environment)
    const previous = await checkpoint.read()
    const until = Date.now(), since = previous === null ? until - 2 * 86400000 : previous - 2 * 60000
    const events = await list('Events', `(Modified_Time:between:${datetime(since)},${datetime(until)})`, 'Event_Title,Related_To,Start_DateTime,Description')
    for (const event of events) {
      if (['Out of office','Lunch','Dharma calendar block'].includes(event.Event_Title)) continue
      const full = (await biginGet(`/Events/${event.id}`, environment)).data?.[0]
      if (!full?.Related_To?.id || full.$event_cancelled || !['Deals','Pipelines'].includes(full.$se_module || full.$related_module)) continue
      const deal = (await biginGet(`/Pipelines/${full.Related_To.id}`, environment)).data?.[0]
      if (!deal || !['New Leads','Customer Service'].includes(text(deal.Pipeline))) continue
      await observeAppointments(environment,[deal])
      // A linked event's latest time is also recorded without replacing the baseline.
      if (Date.parse(full.Start_DateTime) !== Date.parse(deal.Evaluation_date_and_hour)) await observeAppointments(environment,[{...deal,Evaluation_date_and_hour:full.Start_DateTime}])
    }
    await checkpoint.write(until)
  })()
  try { return await historySync } finally { historySync = null }
}

export async function appointmentDealSummary(fromDate, toDate, start, end) {
  await syncAppointmentHistory()
  const fields = 'Deal_Name,Pipeline,Sub_Pipeline,Stage,Source,Paid_Date,Evaluation_date_and_hour,Lead_Classification,Lead_Cassification'
  const [evaluations, paid] = await Promise.all([
    list('Pipelines', `(Evaluation_date_and_hour:between:${start},${end})`, fields),
    list('Pipelines', `(Paid_Date:between:${fromDate},${toDate})`, fields),
  ])
  await observeAppointments(environment, evaluations)
  const occurrences = await occurrenceStore(environment, new URLSearchParams({select:'*',evaluation_at:`gte.${start}`,and:`(evaluation_at.lte.${end})`,order:'evaluation_at.asc'}))
  const historicalIds = [...new Set(occurrences.map(row => row.deal_id))].filter(id => !evaluations.some(deal => String(deal.id) === id))
  for (let i=0;i<historicalIds.length;i+=100) {
    const result = await biginGet('/Pipelines?' + new URLSearchParams({ids:historicalIds.slice(i,i+100).join(','),fields}), environment)
    evaluations.push(...result.data || [])
  }
  const eligible = row => ['New Leads', 'Customer Service'].includes(text(row.Pipeline))
  const bucket = row => {
    const value = text(row.Source).trim().toLowerCase()
    if (/facebook|instagram|meta/.test(value)) return 'meta'
    if (/tiktok|tik tok/.test(value)) return 'tiktok'
    if (value === 'organic') return 'organic'
    return null
  }
  const summarize = rows => {
    const bySource = {meta: 0, tiktok: 0, organic: 0}
    let unclassified = 0
    for (const row of rows) { const key = bucket(row); if (key) bySource[key]++; else unclassified++ }
    return {total: rows.length, bySource, unclassified}
  }
  const candidates = evaluations.filter(row => eligible(row) && (occurrences.some(o => o.deal_id === String(row.id)) || (Date.parse(row.Evaluation_date_and_hour) >= Date.parse(start) && Date.parse(row.Evaluation_date_and_hour) <= Date.parse(end))))
  // Bigin's related Events list can omit past appointments. Read calendar
  // records too; search responses may omit Related_To, so hydrate each event.
  const calendar = await list('Events', `(Start_DateTime:between:${start},${end})`, 'Event_Title,Description,Related_To')
  const linkedIds = new Set()
  const candidateIds = new Set(candidates.map(deal => String(deal.id)))
  const meetings = calendar.filter(event => !['Out of office', 'Lunch', 'Dharma calendar block'].includes(event.Event_Title))
  for (let i = 0; i < meetings.length; i += 10) {
    await Promise.all(meetings.slice(i, i + 10).map(async event => {
      const full = (await biginGet(`/Events/${encodeURIComponent(event.id)}`, environment)).data?.[0]
      if (full && !full.$event_cancelled && candidateIds.has(String(full.Related_To?.id))) linkedIds.add(String(full.Related_To.id))
    }))
  }
  const appointments = []
  for (let index = 0; index < candidates.length; index += 20) {
    const results = await Promise.all(candidates.slice(index, index + 20).map(async deal => {
      if (linkedIds.has(String(deal.id))) return deal
      for (let page = 1; ; page++) {
        const query = new URLSearchParams({ fields: 'Event_Title,Related_To,Description', page: String(page), per_page: '200' })
        const result = await biginGet(`/Pipelines/${encodeURIComponent(deal.id)}/Events?${query}`, environment)
        if ((result.data || []).some(event => !event.$event_cancelled && event.Description !== 'Managed by Dharma Forms calendar blocking v1.' && (!event.Related_To?.id || String(event.Related_To.id) === String(deal.id)))) { linkedIds.add(String(deal.id)); return deal }
        if (!result.info?.more_records) return null
      }
    }))
    appointments.push(...results.filter(Boolean))
  }
  const fieldMetadata = await biginGet('/settings/fields?module=Pipelines', environment)
  const classificationFields = (fieldMetadata.fields || []).filter(field => ['Lead_Classification', 'Lead_Cassification'].includes(field.api_name))
  const invalidValues = new Set(['no show', 'cancelled', 'canceled'])
  for (const field of classificationFields) {
    for (const option of field.pick_list_values || []) {
      if (/^(?:no[\s-]*show|cancel(?:led|ed)?)$/i.test(String(option.display_value || option.actual_value).trim())) invalidValues.add(String(option.actual_value).trim().toLowerCase())
    }
  }
  const countedAppointments = appointmentOccurrences(appointments, occurrences)
  const sales = paid.filter(row => eligible(row) && row.Paid_Date >= fromDate && row.Paid_Date <= toDate && row.Stage === 'PAID')
  return {originalAppointments: countedAppointments.filter(o=>o.occurrenceKind==='baseline').length, rescheduledAppointments: countedAppointments.filter(o=>o.occurrenceKind==='reschedule').length, historyNotice: 'Original counts use the first observed evaluation time. Earlier reschedules cannot be recovered automatically.', ...summarize(sales), totalDeals: candidates.length, totalAppointments: summarize(countedAppointments), validAppointments: summarize(countedAppointments.filter(deal => !invalidValues.has(text(deal.Lead_Classification || deal.Lead_Cassification).trim().toLowerCase())))}
}

export async function biginReportOwners() {
  const result = await biginGet('/users?type=ActiveUsers', environment)
  return (result.users || []).map(user => ({ id: String(user.id), firstName: user.full_name || [user.first_name, user.last_name].filter(Boolean).join(' '), lastName: '', archived: false }))
}

export async function biginReportSearch(module, query) {
  // Bigin has no communications module. Respond.io supplies message counts via
  // the existing saved-agent-report overlay; never query HubSpot as a fallback.
  if (module === 'communications') return []
  const filters = query.filterGroups?.[0]?.filters || []
  const dateFilter = filters.find(filter => filter.operator !== 'HAS_PROPERTY')
  const lastFilter = filters.find(filter => filter.operator === 'LTE')
  const from = dateFilter?.value
  const to = dateFilter?.highValue || lastFilter?.value || from
  if (!from || !to) throw new Error('Bigin reporting requires a date range.')
  if (module === 'deals') {
    const paid = dateFilter.propertyName === 'paid_date_all_pipelines'
    const field = paid ? 'Paid_Date' : 'Created_Time'
    const start = paid ? day(from) : datetime(from)
    const end = paid ? day(to) : datetime(to)
    const criteria = `(${field}:between:${start},${end})`
    const rows = await list('Pipelines', criteria, 'Deal_Name,Owner,Amount,Total_Amount_Payable,Installments,Contact_Name,Stage,Paid_Date,Sub_Pipeline,Pipeline,Created_Time,Associated_Products,Product,Source,Creation_Source,Lead_Classification,Lead_Cassification,Agent_Lead_Management,Channel,Chanel')
    return rows.filter(row => (!paid || (row.Paid_Date >= start && row.Paid_Date <= end)) && isBiginRevenueDeal(row) && ['New Leads', 'Customer Service'].includes(text(row.Pipeline)) && (!paid || ['PAID', 'Refund'].includes(row.Stage))).map(row => {
      records.set(String(row.id), row)
      const value = paid ? biginRevenueCents({ stage: row.Stage, id: String(row.id), totalPayable: row.Total_Amount_Payable == null ? null : Number(row.Total_Amount_Payable) }) / 100 : 0
      if (paid && (row.Total_Amount_Payable == null || !Number.isFinite(Number(row.Total_Amount_Payable)))) throw new Error(`Bigin deal ${row.id} has an invalid Total Amount Payable.`)
      return { id: String(row.id), properties: { dealname: row.Deal_Name, amount: String(value), value_refund: row.Stage === 'Refund' ? String(Math.abs(value)) : '0', paid_date_all_pipelines: row.Paid_Date, hubspot_owner_id: String(row.Owner?.id || ''), installment_fee: String(row.Installments || 0), source: source(row), imported_source: source(row), classification: text(row.Lead_Classification || row.Lead_Cassification), dealstage: row.Stage, createdate: row.Created_Time, agent_lead_management: text(row.Agent_Lead_Management), channel: text(row.Channel || row.Chanel) } }
    })
  }
  const events = module === 'meetings'
  if (!events && module !== 'calls') throw new Error(`Unsupported Bigin reporting module: ${module}`)
  const field = events ? (dateFilter.propertyName === 'hs_createdate' ? 'Created_Time' : 'Start_DateTime') : 'Call_Start_Time'
  const rows = await list(events ? 'Events' : 'Calls', `(${field}:between:${datetime(from)},${datetime(to)})`, events ? 'Owner,Event_Title,Start_DateTime,Created_Time,Related_To,Participants,Description,$se_module' : 'Owner,Call_Start_Time,Call_Duration,Call_Duration_in_seconds,Who_Id,Subject')
  if (events) {
    const linked = [...new Set(rows.filter(row => row.Related_To?.id && ['Deals', 'Pipelines'].includes(row.$se_module || row.$related_module)).map(row => String(row.Related_To.id)))]
    for (let index = 0; index < linked.length; index += 100) {
      const result = await biginGet('/Pipelines?' + new URLSearchParams({ ids: linked.slice(index, index + 100).join(','), fields: 'Source,Contact_Name' }), environment)
      for (const deal of result.data || []) records.set(`deal:${deal.id}`, deal)
    }
  }
  return rows.filter(row => !events || (!row.$event_cancelled && row.Description !== 'Managed by Dharma Forms calendar blocking v1.')).map(row => {
    records.set(String(row.id), row)
    const duration = String(row.Call_Duration || '0').split(':').reduce((total, part) => total * 60 + Number(part), 0)
    return { id: String(row.id), properties: { hubspot_owner_id: String(row.Owner?.id || ''), hs_createdate: row.Created_Time, hs_meeting_start_time: row.Start_DateTime, hs_meeting_title: row.Event_Title, hs_meeting_outcome: /cancel|no.show/i.test(row.Event_Title || '') ? 'CANCELED' : '', source: events ? source(records.get(`deal:${row.Related_To?.id}`) || {}) : '', hs_timestamp: row.Call_Start_Time, hs_call_duration: String((row.Call_Duration_in_seconds == null ? duration : Number(row.Call_Duration_in_seconds)) * 1000) } }
  })
}

export async function biginReportPost(path, body) {
  if (path.includes('/associations/')) {
    const lineItems = path.includes('/line_items/')
    // Search responses omit linked product rows even when requested. Fetch the
    // full records before reading quantities, just like Bigin Finance Items.
    if (lineItems) {
      const missing = body.inputs.filter(({ id }) => {
        const row = records.get(String(id))
        return row?.Stage === 'PAID' && !row.Associated_Products?.length
      })
      for (let index = 0; index < missing.length; index += 4) {
        await Promise.all(missing.slice(index, index + 4).map(async ({ id }) => {
          const response = await biginGet(`/Pipelines/${encodeURIComponent(id)}`, environment)
          const detail = response.data?.[0]
          if (!detail) throw new Error('A Bigin deal could not be read. Refresh the report.')
          records.set(String(id), detail)
        }))
      }
    }
    return { results: body.inputs.map(({ id }) => {
      const row = records.get(String(id))
      if (!row) throw new Error('Bigin report record is no longer available. Refresh the report.')
      const linked = []
      if (lineItems && row.Stage === 'PAID') {
        let reportItems = mapBiginItems(row)
        if (!row.Associated_Products?.length) {
          const description = [row.Description_Line_Items, row.Deal_Description_Aggregate, row.Description_Auto].find(value => typeof value === 'string' && value.trim()) || ''
          const parsed = [...description.matchAll(/(?:^|[,;\n]\s*)(\d+(?:\.\d+)?)x\s+(.+?)(?=[,;\n]\s*\d+(?:\.\d+)?x\s+|$)/gi)]
          if (parsed.length) reportItems = parsed.map((match, index) => ({ id: `${id}:imported:${index}`, name: match[2].trim(), quantity: Number(match[1]), itemAmount: null, unitPrice: null, source: 'Imported description' }))
          else if (!reportItems.length && description) reportItems = [{ id: `${id}:description`, name: description, quantity: null, itemAmount: null, unitPrice: null, source: 'Imported description' }]
        }
        for (const item of reportItems) {
          if (item.quantity == null && !body.allowIncompleteProducts) throw new Error(`Bigin deal ${id} has products without quantities. Link product details before reporting.`)
          items.set(item.id, { id: item.id, properties: { name: item.name, quantity: item.quantity == null ? null : String(item.quantity), amount: item.itemAmount == null ? null : String(item.itemAmount), price: item.unitPrice == null ? null : String(item.unitPrice), source: item.source } })
          linked.push({ toObjectId: item.id })
        }
      } else if (!lineItems) {
        const linkedDeal = records.get(`deal:${row.Related_To?.id}`)
        const contact = row.Contact_Name || linkedDeal?.Contact_Name || row.Who_Id || row.Participants?.find(participant => participant.type === 'contact')?.participant
        const contactId = typeof contact === 'string' ? contact : contact?.id
        if (contactId) linked.push({ toObjectId: String(contactId) })
      }
      return { from: { id: String(id) }, to: linked }
    }) }
  }
  if (path.includes('/line_items/')) return { results: body.inputs.map(({ id }) => items.get(String(id))).filter(Boolean) }
  if (path.includes('/contacts/')) {
    const ids = body.inputs.map(({ id }) => String(id))
    const missing = ids
    for (let index = 0; index < missing.length; index += 100) {
      const response = await biginGet('/Contacts?' + new URLSearchParams({ ids: missing.slice(index, index + 100).join(','), fields: 'Data_Source,Agent_Lead_Management,Owner' }), environment)
      for (const row of response.data || []) contacts.set(String(row.id), { id: String(row.id), properties: { source: source(row), agent_lead_management: text(row.Agent_Lead_Management || row.Owner) } })
    }
    return { results: ids.map(id => contacts.get(id)).filter(Boolean) }
  }
  throw new Error(`Unsupported Bigin report lookup: ${path}`)
}
export async function biginReportGet() {
  return { results: [{ stages: ['PAID', 'Refund'].map(label => ({ id: label, label })) }] }
}
