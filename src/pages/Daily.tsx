import './BiginReports.css'
import type { AircallQuality } from '../../api/_lib/aircall-ledger.ts'
import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { toPng } from 'html-to-image'

type DailySection = 'CS' | 'Sales'
type DailyRow = {
  staff: string
  called: number
  intents: number
  valid: number
  average: string
  aircall: string
  doxyCalls: number
  doxyValid: number
  doxyAverage: string
  doxyTotal: string
  injections: number
  nad: number
  lipoMino: number
  plan: number
  peptides: number
  sales: number
  balance: number
  observation: string
  hubSpotMissing?: boolean
}

type DailyResponse = {
  aircallQuality?: AircallQuality
  storageWarning?: string
  agents: Array<{
    name: string
    hubSpotMissing?: boolean
    numbersCalled: number
    totalIntents: number
    validCalls: number
    averageCallSeconds: number
    totalTalkSeconds: number
    doxyCalls?: number
    doxyValid?: number
    doxyAverageSeconds?: number
    doxyTotalSeconds?: number
    injections: number
    nad: number
    lipoMino: number
    plan: number
    peptides: number
    sales: number
    refunds: number
    balance: number
    productSales?: Record<string, { name: string; quantity: number }>
    peptideSales?: Record<string, { name: string; quantity: number }>
  }>
  hubSpotAvailable?: boolean
  hubSpotError?: string | null
  message?: string
}

type SavedDailyReport = {
  team: DailySection
  fromDate: string
  toDate: string
  rows: DailyRow[]
  sourceWarning: string
  fetchedAt: string
}

type SupplementReport = {
  products: Array<{ key: string; name: string }>
  rows: Array<{ staff: string; quantities: Record<string, number> }>
  unattributedQuantity: number
}

const teamStaff: Record<DailySection, string[]> = {
  CS: ['Arles Martinez', 'Aline Strelow', 'Brayam Zuluaga', 'Edmilson Morales'],
  Sales: ['Alejandra Oyala'],
}

type DailyRoster = Record<'sales' | 'cs', Array<{ name: string; aliases?: string[]; hubspotOwnerId?: string }>>
type BiginOwnerOption = { id: string; name: string }

function emptyRows(team: DailySection, staffNames = teamStaff[team]): DailyRow[] {
  return staffNames.map((staff) => ({
    staff, called: 0, intents: 0, valid: 0, average: '', aircall: '', doxyCalls: 0,
    doxyValid: 0, doxyAverage: '', doxyTotal: '', injections: 0,
    nad: 0, lipoMino: 0, plan: 0, peptides: 0, sales: 0, balance: 0, observation: '',
  }))
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const apiBaseUrl = configuredApiBaseUrl === 'https://dharma-campaignreport-1.onrender.com' ? 'https://dharma-campaignreport-503z.onrender.com' : configuredApiBaseUrl
const dailyCachePrefix = 'dharma-daily-bigin-v3-report:'
const excludedReportStaff = new Set(['natasha lopez', 'erika vargas', 'maria claudia', 'laura camila'])

function activeReportRows(rows: DailyRow[]) {
  return rows.filter((row) => !excludedReportStaff.has(row.staff.trim().toLowerCase()))
}

function reportCacheKey(team: DailySection, from: string, to: string) {
  return `${dailyCachePrefix}${team.toLowerCase()}:${from}:${to}`
}

function getNewYorkDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function getApiUrl(path: string) {
  return `${['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : apiBaseUrl}${path}`
}

const peptideDashboardProducts = [
  { key: 'ghk-cu-troches-one-month', name: 'GHK-Cu Troches - One month', matches: (name: string) => name.includes('ghk cu troches') && /\b(?:one|1) month\b/.test(name) },
  { key: 'ghk-cu-troches-three-months', name: 'GHK-Cu Troches - 3 Months', matches: (name: string) => name.includes('ghk cu troches') && /\b(?:three|3) months?\b/.test(name) },
  { key: 'sermorelin-30-day', name: 'Sermorelin (One Time / 30-Day Supply)', matches: (name: string) => name.includes('sermorelin') && /\b30 day\b/.test(name) },
  { key: 'sermorelin-60-day', name: 'Sermorelin (One Time / 60-Day Supply)', matches: (name: string) => name.includes('sermorelin') && /\b60 day\b/.test(name) },
  { key: 'glutathione-two-months', name: 'Glutathione 2 Months', matches: (name: string) => name.includes('glutathione') && /\b(?:two|2) months?\b/.test(name) },
  { key: 'glutathione-four-months', name: 'Glutathione 4 Months', matches: (name: string) => name.includes('glutathione') && /\b(?:four|4) months?\b/.test(name) },
]

function normalizedProductName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function productsFromDailyResponse(payload: DailyResponse, field: 'productSales' | 'peptideSales'): SupplementReport {
  if (field === 'peptideSales') {
    const rows = payload.agents.map(({ name: staff, peptideSales = {} }) => {
      const quantities = Object.fromEntries(peptideDashboardProducts.map((product) => [product.key, 0]))
      for (const item of Object.values(peptideSales)) {
        const product = peptideDashboardProducts.find((candidate) => candidate.matches(normalizedProductName(item.name)))
        if (product) quantities[product.key] += safeNumber(item.quantity)
      }
      return { staff, quantities }
    })
    return {
      products: peptideDashboardProducts.map(({ key, name }) => ({ key, name })),
      rows,
      unattributedQuantity: 0,
    }
  }
  const productNames = new Map<string, string>()
  const rows = payload.agents.map(({ name: staff }) => {
    const agent = payload.agents.find((candidate) => candidate.name === staff)
    const quantities: Record<string, number> = {}
    for (const [key, product] of Object.entries(agent?.[field] ?? {})) {
      productNames.set(key, product.name)
      quantities[key] = safeNumber(product.quantity)
    }
    return { staff, quantities }
  })
  return { products: [...productNames].map(([key, name]) => ({ key, name })), rows, unattributedQuantity: 0 }
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00:00'
  seconds = Math.round(seconds)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function durationSeconds(value: string) {
  const normalized = value?.trim() ?? ''
  if (!/^\d+(?::\d{1,2}){1,2}$/.test(normalized)) return 0
  const seconds = normalized.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return Number.isFinite(seconds) ? seconds : 0
}

function safeNumber(value: number | undefined) {
  return Number.isFinite(value) ? value! : 0
}

function rowsFromDailyResponse(team: DailySection, payload: DailyResponse, staffNames = payload.agents.map((agent) => agent.name)) {
  return emptyRows(team, staffNames).map((row) => {
    const agent = payload.agents.find((candidate) => candidate.name === row.staff)
    return agent ? {
      ...row,
      hubSpotMissing: agent.hubSpotMissing || payload.hubSpotAvailable === false,
      called: safeNumber(agent.numbersCalled), intents: safeNumber(agent.totalIntents), valid: safeNumber(agent.validCalls),
      average: safeNumber(agent.validCalls) ? formatDuration(safeNumber(agent.averageCallSeconds)) : '—',
      aircall: formatDuration(safeNumber(agent.totalTalkSeconds)), injections: safeNumber(agent.injections), nad: safeNumber(agent.nad),
      doxyCalls: safeNumber(agent.doxyCalls), doxyValid: safeNumber(agent.doxyValid),
      doxyAverage: safeNumber(agent.doxyValid) ? formatDuration(safeNumber(agent.doxyAverageSeconds)) : '—',
      doxyTotal: formatDuration(safeNumber(agent.doxyTotalSeconds)),
      lipoMino: safeNumber(agent.lipoMino), plan: safeNumber(agent.plan), peptides: safeNumber(agent.peptides), sales: safeNumber(agent.sales), balance: safeNumber(agent.balance),
    } : row
  })
}

function parseCsv(text: string) {
  const records: string[][] = []
  let record: string[] = [], field = '', quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { field += '"'; index += 1 } else quoted = !quoted
    } else if (character === ',' && !quoted) { record.push(field); field = ''
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      record.push(field)
      if (record.some(Boolean)) records.push(record)
      record = []; field = ''
    } else field += character
  }
  record.push(field)
  if (record.some(Boolean)) records.push(record)
  return records
}

function doxyDate(value: string) {
  const normalized = value.trim()
  const iso = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  const us = normalized.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:[\s,]|$)/)
  if (us) {
    const year = us[3].length === 2 ? `20${us[3]}` : us[3]
    return `${year}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`
  }
  const parsed = new Date(normalized)
  if (Number.isNaN(parsed.getTime())) return ''
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
}

function normalizedDoxyName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function DailyVisualizations({ rows }: { rows: DailyRow[] }) {
  const maxCalls = Math.max(1, ...rows.map((row) => row.intents))
  const maxSales = Math.max(1, ...rows.map((row) => row.sales))

  return (
    <section className="daily-visuals" aria-labelledby="daily-visuals-title">
      <div className="daily-visuals-heading">
        <div><span>Team visuals</span><h2 id="daily-visuals-title">Performance breakdown</h2></div>
        <p>Live comparison for the selected reporting range.</p>
      </div>
      <div className="daily-chart-grid">
        <article className="daily-chart-card">
          <header><div><span>Aircall</span><h3>Call activity</h3></div><div className="daily-chart-key"><i /> Attempts <i /> Valid</div></header>
          <div className="daily-call-chart">
            {rows.map((row, index) => <div className="daily-bar-row" key={row.staff}>
              <strong>{row.staff.split(' ')[0]}</strong>
              <div className="daily-bars">
                <span className="daily-bar-attempts" style={{ width: `${(row.intents / maxCalls) * 100}%`, animationDelay: `${index * 90}ms` }}><b>{row.intents}</b></span>
                <span className="daily-bar-valid" style={{ width: `${(row.valid / maxCalls) * 100}%`, animationDelay: `${index * 90 + 80}ms` }}><b>{row.valid}</b></span>
              </div>
            </div>)}
          </div>
        </article>
        <article className="daily-chart-card daily-revenue-chart">
          <header><div><span>Bigin</span><h3>Sales by staff</h3></div><strong>{money.format(rows.reduce((sum, row) => sum + row.sales, 0))}</strong></header>
          <div className="daily-column-chart">
            {rows.map((row, index) => <div className="daily-column" key={row.staff}>
              <div><span style={{ height: `${Math.max(row.sales > 0 ? 7 : 0, (row.sales / maxSales) * 100)}%`, animationDelay: `${index * 100}ms` }}><b>{row.sales > 0 ? money.format(row.sales) : '$0'}</b></span></div>
              <small>{row.staff.split(' ')[0]}</small>
            </div>)}
          </div>
        </article>
      </div>
    </section>
  )
}

function Daily() {
  const [activeSection, setActiveSection] = useState<DailySection>('CS')
  const [fromDate, setFromDate] = useState(getNewYorkDate)
  const [toDate, setToDate] = useState(getNewYorkDate)
  const [rows, setRows] = useState<DailyRow[]>(() => emptyRows('CS'))
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [hasLiveData, setHasLiveData] = useState(false)
  const [sourceWarning, setSourceWarning] = useState('')
  const [supplements, setSupplements] = useState<SupplementReport | null>(null)
  const [peptides, setPeptides] = useState<SupplementReport | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [reportSource, setReportSource] = useState<'live' | 'saved' | null>(null)
  const [doxyUpload, setDoxyUpload] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [teamRoster, setTeamRoster] = useState<Record<DailySection, string[]>>({
    CS: teamStaff.CS,
    Sales: teamStaff.Sales,
  })
  const [doxyProviderAliases, setDoxyProviderAliases] = useState<Record<string, string>>({
    'alejandra oyala': 'alejandra oyala',
    'alejandra olaya': 'alejandra oyala',
    'alice strelow': 'aline strelow',
    'alice f': 'aline strelow',
  })
  const [isTeamManagerOpen, setIsTeamManagerOpen] = useState(false)
  const [hubspotOwners, setHubspotOwners] = useState<BiginOwnerOption[]>([])
  const [configuredOwnerIds, setConfiguredOwnerIds] = useState<Set<string>>(new Set())
  const [selectedOwnerId, setSelectedOwnerId] = useState('')
  const [selectedAgentTeam, setSelectedAgentTeam] = useState<'sales' | 'cs'>('sales')
  const [agentPin, setAgentPin] = useState('')
  const [isRosterLoading, setIsRosterLoading] = useState(false)
  const [isAgentSaving, setIsAgentSaving] = useState(false)
  const [removingAgent, setRemovingAgent] = useState('')
  const [agentManagerMessage, setAgentManagerMessage] = useState('')
  const [agentManagerError, setAgentManagerError] = useState('')
  const doxyFileInput = useRef<HTMLInputElement>(null)
  const reportCard = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    const loadRoster = async () => {
      try {
        const response = await fetch(getApiUrl('/api/daily-report-agents'))
        const payload = await response.json() as {
          agents?: DailyRoster
          hubspotOwners?: BiginOwnerOption[]
          configuredOwnerIds?: string[]
        }
        if (!response.ok || cancelled || !payload.agents) return
        const nextRoster = {
          Sales: payload.agents.sales.map((agent) => agent.name),
          CS: payload.agents.cs.map((agent) => agent.name),
        }
        setTeamRoster(nextRoster)
        setDoxyProviderAliases({ ...Object.fromEntries([...payload.agents.sales, ...payload.agents.cs].flatMap((agent) => {
          const canonical = normalizedDoxyName(agent.name)
          return [agent.name, ...(agent.aliases ?? [])].map((alias) => [normalizedDoxyName(alias), canonical])
        })), 'alice strelow': 'aline strelow', 'alice f': 'aline strelow' })
        setHubspotOwners(payload.hubspotOwners ?? [])
        setConfiguredOwnerIds(new Set(payload.configuredOwnerIds ?? []))
      } catch { /* The built-in roster remains available if management is offline. */ }
    }
    void loadRoster()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!isLoading) return
    const timer = window.setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(timer)
  }, [isLoading])

  useEffect(() => {
    if (isLoading || !fromDate || !toDate) return
    let cancelled = false
    const loadSavedReport = async () => {
      try {
        const params = new URLSearchParams({ from: fromDate, to: toDate, team: activeSection.toLowerCase(), mode: 'saved' })
        const response = await fetch(getApiUrl(`/api/daily-cs-report?${params}`))
        if (response.ok) {
          const payload = await response.json() as DailyResponse
          if (cancelled) return
          setRows(activeReportRows(rowsFromDailyResponse(activeSection, payload, teamRoster[activeSection])))
          setSourceWarning([payload.hubSpotAvailable === false ? (payload.hubSpotError ?? 'Bigin sales were unavailable.') : '', ...(payload.aircallQuality?.warnings ?? []), payload.storageWarning ?? ''].filter(Boolean).join(' '))
          setHasLiveData(true); setReportSource('saved'); setError('')
          setSupplements(productsFromDailyResponse(payload, 'productSales'))
          setPeptides(productsFromDailyResponse(payload, 'peptideSales'))
          return
        }
      } catch { /* Fall back to this browser's saved copy. */ }
      if (cancelled) return
      try {
        const cached = localStorage.getItem(reportCacheKey(activeSection, fromDate, toDate))
        if (cached) {
          const saved = JSON.parse(cached) as SavedDailyReport
          if (saved.team === activeSection && saved.fromDate === fromDate && saved.toDate === toDate && Array.isArray(saved.rows)) {
            setRows(activeReportRows(saved.rows.filter((row) => teamRoster[activeSection].includes(row.staff)))); setSourceWarning([saved.sourceWarning ?? '', 'Showing a browser-cached report; the Aircall ledger could not be refreshed.'].filter(Boolean).join(' ')); setHasLiveData(true); setReportSource('saved'); setError(''); setSupplements(null); setPeptides(null); return
          }
        }
      } catch { /* No browser cache is available. */ }
      setRows(emptyRows(activeSection, teamRoster[activeSection])); setHasLiveData(false); setReportSource(null); setSourceWarning(''); setSupplements(null); setPeptides(null)
    }
    void loadSavedReport()
    return () => { cancelled = true }
  }, [activeSection, fromDate, toDate, isLoading, teamRoster])

  function selectTeam(team: DailySection) {
    if (isLoading) return
    setActiveSection(team)
    setRows(emptyRows(team, teamRoster[team]))
    setHasLiveData(false)
    setError('')
    setSourceWarning('')
    setSupplements(null)
    setPeptides(null)
    setReportSource(null)
    setDoxyUpload('')
  }

  async function openTeamManager() {
    setIsTeamManagerOpen(true)
    setAgentManagerError('')
    setAgentManagerMessage('')
    setSelectedAgentTeam(activeSection === 'Sales' ? 'sales' : 'cs')
    setIsRosterLoading(true)
    try {
      const response = await fetch(getApiUrl('/api/daily-report-agents'))
      const payload = await response.json() as {
        agents?: DailyRoster
        hubspotOwners?: BiginOwnerOption[]
        configuredOwnerIds?: string[]
        message?: string
      }
      if (!response.ok) throw new Error(payload.message ?? 'Unable to load Bigin owners.')
      if (payload.agents) setTeamRoster({
        Sales: payload.agents.sales.map((agent) => agent.name),
        CS: payload.agents.cs.map((agent) => agent.name),
      })
      setHubspotOwners(payload.hubspotOwners ?? [])
      setConfiguredOwnerIds(new Set(payload.configuredOwnerIds ?? []))
    } catch (managerError) {
      setAgentManagerError(managerError instanceof Error ? managerError.message : 'Unable to load Bigin owners.')
    } finally {
      setIsRosterLoading(false)
    }
  }

  async function saveAgent() {
    if (!selectedOwnerId || !agentPin || isAgentSaving) return
    setIsAgentSaving(true)
    setAgentManagerError('')
    setAgentManagerMessage('')
    try {
      const response = await fetch(getApiUrl('/api/daily-report-agents'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: agentPin, team: selectedAgentTeam, hubspotOwnerId: selectedOwnerId }),
      })
      const payload = await response.json() as { message?: string }
      if (!response.ok) throw new Error(payload.message ?? 'Unable to add this person.')
      const selectedOwner = hubspotOwners.find((owner) => owner.id === selectedOwnerId)
      if (selectedOwner) {
        const section: DailySection = selectedAgentTeam === 'sales' ? 'Sales' : 'CS'
        setTeamRoster((current) => ({ ...current, [section]: [...current[section], selectedOwner.name] }))
        setConfiguredOwnerIds((current) => new Set([...current, selectedOwner.id]))
        if (activeSection === section) setRows((current) => current.some((row) => row.staff === selectedOwner.name)
          ? current
          : [...current, ...emptyRows(section, [selectedOwner.name])])
      }
      setAgentManagerMessage(payload.message ?? 'Person added successfully.')
      setSelectedOwnerId('')
      setAgentPin('')
    } catch (managerError) {
      setAgentManagerError(managerError instanceof Error ? managerError.message : 'Unable to add this person.')
    } finally {
      setIsAgentSaving(false)
    }
  }

  async function removeAgent(name: string) {
    if (!agentPin || isAgentSaving || removingAgent) return
    setRemovingAgent(name)
    setAgentManagerError('')
    setAgentManagerMessage('')
    try {
      const response = await fetch(getApiUrl('/api/daily-report-agents'), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: agentPin, team: selectedAgentTeam, name }),
      })
      const payload = await response.json() as { message?: string }
      if (!response.ok) throw new Error(payload.message ?? 'Unable to remove this person.')
      const section: DailySection = selectedAgentTeam === 'sales' ? 'Sales' : 'CS'
      setTeamRoster((current) => ({ ...current, [section]: current[section].filter((staff) => staff !== name) }))
      if (activeSection === section) setRows((current) => current.filter((row) => row.staff !== name))
      const ownerId = hubspotOwners.find((owner) => owner.name === name)?.id
      if (ownerId) setConfiguredOwnerIds((current) => {
        const next = new Set(current)
        next.delete(ownerId)
        return next
      })
      setAgentManagerMessage(payload.message ?? `${name} was removed.`)
      setAgentPin('')
    } catch (managerError) {
      setAgentManagerError(managerError instanceof Error ? managerError.message : 'Unable to remove this person.')
    } finally {
      setRemovingAgent('')
    }
  }

  async function uploadDoxyReport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setDoxyUpload('')
    try {
      if (!file.name.toLowerCase().endsWith('.csv')) throw new Error('Please upload the Doxy meeting history as a CSV file.')
      const records = parseCsv(await file.text())
      const headers = records.shift()?.map((header) => header.replace(/^\uFEFF/, '').trim().toLowerCase()) ?? []
      const headerIndex = (...names: string[]) => headers.findIndex((header) => names.includes(header))
      const dateIndex = headerIndex('date', 'meeting date', 'start date', 'started at', 'start time')
      const providerIndex = headerIndex('provider name', 'provider', 'host name', 'host')
      const durationIndex = headerIndex('duration', 'call duration', 'meeting duration')
      if ([dateIndex, providerIndex, durationIndex].some((index) => index < 0)) throw new Error('This CSV needs Date, Provider name, and Duration columns.')

      const metrics = new Map<string, { calls: number; valid: number; validSeconds: number; totalSeconds: number }>()
      const teamProviders = new Set(teamRoster[activeSection].map(normalizedDoxyName))
      let matchedCalls = 0
      for (const record of records) {
        const date = doxyDate(record[dateIndex] ?? '')
        if (!date || date < fromDate || date > toDate) continue
        const providerName = normalizedDoxyName(record[providerIndex] ?? '')
        const provider = doxyProviderAliases[providerName] ?? providerName
        if (!teamProviders.has(provider)) continue
        const seconds = durationSeconds(record[durationIndex] ?? '')
        const metric = metrics.get(provider) ?? { calls: 0, valid: 0, validSeconds: 0, totalSeconds: 0 }
        metric.calls += 1
        matchedCalls += 1
        if (seconds > 0) metric.totalSeconds += seconds
        if (seconds > 60) { metric.valid += 1; metric.validSeconds += seconds }
        metrics.set(provider, metric)
      }
      if (!matchedCalls) throw new Error(`No ${activeSection} provider calls were found between ${fromDate} and ${toDate}.`)

      const uploadedRows = rows.map((row) => {
        const metric = metrics.get(normalizedDoxyName(row.staff))
        return { ...row, doxyCalls: metric?.calls ?? 0, doxyValid: metric?.valid ?? 0,
          doxyAverage: metric?.valid ? formatDuration(metric.validSeconds / metric.valid) : '—',
          doxyTotal: metric ? formatDuration(metric.totalSeconds) : '0:00:00' }
      })
      setRows(uploadedRows)
      setHasLiveData(true)
      setDoxyUpload(`${file.name}: ${matchedCalls} calls matched the selected date range.`)
      const saveParams = new URLSearchParams({ from: fromDate, to: toDate, team: activeSection.toLowerCase(), mode: 'doxy' })
      const saveResponse = await fetch(getApiUrl(`/api/daily-cs-report?${saveParams}`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agents: uploadedRows.map((row) => ({ name: row.staff, doxyCalls: row.doxyCalls, doxyValid: row.doxyValid, doxyAverageSeconds: durationSeconds(row.doxyAverage), doxyTotalSeconds: durationSeconds(row.doxyTotal) })) }),
      })
      const savePayload = await saveResponse.json() as { message?: string }
      if (!saveResponse.ok) throw new Error(savePayload.message ?? 'Doxy data displayed but could not be saved.')
      try {
        const saved: SavedDailyReport = { team: activeSection, fromDate, toDate, rows: uploadedRows, sourceWarning, fetchedAt: new Date().toISOString() }
        localStorage.setItem(reportCacheKey(activeSection, fromDate, toDate), JSON.stringify(saved))
      } catch { /* The uploaded report still displays when browser storage is unavailable. */ }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to read the Doxy CSV file.')
    }
  }

  async function fetchDailyReport() {
    if (!fromDate || !toDate) return
    setIsLoading(true)
    setElapsedSeconds(0)
    setHasLiveData(false)
    setReportSource(null)
    setRows(emptyRows(activeSection, teamRoster[activeSection]))
    setError('')
    setSourceWarning('')
    setSupplements(null)
    setPeptides(null)
    try {
      const params = new URLSearchParams({ from: fromDate, to: toDate, team: activeSection.toLowerCase() })
      const response = await fetch(getApiUrl(`/api/daily-cs-report?${params}`))
      const payload = (await response.json()) as DailyResponse
      if (!response.ok) throw new Error(payload.message ?? 'Unable to load the daily report.')
      const fetchedRows = emptyRows(activeSection, payload.agents.map((agent) => agent.name)).map((row) => {
        const agent = payload.agents.find((candidate) => candidate.name === row.staff)
        return agent ? {
          ...row,
          hubSpotMissing: agent.hubSpotMissing || payload.hubSpotAvailable === false,
          called: safeNumber(agent.numbersCalled),
          intents: safeNumber(agent.totalIntents),
          valid: safeNumber(agent.validCalls),
          average: safeNumber(agent.validCalls) ? formatDuration(safeNumber(agent.averageCallSeconds)) : '—',
          aircall: formatDuration(safeNumber(agent.totalTalkSeconds)),
          injections: safeNumber(agent.injections),
          nad: safeNumber(agent.nad),
          lipoMino: safeNumber(agent.lipoMino),
          plan: safeNumber(agent.plan),
          peptides: safeNumber(agent.peptides),
          sales: safeNumber(agent.sales),
          balance: safeNumber(agent.balance),
        } : row
      })
      const warning = [payload.hubSpotAvailable === false ? (payload.hubSpotError ?? 'Bigin sales were unavailable.') : '', ...(payload.aircallQuality?.warnings ?? []), payload.storageWarning ?? ''].filter(Boolean).join(' ')
      setRows(activeReportRows(fetchedRows))
      setSourceWarning(warning)
      setHasLiveData(true)
      setReportSource('live')
      setSupplements(productsFromDailyResponse(payload, 'productSales'))
      setPeptides(productsFromDailyResponse(payload, 'peptideSales'))
      try {
        const saved: SavedDailyReport = { team: activeSection, fromDate, toDate, rows: fetchedRows, sourceWarning: warning, fetchedAt: new Date().toISOString() }
        localStorage.setItem(reportCacheKey(activeSection, fromDate, toDate), JSON.stringify(saved))
      } catch {
        // The live report still displays when browser storage is unavailable.
      }
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Unable to load the daily report.')
    } finally {
      setIsLoading(false)
    }
  }

  async function exportReportImage() {
    if (!reportCard.current || !hasLiveData || isExporting) return
    setIsExporting(true)
    setError('')
    try {
      const dataUrl = await toPng(reportCard.current, {
        backgroundColor: '#ffffff',
        cacheBust: true,
        pixelRatio: 2,
        filter: (node) => !(node instanceof HTMLElement && node.classList.contains('daily-export-button')),
      })
      const link = document.createElement('a')
      link.download = `daily-${activeSection.toLowerCase()}-${fromDate}-${toDate}.png`
      link.href = dataUrl
      link.click()
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Unable to export the report image.')
    } finally {
      setIsExporting(false)
    }
  }

  const hasMissingCrmData = rows.some((row) => row.hubSpotMissing)
  const totals = rows.reduce((summary, row) => ({
    called: summary.called + row.called,
    intents: summary.intents + row.intents,
    valid: summary.valid + row.valid,
    talk: summary.talk + durationSeconds(row.aircall),
    weightedValid: summary.weightedValid + durationSeconds(row.average) * row.valid,
    doxyCalls: summary.doxyCalls + safeNumber(row.doxyCalls),
    doxyValid: summary.doxyValid + safeNumber(row.doxyValid),
    doxyTalk: summary.doxyTalk + durationSeconds(row.doxyTotal),
    doxyWeightedValid: summary.doxyWeightedValid + durationSeconds(row.doxyAverage) * safeNumber(row.doxyValid),
    injections: summary.injections + row.injections,
    nad: summary.nad + row.nad,
    lipoMino: summary.lipoMino + row.lipoMino,
    plan: summary.plan + row.plan,
    peptides: summary.peptides + row.peptides,
    sales: summary.sales + row.sales,
    balance: summary.balance + row.balance,
  }), { called: 0, intents: 0, valid: 0, talk: 0, weightedValid: 0, doxyCalls: 0, doxyValid: 0, doxyTalk: 0, doxyWeightedValid: 0, injections: 0, nad: 0, lipoMino: 0, plan: 0, peptides: 0, sales: 0, balance: 0 })

  const isSales = activeSection === 'Sales'
  const averageTotal = totals.valid ? formatDuration(Math.round(totals.weightedValid / totals.valid)) : '—'
  const doxyAverageTotal = totals.doxyValid ? formatDuration(Math.round(totals.doxyWeightedValid / totals.doxyValid)) : '—'
  const supplementTotals = Object.fromEntries((supplements?.products ?? []).map((product) => [product.key,
    (supplements?.rows ?? []).reduce((sum, row) => sum + safeNumber(row.quantities[product.key]), 0)]))
  const peptideTotals = Object.fromEntries((peptides?.products ?? []).map((product) => [product.key,
    (peptides?.rows ?? []).reduce((sum, row) => sum + safeNumber(row.quantities[product.key]), 0)]))
  const availableHubspotOwners = hubspotOwners.filter((owner) => !configuredOwnerIds.has(owner.id))

  return (
    <main className="dashboard-shell daily-page">
      <section className="daily-panel" aria-labelledby="daily-title">
        <aside className="daily-sidebar" aria-label="Daily teams">
          <span>Teams</span>
          {(['CS', 'Sales'] as DailySection[]).map((team) => (
            <button className={activeSection === team ? 'active' : undefined} disabled={isLoading} key={team} onClick={() => selectTeam(team)} type="button">
              <b>{team === 'CS' ? 'CS' : 'SL'}</b><span>{team}</span>
            </button>
          ))}
          <div className="daily-doxy-upload">
            <span>Doxy data</span>
            <input ref={doxyFileInput} type="file" accept=".csv,text/csv" onChange={uploadDoxyReport} />
            <button type="button" onClick={() => doxyFileInput.current?.click()} disabled={isLoading || !fromDate || !toDate}><b>CSV</b><span>Upload Doxy</span></button>
            <small>Uses the selected date range (EST).</small>
          </div>
        </aside>

        <div className="daily-content">
          <header className="daily-heading">
            <div>
              <p className="eyebrow">Daily performance</p>
              <h1 id="daily-title">Daily overview<span className="report-glass-badge"><i />Bigin + Aircall</span></h1>
              <p>{isSales ? 'Sales activity, products and revenue at a glance.' : 'Customer care activity, products and sales at a glance.'}</p>
            </div>
            <div className="daily-date-controls">
              <button className="daily-manage-team-button" type="button" onClick={openTeamManager}>Manage team</button>
              <label><span>From</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
              <label><span>To</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
              <button type="button" onClick={fetchDailyReport} disabled={isLoading || !fromDate || !toDate}>{isLoading ? 'Fetching both…' : 'Fetch'}</button>
            </div>
          </header>

          {isTeamManagerOpen && <div className="daily-agent-modal-backdrop" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isAgentSaving) setIsTeamManagerOpen(false)
          }}>
            <section className="daily-agent-modal" role="dialog" aria-modal="true" aria-labelledby="daily-agent-modal-title">
              <header><div><span>Team settings</span><h2 id="daily-agent-modal-title">Manage team</h2><p>Add people from Bigin or remove them from future reports.</p></div><button type="button" aria-label="Close" onClick={() => setIsTeamManagerOpen(false)} disabled={isAgentSaving || Boolean(removingAgent)}>×</button></header>
              <div className="daily-agent-form">
                <label><span>Team</span><select value={selectedAgentTeam} onChange={(event) => setSelectedAgentTeam(event.target.value as 'sales' | 'cs')} disabled={isAgentSaving}><option value="sales">Sales</option><option value="cs">Customer Service</option></select></label>
                <label><span>Bigin owner</span><select value={selectedOwnerId} onChange={(event) => setSelectedOwnerId(event.target.value)} disabled={isRosterLoading || isAgentSaving}><option value="">{isRosterLoading ? 'Loading Bigin owners…' : 'Select a person'}</option>{availableHubspotOwners.map((owner) => <option value={owner.id} key={owner.id}>{owner.name}</option>)}</select></label>
                <label><span>Save PIN</span><input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="Enter 4-digit PIN" value={agentPin} onChange={(event) => setAgentPin(event.target.value.replace(/\D/g, '').slice(0, 4))} disabled={isAgentSaving} /></label>
                <div className="daily-agent-members"><span>Current team</span>{teamRoster[selectedAgentTeam === 'sales' ? 'Sales' : 'CS'].map((name) => <div key={name}><strong>{name}</strong><button type="button" onClick={() => void removeAgent(name)} disabled={agentPin.length !== 4 || isAgentSaving || Boolean(removingAgent)}>{removingAgent === name ? 'Removing…' : 'Remove'}</button></div>)}</div>
              </div>
              {agentManagerError && <p className="daily-agent-feedback error" role="alert">{agentManagerError}</p>}
              {agentManagerMessage && <p className="daily-agent-feedback success" role="status">{agentManagerMessage}</p>}
              <footer><button type="button" className="secondary" onClick={() => setIsTeamManagerOpen(false)} disabled={isAgentSaving}>Cancel</button><button type="button" onClick={saveAgent} disabled={!selectedOwnerId || agentPin.length !== 4 || isRosterLoading || isAgentSaving}>{isAgentSaving ? 'Adding…' : 'Add to report'}</button></footer>
            </section>
          </div>}

          <section className="report-glass-metrics" aria-label="Daily report summary">
            <article><span>Numbers called</span><strong>{hasLiveData ? totals.called.toLocaleString() : '\u2014'}</strong><small>Unique numbers dialed</small><i aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 17 17 5M5 5h12v12" /></svg></i></article>
            <article><span>Valid calls</span><strong>{hasLiveData ? totals.valid.toLocaleString() : '\u2014'}</strong><small>Connected for over a minute</small><i aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 17 17 5M5 5h12v12" /></svg></i></article>
            <article><span>Total sales</span><strong>{hasLiveData ? (hasMissingCrmData ? 'Unavailable' : money.format(totals.sales)) : '\u2014'}</strong><small>Bigin paid deals for this team</small><i aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 17 17 5M5 5h12v12" /></svg></i></article>
            <article><span>Net balance</span><strong>{hasLiveData ? (hasMissingCrmData ? 'Unavailable' : money.format(totals.balance)) : '\u2014'}</strong><small>After recorded refunds</small><i aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 17 17 5M5 5h12v12" /></svg></i></article>
          </section>
          <div className="daily-table-card" ref={reportCard}>
            <div className="daily-table-title">
              <div><span>Live team sheet</span><strong>{activeSection} daily report</strong></div>
              <div className="daily-table-actions">
                {hasLiveData && <button className="daily-export-button" type="button" onClick={exportReportImage} disabled={isExporting}>
                  {isExporting ? 'Creating image…' : 'Export image'}
                </button>}
                <small>{hasLiveData ? (reportSource === 'saved' ? 'Saved report' : 'Aircall ledger + Bigin') : 'Awaiting fetch'}</small>
              </div>
            </div>
            {isLoading && <div className="daily-fetch-loader" role="status" aria-live="polite">
              <span className="daily-loader-spinner" aria-hidden="true" />
              <div><strong>Fetching Aircall and Bigin</strong><p>Combining calls, products, sales, and refunds for the selected dates.</p><div className="daily-loader-track"><i /></div></div>
              <small><b>{elapsedSeconds}s elapsed</b>{elapsedSeconds < 20 ? `About ${20 - elapsedSeconds}s remaining` : 'Finishing up…'}</small>
            </div>}
            {error && <div className="daily-error" role="alert">{error}</div>}
            {sourceWarning && <div className="daily-warning" role="status">Report data needs attention: {sourceWarning}</div>}
            {doxyUpload && <div className="daily-success" role="status">Doxy uploaded: {doxyUpload}</div>}
            {hasLiveData && <div className="daily-source-note">The shared Aircall webhook and API ledger supplies call activity. Bigin supplies products, sales, and refund-adjusted balance. Doxy values come from the uploaded meeting-history CSV. Daily totals cover this team's configured staff; Bigin Finance includes all deal owners.</div>}
            {hasLiveData ? <><div className="daily-table-scroll">
              <table className="daily-table daily-sales-table">
                <colgroup>
                  <col className="daily-col-staff" />
                  {Array.from({ length: 5 }, (_, index) => <col className="daily-col-aircall" key={`aircall-${index}`} />)}
                  {Array.from({ length: 4 }, (_, index) => <col className="daily-col-doxy" key={`doxy-${index}`} />)}
                  <col className="daily-col-total-time" />
                  {Array.from({ length: 5 }, (_, index) => <col className="daily-col-product" key={`product-${index}`} />)}
                  <col className="daily-col-revenue" />
                  <col className="daily-col-revenue" />
                  <col className="daily-col-observations" />
                </colgroup>
                <thead>
                  <tr className="daily-group-row">
                    <th rowSpan={2}>Staff</th><th colSpan={5}>Aircall</th>
                    <th colSpan={4}>Doxy</th>
                    <th rowSpan={2}>Total time in call <small>Doxy + Aircall</small></th>
                    <th colSpan={5}>Products sold</th><th colSpan={2}>Revenue</th><th rowSpan={2}>Observations</th>
                  </tr>
                  <tr>
                    <th>Numbers called</th><th>Total intents</th><th>Valid calls</th><th>Average call time <small>over 1 min</small></th><th>Total time</th>
                    <th>Video calls</th><th>Valid video calls</th><th>Average call time <small>over 1 min</small></th><th>Total Doxy time</th>
                    <th>Injections</th><th>NAD+</th><th>Lipo Mino</th><th>Nutritional plan</th><th>Peptides</th><th>Total sales</th><th>Balance <small>after refunds</small></th>
                  </tr>
                </thead>
                <tbody>{rows.map((row) => <tr key={row.staff}>
                  <th scope="row"><span className="daily-avatar">{row.staff.split(' ').map((name) => name[0]).join('')}</span>{row.staff}</th>
                  <td>{row.called}</td><td>{row.intents}</td><td>{row.valid}</td><td>{row.average}</td><td>{row.aircall}</td>
                  <td>{row.doxyCalls ?? 0}</td><td>{row.doxyValid ?? 0}</td><td>{row.doxyAverage || '—'}</td><td>{row.doxyTotal || '0:00:00'}</td><td>{formatDuration(durationSeconds(row.aircall) + durationSeconds(row.doxyTotal))}</td>
                  <td>{row.hubSpotMissing ? 'Pending' : row.injections}</td><td>{row.hubSpotMissing ? 'Pending' : row.nad}</td><td>{row.hubSpotMissing ? 'Pending' : row.lipoMino}</td><td>{row.hubSpotMissing ? 'Pending' : row.plan}</td><td>{row.hubSpotMissing ? 'Pending' : row.peptides}</td><td className="daily-money">{row.hubSpotMissing ? 'Pending' : money.format(row.sales)}</td><td className="daily-money">{row.hubSpotMissing ? 'Pending' : money.format(row.balance)}</td><td>{row.observation}</td>
                </tr>)}</tbody>
                <tfoot><tr><th>Total</th><td>{totals.called}</td><td>{totals.intents}</td><td>{totals.valid}</td><td>{averageTotal}</td><td>{formatDuration(totals.talk)}</td>
                  <td>{totals.doxyCalls}</td><td>{totals.doxyValid}</td><td>{doxyAverageTotal}</td><td>{formatDuration(totals.doxyTalk)}</td><td>{formatDuration(totals.talk + totals.doxyTalk)}</td>
                  <td>{hasMissingCrmData ? 'Unavailable' : totals.injections}</td><td>{hasMissingCrmData ? 'Unavailable' : totals.nad}</td><td>{hasMissingCrmData ? 'Unavailable' : totals.lipoMino}</td><td>{hasMissingCrmData ? 'Unavailable' : totals.plan}</td><td>{hasMissingCrmData ? 'Unavailable' : totals.peptides}</td><td className="daily-money">{hasMissingCrmData ? 'Unavailable' : money.format(totals.sales)}</td><td className="daily-money">{hasMissingCrmData ? 'Unavailable' : money.format(totals.balance)}</td><td /></tr></tfoot>
              </table>
            </div>
            <section className="daily-supplements" aria-labelledby="daily-supplements-title">
              <div className="daily-supplements-heading"><div><span>Bigin items report</span><h2 id="daily-supplements-title">Supplements sold by staff</h2></div><small>Selected paid-date range · GLP medications excluded</small></div>
              {supplements?.products.length ? <div className="daily-supplements-scroll"><table className="daily-supplements-table">
                <thead><tr><th>Staff</th>{supplements.products.map((product) => <th key={product.key}>{product.name}</th>)}<th>Total</th></tr></thead>
                <tbody>{rows.map((staffRow) => {
                  const shopifyRow = supplements.rows.find((row) => row.staff === staffRow.staff)
                  const total = supplements.products.reduce((sum, product) => sum + safeNumber(shopifyRow?.quantities[product.key]), 0)
                  return <tr key={staffRow.staff}><th scope="row"><span className="daily-avatar">{staffRow.staff.split(' ').map((name) => name[0]).join('')}</span>{staffRow.staff}</th>{supplements.products.map((product) => <td key={product.key}>{safeNumber(shopifyRow?.quantities[product.key])}</td>)}<td>{total}</td></tr>
                })}</tbody>
                <tfoot><tr><th>Total</th>{supplements.products.map((product) => <td key={product.key}>{supplementTotals[product.key]}</td>)}<td>{Object.values(supplementTotals).reduce((sum, value) => sum + value, 0)}</td></tr></tfoot>
              </table></div> : <div className="daily-supplements-empty">No paid Bigin supplement items were found for this date range.</div>}
            </section>
            <section className="daily-supplements daily-peptides" aria-labelledby="daily-peptides-title">
              <div className="daily-supplements-heading"><div><span>Bigin items report</span><h2 id="daily-peptides-title">Peptides sold by staff</h2></div><small>Selected paid-date range · Listed peptide products</small></div>
              {peptides?.products.length ? <div className="daily-supplements-scroll"><table className="daily-supplements-table">
                <thead><tr><th>Staff</th>{peptides.products.map((product) => <th key={product.key}>{product.name}</th>)}<th>Total</th></tr></thead>
                <tbody>{rows.map((staffRow) => {
                  const productRow = peptides.rows.find((row) => row.staff === staffRow.staff)
                  const total = peptides.products.reduce((sum, product) => sum + safeNumber(productRow?.quantities[product.key]), 0)
                  return <tr key={staffRow.staff}><th scope="row"><span className="daily-avatar">{staffRow.staff.split(' ').map((name) => name[0]).join('')}</span>{staffRow.staff}</th>{peptides.products.map((product) => <td key={product.key}>{safeNumber(productRow?.quantities[product.key])}</td>)}<td>{total}</td></tr>
                })}</tbody>
                <tfoot><tr><th>Total</th>{peptides.products.map((product) => <td key={product.key}>{peptideTotals[product.key]}</td>)}<td>{Object.values(peptideTotals).reduce((sum, value) => sum + value, 0)}</td></tr></tfoot>
              </table></div> : <div className="daily-supplements-empty">No paid Bigin peptide items were found for this date range.</div>}
            </section>
            <DailyVisualizations rows={rows} /></> : !isLoading && !error ? <div className="daily-awaiting-fetch"><span aria-hidden="true">↻</span><strong>No report loaded</strong><p>Select a date range and click Fetch to load live Aircall and Bigin values.</p></div> : null}
          </div>
        </div>
      </section>
    </main>
  )
}

export default Daily
