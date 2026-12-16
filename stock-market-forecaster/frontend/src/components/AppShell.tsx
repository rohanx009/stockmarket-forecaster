import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { Activity, ArrowUpRight, BarChart3, BookOpen, ChevronDown, Database, GitCompareArrows, LayoutDashboard, LineChart, Menu, Moon, Sun, X } from 'lucide-react'
import type { Ticker } from '@/types'
import { getApiErrorMessage, getHealth, getTickers } from '@/services/api'
import { AssistantWidget } from '@/components/AssistantWidget'
import { BrandLogo } from '@/components/BrandLogo'
import { ErrorState } from '@/components/ui'

export type ThemeMode = 'dark' | 'light'

const THEME_STORAGE_KEY = 'marketsignal_theme'

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark'
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Ignore storage access errors
  }
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light'
  }
  return 'dark'
}

export interface AppContext {
  ticker: string
  setTicker: (ticker: string) => void
  theme: ThemeMode
  toggleTheme: () => void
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
  const [tourActive, setTourActive] = useState(false)
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f8fafc' : '#080a0f')
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage access errors
    }
  }, [theme])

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

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [menuOpen])

  const activeRoute = navigation.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))) ?? navigation[0]

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside id="sidebar-nav" className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} data-lenis-prevent>
        <NavLink to="/" className="brand" aria-label="MarketSignal Overview" onClick={() => setMenuOpen(false)}>
          <BrandLogo size="sm" subtitle="Quant Workbench" />
        </NavLink>
        <p className="nav-caption">Workspace</p>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}>
              <Icon size={16} strokeWidth={1.85} aria-hidden="true" />
              <span>{label}</span>
              {label === 'Dashboard' && <ArrowUpRight className="nav-arrow" size={14} aria-hidden="true" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className={`connection-indicator ${apiOnline === false ? 'connection-offline' : ''}`} role="status" aria-live="polite">
            <span className="live-dot" aria-hidden="true" />
            {apiOnline === undefined ? 'Checking API' : apiOnline ? 'API connected' : 'API unavailable'}
          </div>
          {apiOnline === false && <button type="button" className="connection-retry" onClick={() => window.location.reload()}>Retry connection</button>}
          <span className="sidebar-note">Quantitative trend &amp; volatility research workbench.</span>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            ref={menuButtonRef}
            type="button"
            className="mobile-menu icon-button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="sidebar-nav"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
          <div className="breadcrumb" aria-label="Current view">
            <span>Workspace</span>
            <span className="breadcrumb-separator" aria-hidden="true">/</span>
            <strong>{activeRoute.label}</strong>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'light'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
              <span className="theme-toggle-label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <label className="ticker-picker" htmlFor="ticker-select">
              <span>SYMBOL</span>
              <select id="ticker-select" aria-label="Select ticker" value={ticker} onChange={(event) => setTicker(event.target.value)}>
                {tickers.length === 0 && <option value="^NSEI">^NSEI · NIFTY 50</option>}
                {tickers.map((item) => <option value={item.ticker} key={item.ticker}>{item.ticker} · {item.name}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
          </div>
        </header>
        {tickerError && <div className="global-error"><ErrorState message={`Could not load market symbols: ${tickerError}`} /></div>}
        <main id="main-content" className={`page-content ${tourActive ? 'tour-active' : ''}`} tabIndex={-1}>
          <Outlet context={{ ticker, setTicker, theme, toggleTheme }} />
        </main>
        <footer className="app-footer">
          <span>MARKETSIGNAL <span className="footer-muted">· Research &amp; Analytics</span></span>
          <span>Historical data via Yahoo Finance. Research outputs only — not investment advice.</span>
        </footer>
      </div>
      <AssistantWidget ticker={ticker} onTourStateChange={setTourActive} />
    </div>
  )
}
