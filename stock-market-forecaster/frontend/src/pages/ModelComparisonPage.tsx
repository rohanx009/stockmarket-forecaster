import { Fragment, useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Play } from 'lucide-react'
import type { ModelComparison, ModelMetrics } from '@/types'
import { getApiErrorMessage, getModelComparison, trainModels } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, EmptyState, ErrorState, formatPercent, LoadingState, SectionHeading } from '@/components/ui'

const modelOrder = ['logistic_regression', 'random_forest', 'xgboost', 'lstm', 'naive_baseline', 'garch', 'naive_persistence', 'moving_average']
const unavailableModelNames: Record<string, string> = {
  garch: 'GARCH(1,1)',
  naive_persistence: 'Naive Persistence',
  moving_average: 'Moving Average',
}

export function ModelComparisonPage() {
  const { ticker } = useAppContext()
  const [result, setResult] = useState<ModelComparison>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [training, setTraining] = useState(false)
  const [expanded, setExpanded] = useState<string>()
  const [trainingMessage, setTrainingMessage] = useState('')
  const [trainingError, setTrainingError] = useState('')

  useEffect(() => {
    setResult(undefined)
    setError('')
    setExpanded(undefined)
    setTrainingMessage('')
    setTrainingError('')
  }, [ticker])

  async function loadComparison() {
    setLoading(true)
    setError('')
    setResult(undefined)
    try {
      setResult(await getModelComparison(ticker))
    } catch (reason) {
      setError(getApiErrorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  async function trainVolatilityModels() {
    setTraining(true)
    setTrainingMessage('')
    setTrainingError('')
    try {
      const response = await trainModels(ticker, 'volatility')
      const volatility = response.results.volatility
      if (!volatility || volatility.error || volatility.garch?.error) {
        setTrainingError(volatility?.error ?? volatility?.garch?.error ?? 'The API did not return volatility training results.')
      } else {
        const forecast = volatility.garch?.vol_1d_ann
        setTrainingMessage(`Volatility training ${response.status}.${forecast === undefined ? '' : ` GARCH 1-day annualized forecast: ${formatPercent(forecast * 100)}.`}`)
      }
    } catch (reason) {
      setTrainingError(getApiErrorMessage(reason))
    } finally {
      setTraining(false)
    }
  }

  const models = result ? modelOrder : []

  return (
    <div className="page-stack">
      <SectionHeading
        eyebrow="Evaluation Lab"
        title="Model comparison"
        action={
          <div className="button-row">
            <button className="button button-primary" onClick={loadComparison} disabled={loading}>
              <Play size={14} />{loading ? 'Evaluating…' : `Evaluate ${ticker}`}
            </button>
            <button className="button button-secondary" onClick={trainVolatilityModels} disabled={training}>
              {training ? 'Training…' : 'Train volatility models'}
            </button>
          </div>
        }
      />
      <div className="notice-banner">
        Evaluation trains models on demand and may take a few minutes. The endpoint currently returns classification metrics; volatility-model RMSE, MAE, and QLIKE scores are not exposed by this API.
      </div>
      {loading && <LoadingState label="Training and evaluating models on the backend…" />}
      {error && <ErrorState message={`Comparison failed: ${error}`} />}
      {training && <LoadingState label="Training volatility models on the backend…" />}
      {trainingError && <ErrorState message={`Volatility training failed: ${trainingError}`} />}
      {trainingMessage && <div className="success-message" role="status">{trainingMessage}</div>}
      {result && models.length > 0 && (
        <>
          <Card className="table-card">
            <div className="table-scroll" data-lenis-prevent>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>MODEL</th>
                    <th>ACCURACY</th>
                    <th>MACRO F1</th>
                    <th>WEIGHTED F1</th>
                    <th>PRECISION</th>
                    <th>RECALL</th>
                    <th>RMSE</th>
                    <th>MAE</th>
                    <th>QLIKE</th>
                    <th>DETAILS</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((key) => {
                    const model: ModelMetrics = result.comparison[key] ?? { model_name: unavailableModelNames[key] ?? key }
                    const hasClassification = model.accuracy !== undefined
                    const isOpen = expanded === key
                    return (
                      <Fragment key={key}>
                        <tr>
                          <td>
                            <strong>{model.model_name ?? key.replace(/_/g, ' ')}</strong>
                            {model.error && <small className="table-sub">{model.error}</small>}
                          </td>
                          <td>{hasClassification ? formatPercent((model.accuracy ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.f1_macro ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.f1_weighted ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.precision_macro ?? 0) * 100) : '—'}</td>
                          <td>{hasClassification ? formatPercent((model.recall_macro ?? 0) * 100) : '—'}</td>
                          <td>—</td>
                          <td>—</td>
                          <td>—</td>
                          <td>
                            {model.confusion_matrix ? (
                              <button className="table-action" onClick={() => setExpanded(isOpen ? undefined : key)} aria-expanded={isOpen}>
                                {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Matrix
                              </button>
                            ) : '—'}
                          </td>
                        </tr>
                        {isOpen && model.confusion_matrix && (
                          <tr className="matrix-detail-row">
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
          <div className="comparison-footnote"><strong>Volatility models:</strong> GARCH, naive persistence, and moving-average forecasts are provided by the backend, but this comparison endpoint does not return their holdout metrics. A dash means not reported, not zero.</div>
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
