import type { PropsWithChildren, ReactNode } from 'react'

export function Card({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return <section className={`panel ${className}`}>{children}</section>
}

export function SectionHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  )
}

export function LoadingState({ label = 'Loading market data…' }: { label?: string }) {
  return <div className="state-message" role="status"><span className="spinner" />{label}</div>
}

export function DashboardSkeleton() {
  return (
    <div className="skeleton-stack" aria-hidden="true">
      <div className="skeleton-grid">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
      <div className="dashboard-grid">
        <div className="skeleton-panel" />
        <div className="skeleton-panel" />
      </div>
    </div>
  )
}

export function ErrorState({ message }: { message: string }) {
  return <div className="error-message" role="alert">{message}</div>
}

export function EmptyState({ children }: PropsWithChildren) {
  return <div className="empty-state">{children}</div>
}

export function Gauge({ value, max, label, displayValue, tone = 'cyan' }: { value: number; max: number; label: string; displayValue: string; tone?: 'cyan' | 'green' | 'amber' }) {
  const ratio = Number.isFinite(value) && max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  const color = { cyan: '#38bdf8', green: '#10b981', amber: '#f59e0b' }[tone]
  const size = 88
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - ratio)

  return (
    <div className="gauge" role="img" aria-label={`${label}: ${displayValue}`}>
      <div className="gauge-svg-wrap">
        <svg className="gauge-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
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
        <div className="gauge-center-value">{displayValue}</div>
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
            <span>{entry.name ?? 'Value'}</span>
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
