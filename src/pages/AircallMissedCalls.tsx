import { useEffect, useRef, useState } from 'react'
import './UnderConstruction.css'
import './AircallMissedCalls.css'

type Call = { id: number; clientNumber: string; status?: string; assignedTo?: string; contacts?: { id: string; name: string; email: string }[]; contactLookupFailed?: boolean }
type Report = { reportDate: string; state: string; calls: Call[]; leadManagementMembers: string[]; shareToken?: string; updatedAt: string; warning?: string }
type History = { report_date: string; state: string; updated_at: string }
type Change = { id: number; call_id: string; field: string; previous_value: string; new_value: string; source: string; changed_at: string }
const biginWebBase = 'https://bigin.zoho.com/bigin/org945767910/Home'
const configuredBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const apiBase = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : configuredBase === 'https://dharma-campaignreport-1.onrender.com' ? 'https://dharma-campaignreport-503z.onrender.com' : configuredBase
async function api(path: string, options?: RequestInit) {
  const response = await fetch(`${apiBase}${path}`, { ...options, signal: AbortSignal.timeout(120000) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.message ?? 'Unable to load or save this report.')
  return payload
}

export default function AircallMissedCalls({ shared = false }: { shared?: boolean }) {
  const [date, setDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
  const [report, setReport] = useState<Report | null>(null)
  const [history, setHistory] = useState<History[]>([])
  const [historyReady, setHistoryReady] = useState(false)
  const [historyChecking, setHistoryChecking] = useState(!shared)
  const [historyError, setHistoryError] = useState('')
  const [historyRetry, setHistoryRetry] = useState(0)
  const [loading, setLoading] = useState(shared)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [changes, setChanges] = useState<Change[] | null>(null)
  const [shareUrl, setShareUrl] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current) }, [])
  const [token] = useState(() => shared ? new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '' : '')
  const busy = useRef(false)
  const generation = useRef(0)
  const calls = report?.calls ?? []
  const members = report?.leadManagementMembers ?? []
  const selectedSaved = history.some(row => row.report_date === date && row.state === 'ready')
  const query = shared ? `token=${encodeURIComponent(token)}` : `date=${report?.reportDate ?? date}`
  const openedDate = report?.reportDate

  useEffect(() => {
    let active = true
    let inFlight = false
    const refresh = async () => {
      if (inFlight) return
      inFlight = true
      try {
        if (shared) {
          if (!token) throw new Error('This shared table link is incomplete.')
          const version = generation.current
          const payload = await api(`/api/missed-call-reports?token=${encodeURIComponent(token)}`)
          if (active && !busy.current && version === generation.current) { setReport(payload); setError('') }
        } else {
          const response = await fetch(`${apiBase}/api/missed-call-reports`, { signal:AbortSignal.timeout(20000), cache:'no-store' })
          const payload = await response.json()
          if (!response.ok) throw new Error(payload.message ?? 'Unable to load saved dates.')
          if (active) { setHistory(payload.rows); setHistoryReady(true); setHistoryError('') }
        }
      } catch (err) {
        if (active) {
          if (shared) setError(err instanceof Error ? err.message : 'Unable to load shared table.')
          else setHistoryError('Cannot reach saved report history. Retry the connection; saved tables will not be overwritten.')
        }
      }
      finally { inFlight=false; if (active) { if (shared) setLoading(false); else setHistoryChecking(false) } }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [shared, token, historyRetry])

  useEffect(() => {
    if (shared || !openedDate) return
    let active = true
    const reportDate = openedDate
    const timer = window.setInterval(async () => {
      if (busy.current) return
      const version = generation.current
      try {
        const payload = await api(`/api/missed-call-reports?date=${reportDate}`)
        if (active && !busy.current && version === generation.current) { setReport(payload); setNotice('') }
      } catch { if (active) setNotice('Live sync interrupted. Your last loaded table is shown; retrying…') }
    }, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [shared, openedDate])

  async function openReport(target = date) {
    if (busy.current) return
    busy.current = true; generation.current++; setLoading(true); setError(''); setNotice(''); setChanges(null); setShareUrl('')
    try {
      const payload = await api(`/api/aircall-unanswered?date=${target}`, { method:'POST' })
      setReport(payload); setDate(target)
      setHistory(previous => [{ report_date:target,state:'ready',updated_at:payload.updatedAt },...previous.filter(row=>row.report_date!==target)])
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to open report.') }
    finally { busy.current=false; setLoading(false) }
  }

  async function edit(ids: string[], field: 'status' | 'assignedTo', value: string) {
    if (busy.current || !report) return
    busy.current=true; generation.current++; setSaving(true); setError(''); setNotice(''); setChanges(null)
    try {
      const payload = await api(`/api/missed-call-reports?${query}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ids,field,value}) })
      setReport(payload); setNotice('Saved to shared report')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save change. Please retry.') }
    finally { busy.current=false; setSaving(false) }
  }

  async function share() {
    if (!report?.shareToken) return
    setLinkCopied(false)
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    const url = `${window.location.origin}/shared/missed-calls#token=${report.shareToken}`
    setShareUrl(url)
    try {
      try { await navigator.clipboard.writeText(url) }
      catch {
        const field = document.createElement('textarea')
        field.value = url
        field.style.position = 'fixed'
        field.style.opacity = '0'
        document.body.appendChild(field)
        field.select()
        try { if (!document.execCommand('copy')) throw new Error('Copy unavailable') }
        finally { field.remove() }
      }
      setNotice('')
      setLinkCopied(true)
      copiedTimer.current = setTimeout(() => setLinkCopied(false), 2500)
    } catch { setNotice('Automatic copying was blocked. Copy the task link below.') }
  }

  async function viewChanges() {
    try { const payload = await api(`/api/missed-call-reports?${query}&changes=1`); setChanges(payload.changes) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load change history.') }
  }

  return <main className="bigin-report aircall-missed-report">
    <header className="bigin-heading"><div><span className="bigin-eyebrow">{shared ? 'Shared table' : 'Aircall / Inbound'}</span><h1>Missed Calls</h1><p>{shared ? `${report?.reportDate ?? ''} · New York Eastern Time` : 'Client calls that ended without being answered.'}</p></div><span className="bigin-source">{shared ? 'Changes sync to the dashboard' : 'Aircall + Bigin contacts'}</span></header>
    {!shared && <form className="bigin-filters" onSubmit={event=>{event.preventDefault(); if (!historyReady) { setHistoryChecking(true); setHistoryRetry(value=>value+1) } else void openReport()}}>
      <label>Report date · New York<input type="date" required disabled={loading || saving} value={date} onChange={event=>setDate(event.target.value)} /></label>
      <button disabled={loading || saving || !date || (!historyReady && historyChecking)} type="submit">{loading ? 'Opening…' : !historyReady ? historyChecking ? 'Checking saved dates…' : 'Retry connection' : selectedSaved ? 'View' : 'Fetch'}</button>
      <label>Saved report history<select aria-label="Saved report history" value="" disabled={loading || saving} onChange={event=>{if(event.target.value) void openReport(event.target.value)}}><option value="" disabled>Choose a saved date</option>{history.filter(row=>row.state==='ready').sort((a,b)=>b.report_date.localeCompare(a.report_date)).map(row=><option key={row.report_date} value={row.report_date}>{row.report_date}</option>)}</select></label>
      <p>Eastern Time (EST/EDT) · Saved dates open without refetching</p>
    </form>}
    {historyError && <p role="alert" className="bigin-error">{historyError}</p>}
    {error && <p role="alert" className="bigin-error">{error}</p>}
    {report?.warning && <p role="status" className="bigin-error">{report.warning}</p>}
    {(notice || saving) && <p role="status" className="aircall-sync-notice">{saving ? 'Saving…' : notice}</p>}
    {shareUrl && <label className="aircall-share-link">Shared table link<input aria-label="Shared table link" value={shareUrl} readOnly onFocus={event=>event.target.select()} /></label>}
    <section className="bigin-table-card" aria-label="Missed calls">
      <div className="bigin-table-heading"><h2>Unanswered inbound calls</h2><div className="bigin-table-actions"><span>{report ? `${report.reportDate} · ${calls.length} calls` : 'Ready to fetch'}</span>
        <select aria-label="Assign all calls to" value="" disabled={loading || saving || !calls.length} onChange={event=>{if(event.target.value) void edit(calls.map(call=>String(call.id)),'assignedTo',event.target.value)}}><option value="" disabled>Assign all to…</option>{members.map(name=><option key={name} value={name}>Assign all to {name}</option>)}</select>
        {!shared && report && <><span className="aircall-task-link-wrap">{linkCopied && <span className="aircall-copy-popup" role="status">✓ Task link copied</span>}<button type="button" className="bigin-export-button aircall-task-link" disabled={loading || saving} onClick={()=>void share()}>Task Link</button></span><button type="button" className="bigin-export-button" onClick={()=>void viewChanges()}>Change history</button></>}
      </div></div>
      <div className="bigin-table-scroll"><table aria-busy={loading || saving}><thead><tr>{['Client number','Follow-up status','Client name','Email','Assigned to'].map((label,index)=><th key={label} scope="col"><span className="aircall-column-letter">{String.fromCharCode(65+index)}</span>{label}</th>)}</tr></thead>
        <tbody>{calls.map(call=><tr key={call.id}>
          <td>{call.clientNumber || 'Unknown number'}</td>
          <td><select aria-label={`Follow-up status for ${call.clientNumber}, call ${call.id}`} disabled={loading || saving} value={call.status==='called'?'called':'not-called'} onChange={event=>void edit([String(call.id)],'status',event.target.value)}><option value="not-called">Not called</option><option value="called">Called</option></select></td>
          <td>{call.contacts?.length ? call.contacts.map(contact=><div className="aircall-contact" key={contact.id}><a className="bigin-deal-link" href={`${biginWebBase}#/contacts/${encodeURIComponent(contact.id)}?section=notes`} target="_blank" rel="noopener noreferrer">{contact.name} ↗</a></div>) : call.contactLookupFailed ? 'Lookup unavailable' : 'No matching contact'}</td>
          <td>{call.contacts?.length ? call.contacts.map(contact=><div className="aircall-contact" key={contact.id}>{contact.email || 'No email'}</div>) : '—'}</td>
          <td><select className="aircall-assignee" aria-label={`Assigned to for ${call.clientNumber}, call ${call.id}`} disabled={loading || saving} value={call.assignedTo ?? ''} onChange={event=>void edit([String(call.id)],'assignedTo',event.target.value)}><option value="">Unassigned</option>{[...new Set([...members,...(call.assignedTo?[call.assignedTo]:[])])].map(name=><option key={name} value={name}>{name}</option>)}</select></td>
        </tr>)}{!calls.length && <tr><td colSpan={5} className="bigin-empty" role="status">{loading ? 'Opening saved table or fetching new calls…' : error ? 'Unable to load this table.' : !report ? shared ? 'Shared table unavailable.' : 'Choose a New York report date, then click Fetch or View.' : 'No unanswered inbound calls for this date.'}</td></tr>}</tbody>
      </table></div>
      <footer className="bigin-pagination"><span>{report ? 'Saved centrally · Changes sync every 5 seconds' : 'Reports save automatically after fetching'}</span><span>New York · EST/EDT</span></footer>
    </section>
    {!shared && changes && <section className="bigin-table-card"><div className="bigin-table-heading"><h2>Change history</h2><span>Latest 200 changes</span></div><div className="bigin-table-scroll"><table><thead><tr>{['Time (New York)','Client number','Field','Before','After','Source'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{changes.map(change=><tr key={change.id}><td>{new Date(change.changed_at).toLocaleString('en-US',{timeZone:'America/New_York'})}</td><td>{calls.find(call=>String(call.id)===change.call_id)?.clientNumber ?? change.call_id}</td><td>{change.field==='assignedTo'?'Assigned to':'Status'}</td><td>{change.previous_value || 'Unassigned'}</td><td>{change.new_value || 'Unassigned'}</td><td>{change.source}</td></tr>)}{!changes.length && <tr><td colSpan={6} className="bigin-empty">No changes yet.</td></tr>}</tbody></table></div></section>}
  </main>
}
