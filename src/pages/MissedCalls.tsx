import { useRef, useState } from 'react'
import './UnderConstruction.css'
import './AircallMissedCalls.css'
import './CallConfirmation.css'

type NumberRow = { phone: string; missedCount: number; lastMissedAt: string; called: boolean; firstCallbackAt: string | null; calledBy: string[]; callCount: number }
type Report = { reportDate: string; checkedThrough: string; totalNumbers: number; notCalled: number; numbers: NumberRow[] }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const yesterday = () => { const date = new Date(`${today()}T12:00:00Z`); date.setUTCDate(date.getUTCDate()-1); return date.toISOString().slice(0,10) }
const time = (value: string) => new Date(value).toLocaleString('en-US', { timeZone:'America/New_York', month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit' })
export default function MissedCalls() {
  const [date, setDate] = useState(yesterday)
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('not-called')
  const [search, setSearch] = useState('')
  const running = useRef(false)
  async function verify(event: React.FormEvent) {
    event.preventDefault()
    if (running.current) return
    running.current = true; setLoading(true); setError(''); setReport(null)
    try {
      const response = await fetch(`/api/call-confirmation?${new URLSearchParams({date})}`, { cache:'no-store', signal:AbortSignal.timeout(180000) })
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The verification API is unavailable. Deploy the updated server and try again.')
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.message || 'Unable to verify calls.')
      setReport(payload)
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to verify calls.') }
    finally { running.current = false; setLoading(false) }
  }
  const rows = (report?.numbers ?? []).filter(row => (filter === 'all' || row.called === (filter === 'called')) && row.phone.replace(/\D/g,'').includes(search.replace(/\D/g,'')))
  function exportCsv() {
    const values = [['Client number','Status','Missed calls','Last missed (New York)','First outbound after miss (New York)','Called by','Outbound attempts'], ...rows.map(row => [row.phone,row.called?'Called':'Not called',row.missedCount,time(row.lastMissedAt),row.firstCallbackAt?time(row.firstCallbackAt):'',row.calledBy.join(', '),row.callCount])]
    const csv = values.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}))
    const a = document.createElement('a'); a.href=url; a.download=`call-confirmation-${report?.reportDate}.csv`; a.click(); URL.revokeObjectURL(url)
  }
  return <main className="bigin-report aircall-missed-report confirmation-sheet">
    <header className="bigin-heading"><div><span className="bigin-eyebrow">Aircall / Callback verification</span><h1>Call Confirmation</h1><p>Check whether missed callers received a later outbound call.</p></div><span className="bigin-source">Verified from Aircall activity</span></header>
    <form className="bigin-filters" onSubmit={verify}>
      <label>Missed call date · New York<input aria-label="Missed call date" type="date" required max={today()} value={date} disabled={loading} onChange={event=>{setDate(event.target.value);setReport(null);setError('')}} /></label>
      <button type="button" className="bigin-export-button" disabled={loading} onClick={()=>{setDate(yesterday());setReport(null);setError('')}}>Yesterday</button>
      <button type="submit" disabled={loading || !date}>{loading ? 'Verifying calls…' : 'Verify callbacks'}</button>
      <p>Eastern Time (EST/EDT) · Callbacks checked through now</p>
    </form>
    <p className="confirmation-rule">Each phone number counts once. An outbound attempt must start after its latest missed call ends. A later unanswered inbound call requires a new callback. Any agent’s outbound attempt counts, whether or not the client answers.</p>
    {error && <p className="bigin-error" role="alert">{error}</p>}
    {loading && <p className="aircall-sync-notice" role="status">Loading missed calls and checking subsequent outbound activity in Aircall…</p>}
    {report && <>
      <section className="confirmation-totals" aria-label="Verification totals">
        <div><span>Unique missed numbers</span><strong>{report.totalNumbers}</strong></div>
        <div><span>Called back</span><strong>{report.totalNumbers-report.notCalled}</strong></div>
        <div className={report.notCalled?'needs-callback':'all-good'}><span>Not called</span><strong>{report.notCalled}</strong></div>
      </section>
      <p role="status" className={`confirmation-result ${report.notCalled?'needs-callback':'all-good'}`}>{report.totalNumbers === 0 ? 'No missed calls for this date.' : report.notCalled === 0 ? 'All good — every missed number has a later outbound call.' : `${report.notCalled} number${report.notCalled===1?'':'s'} still need${report.notCalled===1?'s':''} a callback.`}</p>
    </>}
    <section className="bigin-table-card" aria-label="Callback verification sheet">
      <div className="bigin-table-heading"><h2>Callback verification</h2><div className="bigin-table-actions">
        <select aria-label="Filter callback status" value={filter} onChange={event=>setFilter(event.target.value)}><option value="not-called">Not called</option><option value="all">All numbers</option><option value="called">Called</option></select>
        <input className="confirmation-search" type="search" aria-label="Search phone number" placeholder="Search number" value={search} onChange={event=>setSearch(event.target.value)} />
        <button type="button" className="bigin-export-button" disabled={!report || !rows.length} onClick={exportCsv}>Export CSV</button>
      </div></div>
      <div className="bigin-table-scroll"><table aria-busy={loading}><thead><tr>{['#','Client number','Verification','Missed calls','Latest missed · ET','First callback · ET','Called by','Outbound attempts'].map((label,index)=><th key={label} scope="col"><span className="aircall-column-letter">{String.fromCharCode(65+index)}</span>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row,index)=><tr key={row.phone}><td>{index+1}</td><td>{/\d/.test(row.phone)?<a href={`tel:${row.phone.replace(/[^+\d]/g,'')}`}>{row.phone}</a>:row.phone}</td><td><span className={`confirmation-status ${row.called?'all-good':'needs-callback'}`}>{row.called?'Called':'Not called'}</span></td><td>{row.missedCount}</td><td>{time(row.lastMissedAt)}</td><td>{row.firstCallbackAt?time(row.firstCallbackAt):'—'}</td><td>{row.calledBy.join(', ') || '—'}</td><td>{row.callCount}</td></tr>)}
      {!rows.length && <tr><td colSpan={8} className="bigin-empty">{loading?'Verifying Aircall activity…':!report?'Choose a missed call date and click Verify callbacks.':report.notCalled===0 && filter==='not-called'?'No numbers awaiting a callback.':'No numbers match this view.'}</td></tr>}</tbody></table></div>
      <footer className="bigin-pagination"><span>{report?`${report.reportDate} · ${rows.length} of ${report.totalNumbers} numbers`:'One row per phone number'}</span><span>{report?`Checked through ${time(report.checkedThrough)} ET`:'New York · EST/EDT'}</span></footer>
    </section>
  </main>
}
