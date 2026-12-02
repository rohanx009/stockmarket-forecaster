import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ScrollEffects } from '@/animations/ScrollEffects'
import { AppShell } from '@/components/AppShell'

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const DatasetExplorerPage = lazy(() => import('@/pages/DatasetExplorerPage').then((module) => ({ default: module.DatasetExplorerPage })))
const ForecastPage = lazy(() => import('@/pages/ForecastPage').then((module) => ({ default: module.ForecastPage })))
const LandingPage = lazy(() => import('@/pages/LandingPage').then((module) => ({ default: module.LandingPage })))
const MarketAnalysisPage = lazy(() => import('@/pages/MarketAnalysisPage').then((module) => ({ default: module.MarketAnalysisPage })))
const MethodologyPage = lazy(() => import('@/pages/MethodologyPage').then((module) => ({ default: module.MethodologyPage })))
const ModelComparisonPage = lazy(() => import('@/pages/ModelComparisonPage').then((module) => ({ default: module.ModelComparisonPage })))

class AppErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application render error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page-content">
          <div className="panel" style={{ maxWidth: 560, margin: '48px auto', display: 'grid', gap: 12 }}>
            <p className="eyebrow">Application Error</p>
            <h2 style={{ margin: 0 }}>Something went wrong while rendering this view.</h2>
            <p className="error-message" style={{ margin: 0 }}>{this.state.error.message}</p>
            <div>
              <button className="button button-primary" onClick={() => window.location.reload()}>Reload page</button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ScrollEffects />
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Suspense fallback={<div className="state-message">Loading workspace…</div>}><LandingPage /></Suspense>} />
            <Route path="dashboard" element={<Suspense fallback={<div className="state-message">Loading dashboard…</div>}><DashboardPage /></Suspense>} />
            <Route path="analysis" element={<Suspense fallback={<div className="state-message">Loading analysis…</div>}><MarketAnalysisPage /></Suspense>} />
            <Route path="forecast" element={<Suspense fallback={<div className="state-message">Loading forecasts…</div>}><ForecastPage /></Suspense>} />
            <Route path="comparison" element={<Suspense fallback={<div className="state-message">Loading evaluation…</div>}><ModelComparisonPage /></Suspense>} />
            <Route path="dataset" element={<Suspense fallback={<div className="state-message">Loading dataset tools…</div>}><DatasetExplorerPage /></Suspense>} />
            <Route path="methodology" element={<Suspense fallback={<div className="state-message">Loading methodology…</div>}><MethodologyPage /></Suspense>} />
            <Route path="*" element={<Suspense fallback={<div className="state-message">Loading workspace…</div>}><LandingPage /></Suspense>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppErrorBoundary>
  )
}
