import { lazy, Suspense } from 'react'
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

export function App() {
  return <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ScrollEffects /><Routes><Route element={<AppShell />}><Route index element={<Suspense fallback={<div className="state-message">Loading workspace…</div>}><LandingPage /></Suspense>} /><Route path="dashboard" element={<Suspense fallback={<div className="state-message">Loading dashboard…</div>}><DashboardPage /></Suspense>} /><Route path="analysis" element={<Suspense fallback={<div className="state-message">Loading analysis…</div>}><MarketAnalysisPage /></Suspense>} /><Route path="forecast" element={<Suspense fallback={<div className="state-message">Loading forecasts…</div>}><ForecastPage /></Suspense>} /><Route path="comparison" element={<Suspense fallback={<div className="state-message">Loading evaluation…</div>}><ModelComparisonPage /></Suspense>} /><Route path="dataset" element={<Suspense fallback={<div className="state-message">Loading dataset tools…</div>}><DatasetExplorerPage /></Suspense>} /><Route path="methodology" element={<Suspense fallback={<div className="state-message">Loading methodology…</div>}><MethodologyPage /></Suspense>} /><Route path="*" element={<Suspense fallback={<div className="state-message">Loading workspace…</div>}><LandingPage /></Suspense>} /></Route></Routes></BrowserRouter>
}
