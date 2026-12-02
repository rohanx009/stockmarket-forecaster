import { useEffect, useState } from 'react'
import { ArrowRight, CircleHelp } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { MarketSummary, TrendForecast, VolatilityForecast } from '@/types'
import { getApiErrorMessage, getMarketSummary, getTrendForecast, getVolatilityForecast } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, DashboardSkeleton, EmptyState, ErrorState, formatNumber, formatPercent, Gauge, SectionHeading } from '@/components/ui'

const trendOrder = ['UP', 'SIDEWAYS', 'DOWN'] as const

export function ForecastPage() {
  const { ticker } = useAppContext()
  const [summary, setSummary] = useState<MarketSummary>()
  const [summaryError, setSummaryError] = useState('')
  const [trend, setTrend] = useState<TrendForecast>()
  const [volatility, setVolatility] = useState<VolatilityForecast>()
  const [errors, setErrors] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setErrors([])
    setSummary(undefined)
    setSummaryError('')
    setTrend(undefined)
    setVolatility(undefined)
    Promise.allSettled([getTrendForecast(ticker), getVolatilityForecast(ticker)]).then(([trendResult, volatilityResult]) => {
      if (!active) return
      if (trendResult.status === 'fulfilled') setTrend(trendResult.value)
      else setErrors((current) => [...current, `Trend: ${getApiErrorMessage(trendResult.reason)}`])
      if (volatilityResult.status === 'fulfilled') setVolatility(volatilityResult.value)
      else setErrors((current) => [...current, `Volatility: ${getApiErrorMessage(volatilityResult.reason)}`])
      setLoading(false)
    })
    getMarketSummary(ticker).then((response) => { if (active) setSummary(response) }).catch((error: unknown) => { if (active) setSummaryError(getApiErrorMessage(error)) })
    return () => { active = false }
  }, [ticker])

  const prediction = trend?.best_prediction
  const probabilities = prediction?.probabilities

  return (
    <div className="page-stack">
      <SectionHeading eyebrow={`Model Output · ${ticker}`} title="Forecast analysis" action={<span className="small-chip">Next trading session</span>} />
      {loading && <DashboardSkeleton />}
      {!loading && errors.map((error) => <ErrorState key={error} message={error} />)}
      {summaryError && <p className="inline-note">Market price reference could not be loaded: {summaryError}</p>}
      {!loading && !trend && !volatility && <EmptyState>Forecasts are not available until the API can return valid model output.</EmptyState>}
      {trend && prediction?.label === 'N/A' && (
        <div className="notice-banner">
          <span>No trained trend model is available for {ticker}.</span>
          <Link className="button button-secondary" to="/comparison">Train models on this dataset</Link>
        </div>
      )}
      {(trend || volatility) && (
        <>
          <div className="forecast-page-grid">
            <Card className="forecast-probabilities">
              <div className="card-heading">
                <div><p className="eyebrow">Direction Classification</p><h3>Next-session probabilities</h3></div>
                <span className={`small-chip trend-${prediction?.label?.toLowerCase() ?? 'none'}`}>{prediction?.label ?? 'No prediction'}</span>
              </div>
              {probabilities ? trendOrder.map((label) => {
                const probability = probabilities[label] ?? 0
                return (
                  <div className="probability-row" key={label}>
                    <div className="probability-label">
                      <span className={`trend-dot trend-dot-${label.toLowerCase()}`} />
                      {label}
                      <strong>{formatPercent(probability * 100)}</strong>
                    </div>
                    <div className="probability-track">
                      <span className={`probability-fill fill-${label.toLowerCase()}`} style={{ width: `${Math.min(100, Math.max(0, probability * 100))}%` }} />
                    </div>
                  </div>
                )
              }) : <p className="inline-note">Probability estimates were not included in the API response.</p>}
              <div className="confidence-gauge-row">
                <span>Selected model confidence</span>
                <Gauge value={(prediction?.confidence ?? 0) * 100} max={100} label="Confidence" displayValue={formatPercent(prediction?.confidence === undefined ? undefined : prediction.confidence * 100)} />
              </div>
            </Card>
            <Card className="volatility-bands">
              <div className="card-heading">
                <div><p className="eyebrow">Conditional Risk</p><h3>Volatility forecast</h3></div>
                <span className={`small-chip regime-${volatility?.volatility_regime?.toLowerCase() ?? 'normal'}`}>{volatility?.volatility_regime ?? 'Unavailable'} regime</span>
              </div>
              {volatility ? (
                <div className="risk-band-list">
                  <RiskBand label="1-day range" value={volatility.best_vol_1d} horizon={1} close={trend?.latest_close ?? summary?.latest_close ?? 0} />
                  <RiskBand label="5-day range" value={volatility.best_vol_5d} horizon={5} close={trend?.latest_close ?? summary?.latest_close ?? 0} />
                  <div className="forecast-summary-row"><span>Historical annualized reference</span><strong>{formatPercent(volatility.historical_vol_ann * 100)}</strong></div>
                </div>
              ) : <p className="inline-note">Volatility estimates are unavailable for this request.</p>}
              <div className="risk-caption"><CircleHelp size={15} /> Bands use annualized volatility scaled by √252 and are illustrative, not price targets.</div>
            </Card>
          </div>
          {trend && (
            <Card>
              <div className="card-heading"><div><p className="eyebrow">Model Breakdown</p><h3>Classifier outputs</h3></div></div>
              <div className="model-output-grid">
                {Object.entries(trend.all_models).map(([key, result]) => (
                  <div className="model-output" key={key}>
                    <span>{key.replace(/_/g, ' ')}</span>
                    <strong className={`trend-${result.label?.toLowerCase() ?? 'none'}`}>{result.label ?? 'Unavailable'}</strong>
                    <small>{result.error ?? (result.confidence === undefined ? 'No confidence returned' : `${formatPercent(result.confidence * 100)} confidence`)}</small>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card className="tracker-card">
            <div className="tracker-icon"><ArrowRight size={17} /></div>
            <div>
              <p className="eyebrow">Forecast Tracker</p>
              <h3>Historical forecast vs. actual</h3>
              <p>The current API provides point forecasts, but does not expose a stored walk-forward forecast history. No backtest series is fabricated here.</p>
            </div>
          </Card>
          <p className="chart-disclaimer">Forecasts are probabilistic model outputs, not investment advice or a guarantee of future performance.</p>
        </>
      )}
    </div>
  )
}

function RiskBand({ label, value, horizon, close }: { label: string; value: number; horizon: number; close: number }) {
  const horizonFraction = value * Math.sqrt(horizon / 252)
  const range = close > 0 ? close * horizonFraction : 0
  return (
    <div className="risk-band">
      <div className="risk-band-heading"><span>{label}</span><strong>{formatPercent(value * 100)}</strong></div>
      <div className="risk-range"><span>Illustrative range</span><strong>{close > 0 ? `${formatNumber(close - range)} — ${formatNumber(close + range)}` : 'Close unavailable'}</strong></div>
    </div>
  )
}
