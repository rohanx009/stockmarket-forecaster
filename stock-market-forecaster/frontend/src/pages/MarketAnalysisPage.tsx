import { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, AreaChart } from 'recharts'
import type { IndicatorResponse, MarketDataResponse } from '@/types'
import { getApiErrorMessage, getIndicators, getMarketData } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { PriceCandlestickChart } from '@/charts/PriceCandlestickChart'
import { Card, ChartTooltip, DashboardSkeleton, EmptyState, ErrorState, formatNumber, formatPercent, SectionHeading } from '@/components/ui'

export function MarketAnalysisPage() {
  const { ticker, theme } = useAppContext()
  const isLight = theme === 'light'
  const gridStroke = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.05)'
  const tickFill = isLight ? '#475569' : '#8b9bb0'
  const [indicators, setIndicators] = useState<IndicatorResponse>()
  const [market, setMarket] = useState<MarketDataResponse>()
  const [error, setError] = useState('')
  const [marketError, setMarketError] = useState('')
  const [loading, setLoading] = useState(true)
  const [chartMode, setChartMode] = useState<'candles' | 'line'>('candles')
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
    setError('')
    setMarketError('')
    if (refreshCount === 0) {
      setIndicators(undefined)
      setMarket(undefined)
    }
    Promise.allSettled([
      getIndicators(ticker, 252, forceRefresh),
      getMarketData(ticker, dateYearsAgo(2), forceRefresh),
    ]).then(([indicatorResult, marketResult]) => {
      if (!active) return
      if (indicatorResult.status === 'fulfilled') setIndicators(indicatorResult.value)
      else setError(getApiErrorMessage(indicatorResult.reason))
      if (marketResult.status === 'fulfilled') setMarket(marketResult.value)
      else setMarketError(getApiErrorMessage(marketResult.reason))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [ticker, refreshCount])

  const rows = useMemo(() => indicators?.data.map((row) => ({ ...row, date: row.date.slice(5) })) ?? [], [indicators])
  const latest = rows[rows.length - 1]
  const chartActions = (
    <div className="segmented-control" role="group" aria-label="Price chart type">
      <button type="button" className={chartMode === 'candles' ? 'segment-active' : ''} aria-pressed={chartMode === 'candles'} onClick={() => setChartMode('candles')}>Candles</button>
      <button type="button" className={chartMode === 'line' ? 'segment-active' : ''} aria-pressed={chartMode === 'line'} onClick={() => setChartMode('line')}>Line</button>
    </div>
  )

  return (
    <div className="page-stack" aria-busy={loading}>
      <SectionHeading
        eyebrow={`Technical Study · ${ticker}`}
        title="Market analysis"
        action={
          <div className="card-action-group">
            <span className="small-chip">Daily · 252 sessions</span>
            <button
              type="button"
              className="icon-button"
              onClick={() => setRefreshCount((count) => count + 1)}
              disabled={loading}
              aria-label="Refresh market analysis data"
              title="Refresh market analysis data"
            >
              <RefreshCw size={15} className={loading ? 'spin-icon' : ''} aria-hidden="true" />
            </button>
          </div>
        }
      />
      {loading && <DashboardSkeleton />}
      {error && <ErrorState message={`Could not load indicators: ${error}`} />}
      {!loading && !error && !rows.length && <EmptyState>No indicator history is available for this symbol.</EmptyState>}
      {rows.length > 0 && (
        <>
          <Card className="analysis-main-chart">
            <div className="card-heading">
              <div><p className="eyebrow">Price &amp; Trend</p><h3>OHLC candles with moving averages and Bollinger bands</h3></div>
              <div className="chart-controls">
                {chartActions}
                <div className="chart-legend">
                  <span className="legend-cyan">Close</span>
                  <span className="legend-blue">SMA 20</span>
                  <span className="legend-purple">EMA 12 / bands</span>
                </div>
              </div>
            </div>
            {marketError && <ErrorState message={`Price candlestick series unavailable: ${marketError}`} />}
            {market && indicators ? (
              <PriceCandlestickChart market={market.data.slice(-252)} indicators={indicators.data} mode={chartMode} theme={theme} />
            ) : (
              !marketError && <EmptyState>Price series unavailable.</EmptyState>
            )}
          </Card>
          <div className="analysis-grid">
            <Card className="chart-card">
              <div className="card-heading"><div><p className="eyebrow">Trading Activity</p><h3>Daily volume</h3></div><span className="small-chip">{formatNumber(latest?.volume, 0)}</span></div>
              <div className="chart-wrap chart-medium">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={rows}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} minTickGap={40} />
                    <YAxis orientation="right" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} />
                    <Tooltip content={<ChartTooltip valueFormatter={(val) => formatNumber(val, 0)} />} />
                    <Bar dataKey="volume" name="Volume" fill="#10b981" fillOpacity={0.6} radius={[2, 2, 0, 0]} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="chart-card">
              <div className="card-heading"><div><p className="eyebrow">Momentum</p><h3>RSI · 14</h3></div><span className="small-chip">{formatNumber(latest?.rsi_14)}</span></div>
              <div className="chart-wrap chart-medium">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={rows}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} minTickGap={40} />
                    <YAxis domain={[0, 100]} ticks={[30, 50, 70]} tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} />
                    <ReferenceLine y={70} stroke="rgba(244, 63, 94, 0.35)" strokeDasharray="3 3" />
                    <ReferenceLine y={30} stroke="rgba(16, 185, 129, 0.35)" strokeDasharray="3 3" />
                    <Tooltip content={<ChartTooltip valueFormatter={(val) => formatNumber(val, 2)} />} />
                    <Line dataKey="rsi_14" name="RSI (14)" stroke="#f59e0b" dot={false} strokeWidth={1.75} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="chart-card">
              <div className="card-heading"><div><p className="eyebrow">MACD</p><h3>Convergence &amp; divergence</h3></div></div>
              <div className="chart-wrap chart-medium">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={rows}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} minTickGap={40} />
                    <YAxis orientation="right" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} />
                    <Tooltip content={<ChartTooltip valueFormatter={(val) => formatNumber(val, 2)} />} />
                    <Bar dataKey="macd_hist" name="Histogram" fill="#10b981" fillOpacity={0.55} />
                    <Line dataKey="macd" name="MACD" stroke={isLight ? '#0284c7' : '#38bdf8'} dot={false} strokeWidth={1.6} />
                    <Line dataKey="macd_signal" name="Signal" stroke={isLight ? '#7c3aed' : '#a78bfa'} dot={false} strokeWidth={1.6} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="chart-card">
              <div className="card-heading"><div><p className="eyebrow">Risk</p><h3>Rolling volatility</h3></div><span className="small-chip">Annualized</span></div>
              <div className="chart-wrap chart-medium">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={rows}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} minTickGap={40} />
                    <YAxis orientation="right" tickLine={false} axisLine={false} tick={{ fill: tickFill, fontSize: 11 }} />
                    <Tooltip content={<ChartTooltip valueFormatter={(val) => formatPercent(val * 100)} />} />
                    <Area dataKey="vol_20_ann" name="20-day annualized" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.12} strokeWidth={1.75} dot={false} connectNulls />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
          <p className="chart-disclaimer">Indicators are descriptive calculations on historical prices; they are not trading instructions.</p>
        </>
      )}
    </div>
  )
}

function dateYearsAgo(years: number): string {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  return date.toISOString().slice(0, 10)
}
