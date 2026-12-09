import './App.css'
import ReportFetchingDisabled from './pages/ReportFetchingDisabled'
import CampaignDashboard from './pages/CampaignDashboard'
import MissedCalls from './pages/MissedCalls'
import AircallMissedCalls from './pages/AircallMissedCalls'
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
  turnedOff?: boolean
}

const routes: AppRoute[] = [
  { path: '/', label: 'Home' },
  { path: '/campaign', label: 'Campaign' },
  { path: '/bigin-finance', label: 'Bigin Finance' },
  { path: '/missed-calls', label: 'Missed Calls' },
  { path: '/call-confirmation', label: 'Call Confirmation' },
  { path: '/agent-report', label: 'Customer Care', turnedOff: true },
  { path: '/daily', label: 'Daily' },
  { path: '/weekly', label: 'Weekly', turnedOff: true },
  { path: '/refunds', label: 'Refunds', turnedOff: true },
  { path: '/appointment-reports', label: 'Appointment Reports', turnedOff: true },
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
  const route = getActiveRoute()
  if (route === '/' || route === '/missed-calls' || route === '/call-confirmation' || route === '/ac-automation') return <Dashboard />
  return <CampaignPinLock pin="1234" sessionKey="dharma-dashboard-unlocked" title="Dharma Dashboard protected" description="Enter your PIN to access this report and all protected tabs."><Dashboard /></CampaignPinLock>
}

function Dashboard() {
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
            {routes.filter((route) => !route.turnedOff).map((route) => (
              <a
                aria-current={activeRoute === route.path ? 'page' : undefined}
                className="dashboard-nav-link"
                href={route.path}
                key={route.path}
              >
                {route.label}
              </a>
            ))}
            <select
              className="dashboard-nav-link dashboard-nav-turned-off"
              aria-label="Standby reports"
              value=""
              onChange={(event) => { window.location.href = event.target.value }}
            >
              <option value="" disabled>Standby</option>
              {routes.filter((route) => route.turnedOff).map((route) => (
                <option key={route.path} value={route.path}>{route.label}</option>
              ))}
            </select>
          </div>
        </div>
      </nav>

      {activeRoute === '/' ? (
        <HomeDashboard />
      ) : activeRoute === '/missed-calls' ? (
        <AircallMissedCalls />
      ) : activeRoute === '/call-confirmation' ? (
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
        <BiginFinance />
      ) : activeRoute === '/supplements' ? (
        <Supplements />
      ) : activeRoute === '/checker' ? (
        <Checker />
      ) : activeRoute === '/ac-automation' ? (
        <ACAutomation />
      ) : (
        <CampaignDashboard />
      )}
    </>
  )
}

export default App
