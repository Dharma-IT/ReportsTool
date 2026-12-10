import { useEffect, useRef, useState } from 'react'
import './UnderConstruction.css'
import './AircallMissedCalls.css'

type Call = { id: number; clientNumber: string; status?: string; assignedTo?: string; contacts?: { id: string; name: string; email: string }[]; contactLookupFailed?: boolean }
type Report = { reportDate: string; state: string; calls: Call[]; leadManagementMembers: string[]; updatedAt: string; warning?: string }
type History = { report_date: string; state: string; updated_at: string }
type Change = { id: number; call_id: string; field: string; previous_value: string; new_value: string; source: string; changed_at: string }
const biginWebBase = 'https://bigin.zoho.com/bigin/org945767910/Home'
// Vercel proxies this tab's API routes to Render; local Vite serves them directly.
const apiBase = ''
async function api(path: string, options?: RequestInit) {
  const response = await fetch(`${apiBase}${path}`, { ...options, signal: AbortSignal.timeout(120000) })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`The report server returned an unexpected response (${response.status}). Please retry shortly.`)
  }
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.message ?? 'Unable to load or save this report.')
  return payload
}

export default function AircallMissedCalls() {
  const [date, setDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
  const [report, setReport] = useState<Report | null>(null)
  const [history, setHistory] = useState<History[]>([])
  const [historyReady, setHistoryReady] = useState(false)
  const [historyChecking, setHistoryChecking] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [historyRetry, setHistoryRetry] = useState(0)
  const [loading, setLoading] = useState(false)
  const [savedLoading, setSavedLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [fetchStartedAt, setFetchStartedAt] = useState<number | null>(null)
  const [fetchElapsed, setFetchElapsed] = useState(0)
  const [fetchEstimate, setFetchEstimate] = useState(30)
  const [fetchLabel, setFetchLabel] = useState('')
  const [fetchResult, setFetchResult] = useState('')
  const lastFetchSeconds = useRef(30)
  const [changes, setChanges] = useState<Change[] | null>(null)
  const busy = useRef(false)
  const generation = useRef(0)
  const calls = report?.calls ?? []
  const members = report?.leadManagementMembers ?? []
  const query = `date=${report?.reportDate ?? date}`
  const openedDate = report?.reportDate
  const hasSavedDate = history.some(row=>row.report_date===date && row.state==='ready')

  useEffect(() => {
    if (!hasSavedDate || busy.current) return
    let active = true
    const version = generation.current
    async function loadSaved() {
      setSavedLoading(true)
      try {
        const payload = await api(`/api/missed-call-reports?date=${date}`)
        if (active && version===generation.current && !busy.current) { setReport(payload); setError('') }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : 'Unable to open saved calls.') }
      finally { if (active) setSavedLoading(false) }
    }
    void loadSaved()
    return () => { active=false }
  }, [date, hasSavedDate])

  useEffect(() => {
    if (fetchStartedAt === null) return
    const timer = window.setInterval(() => setFetchElapsed(Math.floor((Date.now()-fetchStartedAt)/1000)),1000)
    return () => window.clearInterval(timer)
  }, [fetchStartedAt])

  useEffect(() => {
    let active = true
    let inFlight = false
    const refresh = async () => {
      if (inFlight) return
      inFlight = true
      try {
          const response = await fetch(`${apiBase}/api/missed-call-reports`, { signal:AbortSignal.timeout(20000), cache:'no-store' })
          const payload = await response.json()
          if (!response.ok) throw new Error(payload.message ?? 'Unable to load saved dates.')
          if (active) { setHistory(payload.rows); setHistoryReady(true); setHistoryError('') }
      } catch {
        if (active) setHistoryError('Cannot reach saved report history. Retry the connection; saved tables will not be overwritten.')
      }
      finally { inFlight=false; if (active) setHistoryChecking(false) }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [historyRetry])

  useEffect(() => {
    if (!openedDate) return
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
  }, [openedDate])

  async function openReport(target = date, savedOnly = false) {
    if (busy.current) return
    busy.current = true; generation.current++; setLoading(true); setError(''); setNotice(''); setChanges(null)
    const started = Date.now()
    const repeat = history.some(row=>row.report_date===target && row.state==='ready')
    setFetchResult('')
    if (!savedOnly) {
      setFetchLabel(repeat ? 'Checking for new missed calls' : 'Fetching missed calls')
      setFetchElapsed(0); setFetchEstimate(lastFetchSeconds.current); setFetchStartedAt(started)
    }
    try {
      const payload = await api(savedOnly ? `/api/missed-call-reports?date=${target}` : `/api/aircall-unanswered?date=${target}`, { method:savedOnly ? 'GET' : 'POST' })
      setReport(payload); setDate(target)
      if (!savedOnly) {
        lastFetchSeconds.current=Math.max(5,Math.ceil((Date.now()-started)/1000))
        const added = payload.addedCount
        setFetchResult(repeat ? typeof added !== 'number' ? 'Missed calls updated' : added===0 ? 'No new missed calls' : `${added} new missed call${added===1?'':'s'} added` : `${payload.calls.length} missed call${payload.calls.length===1?'':'s'} fetched`)
      }
      setHistory(previous => [{ report_date:target,state:'ready',updated_at:payload.updatedAt },...previous.filter(row=>row.report_date!==target)])
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to open report.') }
    finally { busy.current=false; setLoading(false); setFetchStartedAt(null) }
  }

  async function edit(ids: string[], field: 'status' | 'assignedTo', value: string) {
    if (busy.current || !report) return
    busy.current=true; generation.current++; setSaving(true); setError(''); setNotice(''); setChanges(null)
    try {
      const payload = await api(`/api/missed-call-reports?${query}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ids,field,value}) })
      setReport(payload); setNotice('Saved')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save change. Please retry.') }
    finally { busy.current=false; setSaving(false) }
  }

  async function viewChanges() {
    try { const payload = await api(`/api/missed-call-reports?${query}&changes=1`); setChanges(payload.changes) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load change history.') }
  }

  return <main className="bigin-report aircall-missed-report">
    <header className="bigin-heading"><div><span className="bigin-eyebrow">Aircall / Inbound</span><h1>Missed Calls</h1><p>Client calls that ended without being answered.</p></div><span className="bigin-source">Aircall + Bigin contacts</span></header>
    {<form className="bigin-filters" onSubmit={event=>{event.preventDefault(); if (!historyReady) { setHistoryChecking(true); setHistoryRetry(value=>value+1) } else void openReport()}}>
      <label>Report date · New York<input type="date" required disabled={loading || saving || savedLoading} value={date} onChange={event=>{generation.current++; setDate(event.target.value); setReport(null); setChanges(null); setFetchResult(''); setNotice(''); setError('')}} /></label>
      <button disabled={loading || saving || savedLoading || !date || (!historyReady && historyChecking)} type="submit">{savedLoading ? 'Loading saved calls…' : loading ? 'Opening…' : !historyReady ? historyChecking ? 'Checking saved dates…' : 'Retry connection' : 'Fetch'}</button>
      <p>Eastern Time (EST/EDT) · Fetch adds new calls and keeps saved progress</p>
    </form>}
    {historyError && <p role="alert" className="bigin-error">{historyError}</p>}
    {error && <p role="alert" className="bigin-error">{error}</p>}
    {(fetchStartedAt!==null || fetchResult) && <section className="aircall-fetch-progress" aria-label="Fetch progress">
      <div><strong role="status">{fetchResult || fetchLabel}</strong><span>{fetchResult ? 'Complete' : fetchElapsed < fetchEstimate ? `Estimated ~${fetchEstimate-fetchElapsed}s remaining` : 'Taking longer than estimated…'}</span></div>
      <div className="aircall-fetch-track" role="progressbar" aria-label="Estimated fetch progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fetchResult?100:Math.min(94,Math.round(8+86*(1-Math.exp(-fetchElapsed/(fetchEstimate*.6)))))}><span style={{width:`${fetchResult?100:Math.min(94,8+86*(1-Math.exp(-fetchElapsed/(fetchEstimate*.6))))}%`}} /></div>
    </section>}
    {report?.warning && <p role="status" className="bigin-error">{report.warning}</p>}
    {(notice || saving) && <p role="status" className="aircall-sync-notice">{saving ? 'Saving…' : notice}</p>}
    <section className="bigin-table-card" aria-label="Missed calls">
      <div className="bigin-table-heading"><h2>Unanswered inbound calls</h2><div className="bigin-table-actions"><span>{report ? `${report.reportDate} · ${calls.length} calls` : 'Ready to fetch'}</span>
        {report && <><button type="button" className="bigin-export-button" onClick={()=>void viewChanges()}>Change history</button></>}
      </div></div>
      <div className="bigin-table-scroll"><table aria-busy={loading || saving}><thead><tr>{['Client number','Follow-up status','Client name','Email','Assigned to'].map((label,index)=><th key={label} scope="col"><span className="aircall-column-letter">{String.fromCharCode(65+index)}</span>{label}</th>)}</tr></thead>
        <tbody>{calls.map(call=><tr key={call.id}>
          <td>{call.clientNumber || 'Unknown number'}</td>
          <td><select aria-label={`Follow-up status for ${call.clientNumber}, call ${call.id}`} disabled={loading || saving} value={call.status==='called'?'called':'not-called'} onChange={event=>void edit([String(call.id)],'status',event.target.value)}><option value="not-called">Not called</option><option value="called">Called</option></select></td>
          <td>{call.contacts?.length ? call.contacts.map(contact=><div className="aircall-contact" key={contact.id}><a className="bigin-deal-link" href={`${biginWebBase}#/contacts/${encodeURIComponent(contact.id)}?section=notes`} target="_blank" rel="noopener noreferrer">{contact.name} ↗</a></div>) : call.contactLookupFailed ? 'Lookup unavailable' : 'No matching contact'}</td>
          <td>{call.contacts?.length ? call.contacts.map(contact=><div className="aircall-contact" key={contact.id}>{contact.email || 'No email'}</div>) : '—'}</td>
          <td><select className="aircall-assignee" aria-label={`Assigned to for ${call.clientNumber}, call ${call.id}`} disabled={loading || saving} value={call.assignedTo ?? ''} onChange={event=>void edit([String(call.id)],'assignedTo',event.target.value)}><option value="">Unassigned</option>{[...new Set([...members,...(call.assignedTo?[call.assignedTo]:[])])].map(name=><option key={name} value={name}>{name}</option>)}</select></td>
        </tr>)}{!calls.length && <tr><td colSpan={5} className="bigin-empty" role="status">{loading ? 'Opening saved table or fetching new calls…' : error ? 'Unable to load this table.' : !report ? 'Choose a New York report date, then click Fetch or View.' : 'No unanswered inbound calls for this date.'}</td></tr>}</tbody>
      </table></div>
      <footer className="bigin-pagination"><span>{report ? 'Saved centrally · Changes sync every 5 seconds' : 'Reports save automatically after fetching'}</span><span>New York · EST/EDT</span></footer>
    </section>
    {changes && <section className="bigin-table-card"><div className="bigin-table-heading"><h2>Change history</h2><span>Latest 200 changes</span></div><div className="bigin-table-scroll"><table><thead><tr>{['Time (New York)','Client number','Field','Before','After','Source'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{changes.map(change=><tr key={change.id}><td>{new Date(change.changed_at).toLocaleString('en-US',{timeZone:'America/New_York'})}</td><td>{calls.find(call=>String(call.id)===change.call_id)?.clientNumber ?? change.call_id}</td><td>{change.field==='assignedTo'?'Assigned to':'Status'}</td><td>{change.previous_value || 'Unassigned'}</td><td>{change.new_value || 'Unassigned'}</td><td>{change.source}</td></tr>)}{!changes.length && <tr><td colSpan={6} className="bigin-empty">No changes yet.</td></tr>}</tbody></table></div></section>}
  </main>
}
