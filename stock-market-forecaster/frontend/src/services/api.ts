import axios from 'axios'
import type {
  ApiHealth,
  CombinedForecast,
  InvestmentDecision,
  DatasetQuality,
  IndicatorResponse,
  MarketDataResponse,
  MarketNewsResponse,
  MarketSummary,
  ModelComparison,
  ModelEvaluationResponse,
  ModelTrainingJob,
  ModelTrainingResponse,
  NewsCategory,
  Ticker,
  TrendForecast,
  UploadResult,
  VolatilityForecast,
} from '@/types'

const rawApiUrl = import.meta.env.VITE_API_URL?.trim()
const apiBase = rawApiUrl ? rawApiUrl.replace(/\/+$/, '').replace(/\/api$/i, '') : undefined
const client = axios.create({ baseURL: apiBase ? `${apiBase}/api` : '/api', timeout: 60_000 })

client.interceptors.response.use((response) => {
  if (typeof response.data !== 'object' || response.data === null) {
    throw new Error('Backend API returned an invalid non-JSON response.')
  }
  return response
})

export function getHealth(): Promise<ApiHealth> {
  return client.get<ApiHealth>('/health').then(({ data }) => data)
}

export function getTickers(): Promise<Ticker[]> {
  return client.get<{ tickers: Ticker[] }>('/market/tickers').then(({ data }) => {
    if (!Array.isArray(data?.tickers)) {
      throw new Error('Backend API returned an unexpected ticker payload.')
    }
    return data.tickers
  })
}

export function getMarketData(ticker: string, start?: string, forceRefresh = false): Promise<MarketDataResponse> {
  const params: Record<string, string | boolean> = {}
  if (start) params.start = start
  if (forceRefresh) params.force_refresh = true
  return client.get<MarketDataResponse>(`/market/data/${encodeURIComponent(ticker)}`, {
    params: Object.keys(params).length ? params : undefined,
  }).then(({ data }) => data)
}

export function getMarketSummary(ticker: string, forceRefresh = false): Promise<MarketSummary> {
  return client.get<MarketSummary>(`/market/summary/${encodeURIComponent(ticker)}`, {
    params: forceRefresh ? { force_refresh: true } : undefined,
  }).then(({ data }) => data)
}

export function getIndicators(ticker: string, limit = 252, forceRefresh = false): Promise<IndicatorResponse> {
  return client.get<IndicatorResponse>(`/market/indicators/${encodeURIComponent(ticker)}`, {
    params: forceRefresh ? { limit, force_refresh: true } : { limit },
  }).then(({ data }) => data)
}

export function getTrendForecast(ticker: string): Promise<TrendForecast> {
  return client.post<TrendForecast>('/forecast/trend', null, { params: { ticker } }).then(({ data }) => data)
}

export function getVolatilityForecast(ticker: string): Promise<VolatilityForecast> {
  return client.post<VolatilityForecast>('/forecast/volatility', null, { params: { ticker } }).then(({ data }) => data)
}

export function getCombinedForecast(ticker: string): Promise<CombinedForecast> {
  return client.post<CombinedForecast>('/forecast/all', null, { params: { ticker } }).then(({ data }) => data)
}

export function getInvestmentDecision(ticker: string): Promise<InvestmentDecision> {
  return client.post<InvestmentDecision>('/forecast/decision', null, { params: { ticker } }).then(({ data }) => data)
}

export function trainModels(ticker: string, task: 'trend' | 'volatility' | 'all' = 'all'): Promise<ModelTrainingResponse> {
  return client.post<ModelTrainingResponse>('/model/train', null, { params: { ticker, task }, timeout: 180_000 }).then(({ data }) => data)
}

export function getModelEvaluation(ticker: string, task: 'trend' = 'trend'): Promise<ModelEvaluationResponse> {
  return client.get<ModelEvaluationResponse>(`/model/evaluation/${encodeURIComponent(ticker)}`, { params: { task }, timeout: 180_000 }).then(({ data }) => data)
}

export function getModelComparison(ticker: string): Promise<ModelComparison> {
  return client.get<ModelComparison>(`/model/comparison/${encodeURIComponent(ticker)}`, { timeout: 180_000 }).then(({ data }) => data)
}

export function startModelComparisonJob(ticker: string): Promise<ModelTrainingJob<ModelComparison>> {
  return client.post<ModelTrainingJob<ModelComparison>>(`/model/comparison/${encodeURIComponent(ticker)}/start`).then(({ data }) => data)
}

export function startModelTrainingJob(
  ticker: string,
  task: 'trend' | 'volatility' | 'all' = 'all',
): Promise<ModelTrainingJob<ModelTrainingResponse>> {
  return client.post<ModelTrainingJob<ModelTrainingResponse>>('/model/train/start', null, { params: { ticker, task } }).then(({ data }) => data)
}

export function getModelJobStatus<T = ModelComparison | ModelTrainingResponse>(
  jobId: string,
  signal?: AbortSignal,
): Promise<ModelTrainingJob<T>> {
  return client.get<ModelTrainingJob<T>>(`/model/jobs/${encodeURIComponent(jobId)}`, { signal }).then(({ data }) => data)
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function runModelJobWithProgress<T>(
  startJob: () => Promise<ModelTrainingJob<T>>,
  onProgress: (job: ModelTrainingJob<T>) => void,
  options?: {
    signal?: AbortSignal
    pollIntervalMs?: number
    getStatus?: (jobId: string, signal?: AbortSignal) => Promise<ModelTrainingJob<T>>
  },
): Promise<T> {
  let job = await startJob()
  onProgress(job)

  const interval = options?.pollIntervalMs ?? 1000
  const fetchStatus = options?.getStatus ?? getModelJobStatus
  let failures = 0
  while (job.status === 'running') {
    await waitWithAbort(interval * (failures + 1), options?.signal)
    try {
      job = await fetchStatus(job.job_id, options?.signal)
      failures = 0
    } catch (error) {
      // A dropped poll on a mobile network or a busy server must not kill a training run that is still going.
      const status = axios.isAxiosError(error) ? error.response?.status : undefined
      if (isRequestAborted(error) || status === 404) {
        throw status === 404 ? new Error('The server restarted and lost this training job (it may have run out of memory). Please try again.') : error
      }
      if (++failures > 5) throw error
      continue
    }
    onProgress(job)
  }

  if (job.status === 'failed') {
    throw new Error(job.error ?? 'Model training job failed.')
  }
  if (!job.result) {
    throw new Error('Training finished without returning results.')
  }
  return job.result
}

export function isRequestAborted(error: unknown): boolean {
  if (axios.isCancel(error)) return true
  return error instanceof DOMException && error.name === 'AbortError'
}

export function getDatasetQuality(ticker: string): Promise<DatasetQuality> {
  return client.get<DatasetQuality>(`/dataset/quality/${encodeURIComponent(ticker)}`).then(({ data }) => data)
}

export function uploadCsv(file: File, ticker: string): Promise<UploadResult> {
  const body = new FormData()
  body.append('file', file)
  return client.post<UploadResult>('/dataset/upload', body, { params: { ticker } }).then(({ data }) => data)
}

export function clearUploadedDataset(ticker: string): Promise<{ ticker: string; deleted: boolean; source: string }> {
  return client.delete<{ ticker: string; deleted: boolean; source: string }>(`/dataset/upload/${encodeURIComponent(ticker)}`).then(({ data }) => data)
}

export function getMarketNews(
  category: NewsCategory = 'all',
  limit = 8,
  refresh = false,
  signal?: AbortSignal,
): Promise<MarketNewsResponse> {
  return client.get<MarketNewsResponse>('/news/feed', {
    params: { category, limit, refresh },
    signal,
  }).then(({ data }) => data)
}

export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? error.message
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}
