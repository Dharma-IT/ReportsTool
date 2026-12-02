import './App.css'
import ReportFetchingDisabled from './pages/ReportFetchingDisabled'
import CampaignDashboard from './pages/CampaignDashboard'
import MissedCalls from './pages/MissedCalls'
import HomeDashboard from './pages/HomeDashboard'
import BiginFinance from './pages/BiginFinance'
import BotReports from './pages/BotReports'
import Daily from './pages/Daily'
import Refunds from './pages/Refunds'
import ACAutomation from './pages/ACAutomation'
import Supplements from './pages/Supplements'
import Checker from './pages/Checker'
import Todo from './pages/Todo'
import CampaignPinLock from './components/CampaignPinLock'

type AppRoute = {
  path: string
  label: string
}

const routes: AppRoute[] = [
  { path: '/', label: 'Home' },
  { path: '/campaign', label: 'Campaign' },
  { path: '/bigin-finance', label: 'Bigin Finance' },
  { path: '/missed-calls', label: 'Missed Calls' },
  { path: '/agent-report', label: 'Customer Care' },
  { path: '/daily', label: 'Daily' },
  { path: '/weekly', label: 'Weekly' },
  { path: '/refunds', label: 'Refunds' },
  { path: '/appointment-reports', label: 'Appointment Reports' },
  { path: '/ac-automation', label: 'AC Automation' },
  { path: '/supplements', label: 'Supplements' },
  { path: '/checker', label: 'Checker' },
]

function getActiveRoute() {
  const pathname = window.location.pathname.replace(/\/$/, '') || '/'

  if (pathname === '/under-construction' || pathname === '/finance-report') {
    window.history.replaceState(null, '', '/bigin-finance' + window.location.search + window.location.hash)
    return '/bigin-finance'
  }
  if (pathname === '/bot-reports') return '/appointment-reports'
  if (pathname === '/todo') return '/todo'

  if (routes.some((route) => route.path === pathname)) {
    return pathname
  }

  return '/'
}

function App() {
  const activeRoute = getActiveRoute()
  if (activeRoute === '/todo') return <Todo />

  return (
    <>
      <nav className="dashboard-nav" aria-label="Dashboard sections">
        <div className="dashboard-nav-inner">
          <a className="dashboard-nav-brand" href="/">
            <img src="/logo1.png" alt="" />
            <span>Dharma Dashboard</span>
          </a>
          <div className="dashboard-nav-links">
            {routes.map((route) => (
              <a
                aria-current={activeRoute === route.path ? 'page' : undefined}
                className="dashboard-nav-link"
                href={route.path}
                key={route.path}
              >
                {route.label}
              </a>
            ))}
          </div>
        </div>
      </nav>

      {activeRoute === '/' ? (
        <HomeDashboard />
      ) : activeRoute === '/missed-calls' ? (
        <MissedCalls />
      ) : activeRoute === '/agent-report' ? (
        <ReportFetchingDisabled title="Customer Care" />
      ) : activeRoute === '/daily' ? (
        <Daily />
      ) : activeRoute === '/weekly' ? (
        <ReportFetchingDisabled title="Weekly overview" />
      ) : activeRoute === '/refunds' ? (
        <Refunds />
      ) : activeRoute === '/appointment-reports' ? (
        <BotReports />
      ) : activeRoute === '/bigin-finance' ? (
        <CampaignPinLock>
          <BiginFinance />
        </CampaignPinLock>
      ) : activeRoute === '/supplements' ? (
        <Supplements />
      ) : activeRoute === '/checker' ? (
        <Checker />
      ) : activeRoute === '/ac-automation' ? (
        <ACAutomation />
      ) : (
        <CampaignPinLock>
          <CampaignDashboard />
        </CampaignPinLock>
      )}
    </>
  )
}

export default App
