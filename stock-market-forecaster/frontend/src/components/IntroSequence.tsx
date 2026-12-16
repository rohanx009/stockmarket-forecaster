import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import gsap from 'gsap'
import { BrandLogo } from '@/components/BrandLogo'

interface IntroSequenceProps {
  active: boolean
  onComplete: () => void
}

const CALIBRATION_STAGES = [
  'LOADING HISTORICAL OHLCV SERIES',
  'COMPUTING 18 TECHNICAL INDICATORS',
  'CALIBRATING GARCH(1,1) & LSTM SURFACE',
  'QUANTITATIVE WORKBENCH LOCKED',
] as const

const TELEMETRY_MODULES = [
  { label: 'OHLCV', threshold: 18 },
  { label: '18 Indicators', threshold: 45 },
  { label: 'GARCH(1,1)', threshold: 72 },
  { label: 'LSTM · XGBoost', threshold: 94 },
] as const

export function IntroSequence({ active, onComplete }: IntroSequenceProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const glowRef = useRef<SVGPathElement>(null)
  const bandRef = useRef<SVGPathElement>(null)
  const scanRef = useRef<SVGLineElement>(null)
  const nodeMid1Ref = useRef<SVGCircleElement>(null)
  const nodeMid2Ref = useRef<SVGCircleElement>(null)
  const nodeRef = useRef<SVGCircleElement>(null)
  const percentRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)
  const [stageIndex, setStageIndex] = useState(0)
  const [progressPct, setProgressPct] = useState(0)

  useEffect(() => {
    if (!active) return
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete()
      return
    }

    setStageIndex(0)
    setProgressPct(0)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onComplete()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    const ctx = gsap.context(() => {
      const counter = { value: 0 }
      const totalLength = pathRef.current?.getTotalLength?.() ?? 420
      const bandLength = bandRef.current?.getTotalLength?.() ?? 420

      if (pathRef.current) {
        gsap.set(pathRef.current, { strokeDasharray: totalLength, strokeDashoffset: totalLength })
      }
      if (glowRef.current) {
        gsap.set(glowRef.current, { strokeDasharray: totalLength, strokeDashoffset: totalLength })
      }
      if (bandRef.current) {
        gsap.set(bandRef.current, { strokeDasharray: bandLength, strokeDashoffset: bandLength })
      }
      if (scanRef.current) {
        gsap.set(scanRef.current, { attr: { x1: 8, x2: 8 }, opacity: 0.7 })
      }
      [nodeMid1Ref.current, nodeMid2Ref.current, nodeRef.current].forEach((node) => {
        if (node) gsap.set(node, { scale: 0, opacity: 0, transformOrigin: 'center center' })
      })

      const tl = gsap.timeline({
        onComplete: () => {
          onComplete()
        },
      })

      tl.from('.intro-emblem, .intro-title, .intro-modules, .intro-telemetry', {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power3.out',
      })
        .to(
          [pathRef.current, glowRef.current].filter(Boolean),
          {
            strokeDashoffset: 0,
            duration: 5.2,
            ease: 'power1.inOut',
          },
          '-=0.15',
        )
        .to(
          bandRef.current,
          {
            strokeDashoffset: 0,
            duration: 5.0,
            ease: 'power1.inOut',
          },
          '<+=0.15',
        )
        .to(
          scanRef.current,
          {
            attr: { x1: 408, x2: 408 },
            duration: 5.2,
            ease: 'power1.inOut',
          },
          '<',
        )
        .to(
          counter,
          {
            value: 100,
            duration: 5.25,
            ease: 'power1.inOut',
            onUpdate: () => {
              const pct = Math.round(counter.value)
              if (percentRef.current) {
                percentRef.current.textContent = `${String(pct).padStart(3, '0')}%`
              }
              if (barRef.current) {
                barRef.current.style.transform = `scaleX(${pct / 100})`
              }
              setProgressPct(pct)
              if (pct >= 88) setStageIndex(3)
              else if (pct >= 58) setStageIndex(2)
              else if (pct >= 28) setStageIndex(1)
              else setStageIndex(0)
            },
          },
          '<',
        )
        .to(
          nodeMid1Ref.current,
          { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' },
          '<+=1.65',
        )
        .to(
          nodeMid2Ref.current,
          { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' },
          '<+=1.85',
        )
        .to(
          nodeRef.current,
          { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2.4)' },
          '-=0.25',
        )
        .to(scanRef.current, { opacity: 0, duration: 0.25 }, '<')
        .to({}, { duration: 0.35 })
        .to('.intro-core', {
          y: -18,
          opacity: 0,
          duration: 0.38,
          ease: 'power2.in',
        })
        .to(
          overlayRef.current,
          {
            yPercent: -100,
            duration: 0.65,
            ease: 'power4.inOut',
          },
          '-=0.14',
        )
    }, overlayRef)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      ctx.revert()
    }
  }, [active, onComplete])

  if (!active) return null

  return (
    <div
      ref={overlayRef}
      className="intro-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="MarketSignal calibration intro"
    >
      <div className="intro-grid-backdrop" aria-hidden="true" />
      <div className="intro-core">
        <div className="intro-emblem">
          <BrandLogo size="lg" subtitle="Quantitative Research" />
        </div>

        <h2 className="intro-title">Initializing Quantitative Surface</h2>

        <div className="intro-wave-box" aria-hidden="true">
          <svg className="intro-wave-svg" viewBox="0 0 420 100" fill="none">
            <defs>
              <linearGradient id="introWaveGrad" x1="0" y1="0" x2="420" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>
            <line x1="0" y1="50" x2="420" y2="50" stroke="var(--border)" strokeDasharray="4 4" />
            <line ref={scanRef} x1="8" y1="6" x2="8" y2="94" stroke="var(--accent)" strokeOpacity="0.45" strokeWidth="1.2" />
            <path
              ref={bandRef}
              d="M 8 76 C 46 74, 58 52, 88 58 C 118 64, 132 86, 162 68 C 192 50, 210 34, 242 48 C 274 62, 294 82, 328 52 C 356 28, 380 42, 408 38"
              stroke="rgba(56, 189, 248, 0.3)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <path
              ref={glowRef}
              d="M 8 62 C 42 62, 54 34, 84 42 C 114 50, 128 76, 158 56 C 188 36, 206 18, 238 34 C 270 50, 290 70, 324 38 C 352 12, 378 26, 408 22"
              stroke="rgba(56, 189, 248, 0.32)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              ref={pathRef}
              d="M 8 62 C 42 62, 54 34, 84 42 C 114 50, 128 76, 158 56 C 188 36, 206 18, 238 34 C 270 50, 290 70, 324 38 C 352 12, 378 26, 408 22"
              stroke="url(#introWaveGrad)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle ref={nodeMid1Ref} cx="158" cy="56" r="3.6" fill="#38bdf8" />
            <circle ref={nodeMid2Ref} cx="282" cy="52" r="3.6" fill="#34d399" />
            <circle ref={nodeRef} cx="408" cy="22" r="5" fill="#10b981" />
          </svg>
        </div>

        <div className="intro-modules" aria-hidden="true">
          {TELEMETRY_MODULES.map((mod) => {
            const ready = progressPct >= mod.threshold
            return (
              <span key={mod.label} className={`intro-module-pill ${ready ? 'intro-module-ready' : ''}`}>
                <Check size={11} />
                {mod.label}
              </span>
            )
          })}
        </div>

        <div className="intro-telemetry">
          <div className="intro-telemetry-row">
            <span className="intro-stage" role="status" aria-live="polite">{CALIBRATION_STAGES[stageIndex]}</span>
            <span ref={percentRef} className="intro-percent mono">000%</span>
          </div>
          <div className="intro-progress-track" aria-hidden="true">
            <span ref={barRef} className="intro-progress-fill" />
          </div>
        </div>

        <button type="button" className="intro-skip" onClick={onComplete}>
          Skip intro <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
