import { useMemo, useState } from 'react'
import ReportHeroVisual from '../components/ReportHeroVisual'
import { fetchBiginExpenseValues, useBiginExpenseAutosave } from '../lib/bigin-expense-autosave'
import type { ExpenseValues } from '../lib/bigin-expense-autosave'

type FinanceRow = { category: string; product: string; quantity: number; revenue: number; cogs: number }
type FinanceResponse = {
  reportDate: string
  dealCount: number
  rows: FinanceRow[]
  totalRevenue: number
  allocatedRevenue?: number
  reconciliationDifference?: number
  cogs: number
  operationCost?: number
  manualExpenses?: ExpenseValues
  adsCostMeta: number
  adsCostTiktok: number
  revenueLoss: { cancelled: number; dispute: number; refund: number }
  refundCount?: number
  cogsEstimated?: boolean
  message?: string
}
type ReportRange = 'daily' | 'range'

const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''

function getApiUrl(path: string) {
  const base = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : configuredApiBaseUrl
  return `${base}${path}`
}

const retryableStatuses = new Set([429, 502, 503, 504])

async function fetchFinanceReport(date: string, source: 'hubspot' | 'bigin' = 'hubspot') {
  const url = getApiUrl(`/api/${source === 'bigin' ? 'bigin-finance' : 'finance-report'}?date=${encodeURIComponent(date)}`)
  let lastError: unknown

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url)
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error('The Finance API is not available on the deployed server yet. Redeploy the latest server version, then click Apply again.')
      }
      const payload = await response.json() as FinanceResponse
      if (!response.ok) {
        const error = new Error(payload.message || `Unable to load the finance report for ${date}.`)
        if (!retryableStatuses.has(response.status)) throw error
        lastError = error
      } else {
        return payload
      }
    } catch (error) {
      lastError = error
      if (error instanceof Error && error.message.startsWith('The Finance API')) throw error
    }

    if (attempt < 2) await new Promise((resolve) => window.setTimeout(resolve, 600 * (attempt + 1)))
  }

  if (lastError instanceof TypeError) {
    throw new Error(`The Finance API could not be reached while loading ${date}. Check your connection and click Apply again.`)
  }
  throw lastError instanceof Error ? lastError : new Error(`Unable to load the finance report for ${date}.`)
}

function getNewYorkDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

const percent = (value: number, total: number) => total ? `${Math.round((value / total) * 100)}%` : '0%'
const productOrder = ['Lipo Mino', 'Metformin', 'NAD+', 'Nutritional Consultation', 'Semaglutide', 'Tirzepatide']
const retentionProducts = ['NAD+', 'NAD+ Spray', 'Semaglutide', 'Tirzepatide', 'Lipo Mino', 'Metformin', 'Sildenafil / Tadalafil', 'Zepbound']

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function datesBetween(start: string, end: string) {
  const dates: string[] = []
  for (let date = start; date <= end; date = shiftDate(date, 1)) dates.push(date)
  return dates
}

function mergeReports(reports: FinanceResponse[], reportDate: string): FinanceResponse {
  const rows = new Map<string, FinanceRow>()
  for (const report of reports) {
    for (const row of report.rows) {
      const key = `${row.category}|${row.product}`
      const current = rows.get(key) ?? { ...row, quantity: 0, revenue: 0, cogs: 0 }
      current.quantity += row.quantity
      current.revenue += row.revenue
      current.cogs += row.cogs
      rows.set(key, current)
    }
  }
  return {
    reportDate,
    dealCount: reports.reduce((sum, report) => sum + report.dealCount, 0),
    rows: [...rows.values()],
    refundCount: reports.reduce((sum, report) => sum + (report.refundCount ?? 0), 0),
    cogsEstimated: reports.some(report => report.cogsEstimated),
    totalRevenue: reports.reduce((sum, report) => sum + report.totalRevenue, 0),
    cogs: reports.reduce((sum, report) => sum + report.cogs, 0),
    operationCost: reports.reduce((sum, report) => sum + (report.operationCost ?? (report.totalRevenue - report.cogs) * 0.55), 0),
    adsCostMeta: reports.reduce((sum, report) => sum + report.adsCostMeta, 0),
    adsCostTiktok: reports.reduce((sum, report) => sum + report.adsCostTiktok, 0),
    revenueLoss: reports.reduce((total, report) => ({
      cancelled: total.cancelled + report.revenueLoss.cancelled,
      dispute: total.dispute + report.revenueLoss.dispute,
      refund: total.refund + report.revenueLoss.refund,
    }), { cancelled: 0, dispute: 0, refund: 0 }),
  }
}

function calculateNet(report: FinanceResponse | null) {
  if (!report) return 0
  const grossProfit = report.totalRevenue - report.cogs
  return grossProfit - (report.operationCost ?? grossProfit * 0.55) - report.adsCostMeta - report.adsCostTiktok
}

function displayMoney(value: number, dashWhenZero = false) {
  if (dashWhenZero && !value) return <><span className="currency-symbol">$</span><span>-</span></>
  const formatted = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return <><span className="currency-symbol">$</span><span>{value < 0 ? `(${formatted})` : formatted}</span></>
}

function FinanceReport({ source = 'hubspot', embedded = false }: { source?: 'hubspot' | 'bigin'; embedded?: boolean }) {
  const sourceName = source === 'bigin' ? 'Bigin' : 'HubSpot'
  const Container = embedded ? 'section' : 'main'
  const yesterday = shiftDate(getNewYorkDate(), -1)
  const [reportDate, setReportDate] = useState(yesterday)
  const [rangeStartDate, setRangeStartDate] = useState(`${yesterday.slice(0, 7)}-01`)
  const [range, setRange] = useState<ReportRange>('daily')
  const [report, setReport] = useState<FinanceResponse | null>(null)
  const [monthToDateReport, setMonthToDateReport] = useState<FinanceResponse | null>(null)
  const [rangeStart, setRangeStart] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [loadProgress, setLoadProgress] = useState('')
  const expenseFrom = range === 'daily' ? yesterday : rangeStartDate
  const expenseTo = range === 'daily' ? yesterday : reportDate
  const expenseSave = useBiginExpenseAutosave(source === 'bigin', expenseFrom, expenseTo)

  const adsCostMeta = expenseSave.values.adsCostMeta ?? report?.adsCostMeta ?? 0
  const adsCostTiktok = expenseSave.values.adsCostTiktok ?? report?.adsCostTiktok ?? 0
  const operationCost = expenseSave.values.operationCost ?? report?.operationCost ?? ((report?.totalRevenue ?? 0) - (report?.cogs ?? 0)) * 0.55

  const totals = useMemo(() => {
    const revenue = report?.totalRevenue ?? 0
    const cogs = report?.cogs ?? 0
    const grossProfit = revenue - cogs
    return { revenue, cogs, grossProfit, netProfit: grossProfit - operationCost - adsCostMeta - adsCostTiktok }
  }, [report, adsCostMeta, adsCostTiktok, operationCost])

  async function fetchReport() {
    if (source === 'bigin' && !await expenseSave.flush()) return
    setIsLoading(true)
    setError('')
    try {
      const endDate = range === 'daily' ? yesterday : reportDate
      const selectedDates = range === 'daily' ? [yesterday] : datesBetween(rangeStartDate, endDate)
      const monthDates = datesBetween(`${endDate.slice(0, 7)}-01`, endDate)
      const allDates = [...new Set([...selectedDates, ...monthDates])]
      const entries: Array<readonly [string, FinanceResponse]> = []
      const batchSize = source === 'bigin' ? 1 : 3
      for (let index = 0; index < allDates.length; index += batchSize) {
        setLoadProgress(`Loading ${sourceName} finance: ${Math.min(index + batchSize, allDates.length)} of ${allDates.length} days`)
        const batch = await Promise.all(allDates.slice(index, index + batchSize).map(async (date) => {
          return [date, await fetchFinanceReport(date, source)] as const
        }))
        entries.push(...batch)
      }
      const byDate = new Map(entries)
      const selectedReport = mergeReports(selectedDates.map((date) => byDate.get(date)!), endDate)
      const mtdReport = mergeReports(monthDates.map((date) => byDate.get(date)!), endDate)
      if (source === 'bigin') {
        const manual = await fetchBiginExpenseValues(monthDates[0], endDate, true)
        Object.assign(mtdReport, manual, { manualExpenses: manual })
      }
      setReport(selectedReport)
      setMonthToDateReport(mtdReport)
      setRangeStart(selectedDates[0])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load the finance report.')
    } finally {
      setIsLoading(false)
      setLoadProgress('')
    }
  }

  const activeEndDate = range === 'daily' ? yesterday : reportDate
  const rangeLabel = range === 'daily' ? 'Daily' : 'Date Range'
  let monthToDateNet = calculateNet(monthToDateReport)
  // Daily edits immediately update the monthly summary; exact month-range
  // overrides remain authoritative for their own fields.
  if (source === 'bigin' && monthToDateReport && report && rangeStart === expenseFrom && report.reportDate === expenseTo) {
    const isDailyInMonth = expenseFrom === expenseTo && expenseTo.slice(0, 7) === monthToDateReport.reportDate.slice(0, 7)
    const isWholeMonth = expenseFrom === `${expenseTo.slice(0, 7)}-01`
    if (isDailyInMonth || isWholeMonth) {
      for (const field of ['operationCost', 'adsCostMeta', 'adsCostTiktok'] as const) {
        if (!Object.hasOwn(expenseSave.values, field) || (!isWholeMonth && Object.hasOwn(monthToDateReport.manualExpenses ?? {}, field))) continue
        const baseline = isWholeMonth ? monthToDateReport : report
        const original = field === 'operationCost' ? baseline.operationCost ?? (baseline.totalRevenue - baseline.cogs) * 0.55 : baseline[field]
        monthToDateNet -= expenseSave.values[field]! - original
      }
    }
  }

  function expenseInput(field: keyof ExpenseValues, label: string, value: number) {
    if (source !== 'bigin') return displayMoney(value)
    return <><span className="currency-symbol">$</span><input className="finance-expense-input" aria-label={label}
      type="number" min="0" max="999999999999.99" step="0.01" inputMode="decimal"
      disabled={expenseSave.loading || !!expenseSave.loadError || isLoading}
      value={expenseSave.drafts[field] ?? value.toFixed(2)} onChange={(event) => expenseSave.edit(field, event.target.value)}
      onBlur={() => { void expenseSave.flush() }} /></>
  }

  const displayRows = useMemo(() => {
    const rows = [...(report?.rows ?? [])]
    const normalized = new Map(rows.map((row) => [row.product.toLowerCase(), row]))
    const medicationRows = productOrder.map((product) => normalized.get(product.toLowerCase()) ?? {
      category: 'Medication/Treatment', product, quantity: 0, revenue: 0, cogs: 0,
    })
    const standardNames = new Set(productOrder.map((product) => product.toLowerCase()))
    const remaining = rows.filter((row) => !standardNames.has(row.product.toLowerCase()))
    const grouped = ['Subscription', 'Supplements', 'Others'].map((category) => {
      const matches = remaining.filter((row) => category === 'Others'
        ? !['Subscription', 'Supplements'].includes(row.category)
        : row.category === category)
      return {
        category, product: category === 'Others' ? 'Taxes / Fees / Unallocated Revenue' : '-',
        quantity: matches.reduce((sum, row) => sum + row.quantity, 0),
        revenue: matches.reduce((sum, row) => sum + row.revenue, 0),
        cogs: matches.reduce((sum, row) => sum + row.cogs, 0),
      }
    })
    return [...medicationRows, ...grouped]
  }, [report])

  return (
    <Container className={`dashboard-shell finance-report-page${embedded ? ' bigin-finance-embedded' : ''}`} aria-label={source === 'bigin' ? 'Bigin finance report' : undefined}>
      <section className="finance-sheet finance-report-panel" aria-labelledby="finance-report-title">
        <div className="finance-report-heading">
          <div className="finance-heading-copy">
            <p className="eyebrow"><span /> Financial intelligence</p>
            <h1 id="finance-report-title">{source === 'bigin' ? 'Bigin finance' : 'Finance'}<br /><em>report.</em></h1>
            <p>Paid revenue, product performance, costs, and profitability from {sourceName} and your campaign reports.</p>
            <div className="finance-source-row"><span><i /> {sourceName} revenue</span><span><i /> Meta spend</span><span><i /> TikTok spend</span></div>
          </div>
          <ReportHeroVisual variant="finance" />
        </div>
        <div className="finance-report-layout">
          <aside className="finance-range-sidebar" aria-label="Finance report range">
            <span>Report range</span>
            {(['daily', 'range'] as ReportRange[]).map((option) => (
              <button key={option} type="button" disabled={isLoading} className={range === option ? 'active' : ''} onClick={() => { setRange(option); setReport(null); setMonthToDateReport(null) }}>
                <strong>{option === 'daily' ? 'Daily' : 'Date Range'}</strong>
                <small>{option === 'daily' ? 'Always yesterday' : 'Choose start and end'}</small>
              </button>
            ))}
          </aside>
          <div className="finance-report-content">
        <div className="finance-toolbar">
          <div className="finance-toolbar-copy"><span>{rangeLabel} report controls</span><strong>{range === 'daily' ? 'Yesterday’s business report' : 'Select a custom date range'}</strong></div>
          <div className="finance-date-row">
            {range === 'daily' ? <>
              <label htmlFor="finance-report-date">Report date</label>
              <input id="finance-report-date" type="date" value={yesterday} readOnly aria-readonly="true" />
            </> : <>
              <label htmlFor="finance-range-start">Start date</label>
              <input id="finance-range-start" disabled={isLoading} type="date" value={rangeStartDate} max={reportDate} onChange={(event) => { setRangeStartDate(event.target.value); setReport(null); setMonthToDateReport(null) }} />
              <label htmlFor="finance-report-date">End date</label>
              <input id="finance-report-date" disabled={isLoading} type="date" value={reportDate} min={rangeStartDate} max={yesterday} onChange={(event) => { setReportDate(event.target.value); setReport(null); setMonthToDateReport(null) }} />
            </>}
            <button type="button" onClick={fetchReport} disabled={isLoading || !activeEndDate || (range === 'range' && (!rangeStartDate || rangeStartDate > reportDate))}>
              {isLoading ? 'Applying…' : 'Apply'}
            </button>
            <span>{isLoading ? loadProgress || `Loading ${sourceName} and ad spend...` : report
              ? `${rangeStart}${rangeStart !== activeEndDate ? ` – ${activeEndDate}` : ''} · ${report.dealCount} paid deals`
              : ''}</span>
          </div>
        </div>
        {error && <p className="finance-error" role="alert">{error}</p>}
        {source === 'bigin' && <><p className="bigin-finance-method">Both pipelines, filtered by Paid Date in Eastern Time. COGS is estimated at 32% of paid revenue. Operating cost defaults to 55% of gross profit, and ad costs default to saved campaign reports. Edit the three expense amounts below to override them. Changes save automatically for {expenseFrom}{expenseFrom !== expenseTo ? ` through ${expenseTo}` : ''}. Custom range amounts apply only to that exact range.</p>
          {expenseSave.loadError && <p className="finance-error" role="alert">{expenseSave.loadError} <button type="button" onClick={() => void expenseSave.retry()}>Retry</button></p>}
          {Object.entries(expenseSave.statuses).map(([date, state]) => <p className={`finance-expense-status${state.status === 'error' ? ' finance-error' : ''}`} role={state.status === 'error' ? 'alert' : 'status'} key={date}>
            {date.replace('|', ' through ')}: {state.status === 'saved' ? 'Saved' : state.status === 'saving' ? 'Saving…' : state.status === 'unsaved' ? 'Unsaved changes; saving automatically…' : `Not saved: ${state.error}`}
            {state.status === 'error' && <button type="button" onClick={() => void expenseSave.retry()}>Retry save</button>}
          </p>)}
        </>}
        <div className="finance-summary-grid" aria-label="Finance summary">
          <article><span className="finance-metric-icon revenue">↗</span><div><small>Total revenue</small><strong>{displayMoney(totals.revenue)}</strong><p>{source === 'bigin' ? 'Paid revenue less recorded refunds' : 'Paid product revenue'}</p></div></article>
          <article><span className="finance-metric-icon gross">◆</span><div><small>Gross profit</small><strong>{displayMoney(totals.grossProfit)}</strong><p>{percent(totals.grossProfit, totals.revenue)} of revenue</p></div></article>
          <article><span className="finance-metric-icon spend">$</span><div><small>Advertising spend</small><strong>{displayMoney(adsCostMeta + adsCostTiktok)}</strong><p>Meta + TikTok</p></div></article>
          <article className="net"><span className="finance-metric-icon net">●</span><div><small>{rangeLabel} net profit</small><strong>{displayMoney(totals.netProfit)}</strong><p>{percent(totals.netProfit, totals.revenue)} net margin</p></div></article>
          <article className="approximated"><span className="finance-metric-icon gross">≈</span><div><small>Approximated Net Profit</small><strong>{displayMoney(monthToDateNet)}</strong><p>{report ? `${activeEndDate.slice(0, 7)}-01 through ${activeEndDate}` : 'Month to selected date'}</p></div></article>
        </div>
        <div className="finance-table-wrap">
          <table className="finance-table">
            <caption>{rangeLabel} Finance Report{report ? ` · ${rangeStart}${rangeStart !== activeEndDate ? ` – ${activeEndDate}` : ''}` : ''}</caption>
            <thead><tr><th>Category</th><th>Product</th><th>Qty.</th><th>Price</th><th>% Over Total</th></tr></thead>
            <tbody>
              {displayRows.map((row, index) => <tr key={`${row.category}-${row.product}-${index}`}><td>{row.category}</td><td>{row.product}</td><td>{row.quantity}</td><td className="money-cell">{displayMoney(row.revenue, true)}</td><td>{percent(row.revenue, totals.revenue)}</td></tr>)}
              <tr><td>Revenue Loss</td><td>Cancelled</td><td>0</td><td className="money-cell">{displayMoney(report?.revenueLoss.cancelled ?? 0, true)}</td><td /></tr>
              <tr><td>Revenue Loss</td><td>Dispute</td><td>0</td><td className="money-cell">{displayMoney(report?.revenueLoss.dispute ?? 0, true)}</td><td /></tr>
              <tr><td>Revenue Loss</td><td>Total Refund</td><td>{report?.refundCount ?? 0}</td><td className="money-cell">{displayMoney(report?.revenueLoss.refund ?? 0, true)}</td><td /></tr>
              <tr className="finance-total"><td /><th>Total Revenue</th><td>-</td><th className="money-cell">{displayMoney(totals.revenue)}</th><td /></tr>
              <tr><td /><td>{source === 'bigin' ? 'COGS (estimated 32%)' : 'COGS'}</td><td /><td className="money-cell">{displayMoney(-totals.cogs)}</td><td>{percent(totals.cogs, totals.revenue)}</td></tr>
              <tr className="finance-total"><td /><th>Gross Profit</th><td>-</td><th className="money-cell">{displayMoney(totals.grossProfit)}</th><th>{percent(totals.grossProfit, totals.revenue)}</th></tr>
              <tr><td>Expenses</td><td>Operation Cost</td><td /><td className="money-cell">{expenseInput('operationCost', 'Operation Cost', operationCost)}</td><td>{percent(operationCost, totals.grossProfit)}</td></tr>
              <tr><td>Expenses</td><td>Ads Cost Meta</td><td /><td className="money-cell">{expenseInput('adsCostMeta', 'Ads Cost Meta', adsCostMeta)}</td><td>{percent(adsCostMeta, totals.grossProfit)}</td></tr>
              <tr><td>Expenses</td><td>Ads Cost TikTok</td><td /><td className="money-cell">{expenseInput('adsCostTiktok', 'Ads Cost TikTok', adsCostTiktok)}</td><td>{percent(adsCostTiktok, totals.grossProfit)}</td></tr>
              <tr className="finance-spacer"><td colSpan={5} /></tr>
              <tr className="finance-net"><td /><th>NET Profit</th><td /><th className="money-cell">{displayMoney(totals.netProfit)}</th><th>{percent(totals.netProfit, totals.revenue)}</th></tr>
            </tbody>
          </table>
        </div>
        {source === 'hubspot' && <section className="finance-performance" aria-labelledby="finance-performance-title">
          <div className="finance-performance-heading">
            <div>
              <span>Customer performance</span>
              <h2 id="finance-performance-title">Recovery &amp; retention</h2>
            </div>
            <p>Month-to-date subscription health and revenue outlook.</p>
          </div>

          <div className="finance-performance-grid">
            <article className="finance-insight-card recovered-card">
              <header><span className="finance-insight-icon">↗</span><div><small>Recovered</small><h3>Revenue recovery</h3></div></header>
              <dl>
                <div><dt>Cancelled / paused subscriptions</dt><dd>0</dd></div>
                <div><dt>Recovered clients</dt><dd>0</dd></div>
                <div className="finance-insight-total"><dt>Total recovered</dt><dd>0%</dd></div>
              </dl>
            </article>

            <article className="finance-insight-card goal-card">
              <header><span className="finance-insight-icon">◎</span><div><small>Month to date</small><h3>Monthly goal</h3></div></header>
              <dl>
                <div><dt>Goal</dt><dd>{displayMoney(0)}</dd></div>
                <div><dt>Achieved</dt><dd>{displayMoney(0)}</dd></div>
                <div className="finance-insight-total"><dt>% Total</dt><dd>0%</dd></div>
              </dl>
              <div className="finance-goal-track" aria-label="0 percent of monthly goal achieved"><span /></div>
            </article>

            <article className="finance-insight-card profit-card">
              <header><span className="finance-insight-icon">$</span><div><small>Month to date</small><h3>Approximate net profit</h3></div></header>
              <strong>{displayMoney(0)}</strong>
              <p>Estimated profit after costs and ad spend.</p>
            </article>
          </div>

          <div className="retention-table-wrap">
            <table className="retention-table">
              <caption><span>Retention</span><small>Month to date</small></caption>
              <thead><tr><th>Subscription</th><th>Active</th><th>Total clients</th><th>Retention rate</th><th>3-month subscription forecast</th></tr></thead>
              <tbody>
                {retentionProducts.map((product) => <tr key={product}><th>{product}</th><td>0</td><td>0</td><td><span className="retention-rate">0%</span></td><td className="money-cell">{displayMoney(0, true)}</td></tr>)}
                <tr className="retention-total"><th>Total</th><th>0</th><th>0</th><th>0%</th><th className="money-cell">{displayMoney(0)}</th></tr>
              </tbody>
            </table>
          </div>
        </section>}
          </div>
        </div>
      </section>
    </Container>
  )
}

export default FinanceReport
