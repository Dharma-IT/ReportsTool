import { useEffect, useMemo, useRef, useState } from 'react'
import StripeOnlineConnection from './StripeOnlineConnection'

type Column = { key: string; label: string; width: number; dropdown?: boolean }
type StripeContact = { phone: string; email: string; firstName: string; lastName: string }
type AcResponse = { contacts?: StripeContact[]; message?: string; unavailablePhones?: number; phoneRecovery?: Record<string, number>; dashboardPending?: number; dashboardEstimatedSeconds?: number }
type ShopifyContact = { orderId: string; orderName: string; email: string; billingPhone: string; shippingName: string; firstName: string; lastName: string }
type StripeStatus = 'failed' | 'expired' | 'incomplete'
const stripeStatuses: StripeStatus[] = ['failed', 'expired', 'incomplete']

const columns: Column[] = [
  { key: 'dealName', label: 'Deal Name', width: 210 },
  { key: 'email', label: 'Email', width: 190 }, { key: 'firstName', label: 'First Name', width: 100 },
  { key: 'lastName', label: 'Last Name', width: 110 },
  { key: 'phone', label: 'Phone Number', width: 125 }, { key: 'treatment', label: 'Product', width: 175, dropdown: true },
  { key: 'pipeline', label: 'Pipeline', width: 150 },
  { key: 'stage', label: 'Stage', width: 145 },
  { key: 'owner', label: 'Assigned Agent', width: 145 },
  { key: 'ownerEmail', label: 'Pipeline Record Owner', width: 245 },
]
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const getApiUrl = (path: string) => `${['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : configuredApiBaseUrl}${path}`
const isLocalDashboard = ['localhost', '127.0.0.1'].includes(window.location.hostname)
const easternToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const formatSupplementPhone = (phone: string) => { const value = phone.trim(); return value ? (value.startsWith('+') ? value : `+1${value.replace(/\D/g, '')}`) : '' }
const abandonedCartOwners = [
  { name: 'Brayam Zuluaga', email: 'bzuluaga@dharmanutritionclinic.com' },
  { name: 'Alice Strelow', email: 'alice@dharmanutritionclinic.com' },
]
function abandonedCartDeal(contact: { firstName: string; lastName: string }, index: number) {
  const owner = abandonedCartOwners[index % abandonedCartOwners.length]
  const clientName = [contact.firstName, contact.lastName].map(name => name?.trim()).filter(Boolean).join(' ')
  return { dealName: `AC - ${clientName || 'Unnamed client'}`, pipeline: 'Customer Service', stage: 'Abandoned Cart', owner: owner.name, ownerEmail: owner.email }
}

function downloadFile(contents: BlobPart, type: string, extension: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: `ac-automation-${new Date().toISOString().slice(0, 10)}.${extension}` })
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
}
const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`
const escapeXml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function FilterIcon() { return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M4.5 8h7M7 12h2" /></svg> }

function FetchDuration({ startedAt, finishedAt, label, estimatedFinish, detail }: { startedAt: number | null; finishedAt: number | null; label: string; estimatedFinish?: number | null; detail?: string }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!startedAt || finishedAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [startedAt, finishedAt])
  if (!startedAt) return null
  const seconds = Math.max(0, Math.floor(((finishedAt ?? now) - startedAt) / 1_000))
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  if (finishedAt) return <div className="ac-sheet-notice" role="status">Request finished in {elapsed}.</div>
  const remaining = estimatedFinish ? Math.max(0, Math.ceil((estimatedFinish - now) / 1000)) : null
  const eta = remaining === null ? 'Estimating…' : remaining === 0 ? 'Updating estimate…' : `About ${remaining >= 60 ? `${Math.ceil(remaining / 60)} min` : `${remaining} sec`} remaining`
  return <div className="ac-fetch-loader" role="status" aria-live="polite">
    <span className="ac-fetch-spinner" aria-hidden="true" />
    <div className="ac-fetch-description"><strong>{label}</strong><span>{detail || 'Please keep this page open. Available contacts stay visible as numbers arrive.'}</span></div>
    <div className="ac-fetch-timing" aria-live="off"><strong>ETA: {eta}</strong><span>Elapsed {elapsed} · Estimate adjusts as payments are checked.</span></div>
  </div>
}

function ACAutomation() {
  const [section, setSection] = useState<'general' | 'supplements'>('general')
  const today = useMemo(() => easternToday(), [])
  const [date, setDate] = useState(today)
  const [rows, setRows] = useState<Record<string, string>[]>([])
  const [query, setQuery] = useState(''), [filtering, setFiltering] = useState(false), [exportOpen, setExportOpen] = useState(false)
  const [loading, setLoading] = useState(false), [error, setError] = useState('')
  const [fetchStartedAt, setFetchStartedAt] = useState<number | null>(null)
  const [fetchFinishedAt, setFetchFinishedAt] = useState<number | null>(null)
  const [fetchStage, setFetchStage] = useState('Fetching Stripe contacts and recovering phone numbers…')
  const [fetchDetail, setFetchDetail] = useState('')
  const [estimatedFinish, setEstimatedFinish] = useState<number | null>(null)
  const [supplementStartedAt, setSupplementStartedAt] = useState<number | null>(null)
  const [supplementFinishedAt, setSupplementFinishedAt] = useState<number | null>(null)
  const [connectingStripe, setConnectingStripe] = useState(false)
  const [summary, setSummary] = useState('')
  const [supplementDate, setSupplementDate] = useState(today)
  const [supplementRows, setSupplementRows] = useState<Record<string, string>[]>([])
  const [supplementLoading, setSupplementLoading] = useState(false)
  const [supplementError, setSupplementError] = useState('')
  const [statuses, setStatuses] = useState<StripeStatus[]>(stripeStatuses)
  const exportMenu = useRef<HTMLDivElement>(null)
  const filteredRows = useMemo(() => { const term = query.trim().toLowerCase(); return term ? rows.filter((row) => Object.values(row).some((value) => value.toLowerCase().includes(term))) : rows }, [query, rows])

  useEffect(() => { const close = (event: MouseEvent) => { if (!exportMenu.current?.contains(event.target as Node)) setExportOpen(false) }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close) }, [])

  const loadContacts = async () => {
    if (!date) { setError('Choose a valid EST date.'); return }
    if (!statuses.length) { setError('Select at least one Stripe status.'); return }
    setFetchStartedAt(Date.now()); setFetchFinishedAt(null)
    setFetchStage('Fetching Stripe contacts and recovering phone numbers…')
    setFetchDetail('Loading payment records, checking Stripe and HubSpot details, and recovering missing numbers. Estimating time after the first batch.')
    setEstimatedFinish(null)
    setLoading(true); setError(''); setSummary('')
    setRows([])
    try {
      for (let batch = 0; batch < 100; batch += 1) {
      const response = await fetch(getApiUrl(`/api/ac-automation?date=${encodeURIComponent(date)}&statuses=${encodeURIComponent(statuses.join(','))}`))
      const payload = await response.json() as AcResponse
      if (!response.ok) throw new Error(payload.message || 'Unable to load abandoned carts.')
      setRows((payload.contacts ?? []).map((contact, index) => ({
        email: contact.email, firstName: contact.firstName, lastName: contact.lastName,
        phone: contact.phone ? `+${contact.phone}` : '', treatment: 'Weight Loss Injections',
        ...abandonedCartDeal(contact, index),
      })))
      const recovered = Object.entries(payload.phoneRecovery ?? {}).filter(([source]) => source !== 'unavailable').map(([source, count]) => `${count} via ${source.replaceAll('_', ' ')}`).join(', ')
      const pending = payload.dashboardPending ?? 0
      if (pending) {
        setFetchStage('Fetching missing phone numbers from Stripe Dashboard…')
        setFetchDetail(`${pending} payments queued · ${batch + 1} batches completed. Contacts below update as numbers arrive. Keep this page open.`)
        const estimate = payload.dashboardEstimatedSeconds
        setEstimatedFinish(estimate && Number.isFinite(estimate) ? Date.now() + estimate * 1000 : null)
      }
      setSummary(`${payload.message || `${payload.contacts?.length ?? 0} unique contacts imported. ${payload.unavailablePhones ?? 0} phone numbers unavailable.`}${recovered ? ` Phone recovery: ${recovered}.` : ''}${pending ? ` Continuing phone recovery: ${pending} payments still queued. Keep this page open.${batch === 99 ? ' Click Apply to continue the remaining batch.' : ''}` : ''}`)
      if (isLocalDashboard || !pending) break
      await new Promise(resolve => window.setTimeout(resolve, 500))
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to load abandoned carts.') }
    finally { setFetchFinishedAt(Date.now()); setLoading(false) }
  }

  const exportCsv = () => { const lines = [columns.map((column) => escapeCsv(column.label)).join(','), ...filteredRows.map((row) => columns.map((column) => escapeCsv(row[column.key] ?? '')).join(','))]; downloadFile(`\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8', 'csv'); setExportOpen(false) }
  const exportExcel = () => { const cells = (values: string[], header = false) => values.map((value) => `<Cell${header ? ' ss:StyleID="Header"' : ''}><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`).join(''); const sheetRows = `<Row>${cells(columns.map((column) => column.label), true)}</Row>${filteredRows.map((row) => `<Row>${cells(columns.map((column) => row[column.key] ?? ''))}</Row>`).join('')}`; downloadFile(`<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#E5F0DF" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="AC Automation"><Table>${sheetRows}</Table></Worksheet></Workbook>`, 'application/vnd.ms-excel;charset=utf-8', 'xls'); setExportOpen(false) }
  const exportSupplementCsv = () => { const lines = [columns.map((column) => escapeCsv(column.label)).join(','), ...supplementRows.map((row) => columns.map((column) => escapeCsv(row[column.key] ?? '')).join(','))]; downloadFile(`\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8', 'csv'); setExportOpen(false) }
  const exportSupplementExcel = () => { const cells = (values: string[], header = false) => values.map((value) => `<Cell${header ? ' ss:StyleID="Header"' : ''}><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`).join(''); const sheetRows = `<Row>${cells(columns.map((column) => column.label), true)}</Row>${supplementRows.map((row) => `<Row>${cells(columns.map((column) => row[column.key] ?? ''))}</Row>`).join('')}`; downloadFile(`<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#E5F0DF" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="CS Supplements"><Table>${sheetRows}</Table></Worksheet></Workbook>`, 'application/vnd.ms-excel;charset=utf-8', 'xls'); setExportOpen(false) }

  const loadSupplementContacts = async () => {
    if (!supplementDate) return
    setSupplementStartedAt(Date.now()); setSupplementFinishedAt(null)
    setSupplementLoading(true); setSupplementError('')
    try {
      const response = await fetch(getApiUrl('/api/shopify/orders'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: supplementDate, mode: 'contacts' }) })
      const payload = await response.json() as { contacts?: ShopifyContact[]; message?: string }
      if (!response.ok) throw new Error(payload.message || 'Unable to load Shopify orders.')
      setSupplementRows((payload.contacts ?? []).map((contact, index) => {
        const phone = formatSupplementPhone(contact.billingPhone)
        return {
          email: phone ? `${phone.replace(/\D/g, '')}@dummy.com` : '',
          firstName: contact.firstName, lastName: contact.lastName,
          phone,
          treatment: 'Slim Boost - Weight Loss Booster',
          ...abandonedCartDeal(contact, index),
        }
      }))
    } catch (caught) { setSupplementRows([]); setSupplementError(caught instanceof Error ? caught.message : 'Unable to load Shopify orders.') }
    finally { setSupplementFinishedAt(Date.now()); setSupplementLoading(false) }
  }

  const connectStripe = async () => {
    setConnectingStripe(true); setError('')
    try {
      const response = await fetch(getApiUrl('/api/ac-automation?action=connect'))
      const payload = await response.json() as AcResponse
      if (!response.ok) throw new Error(payload.message || 'Unable to open Stripe login.')
      setSummary('Stripe session is not saved yet. In the Stripe window, sign in and click “Save Stripe session & close”.')
      for (let attempt = 0; attempt < 90; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 2_000))
        const statusResponse = await fetch(getApiUrl('/api/ac-automation?action=status'))
        const status = await statusResponse.json() as { connected?: boolean }
        if (status.connected) {
          setSummary('Stripe connected. Click Apply to fetch API, HubSpot, and Dashboard phone numbers.')
          return
        }
      }
      setSummary('Stripe session was not saved. Click Connect Stripe and then click “Save Stripe session & close” in the Stripe window.')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to open Stripe login.') }
    finally { setConnectingStripe(false) }
  }

  return <main className="ac-sheet-shell ac-automation-layout">
    <aside className="ac-automation-sidebar" aria-label="AC automation sections">
      <span>Automation section</span>
      <button className={section === 'general' ? 'active' : ''} type="button" onClick={() => setSection('general')}>
        <b>CS</b><span>CS General<small>Current automation</small></span>
      </button>
      <button className={section === 'supplements' ? 'active' : ''} type="button" onClick={() => setSection('supplements')}>
        <b>CS</b><span>CS Supplements<small>Supplement contacts</small></span>
      </button>
    </aside>
    <section className="ac-automation-content">
    <div className="ac-sheet-notice">Round robin: Brayam Zuluaga, then Alice Strelow, alternating within each list. In Bigin, map ?Pipeline Record Owner? to the owner field and choose ?Assign record owner: From Mapped Column?. This column exports their Bigin account emails. ?Assigned Agent? is for reference.</div>
    {section === 'general' ? <>
    <header className="ac-sheet-hero"><div><span className="ac-eyebrow"><i /> Customer recovery</span><h1>AC Automation</h1><p>Stripe checkout contacts, deduplicated and ready for follow-up.</p></div><div className="ac-sheet-summary"><div><span>Total contacts</span><strong>{rows.length}</strong></div><div><span>Time zone</span><strong>EST</strong></div><i /><small>{loading ? 'Loading Stripe data...' : `${statuses.length} statuses selected`}</small></div></header>
    <section className="ac-sheet-card" aria-labelledby="ac-sheet-title">
      <div className="ac-sheet-toolbar"><div><span>ABANDONED CART DATABASE</span><h2 id="ac-sheet-title">Recovery contacts</h2></div><div className="ac-sheet-actions">
        <label className="ac-date-field">Date equals <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <fieldset className="ac-status-filter"><legend>Status</legend>{stripeStatuses.map((status) => <label key={status}><input type="checkbox" checked={statuses.includes(status)} onChange={() => setStatuses((current) => current.includes(status) ? current.filter((item) => item !== status) : [...current, status])} /><span>{status}</span></label>)}</fieldset>
        {isLocalDashboard
          ? <button type="button" onClick={connectStripe} disabled={connectingStripe}>{connectingStripe ? 'Opening...' : 'Connect Stripe'}</button>
          : <StripeOnlineConnection apiUrl={getApiUrl} />}
        <button type="button" onClick={loadContacts} disabled={loading || !date}>{loading ? 'Loading...' : 'Apply'}</button>
        {filtering ? <label className="ac-sheet-search"><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter contacts..." /><button type="button" onClick={() => { setFiltering(false); setQuery('') }}>×</button></label> : null}
        <button type="button" onClick={() => setFiltering(true)}><FilterIcon /> Filter</button>
        <div className="ac-export-menu" ref={exportMenu}><button type="button" disabled={!filteredRows.length} aria-expanded={exportOpen} onClick={() => setExportOpen((open) => !open)}>Export <span>⌄</span></button>{exportOpen ? <div className="ac-export-options" role="menu"><button type="button" onClick={exportCsv}><b>CSV</b><span>.csv</span><small>Comma-separated values</small></button><button type="button" onClick={exportExcel}><b>Excel</b><span>.xls</span><small>Microsoft Excel workbook</small></button></div> : null}</div>
      </div></div>
      <FetchDuration startedAt={fetchStartedAt} finishedAt={fetchFinishedAt} label={fetchStage} detail={fetchDetail} estimatedFinish={estimatedFinish} />
      {summary ? <div className="ac-sheet-notice" role="status">{summary}</div> : null}
      {error ? <div className="ac-sheet-error" role="alert">{error}</div> : null}
      <div className="ac-spreadsheet-wrap"><table className="ac-spreadsheet" style={{ minWidth: columns.reduce((sum, column) => sum + column.width, 38) }}><colgroup><col style={{ width: 38 }} />{columns.map((column) => <col key={column.key} style={{ width: column.width }} />)}</colgroup><thead><tr className="ac-letter-row"><th />{columns.map((column, index) => <th key={column.key}>{letters[index]}</th>)}</tr><tr className="ac-heading-row"><th>1</th>{columns.map((column) => <th key={column.key}><span>{column.label}</span><button type="button" onClick={() => setFiltering(true)}><FilterIcon /></button></th>)}</tr></thead><tbody>{filteredRows.map((row, index) => <tr key={`${row.email}-${index}`}><th>{index + 2}</th>{columns.map((column) => <td key={column.key}>{row[column.key] ?? ''}</td>)}</tr>)}</tbody></table>
        {!loading && !filteredRows.length ? <div className="ac-sheet-empty"><strong>{query ? 'No matching contacts' : 'No contacts'}</strong><p>{query ? `No contacts match “${query}”.` : error ? 'Correct the issue above and apply the date filter again.' : 'Choose an EST date and click Apply.'}</p></div> : null}
      </div>
    </section>
    </> : <>
      <header className="ac-sheet-hero"><div><span className="ac-eyebrow"><i /> Customer recovery</span><h1>CS Supplements</h1><p>Supplement abandoned checkouts, ready for follow-up.</p></div><div className="ac-sheet-summary"><div><span>Total contacts</span><strong>{supplementRows.length}</strong></div><div><span>Source</span><strong>Shopify</strong></div><i /><small>{supplementLoading ? 'Loading checkouts...' : 'Billing phone · shipping name'}</small></div></header>
      <section className="ac-sheet-card" aria-labelledby="ac-supplements-title">
        <div className="ac-sheet-toolbar"><div><span>SHOPIFY ABANDONED CHECKOUTS</span><h2 id="ac-supplements-title">Supplement recovery contacts</h2></div><div className="ac-sheet-actions"><label className="ac-date-field">Date equals <input type="date" value={supplementDate} onChange={(event) => setSupplementDate(event.target.value)} /></label><button type="button" onClick={loadSupplementContacts} disabled={supplementLoading || !supplementDate}>{supplementLoading ? 'Loading...' : 'Apply'}</button><div className="ac-export-menu" ref={exportMenu}><button type="button" disabled={!supplementRows.length} aria-expanded={exportOpen} onClick={() => setExportOpen((open) => !open)}>Export <span>⌄</span></button>{exportOpen ? <div className="ac-export-options" role="menu"><button type="button" onClick={exportSupplementCsv}><b>CSV</b><span>.csv</span><small>Comma-separated values</small></button><button type="button" onClick={exportSupplementExcel}><b>Excel</b><span>.xls</span><small>Microsoft Excel workbook</small></button></div> : null}</div></div></div>
        <FetchDuration startedAt={supplementStartedAt} finishedAt={supplementFinishedAt} label="Fetching Shopify contacts" />
        {supplementError ? <div className="ac-sheet-error" role="alert">{supplementError}</div> : null}
        <div className="ac-spreadsheet-wrap"><table className="ac-spreadsheet" style={{ minWidth: columns.reduce((sum, column) => sum + column.width, 38) }}><colgroup><col style={{ width: 38 }} />{columns.map((column) => <col key={column.key} style={{ width: column.width }} />)}</colgroup><thead><tr className="ac-letter-row"><th />{columns.map((column, index) => <th key={column.key}>{letters[index]}</th>)}</tr><tr className="ac-heading-row"><th>1</th>{columns.map((column) => <th key={column.key}><span>{column.label}</span><button type="button" aria-label={`Filter ${column.label}`}><FilterIcon /></button></th>)}</tr></thead><tbody>{supplementRows.map((row, index) => <tr key={`${row.email}-${index}`}><th>{index + 2}</th>{columns.map((column) => <td key={column.key}>{row[column.key] ?? ''}</td>)}</tr>)}</tbody></table>
          {!supplementLoading && !supplementRows.length ? <div className="ac-sheet-empty"><strong>No contacts</strong><p>Select a date and click Apply to load Shopify orders.</p></div> : null}
        </div>
      </section>
    </>}
    </section>
  </main>
}

export default ACAutomation
