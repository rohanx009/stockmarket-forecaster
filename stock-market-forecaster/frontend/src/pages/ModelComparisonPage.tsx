import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Play } from 'lucide-react'
import type { ModelComparison, ModelMetrics, ModelTrainingJob } from '@/types'
import {
  getApiErrorMessage,
  isRequestAborted,
  runModelJobWithProgress,
  startModelComparisonJob,
  startModelTrainingJob,
} from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, EmptyState, ErrorState, formatPercent, SectionHeading, TrainingProgressCard } from '@/components/ui'

const modelOrder = ['logistic_regression', 'random_forest', 'xgboost', 'lstm', 'naive_baseline', 'risk_model', 'risk_baseline', 'garch', 'naive_persistence', 'moving_average']
const unavailableModelNames: Record<string, string> = {
  garch: 'GARCH(1,1)',
  naive_persistence: 'Naive Persistence',
  moving_average: 'Moving Average',
  risk_model: 'Risk 20d (Random Forest)',
  risk_baseline: 'Risk 20d baseline (majority)',
}

function createInitialJob(ticker: string, mode: string, stage: string): ModelTrainingJob {
  return {
    job_id: 'pending',
    ticker,
    mode,
    status: 'running',
    progress: 0,
    pending: 100,
    stage,
    steps: [],
    result: null,
    error: null,
  }
}

export function ModelComparisonPage() {
  const { ticker } = useAppContext()
  const [result, setResult] = useState<ModelComparison>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [comparisonJob, setComparisonJob] = useState<ModelTrainingJob>()
  const [training, setTraining] = useState(false)
  const [volatilityJob, setVolatilityJob] = useState<ModelTrainingJob>()
  const [expanded, setExpanded] = useState<string>()
  const [trainingMessage, setTrainingMessage] = useState('')
  const [trainingError, setTrainingError] = useState('')
  const comparisonAbortRef = useRef<AbortController>()
  const volatilityAbortRef = useRef<AbortController>()

  useEffect(() => {
    comparisonAbortRef.current?.abort()
    volatilityAbortRef.current?.abort()
    setResult(undefined)
    setError('')
    setLoading(false)
    setComparisonJob(undefined)
    setTraining(false)
    setVolatilityJob(undefined)
    setExpanded(undefined)
    setTrainingMessage('')
    setTrainingError('')
    return () => {
      comparisonAbortRef.current?.abort()
      volatilityAbortRef.current?.abort()
    }
  }, [ticker])

  async function loadComparison() {
    comparisonAbortRef.current?.abort()
    const controller = new AbortController()
    comparisonAbortRef.current = controller

    setLoading(true)
    setError('')
    setResult(undefined)
    setComparisonJob(createInitialJob(ticker, 'comparison', `Starting model comparison for ${ticker}…`))
    try {
      const data = await runModelJobWithProgress(
        () => startModelComparisonJob(ticker),
        setComparisonJob,
        { signal: controller.signal },
      )
      setResult(data)
    } catch (reason) {
      if (!isRequestAborted(reason)) {
        setError(getApiErrorMessage(reason))
      }
    } finally {
      if (comparisonAbortRef.current === controller) {
        setLoading(false)
        setComparisonJob(undefined)
      }
    }
  }

  async function trainVolatilityModels() {
    volatilityAbortRef.current?.abort()
    const controller = new AbortController()
    volatilityAbortRef.current = controller

    setTraining(true)
    setTrainingMessage('')
    setTrainingError('')
    setVolatilityJob(createInitialJob(ticker, 'volatility', `Starting volatility training for ${ticker}…`))
    try {
      const response = await runModelJobWithProgress(
        () => startModelTrainingJob(ticker, 'volatility'),
        setVolatilityJob,
        { signal: controller.signal },
      )
      const volatility = response.results.volatility
      if (!volatility || volatility.error || volatility.garch?.error) {
        setTrainingError(volatility?.error ?? volatility?.garch?.error ?? 'The API did not return volatility training results.')
      } else {
        const forecast = volatility.garch?.vol_1d_ann
        setTrainingMessage(`Volatility training ${response.status}.${forecast === undefined ? '' : ` GARCH 1-day annualized forecast: ${formatPercent(forecast * 100)}.`}`)
      }
    } catch (reason) {
      if (!isRequestAborted(reason)) {
        setTrainingError(getApiErrorMessage(reason))
      }
    } finally {
      if (volatilityAbortRef.current === controller) {
        setTraining(false)
        setVolatilityJob(undefined)
      }
    }
  }

  const models = result ? modelOrder : []

  return (
    <div className="page-stack" aria-busy={loading || training}>
      <SectionHeading
        eyebrow="Evaluation Lab"
        title="Model comparison"
        action={
          <div className="button-row">
            <button type="button" className="button button-primary" onClick={loadComparison} disabled={loading}>
              <Play size={14} aria-hidden="true" />{loading ? `Evaluating (${Math.round(comparisonJob?.progress ?? 0)}%)…` : `Evaluate ${ticker}`}
            </button>
            <button type="button" className="button button-secondary" onClick={trainVolatilityModels} disabled={training}>
              {training ? `Training (${Math.round(volatilityJob?.progress ?? 0)}%)…` : 'Train volatility models'}
            </button>
          </div>
        }
      />
      <div className="notice-banner" role="note">
        Evaluation trains models on demand and may take a few minutes. Trend models are scored on classification metrics; GARCH and the volatility baselines are scored with RMSE, MAE and QLIKE on the same held-out period (lower is better).
      </div>
      {loading && comparisonJob && <TrainingProgressCard title={`Evaluating ${ticker} trend models`} job={comparisonJob} />}
      {error && <ErrorState message={`Comparison failed: ${error}`} />}
      {training && volatilityJob && <TrainingProgressCard title={`Training ${ticker} volatility models`} job={volatilityJob} />}
      {trainingError && <ErrorState message={`Volatility training failed: ${trainingError}`} />}
      {trainingMessage && <div className="success-message" role="status" aria-live="polite">{trainingMessage}</div>}
      {result && models.length > 0 && (
        <>
          <Card className="table-card">
            <div className="table-scroll" data-lenis-prevent>
              <table className="data-table">
                <caption className="visually-hidden">Model evaluation metrics for {ticker}</caption>
                <thead>
                  <tr>
                    <th scope="col">MODEL</th>
                    <th scope="col">ACCURACY</th>
                    <th scope="col">MACRO F1</th>
                    <th scope="col">WEIGHTED F1</th>
                    <th scope="col">PRECISION</th>
                    <th scope="col">RECALL</th>
                    <th scope="col">RMSE</th>
                    <th scope="col">MAE</th>
                    <th scope="col">QLIKE</th>
                    <th scope="col">DETAILS</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((key) => {
                    const model: ModelMetrics = result.comparison[key] ?? { model_name: unavailableModelNames[key] ?? key }
                    const hasClassification = model.accuracy !== undefined
                    const isOpen = expanded === key
                    const displayName = model.model_name ?? key.replace(/_/g, ' ')
                    return (
                      <Fragment key={key}>
                        <tr>
                          <td>
                            <strong>{displayName}</strong>
                            {model.error && <small className="table-sub">{model.error}</small>}
                          </td>
                          <td>{hasClassification ? formatPercent((model.accuracy ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.f1_macro ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.f1_weighted ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.precision_macro ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.recall_macro ?? 0) * 100) : '—'}</td>
                          <td>{model.rmse === undefined ? '—' : `${(model.rmse * 100).toFixed(3)}%`}</td>
                          <td>{model.mae === undefined ? '—' : `${(model.mae * 100).toFixed(3)}%`}</td>
                          <td>{model.qlike === undefined ? '—' : model.qlike.toFixed(3)}</td>
                          <td>
                            {model.confusion_matrix ? (
                              <button
                                type="button"
                                className="table-action"
                                onClick={() => setExpanded(isOpen ? undefined : key)}
                                aria-expanded={isOpen}
                                aria-controls={`matrix-${key}`}
                                aria-label={`Toggle confusion matrix for ${displayName}`}
                              >
                                {isOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />} Matrix
                              </button>
                            ) : '—'}
                          </td>
                        </tr>
                        {isOpen && model.confusion_matrix && (
                          <tr id={`matrix-${key}`} className="matrix-detail-row">
                            <td colSpan={10}>
                              <ConfusionMatrix matrix={model.confusion_matrix} labels={model.confusion_labels ?? []} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          {!models.some((key) => result.comparison[key].accuracy !== undefined) && <EmptyState>No classification metrics were returned by the API.</EmptyState>}
          <div className="comparison-footnote"><strong>Risk 20d:</strong> predicts whether the next 20 trading days will be riskier (HIGH) or calmer (LOW) than the stock's normal 1-year volatility, scored on the newest days after a 20-day gap. Compare it with its majority baseline. <strong>Volatility models:</strong> GARCH(1,1), naive persistence (last 5 days) and moving average (last 20 days) each forecast every test day's volatility from earlier days only, and are scored against the actual next-day move. RMSE and MAE are in daily % points; QLIKE is the standard volatility loss. Lower is better for all three. A dash means not reported, not zero.</div>
        </>
      )}
      {!loading && !error && !result && <EmptyState>Run an evaluation to inspect the model comparison returned by the backend.</EmptyState>}
    </div>
  )
}

function ConfusionMatrix({ matrix, labels }: { matrix: number[][]; labels: string[] }) {
  return (
    <div className="confusion-matrix" aria-label="Confusion matrix">
      <span className="matrix-label">ACTUAL ↓ / PREDICTED →</span>
      <div className="matrix-grid" style={{ gridTemplateColumns: `repeat(${matrix.length + 1}, minmax(44px, 1fr))` }}>
        <span />
        {labels.map((label) => <strong key={`head-${label}`}>{label}</strong>)}
        {matrix.flatMap((row, rowIndex) => [
          <strong key={`label-${rowIndex}`}>{labels[rowIndex] ?? rowIndex}</strong>,
          ...row.map((value, colIndex) => (
            <span className={rowIndex === colIndex ? 'matrix-diagonal' : ''} key={`${rowIndex}-${colIndex}`}>{value}</span>
          )),
        ])}
      </div>
    </div>
  )
}
