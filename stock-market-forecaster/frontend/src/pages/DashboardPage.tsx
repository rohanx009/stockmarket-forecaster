import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { MarketDataResponse, MarketSummary, TrendForecast, VolatilityForecast } from '@/types'
import { getApiErrorMessage, getMarketData, getMarketSummary, getTrendForecast, getVolatilityForecast } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, ChartTooltip, DashboardSkeleton, EmptyState, ErrorState, formatNumber, formatPercent, Gauge, SectionHeading } from '@/components/ui'

type Timeframe = '30D' | '90D' | '1Y' | '2Y'
const TIMEFRAME_SESSIONS: Record<Timeframe, number | undefined> = {
  '30D': 30,
  '90D': 90,
  '1Y': 252,
  '2Y': undefined,
}

export function DashboardPage() {
  const { ticker, theme } = useAppContext()
  const isLight = theme === 'light'
  const gridStroke = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.05)'
  const tickFill = isLight ? '#475569' : '#8b9bb0'
  const areaStroke = isLight ? '#0284c7' : '#38bdf8'
  const [summary, setSummary] = useState<MarketSummary>()
  const [market, setMarket] = useState<MarketDataResponse>()
  const [trend, setTrend] = useState<TrendForecast>()
  const [volatility, setVolatility] = useState<VolatilityForecast>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [timeframe, setTimeframe] = useState<Timeframe>('90D')
  const [refreshCount, setRefreshCount] = useState(0)

  useEffect(() => {
    setRefreshCount(0)
  }, [ticker])

  useEffect(() => {
    if (typeof document === 'undefined') return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setRefreshCount((count) => count + 1)
      }
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [ticker])

  useEffect(() => {
    let active = true
    const forceRefresh = refreshCount > 0
    setLoading(true)
    setErrors({})
    if (refreshCount === 0) {
      setSummary(undefined)
      setMarket(undefined)
      setTrend(undefined)
      setVolatility(undefined)
    }
    const requests = [
      getMarketSummary(ticker, forceRefresh).then((response) => { if (active) setSummary(response) }).catch((error: unknown) => { if (active) setErrors((current) => ({ ...current, summary: getApiErrorMessage(error) })) }),
      getMarketData(ticker, dateYearsAgo(2), forceRefresh).then((response) => { if (active) setMarket(response) }).catch((error: unknown) => { if (active) setErrors((current) => ({ ...current, history: getApiErrorMessage(error) })) }),
      getTrendForecast(ticker).then((response) => { if (active) setTrend(response) }).catch((error: unknown) => { if (active) setErrors((current) => ({ ...current, trend: getApiErrorMessage(error) })) }),
      getVolatilityForecast(ticker).then((response) => { if (active) setVolatility(response) }).catch((error: unknown) => { if (active) setErrors((current) => ({ ...current, volatility: getApiErrorMessage(error) })) }),
    ]
    Promise.all(requests).then(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [ticker, refreshCount])

  const chartData = useMemo(() => {
    const rows = market?.data ?? []
    const sliceCount = TIMEFRAME_SESSIONS[timeframe]
    const subset = sliceCount ? rows.slice(-sliceCount) : rows
    return subset.map((row) => ({ date: row.date.slice(5), close: row.close }))
  }, [market, timeframe])

  const isPositive = (summary?.price_change ?? 0) >= 0
  const prediction = trend?.best_prediction

  return (
    <div className="page-stack" aria-busy={loading}>
      <SectionHeading
        eyebrow="Market Snapshot"
        title="Dashboard"
        action={
          <div className="card-action-group">
            <span className="data-stamp"><span className="live-dot" aria-hidden="true" /> {summary?.last_trading_date ?? 'Latest session'}</span>
            <button
              type="button"
              className="icon-button"
              onClick={() => setRefreshCount((count) => count + 1)}
              disabled={loading}
              aria-label="Refresh dashboard data"
              title="Refresh dashboard data"
            >
              <RefreshCw size={15} className={loading ? 'spin-icon' : ''} aria-hidden="true" />
            </button>
          </div>
        }
      />
      {loading && !summary && <DashboardSkeleton />}
      {errors.summary && <ErrorState message={`Market snapshot unavailable: ${errors.summary}`} />}
      {summary && (
        <>
          <div className="metric-grid">
            <Card className="metric-card metric-card-interactive">
              <span className="metric-label">Latest Close</span>
              <strong className="metric-value">{summary.currency} {formatNumber(summary.latest_close)}</strong>
              <span className={`metric-change ${isPositive ? 'positive' : 'negative'}`}>
                {isPositive ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
                {formatNumber(summary.price_change)} ({formatPercent(summary.pct_change)})
              </span>
            </Card>
            <Card className="metric-card metric-card-interactive">
              <span className="metric-label">Market Trend</span>
              {prediction?.label && prediction.label !== 'N/A' ? (
                <>
                  <strong className={`metric-value trend-${prediction.label.toLowerCase()}`}>{prediction.label}</strong>
                  <span className="metric-sub">{prediction.confidence === undefined ? 'Model confidence unavailable' : `${formatPercent(prediction.confidence * 100)} model confidence`}</span>
                </>
              ) : (
                <>
                  <strong className="metric-value muted-value">Not trained</strong>
                  <span className="metric-sub">Train classifiers in Forecasts</span>
                </>
              )}
            </Card>
            <Card className="metric-card metric-card-interactive">
              <span className="metric-label">1-Day Volatility</span>
              {volatility ? (
                <>
                  <strong className="metric-value">{formatPercent(volatility.best_vol_1d * 100)}</strong>
                  <span className="metric-sub">Annualized forecast</span>
                </>
              ) : <strong className="metric-value muted-value">Unavailable</strong>}
            </Card>
            <Card className="metric-card metric-card-interactive">
              <span className="metric-label">Volatility Regime</span>
              {volatility ? (
                <>
                  <strong className={`metric-value regime-${volatility.volatility_regime.toLowerCase()}`}>{volatility.volatility_regime}</strong>
                  <span className="metric-sub">Recent historical dispersion</span>
                </>
              ) : <strong className="metric-value muted-value">Unavailable</strong>}
            </Card>
          </div>
          <div className="dashboard-grid">
            <Card className="chart-card">
              <div className="card-heading">
                <div><p className="eyebrow">Price History</p><h3>{summary.name} <span className="muted-value">· {ticker}</span></h3></div>
                <div className="chart-controls">
                  <div className="segmented-control" role="group" aria-label="Price history timeframe">
                    {(['30D', '90D', '1Y', '2Y'] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={timeframe === option ? 'segment-active' : ''}
                        aria-pressed={timeframe === option}
                        onClick={() => setTimeframe(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <span className="small-chip">{chartData.length} sessions</span>
                </div>
              </div>
              {errors.history ? <ErrorState message={errors.history} /> : chartData.length ? (
                <div className="chart-wrap chart-large" role="img" aria-label={`${summary.name} closing price chart over ${chartData.length} sessions`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={areaStroke} stopOpacity={isLight ? 0.24 : 0.2} />
                          <stop offset="95%" stopColor={areaStroke} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} minTickGap={30} />
                      <YAxis orientation="right" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} domain={['auto', 'auto']} />
                      <Tooltip content={<ChartTooltip valueFormatter={(val) => `${summary.currency} ${formatNumber(val)}`} />} />
                      <Area type="monotone" dataKey="close" name="Close" stroke={areaStroke} fill="url(#priceFill)" strokeWidth={2} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState>Price history is unavailable.</EmptyState>}
            </Card>
            <Card className="forecast-card">
              <div className="card-heading">
                <div><p className="eyebrow">Model Output</p><h3>Forecast summary</h3></div>
                <Link to="/forecast" className="card-link">Details <ArrowRight size={13} aria-hidden="true" /></Link>
              </div>
              {errors.trend && <ErrorState message={`Trend forecast: ${errors.trend}`} />}
              <div className="gauge-grid">
                {volatility ? (
                  <>
                    <Gauge value={volatility.best_vol_1d * 100} max={80} label="1-day annualized" displayValue={formatPercent(volatility.best_vol_1d * 100)} />
                    <Gauge value={volatility.best_vol_5d * 100} max={80} label="5-day annualized" displayValue={formatPercent(volatility.best_vol_5d * 100)} tone="green" />
                  </>
                ) : <EmptyState>Volatility gauges unavailable.</EmptyState>}
              </div>
              <div className="forecast-summary-row"><span>Next session trend</span><strong className={`trend-${prediction?.label && prediction.label !== 'N/A' ? prediction.label.toLowerCase() : 'none'}`}>{prediction?.label && prediction.label !== 'N/A' ? prediction.label : 'Not trained'}</strong></div>
              <div className="forecast-summary-row"><span>5-day annualized vol</span><strong>{volatility ? formatPercent(volatility.best_vol_5d * 100) : '—'}</strong></div>
              <div className="forecast-summary-row"><span>Range high / low</span><strong>{formatNumber(summary.all_time_high)} / {formatNumber(summary.all_time_low)}</strong></div>
              <div className="forecast-summary-row"><span>Last trading date</span><strong>{summary.last_trading_date}</strong></div>
              {errors.volatility && <p className="inline-note">Volatility forecast unavailable: {errors.volatility}</p>}
              <p className="chart-disclaimer">Forecasts are probabilistic model outputs and do not guarantee future performance.</p>
            </Card>
          </div>
        </>
      )}
      {!loading && !summary && !errors.summary && <EmptyState>No market summary is available for this symbol.</EmptyState>}
    </div>
  )
}

function dateYearsAgo(years: number): string {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  return date.toISOString().slice(0, 10)
}
