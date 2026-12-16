import { useId } from 'react'

interface BrandMarkProps {
  size?: number
  className?: string
}

export function BrandMark({ size = 34, className = '' }: BrandMarkProps) {
  const uid = useId()
  const bgId = `${uid}-bg`
  const borderId = `${uid}-border`
  const signalId = `${uid}-signal`
  const glowId = `${uid}-glow`

  return (
    <span className={`brand-mark ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 36 36" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={bgId} x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#131c2e" />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
          <linearGradient id={borderId} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id={signalId} x1="7" y1="24" x2="28" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="65%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#6ee7b7" />
          </linearGradient>
          <radialGradient id={glowId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(27.5 10.5) scale(8)">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect x="1.5" y="1.5" width="33" height="33" rx="9" fill={`url(#${bgId})`} stroke={`url(#${borderId})`} strokeWidth="1.25" />

        {/* Subtle baseline & quant bars */}
        <line x1="7" y1="26.5" x2="29" y2="26.5" stroke="rgba(148, 163, 184, 0.16)" strokeWidth="1" strokeLinecap="round" />
        <rect x="8.5" y="20" width="2.2" height="5" rx="1" fill="#38bdf8" opacity="0.22" />
        <rect x="14" y="16.5" width="2.2" height="8.5" rx="1" fill="#38bdf8" opacity="0.24" />
        <rect x="19.5" y="18" width="2.2" height="7" rx="1" fill="#10b981" opacity="0.22" />
        <rect x="25" y="14" width="2.2" height="11" rx="1" fill="#10b981" opacity="0.26" />

        {/* Signal glow & M-crest upward trajectory */}
        <circle cx="27.5" cy="10.5" r="7" fill={`url(#${glowId})`} />
        <path
          d="M 7.5 23.5 L 12.8 14.5 L 17.6 19.8 L 27.5 10.5"
          stroke={`url(#${signalId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Beacon inflection node */}
        <circle cx="27.5" cy="10.5" r="4.2" fill="#10b981" opacity="0.22" className="brand-beacon-ring" />
        <circle cx="27.5" cy="10.5" r="2.2" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.2" />
      </svg>
    </span>
  )
}

interface BrandLogoProps {
  size?: 'sm' | 'lg'
  subtitle?: string
}

export function BrandLogo({ size = 'sm', subtitle }: BrandLogoProps) {
  const iconSize = size === 'lg' ? 42 : 34
  return (
    <span className={`brand-lockup brand-lockup-${size}`}>
      <BrandMark size={iconSize} />
      <span className="brand-text-group">
        <span className="brand-wordmark">
          MARKET<span className="brand-accent">SIGNAL</span>
        </span>
        {subtitle && <span className="brand-sub">{subtitle}</span>}
      </span>
    </span>
  )
}
