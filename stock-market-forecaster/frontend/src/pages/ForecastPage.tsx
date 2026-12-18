import { useEffect, useState } from 'react'
import { ArrowRight, CircleHelp, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { InvestmentDecision, MarketSummary, TrendForecast, VolatilityForecast } from '@/types'
import { getApiErrorMessage, getInvestmentDecision, getMarketSummary, getTrendForecast, getVolatilityForecast, trainModels } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, DashboardSkeleton, EmptyState, ErrorState, formatNumber, formatPercent, Gauge, SectionHeading } from '@/components/ui'

const trendOrder = ['UP', 'SIDEWAYS', 'DOWN'] as const

export function ForecastPage() {
  const { ticker } = useAppContext()
  const [summary, setSummary] = useState<MarketSummary>()
  const [summaryError, setSummaryError] = useState('')
  const [trend, setTrend] = useState<TrendForecast>()
  const [volatility, setVolatility] = useState<VolatilityForecast>()
  const [decision, setDecision] = useState<InvestmentDecision>()
  const [errors, setErrors] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [training, setTraining] = useState(false)
  const [trainError, setTrainError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setErrors([])
    setTrainError('')
    setSummary(undefined)
    setSummaryError('')
    setTrend(undefined)
    setVolatility(undefined)
    setDecision(undefined)
    // shortcut: decision endpoint recomputes both forecasts server-side; fold into one call if load time matters
    getInvestmentDecision(ticker).then((response) => { if (active) setDecision(response) }).catch(() => undefined)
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

  async function handleTrainTrend() {
    setTraining(true)
    setTrainError('')
    try {
      const response = await trainModels(ticker, 'trend')
      if (response.results.trend?.error) {
        setTrainError(response.results.trend.error)
      } else {
        const refreshed = await getTrendForecast(ticker)
        setTrend(refreshed)
        getInvestmentDecision(ticker).then(setDecision).catch(() => undefined)
      }
    } catch (reason) {
      setTrainError(getApiErrorMessage(reason))
    } finally {
      setTraining(false)
    }
  }

  const prediction = trend?.best_prediction
  const probabilities = prediction?.probabilities

  return (
    <div className="page-stack" aria-busy={loading}>
      <SectionHeading eyebrow={`Model Output · ${ticker}`} title="Forecast analysis" action={<span className="small-chip">Next trading session</span>} />
      {loading && <DashboardSkeleton />}
      {!loading && errors.map((error) => <ErrorState key={error} message={error} />)}
      {summaryError && <p className="inline-note">Market price reference could not be loaded: {summaryError}</p>}
      {!loading && !trend && !volatility && <EmptyState>Forecasts are not available until the API can return valid model output.</EmptyState>}
      {trend && prediction?.label === 'N/A' && (
        <div className="notice-banner" role="status">
          <span>No trained trend model is available for {ticker}. Train classifiers to populate probabilities.</span>
          <div className="button-row">
            <button type="button" className="button button-primary" onClick={() => void handleTrainTrend()} disabled={training}>
              <Play size={14} aria-hidden="true" />{training ? 'Training models…' : `Train ${ticker} models`}
            </button>
            <Link className="button button-secondary" to="/comparison">Evaluation lab</Link>
          </div>
        </div>
      )}
      {trainError && <ErrorState message={`Model training failed: ${trainError}`} />}
      {(trend || volatility) && (
        <>
          {decision && decision.decision !== 'N/A' && (
            <Card className="decision-card">
              <div className="card-heading">
                <div><p className="eyebrow">Ensemble Decision · all models + risk</p><h3>Should you invest?</h3></div>
                <span className={`small-chip decision-${decision.decision.toLowerCase()}`}>{decision.decision}</span>
              </div>
              <ul className="decision-reasons">
                {decision.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </Card>
          )}
          <div className="forecast-page-grid">
            <Card className="forecast-probabilities">
              <div className="card-heading">
                <div><p className="eyebrow">Direction Classification</p><h3>Next-session probabilities</h3></div>
                <span className={`small-chip trend-${prediction?.label?.toLowerCase() ?? 'none'}`}>{prediction?.label ?? 'No prediction'}</span>
              </div>
              {probabilities ? trendOrder.map((label) => {
                const probability = probabilities[label] ?? 0
                const pct = Math.min(100, Math.max(0, probability * 100))
                return (
                  <div className="probability-row" key={label}>
                    <div className="probability-label">
                      <span className={`trend-dot trend-dot-${label.toLowerCase()}`} aria-hidden="true" />
                      <span>{label}</span>
                      <strong>{formatPercent(probability * 100)}</strong>
                    </div>
                    <div
                      className="probability-track"
                      role="progressbar"
                      aria-label={`${label} probability`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                    >
                      <span className={`probability-fill fill-${label.toLowerCase()}`} style={{ width: `${pct}%` }} />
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
                  {volatility.risk_20d && (
                    <div className="forecast-summary-row">
                      <span>Next {volatility.risk_20d.horizon_days} days risk · tested {formatPercent(volatility.risk_20d.test_accuracy * 100)} accurate (baseline {formatPercent(volatility.risk_20d.baseline_accuracy * 100)})</span>
                      <strong className={`small-chip regime-${volatility.risk_20d.label.toLowerCase()}`}>{volatility.risk_20d.label} · {formatPercent(volatility.risk_20d.probability_high * 100)} chance high</strong>
                    </div>
                  )}
                </div>
              ) : <p className="inline-note">Volatility estimates are unavailable for this request.</p>}
              <div className="risk-caption"><CircleHelp size={15} aria-hidden="true" /> Bands use annualized volatility scaled by √252 and are illustrative, not price targets.</div>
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
            <div className="tracker-icon" aria-hidden="true"><ArrowRight size={17} /></div>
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
