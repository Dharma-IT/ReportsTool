import './BiginReports.css'

export default function ReportFetchingDisabled({ title }: { title: string }) {
  return <main className="dashboard-shell weekly-page">
    <header className="report-glass-intro"><div><p>Reporting workspace</p><h1>{title}</h1></div></header>
    <section className="wr-card" aria-labelledby="report-disabled-title">
      <div className="wr-section-title"><span>Data loading disabled</span><h2 id="report-disabled-title">Report fetching is turned off</h2><p>Automatic loading, refreshes, and uploads are disabled for this report to reduce backend load.</p></div>
    </section>
  </main>
}
