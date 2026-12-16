import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, FileUp, RefreshCw } from 'lucide-react'
import type { DatasetQuality, IndicatorResponse, UploadResult } from '@/types'
import { clearUploadedDataset, getApiErrorMessage, getDatasetQuality, getIndicators, uploadCsv } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { Card, DashboardSkeleton, EmptyState, ErrorState, formatNumber, SectionHeading } from '@/components/ui'

const MAX_FILE_BYTES = 50 * 1024 * 1024
const REQUIRED_HEADERS = ['date', 'open', 'high', 'low', 'close', 'volume']
const FEATURE_FIELDS = [
  { key: 'daily_return', label: 'Daily return' },
  { key: 'log_return', label: 'Log return' },
  { key: 'sma_5', label: 'SMA 5' },
  { key: 'sma_10', label: 'SMA 10' },
  { key: 'sma_20', label: 'SMA 20' },
  { key: 'sma_50', label: 'SMA 50' },
  { key: 'ema_12', label: 'EMA 12' },
  { key: 'ema_26', label: 'EMA 26' },
  { key: 'rsi_14', label: 'RSI 14' },
  { key: 'macd', label: 'MACD' },
  { key: 'macd_signal', label: 'MACD signal' },
  { key: 'macd_hist', label: 'MACD histogram' },
  { key: 'bb_upper', label: 'Bollinger upper' },
  { key: 'bb_lower', label: 'Bollinger lower' },
  { key: 'bb_width', label: 'Bollinger width' },
  { key: 'vol_5', label: 'Volatility 5d' },
  { key: 'vol_20', label: 'Volatility 20d' },
  { key: 'volume_change', label: 'Volume change' },
] as const

export function DatasetExplorerPage() {
  const { ticker } = useAppContext()
  const inputRef = useRef<HTMLInputElement>(null)
  const [quality, setQuality] = useState<DatasetQuality>()
  const [indicatorData, setIndicatorData] = useState<IndicatorResponse>()
  const [qualityError, setQualityError] = useState('')
  const [featureError, setFeatureError] = useState('')
  const [qualityLoading, setQualityLoading] = useState(true)
  const [upload, setUpload] = useState<UploadResult>()
  const [uploadError, setUploadError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [datasetVersion, setDatasetVersion] = useState(0)
  const [datasetActionError, setDatasetActionError] = useState('')
  const [clearingDataset, setClearingDataset] = useState(false)

  useEffect(() => {
    let active = true
    setQualityLoading(true)
    setQualityError('')
    setFeatureError('')
    setQuality(undefined)
    setIndicatorData(undefined)
    Promise.allSettled([getDatasetQuality(ticker), getIndicators(ticker, 252)]).then(([qualityResult, indicatorResult]) => {
      if (!active) return
      if (qualityResult.status === 'fulfilled') setQuality(qualityResult.value)
      else setQualityError(getApiErrorMessage(qualityResult.reason))
      if (indicatorResult.status === 'fulfilled') setIndicatorData(indicatorResult.value)
      else setFeatureError(getApiErrorMessage(indicatorResult.reason))
    }).finally(() => {
      if (active) setQualityLoading(false)
    })
    return () => { active = false }
  }, [ticker, datasetVersion])

  const featureStats = useMemo(() => {
    if (!quality || !indicatorData) return []
    return FEATURE_FIELDS.filter(({ key }) => quality.features_available.includes(key)).map(({ key, label }) => {
      const values = indicatorData.data
        .map((row) => row[key])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
      const mean = values.length ? values.reduce((total, value) => total + value, 0) / values.length : undefined
      const deviation = mean === undefined ? undefined : Math.sqrt(values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length)
      return {
        key,
        label,
        count: values.length,
        missing: quality.feature_missing[key] ?? 0,
        mean,
        deviation,
        min: values.length ? Math.min(...values) : undefined,
        max: values.length ? Math.max(...values) : undefined,
      }
    })
  }, [indicatorData, quality])

  async function handleFile(file?: File) {
    if (!file) return
    setUpload(undefined)
    setUploadError('')
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setUploadError('Choose a .csv file.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('The CSV must be 50 MB or smaller.')
      return
    }
    try {
      const firstLine = (await file.slice(0, 8192).text()).split(/\r?\n/, 1)[0]
      const headers = firstLine.split(',').map((header) => header.trim().replace(/^"|"$/g, '').replace(/[\s_]/g, '').toLowerCase())
      const missing = REQUIRED_HEADERS.filter((header) => !headers.includes(header))
      if (missing.length) {
        setUploadError(`Missing required CSV columns: ${missing.join(', ')}.`)
        return
      }
      setUploading(true)
      const result = await uploadCsv(file, ticker)
      setUpload(result)
      setDatasetVersion((version) => version + 1)
    } catch (error) {
      setUploadError(getApiErrorMessage(error))
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function useLiveData() {
    setDatasetActionError('')
    setClearingDataset(true)
    try {
      await clearUploadedDataset(ticker)
      setUpload(undefined)
      setDatasetVersion((version) => version + 1)
    } catch (error) {
      setDatasetActionError(getApiErrorMessage(error))
    } finally {
      setClearingDataset(false)
    }
  }

  async function downloadProcessedData() {
    setDownloadError('')
    try {
      const response: IndicatorResponse = await getIndicators(ticker, 2000)
      if (!response.data.length) {
        setDownloadError('No processed rows were returned.')
        return
      }
      const columns = Object.keys(response.data[0]) as Array<keyof typeof response.data[number]>
      const csv = [columns.join(','), ...response.data.map((row) => columns.map((column) => row[column] ?? '').join(','))].join('\r\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${ticker.replace(/[^a-z0-9.-]/gi, '_')}_indicators.csv`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setDownloadError(getApiErrorMessage(error))
    }
  }

  return (
    <div className="page-stack" aria-busy={qualityLoading || uploading}>
      <SectionHeading
        eyebrow={`Data Quality & Ingestion · ${ticker}`}
        title="Dataset explorer"
        action={<button type="button" className="button button-secondary" onClick={downloadProcessedData}><Download size={14} aria-hidden="true" />Download processed indicators</button>}
      />
      {downloadError && <ErrorState message={`Download failed: ${downloadError}`} />}
      {qualityLoading && <DashboardSkeleton />}
      {qualityError && <ErrorState message={`Quality report unavailable: ${qualityError}`} />}
      {quality && (
        <>
          <div className="metric-grid dataset-metrics">
            <Card className="metric-card"><span className="metric-label">Source</span><strong className="metric-value metric-compact">{quality.source}</strong><span className="metric-sub">Provider reported by API</span></Card>
            <Card className="metric-card"><span className="metric-label">Observations</span><strong className="metric-value">{formatNumber(quality.total_rows, 0)}</strong><span className="metric-sub">{quality.date_range.start} — {quality.date_range.end}</span></Card>
            <Card className="metric-card"><span className="metric-label">Features Available</span><strong className="metric-value">{quality.features_available.length}</strong><span className="metric-sub">Computed indicators</span></Card>
            <Card className="metric-card"><span className="metric-label">Retrieved</span><strong className="metric-value metric-compact">{new Date(quality.retrieved_at).toLocaleString()}</strong><span className="metric-sub">Timestamp from API</span></Card>
          </div>
          <div className="dataset-grid">
            <Card>
              <div className="card-heading"><div><p className="eyebrow">Diagnostics</p><h3>Missing values in OHLCV</h3></div><RefreshCw size={15} className="muted-icon" aria-hidden="true" /></div>
              <div className="quality-list">{Object.entries(quality.ohlcv_missing).map(([column, count]) => <div key={column}><span>{column}</span><strong className={count ? 'text-warning' : 'text-good'}>{count}</strong></div>)}</div>
            </Card>
            <Card>
              <div className="card-heading"><div><p className="eyebrow">Label Balance</p><h3>Trend distribution</h3></div></div>
              {Object.keys(quality.trend_label_distribution).length ? (
                <div className="quality-list">{Object.entries(quality.trend_label_distribution).map(([label, count]) => <div key={label}><span className={`trend-${label.toLowerCase()}`}>{label}</span><strong>{formatNumber(count, 0)}</strong></div>)}</div>
              ) : <EmptyState>Trend labels are unavailable.</EmptyState>}
            </Card>
          </div>
          <Card>
            <div className="card-heading">
              <div><p className="eyebrow">Feature Distributions</p><h3>Recent indicator statistics</h3><p className="card-description">Statistics use the latest 252 returned observations; missing counts cover the full dataset.</p></div>
              <span className="small-chip">{quality.features_available.length} features</span>
            </div>
            {featureError && <ErrorState message={`Could not load feature distributions: ${featureError}`} />}
            {featureStats.length > 0 && (
              <div className="feature-table" data-lenis-prevent>
                <table className="data-table feature-data-table">
                  <caption className="visually-hidden">Recent indicator statistics for {ticker}</caption>
                  <thead>
                    <tr>
                      <th scope="col">FEATURE</th>
                      <th scope="col">COUNT</th>
                      <th scope="col">MISSING</th>
                      <th scope="col">MEAN</th>
                      <th scope="col">STD DEV</th>
                      <th scope="col">MIN</th>
                      <th scope="col">MAX</th>
                    </tr>
                  </thead>
                  <tbody>
                    {featureStats.map((feature) => (
                      <tr key={feature.key}>
                        <td>{feature.label}</td>
                        <td>{formatNumber(feature.count, 0)}</td>
                        <td>{formatNumber(feature.missing, 0)}</td>
                        <td>{formatNumber(feature.mean, 4)}</td>
                        <td>{formatNumber(feature.deviation, 4)}</td>
                        <td>{formatNumber(feature.min, 4)}</td>
                        <td>{formatNumber(feature.max, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
      <Card className="upload-card">
        <div className="card-heading">
          <div><p className="eyebrow">Bring Your Own Data</p><h3>Upload OHLCV CSV</h3><p className="card-description">Required: Date, Open, High, Low, Close, Volume · maximum 50 MB</p></div>
          {quality?.source === 'Uploaded CSV' ? (
            <button type="button" className="button button-secondary" onClick={() => void useLiveData()} disabled={clearingDataset}>{clearingDataset ? 'Switching…' : 'Use Yahoo Finance data'}</button>
          ) : <FileUp size={19} className="accent-icon" aria-hidden="true" />}
        </div>
        <input ref={inputRef} className="visually-hidden" type="file" accept=".csv,text/csv" aria-label="Upload OHLCV CSV file" onChange={(event) => void handleFile(event.target.files?.[0])} />
        <button
          type="button"
          className={`upload-dropzone ${isDragging ? 'upload-dropzone-active' : ''}`}
          aria-busy={uploading}
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => { event.preventDefault(); setIsDragging(false); void handleFile(event.dataTransfer.files[0]) }}
        >
          {uploading ? <><span className="spinner" aria-hidden="true" /> Validating and uploading…</> : <><FileUp size={18} aria-hidden="true" /> Choose a CSV file or drop it here</>}
        </button>
        {uploadError && <ErrorState message={uploadError} />}
        {datasetActionError && <ErrorState message={`Could not switch data source: ${datasetActionError}`} />}
        {upload?.ticker === ticker && (
          <div className="upload-result" role="status" aria-live="polite">
            <Check size={17} aria-hidden="true" />
            <div>
              <strong>CSV uploaded and active for {upload.ticker}</strong>
              <span>{formatNumber(upload.rows, 0)} rows · {upload.start_date} — {upload.end_date}</span>
              {upload.warnings.map((warning) => <small className="text-warning" key={warning}>{warning}</small>)}
            </div>
          </div>
        )}
        <p className="card-description">Uploaded data is saved locally and used by market analysis and forecasts for the selected ticker. Without an upload, the app uses historical Yahoo Finance data.</p>
      </Card>
    </div>
  )
}
