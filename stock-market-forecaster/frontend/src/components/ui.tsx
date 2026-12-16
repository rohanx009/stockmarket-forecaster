import type { PropsWithChildren, ReactNode } from 'react'
import { AlertCircle, Check, Circle, Loader2 } from 'lucide-react'
import type { ModelTrainingJob } from '@/types'

export function Card({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return <section className={`panel ${className}`}>{children}</section>
}

export function SectionHeading({
  eyebrow,
  title,
  action,
  as = 'h1',
}: {
  eyebrow?: string
  title: string
  action?: ReactNode
  as?: 'h1' | 'h2'
}) {
  const HeadingTag = as
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <HeadingTag>{title}</HeadingTag>
      </div>
      {action}
    </div>
  )
}

export function LoadingState({ label = 'Loading market data…' }: { label?: string }) {
  return <div className="state-message" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" />{label}</div>
}

export function TrainingProgressCard({ title, job }: { title: string; job: ModelTrainingJob }) {
  const trained = Math.min(100, Math.max(0, Math.round(Number.isFinite(job.progress) ? job.progress : 0)))
  const pending = Math.min(100, Math.max(0, 100 - trained))
  const completedSteps = job.steps.filter((step) => step.status === 'done' || step.status === 'skipped').length
  const totalSteps = job.steps.length
  const pendingSteps = Math.max(0, totalSteps - completedSteps)

  return (
    <section className="panel training-loader" aria-label={title}>
      <div className="training-loader-header">
        <div className="training-loader-title">
          <span className="spinner" aria-hidden="true" />
          <div>
            <strong>{title}</strong>
            <p className="training-loader-stage" role="status" aria-live="polite">{job.stage || 'Preparing training job…'}</p>
          </div>
        </div>
        <div className="training-loader-stats">
          <span className="training-stat training-stat-trained">{trained}% trained</span>
          <span className="training-stat training-stat-pending">{pending}% pending</span>
        </div>
      </div>

      <div
        className="training-progress-track"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={trained}
        aria-valuetext={`${trained}% trained, ${pending}% pending. ${job.stage}`}
      >
        <div
          className={`training-progress-fill${trained < 100 ? ' training-progress-fill-active' : ''}`}
          style={{ width: `${trained}%` }}
        />
      </div>

      <div className="training-loader-meta">
        <span>
          {completedSteps} of {totalSteps} stages trained · {pendingSteps} pending
        </span>
        <strong>{trained}% / {pending}% left</strong>
      </div>

      {job.steps.length > 0 && (
        <ul className="training-steps-grid">
          {job.steps.map((step) => (
            <li key={step.id} className={`training-step training-step-${step.status}`}>
              <span className="training-step-icon" aria-hidden="true">
                {step.status === 'done' ? (
                  <Check size={13} />
                ) : step.status === 'training' ? (
                  <Loader2 size={13} className="spin-icon" />
                ) : step.status === 'failed' ? (
                  <AlertCircle size={13} />
                ) : (
                  <Circle size={11} />
                )}
              </span>
              <span className="training-step-label">{step.label}</span>
              <span className="training-step-state">
                {step.detail || (step.status === 'done' ? 'Done' : step.status === 'training' ? 'Training' : step.status === 'skipped' ? 'Skipped' : step.status === 'failed' ? 'Failed' : 'Pending')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="skeleton-stack" role="status" aria-live="polite" aria-label="Loading market dashboard">
      <span className="visually-hidden">Loading market dashboard…</span>
      <div className="skeleton-grid" aria-hidden="true">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
      <div className="dashboard-grid" aria-hidden="true">
        <div className="skeleton-panel" />
        <div className="skeleton-panel" />
      </div>
    </div>
  )
}

export function ErrorState({ message }: { message: string }) {
  return <div className="error-message" role="alert" aria-live="assertive">{message}</div>
}

export function EmptyState({ children }: PropsWithChildren) {
  return <div className="empty-state">{children}</div>
}

export function Gauge({ value, max, label, displayValue, tone = 'cyan' }: { value: number; max: number; label: string; displayValue: string; tone?: 'cyan' | 'green' | 'amber' }) {
  const ratio = Number.isFinite(value) && max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  const color = { cyan: 'var(--accent)', green: 'var(--green)', amber: 'var(--amber)' }[tone]
  const size = 88
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - ratio)

  return (
    <div className="gauge" role="img" aria-label={`${label}: ${displayValue}`}>
      <div className="gauge-svg-wrap">
        <svg className="gauge-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle className="gauge-track" cx={size / 2} cy={size / 2} r={radius} />
          <circle
            className="gauge-arc"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="gauge-center-value" aria-hidden="true">{displayValue}</div>
      </div>
      <span className="gauge-label">{label}</span>
    </div>
  )
}

export interface ChartTooltipPayloadItem {
  name?: string
  value?: number | string | null
  color?: string
}

export function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean
  payload?: ChartTooltipPayloadItem[]
  label?: string
  valueFormatter?: (value: number, name?: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip">
      {label !== undefined && <p className="chart-tooltip-date">{label}</p>}
      {payload.map((entry, index) => {
        const numeric = typeof entry.value === 'number' ? entry.value : Number(entry.value)
        const formatted = Number.isFinite(numeric)
          ? (valueFormatter ? valueFormatter(numeric, entry.name) : formatNumber(numeric, 2))
          : '—'
        return (
          <div className="chart-tooltip-row" key={`${entry.name ?? 'series'}-${index}`}>
            <span className="chart-tooltip-name">
              {entry.color && <span className="chart-tooltip-swatch" style={{ backgroundColor: entry.color }} aria-hidden="true" />}
              {entry.name ?? 'Value'}
            </span>
            <strong>{formatted}</strong>
          </div>
        )
      })}
    </div>
  )
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value)
}

export function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toFixed(digits)}%`
}
