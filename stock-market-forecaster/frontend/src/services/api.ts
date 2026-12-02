import axios from 'axios'
import type {
  ApiHealth,
  CombinedForecast,
  DatasetQuality,
  IndicatorResponse,
  MarketDataResponse,
  MarketSummary,
  ModelComparison,
  ModelEvaluationResponse,
  ModelTrainingResponse,
  Ticker,
  TrendForecast,
  UploadResult,
  VolatilityForecast,
} from '@/types'

const apiBase = import.meta.env.VITE_API_URL?.replace(/\/+$/, '')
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

export function getMarketData(ticker: string, start?: string): Promise<MarketDataResponse> {
  return client.get<MarketDataResponse>(`/market/data/${encodeURIComponent(ticker)}`, {
    params: start ? { start } : undefined,
  }).then(({ data }) => data)
}

export function getMarketSummary(ticker: string): Promise<MarketSummary> {
  return client.get<MarketSummary>(`/market/summary/${encodeURIComponent(ticker)}`).then(({ data }) => data)
}

export function getIndicators(ticker: string, limit = 252): Promise<IndicatorResponse> {
  return client.get<IndicatorResponse>(`/market/indicators/${encodeURIComponent(ticker)}`, {
    params: { limit },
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

export function trainModels(ticker: string, task: 'trend' | 'volatility' | 'all' = 'all'): Promise<ModelTrainingResponse> {
  return client.post<ModelTrainingResponse>('/model/train', null, { params: { ticker, task } }).then(({ data }) => data)
}

export function getModelEvaluation(ticker: string, task: 'trend' = 'trend'): Promise<ModelEvaluationResponse> {
  return client.get<ModelEvaluationResponse>(`/model/evaluation/${encodeURIComponent(ticker)}`, { params: { task } }).then(({ data }) => data)
}

export function getModelComparison(ticker: string): Promise<ModelComparison> {
  return client.get<ModelComparison>(`/model/comparison/${encodeURIComponent(ticker)}`).then(({ data }) => data)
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

export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? error.message
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}
