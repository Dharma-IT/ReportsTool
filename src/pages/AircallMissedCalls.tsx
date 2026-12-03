import { useEffect, useState } from 'react'

type Call = { id: number; clientNumber: string }
const storageKey = 'aircall-missed-call-followups'
const configuredBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const apiBase = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? ''
  : configuredBase === 'https://dharma-campaignreport-1.onrender.com' ? 'https://dharma-campaignreport-503z.onrender.com' : configuredBase

export default function AircallMissedCalls() {
  const [date, setDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
  const [calls, setCalls] = useState<Call[]>([])
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [statuses, setStatuses] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {} } catch { return {} }
  })

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setCalls([])
    async function load() {
      try {
        const response = await fetch(`${apiBase}/api/aircall-unanswered?date=${encodeURIComponent(date)}`, { signal: controller.signal })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.message ?? 'Unable to fetch Aircall calls.')
        if (!controller.signal.aborted) setCalls(payload.calls)
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to fetch Aircall calls.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [date, refresh])

  function updateStatus(id: number, status: string) {
    const next = { ...statuses, [id]: status }
    setStatuses(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setSaveError('') }
    catch { setSaveError('Unable to save the status in this browser.') }
  }

  return <main className="dashboard-shell missed-calls-page">
    <section className="missed-calls-panel">
      <p className="eyebrow">Aircall</p>
      <h1>Missed Calls</h1>
      <p>Inbound calls that ended without being answered. Dates use New York time.</p>
      <div className="missed-calls-controls">
        <label className="missed-calls-filter"><span>Report date</span><input type="date" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value) }} /></label>
        <button className="fetch-button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
    </section>
    <section className="missed-calls-results" aria-label="Missed calls">
      <p>Follow-up statuses are saved in this browser.</p>
      {error && <p role="alert">{error}</p>}
      {saveError && <p role="alert">{saveError}</p>}
      {loading ? <p role="status">Loading Aircall calls…</p> : !error && calls.length === 0 ? <p>No unanswered inbound calls for this date.</p> : null}
      <table className="aircall-missed-table" aria-busy={loading}>
        <thead><tr><th scope="col">Client number</th><th scope="col">Follow-up status</th></tr></thead>
        <tbody>{calls.map((call) => <tr key={call.id}>
          <td>{call.clientNumber || 'Unknown number'}</td>
          <td><select aria-label={`Follow-up status for ${call.clientNumber}, call ${call.id}`} value={statuses[call.id] === 'called' ? 'called' : 'not-called'} onChange={(event) => updateStatus(call.id, event.target.value)}><option value="not-called">Not called</option><option value="called">Called</option></select></td>
        </tr>)}</tbody>
      </table>
    </section>
  </main>
}
