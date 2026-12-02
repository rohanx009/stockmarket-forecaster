import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { Activity, ArrowUpRight, BarChart3, BookOpen, ChevronDown, Database, GitCompareArrows, LayoutDashboard, LineChart, Menu, X } from 'lucide-react'
import type { Ticker } from '@/types'
import { getApiErrorMessage, getHealth, getTickers } from '@/services/api'
import { ErrorState } from '@/components/ui'

export interface AppContext {
  ticker: string
  setTicker: (ticker: string) => void
}

export function useAppContext() {
  return useOutletContext<AppContext>()
}

const navigation = [
  { to: '/', label: 'Overview', icon: Activity, end: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/analysis', label: 'Market analysis', icon: LineChart },
  { to: '/forecast', label: 'Forecasts', icon: BarChart3 },
  { to: '/comparison', label: 'Model comparison', icon: GitCompareArrows },
  { to: '/dataset', label: 'Dataset explorer', icon: Database },
  { to: '/methodology', label: 'Methodology', icon: BookOpen },
]

export function AppShell() {
  const [ticker, setTicker] = useState('^NSEI')
  const [tickers, setTickers] = useState<Ticker[]>([])
  const [tickerError, setTickerError] = useState('')
  const [apiOnline, setApiOnline] = useState<boolean>()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    Promise.allSettled([getHealth(), getTickers()]).then(([healthResult, tickerResult]) => {
      setApiOnline(healthResult.status === 'fulfilled' && healthResult.value?.status === 'ok')
      if (tickerResult.status === 'fulfilled' && Array.isArray(tickerResult.value)) {
        setTickers(tickerResult.value)
      } else if (tickerResult.status === 'rejected') {
        setTickerError(getApiErrorMessage(tickerResult.reason))
      }
    })
  }, [])

  const activeRoute = navigation.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))) ?? navigation[0]

  return (
    <div className="app-shell">
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} data-lenis-prevent>
        <NavLink to="/" className="brand" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark"><Activity size={17} strokeWidth={2.2} /></span>
          <span>MARKET<span className="brand-light">SIGNAL</span></span>
        </NavLink>
        <p className="nav-caption">Workspace</p>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}>
              <Icon size={16} strokeWidth={1.85} />
              <span>{label}</span>
              {label === 'Dashboard' && <ArrowUpRight className="nav-arrow" size={14} />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className={`connection-indicator ${apiOnline === false ? 'connection-offline' : ''}`}>
            <span className="live-dot" />
            {apiOnline === undefined ? 'Checking API' : apiOnline ? 'API connected' : 'API unavailable'}
          </div>
          {apiOnline === false && <button className="connection-retry" onClick={() => window.location.reload()}>Retry connection</button>}
          <span className="sidebar-note">Quantitative trend &amp; volatility research workbench.</span>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <strong>{activeRoute.label}</strong>
          </div>
          <div className="topbar-right">
            <label className="ticker-picker">
              <span>SYMBOL</span>
              <select aria-label="Select ticker" value={ticker} onChange={(event) => setTicker(event.target.value)}>
                {tickers.length === 0 && <option value="^NSEI">^NSEI · NIFTY 50</option>}
                {tickers.map((item) => <option value={item.ticker} key={item.ticker}>{item.ticker} · {item.name}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
          </div>
        </header>
        {tickerError && <div className="global-error"><ErrorState message={`Could not load market symbols: ${tickerError}`} /></div>}
        <main className="page-content">
          <Outlet context={{ ticker, setTicker }} />
        </main>
        <footer className="app-footer">
          <span>MARKETSIGNAL <span className="footer-muted">· Research &amp; Analytics</span></span>
          <span>Historical data via Yahoo Finance. Research outputs only — not investment advice.</span>
        </footer>
      </div>
    </div>
  )
}
