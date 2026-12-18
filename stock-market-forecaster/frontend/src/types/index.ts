export interface Ticker {
  ticker: string
  name: string
  market: string
}

export interface MarketRecord {
  date: string
  open: number
  high: number
  low: number
  close: number
  adj_close: number
  volume: number
}

export interface MarketDataResponse {
  ticker: string
  source: string
  retrieved_at: string
  start_date: string
  end_date: string
  rows: number
  data: MarketRecord[]
}

export interface MarketSummary {
  ticker: string
  name: string
  currency: string
  latest_close: number
  previous_close: number
  price_change: number
  pct_change: number
  volume: number
  last_trading_date: string
  all_time_high: number
  all_time_low: number
  avg_volume_30d: number
  data_start: string
  total_sessions: number
  source: string
  retrieved_at: string
}

export interface IndicatorRecord {
  date: string
  close: number | null
  volume: number | null
  daily_return: number | null
  log_return: number | null
  sma_5: number | null
  sma_10: number | null
  sma_20: number | null
  sma_50: number | null
  ema_12: number | null
  ema_26: number | null
  rsi_14: number | null
  macd: number | null
  macd_signal: number | null
  macd_hist: number | null
  bb_upper: number | null
  bb_lower: number | null
  bb_width: number | null
  vol_5: number | null
  vol_20: number | null
  vol_5_ann: number | null
  vol_20_ann: number | null
  volume_change: number | null
  trend_label: number | null
}

export interface IndicatorResponse {
  ticker: string
  rows: number
  source: string
  retrieved_at: string
  data: IndicatorRecord[]
}

export type TrendLabel = 'DOWN' | 'SIDEWAYS' | 'UP'

export interface TrendPrediction {
  label?: TrendLabel | 'N/A'
  label_int?: number
  confidence?: number
  probabilities?: Partial<Record<TrendLabel, number>>
  error?: string
}

export interface TrendForecast {
  ticker: string
  forecast_date: string
  last_trading_date: string
  latest_close: number
  best_prediction: TrendPrediction
  all_models: Record<string, TrendPrediction>
}

export interface VolatilityModelResult {
  model?: string
  vol_1d_ann?: number
  vol_5d_ann?: number
  vol_1d_daily?: number
  vol_5d_daily?: number
  aic?: number
  bic?: number
  error?: string
}

export interface VolatilityForecast {
  ticker: string
  forecast_date: string
  last_trading_date: string
  garch: VolatilityModelResult
  lstm: { vol_1d_ann: number | null; note: string }
  naive: VolatilityModelResult
  moving_average: VolatilityModelResult
  best_vol_1d: number
  best_vol_5d: number
  volatility_regime: 'LOW' | 'NORMAL' | 'HIGH'
  historical_vol_ann: number
  risk_20d?: RiskPrediction | null
}

export interface RiskPrediction {
  label: 'LOW' | 'HIGH'
  probability_high: number
  horizon_days: number
  test_accuracy: number
  baseline_accuracy: number
}

export interface ModelMetrics {
  model_name: string
  accuracy?: number
  precision_macro?: number
  recall_macro?: number
  f1_macro?: number
  f1_weighted?: number
  confusion_matrix?: number[][]
  confusion_labels?: string[]
  rmse?: number
  mae?: number
  qlike?: number
  test_days?: number
  error?: string
}

export interface ModelComparison {
  ticker: string
  comparison: Record<string, ModelMetrics>
}

export interface DatasetQuality {
  ticker: string
  source: string
  retrieved_at: string
  total_rows: number
  date_range: { start: string; end: string }
  ohlcv_missing: Record<string, number>
  feature_missing: Record<string, number>
  trend_label_distribution: Record<string, number>
  features_available: string[]
}

export interface UploadResult {
  status: string
  ticker: string
  rows: number
  start_date: string
  end_date: string
  columns: string[]
  warnings: string[]
  uploaded_at: string
}

export interface ApiHealth {
  status: string
  service: string
  version: string
  timestamp: string
}

export interface CombinedForecast {
  ticker: string
  trend: TrendForecast
  volatility: VolatilityForecast
  decision: InvestmentDecision
}

export interface InvestmentDecision {
  ticker?: string
  forecast_date?: string
  decision: 'INVEST' | 'WAIT' | 'AVOID' | 'N/A'
  reasons: string[]
  models_used: string[]
  votes: Partial<Record<'UP' | 'SIDEWAYS' | 'DOWN', number>>
  avg_probabilities: Partial<Record<'UP' | 'SIDEWAYS' | 'DOWN', number>>
  edge: number
  risk_regime: string
  risk_20d?: RiskPrediction | null
}

export interface ModelTrainingResponse {
  ticker: string
  task: string
  status: string
  results: {
    trend?: { models?: Record<string, ModelMetrics>; error?: string }
    volatility?: {
      garch?: VolatilityModelResult
      naive?: VolatilityModelResult
      moving_average?: VolatilityModelResult
      lstm_trained?: boolean
      error?: string
    }
  }
}

export interface ModelEvaluationResponse {
  ticker: string
  task: string
  evaluation: { models: Record<string, ModelMetrics> }
}

export type TrainingJobStepStatus = 'pending' | 'training' | 'done' | 'skipped' | 'failed'

export interface TrainingJobStep {
  id: string
  label: string
  status: TrainingJobStepStatus
  detail?: string | null
}

export interface ModelTrainingJob<T = ModelComparison | ModelTrainingResponse> {
  job_id: string
  ticker: string
  mode: string
  status: 'running' | 'completed' | 'failed'
  progress: number
  pending: number
  stage: string
  steps: TrainingJobStep[]
  result: T | null
  error: string | null
}

export type NewsCategory = 'all' | 'global' | 'india' | 'investing'

export interface NewsArticle {
  id: string
  title: string
  summary: string
  url: string
  source: string
  category: Exclude<NewsCategory, 'all'>
  category_label: string
  published_at: string
  image_url?: string | null
}

export interface MarketNewsResponse {
  category: NewsCategory
  count: number
  sources: string[]
  retrieved_at: string
  articles: NewsArticle[]
}
