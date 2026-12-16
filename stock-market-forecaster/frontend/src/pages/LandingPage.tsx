import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Clock, Database, Layers, Newspaper, Pause, Play, RefreshCw, RotateCcw, ShieldCheck, Sparkles, UploadCloud } from 'lucide-react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { NewsArticle, NewsCategory } from '@/types'
import { getApiErrorMessage, getMarketNews, isRequestAborted } from '@/services/api'
import { useAppContext } from '@/components/AppShell'
import { ErrorState } from '@/components/ui'
import { IntroSequence } from '@/components/IntroSequence'
import { MarketScene, type SurfaceRegime } from '@/three/MarketScene'

let hasPlayedIntroThisLoad = false

const capabilities = [
  {
    icon: Database,
    title: 'OHLCV ingestion',
    text: 'Inspect real historical price series, missing-value diagnostics, and computed indicator distributions.',
    tag: 'Dataset explorer',
    to: '/dataset',
  },
  {
    icon: BarChart3,
    title: 'Trend classification',
    text: 'Compare Logistic Regression, Random Forest, XGBoost, and LSTM for next-session direction.',
    tag: 'Model comparison',
    to: '/comparison',
  },
  {
    icon: ArrowDownRight,
    title: 'Conditional volatility',
    text: 'Estimate 1-day and 5-day annualized risk using GARCH(1,1) alongside transparent baselines.',
    tag: 'Forecast analysis',
    to: '/forecast',
  },
  {
    icon: ShieldCheck,
    title: 'Walk-forward splits',
    text: 'Strict chronological 70/15/15 evaluation without shuffling or look-ahead data leakage.',
    tag: 'Methodology',
    to: '/methodology',
  },
]

const marqueeItems = [
  'CHRONOLOGICAL 70 / 15 / 15 SPLIT',
  'GARCH(1,1) CONDITIONAL VOLATILITY',
  'LSTM 20-STEP SEQUENCE MODEL',
  'XGBOOST + RANDOM FOREST',
  '18 COMPUTED INDICATORS',
  'PERSISTENT CSV INGESTION',
  'ZERO LOOK-AHEAD LEAKAGE',
]

const regimes: { id: SurfaceRegime; label: string }[] = [
  { id: 'calm', label: 'Calm' },
  { id: 'trending', label: 'Trending' },
  { id: 'volatile', label: 'Volatile' },
]

const newsCategories: { id: NewsCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'global', label: 'Global' },
  { id: 'india', label: 'India' },
  { id: 'investing', label: 'Investing' },
]

function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate)
  if (!Number.isFinite(ts)) return 'Recent'
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function LandingPage() {
  const { theme } = useAppContext()
  const pageRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const beamPathRef = useRef<SVGPathElement>(null)
  const scrollProgressRef = useRef(0)
  const [scenePaused, setScenePaused] = useState(false)
  const [regime, setRegime] = useState<SurfaceRegime>('trending')
  const [showIntro, setShowIntro] = useState(() => !hasPlayedIntroThisLoad)
  const [newsCategory, setNewsCategory] = useState<NewsCategory>('all')
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([])
  const [newsSources, setNewsSources] = useState<string[]>([])
  const [newsLoading, setNewsLoading] = useState(true)
  const [newsError, setNewsError] = useState('')
  const [newsExpanded, setNewsExpanded] = useState(false)
  const newsAbortRef = useRef<AbortController>()

  const loadNews = useCallback(async (category: NewsCategory, forceRefresh = false) => {
    newsAbortRef.current?.abort()
    const controller = new AbortController()
    newsAbortRef.current = controller

    setNewsLoading(true)
    setNewsError('')
    try {
      const response = await getMarketNews(category, 8, forceRefresh, controller.signal)
      setNewsArticles(Array.isArray(response?.articles) ? response.articles : [])
      setNewsSources(Array.isArray(response?.sources) ? response.sources : [])
    } catch (reason) {
      if (!isRequestAborted(reason)) {
        setNewsError(getApiErrorMessage(reason))
      }
    } finally {
      if (newsAbortRef.current === controller) {
        setNewsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void loadNews(newsCategory, false)
    return () => {
      newsAbortRef.current?.abort()
    }
  }, [loadNews, newsCategory])

  const handleIntroComplete = useCallback(() => {
    hasPlayedIntroThisLoad = true
    setShowIntro(false)
  }, [])

  const handleReplayIntro = useCallback(() => {
    setShowIntro(true)
  }, [])

  const handleHeroPointerMove = (event: PointerEvent<HTMLElement>) => {
    const el = heroRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--hero-mx', `${event.clientX - rect.left}px`)
    el.style.setProperty('--hero-my', `${event.clientY - rect.top}px`)
  }

  const handleCardPointerMove = (event: PointerEvent<HTMLElement>) => {
    const target = event.currentTarget
    const rect = target.getBoundingClientRect()
    target.style.setProperty('--spot-x', `${event.clientX - rect.left}px`)
    target.style.setProperty('--spot-y', `${event.clientY - rect.top}px`)
  }

  useEffect(() => {
    const root = pageRef.current
    if (!root || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.hero-animate', {
          y: 22,
          opacity: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        })

        gsap.from('.hero-viewport', {
          scale: 0.97,
          opacity: 0,
          duration: 0.85,
          delay: 0.1,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        })

        gsap.to('.landing-scroll-bar', {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: root,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
          },
        })

        ScrollTrigger.create({
          trigger: '.hero-grid',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.6,
          onUpdate: (self) => {
            scrollProgressRef.current = self.progress
          },
        })

        gsap.to('.hero-viewport-parallax', {
          y: 18,
          ease: 'none',
          scrollTrigger: {
            trigger: '.hero-grid',
            start: 'top top',
            end: 'bottom top',
            scrub: 0.8,
          },
        })

        gsap.from('.pipeline-heading', {
          y: 22,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.content-section',
            start: 'top 86%',
            once: true,
          },
        })

        if (beamPathRef.current) {
          const length = beamPathRef.current.getTotalLength?.() ?? 1000
          gsap.set(beamPathRef.current, { strokeDasharray: length, strokeDashoffset: length })
          gsap.to(beamPathRef.current, {
            strokeDashoffset: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: '.capability-grid',
              start: 'top 82%',
              end: 'bottom 65%',
              scrub: 0.7,
            },
          })
        }

        gsap.from('.capability-card', {
          y: 26,
          opacity: 0,
          duration: 0.65,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.capability-grid',
            start: 'top 85%',
            once: true,
          },
        })

        gsap.from('.bento-card', {
          y: 28,
          opacity: 0,
          duration: 0.7,
          stagger: 0.1,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.bento-grid',
            start: 'top 84%',
            once: true,
          },
        })

        gsap.from('.split-segment', {
          scaleX: 0,
          transformOrigin: 'left center',
          duration: 0.65,
          stagger: 0.12,
          ease: 'power3.out',
          clearProps: 'transform',
          scrollTrigger: {
            trigger: '.split-bar',
            start: 'top 88%',
            once: true,
          },
        })

        gsap.from('.method-strip', {
          y: 22,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.method-strip',
            start: 'top 88%',
            once: true,
          },
        })
      })

      return () => mm.revert()
    }, pageRef)

    return () => ctx.revert()
  }, [])

  return (
    <>
      <IntroSequence active={showIntro} onComplete={handleIntroComplete} />

      <div ref={pageRef} className="landing-page">
        <div className="landing-scroll-progress" aria-hidden="true">
          <span className="landing-scroll-bar" />
        </div>

        <section
          ref={heroRef}
          className="hero-grid hero-spotlight"
          aria-labelledby="hero-title"
          onPointerMove={handleHeroPointerMove}
        >
          <div className="hero-ambient-grid" aria-hidden="true" />
          <div className="hero-copy">
            <div className="hero-kicker hero-animate">
              <span className="live-dot" aria-hidden="true" /> QUANTITATIVE RESEARCH WORKBENCH
            </div>
            <h1 id="hero-title" className="hero-animate">
              Read the signal.<br /><span>Quantify the risk.</span>
            </h1>
            <p className="hero-animate">
              Explore genuine historical market structure, evaluate directional classifiers, and track conditional volatility in one calm, time-ordered workspace.
            </p>
            <div className="hero-actions hero-animate">
              <Link to="/dashboard" className="button button-primary">
                Open dashboard <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link to="/analysis" className="button button-secondary">Market analysis</Link>
              <button type="button" className="button button-ghost" onClick={handleReplayIntro}>
                <RotateCcw size={14} aria-hidden="true" /> Replay intro
              </button>
            </div>
            <div className="hero-meta hero-animate">
              <span><ArrowUpRight size={14} aria-hidden="true" /> Next-session direction</span>
              <span><ArrowDownRight size={14} aria-hidden="true" /> GARCH(1,1) volatility</span>
              <span><Sparkles size={14} aria-hidden="true" /> Interactive 3D surface</span>
            </div>
          </div>

          <div className="hero-viewport">
            <div className="hero-viewport-top">
              <span className="viewport-badge">ILLUSTRATIVE SURFACE</span>
              <div className="regime-switcher" role="group" aria-label="3D surface regime preview">
                {regimes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={regime === item.id ? 'regime-pill-active' : ''}
                    aria-pressed={regime === item.id}
                    onClick={() => setRegime(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="hero-viewport-parallax">
              <MarketScene scrollProgressRef={scrollProgressRef} paused={scenePaused} regime={regime} theme={theme} />
            </div>

            <div className="hero-viewport-caption">
              <span>REGIME &amp; VOLATILITY SURFACE</span>
              <div className="hero-viewport-controls">
                <span>GARCH · LSTM · XGBOOST</span>
                <button
                  type="button"
                  className="scene-toggle"
                  aria-pressed={scenePaused}
                  aria-label={scenePaused ? 'Resume 3D scene animation' : 'Pause 3D scene animation'}
                  title={scenePaused ? 'Resume animation' : 'Pause animation'}
                  onClick={() => setScenePaused((prev) => !prev)}
                >
                  {scenePaused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="ticker-ribbon" aria-label="Workbench architecture highlights">
          <div className="ticker-track">
            <div className="ticker-group">
              {marqueeItems.map((item) => (
                <span className="ticker-item" key={item}>
                  <span className="ticker-dot" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
            <div className="ticker-group" aria-hidden="true">
              {marqueeItems.map((item) => (
                <span className="ticker-item" key={`dup-${item}`}>
                  <span className="ticker-dot" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>

        <section className="content-section" aria-labelledby="pipeline-title">
          <div className="section-heading pipeline-heading">
            <div><p className="eyebrow">Research Pipeline</p><h2 id="pipeline-title">From raw OHLCV to calibrated outlook.</h2></div>
            <p className="section-intro">Every module connects directly to live FastAPI endpoints with transparent error reporting and zero fabricated figures.</p>
          </div>

          <div className="pipeline-stage">
            <svg className="pipeline-beam" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden="true">
              <path d="M 40 12 L 1160 12" stroke="rgba(255,255,255,0.06)" strokeWidth="2" fill="none" />
              <path
                ref={beamPathRef}
                d="M 40 12 L 1160 12"
                stroke="url(#pipelineBeamGrad)"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <defs>
                <linearGradient id="pipelineBeamGrad" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="55%" stopColor="#60a5fa" />
                  <stop offset="100%" stopColor="#10b981" />
                </linearGradient>
              </defs>
            </svg>

            <div className="capability-grid">
              {capabilities.map(({ icon: Icon, title, text, tag, to }, index) => (
                <article className="capability-card spotlight-card" key={title} onPointerMove={handleCardPointerMove}>
                  <div className="capability-top"><span>0{index + 1}</span><Icon size={18} aria-hidden="true" /></div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <Link to={to} className="capability-link">
                    {tag} <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bento-section" aria-labelledby="architecture-title">
          <div className="section-heading">
            <div><p className="eyebrow">System Architecture</p><h2 id="architecture-title">Built for empirical clarity.</h2></div>
            <p className="section-intro">Inspect the exact classification thresholds, validation windows, and ingestion rules driving every forecast.</p>
          </div>

          <div className="bento-grid">
            <article className="panel bento-card bento-wide spotlight-card" onPointerMove={handleCardPointerMove}>
              <div className="bento-head">
                <div>
                  <p className="eyebrow">Target Framing</p>
                  <h3>Directional bands &amp; annualized scaling</h3>
                </div>
                <Link to="/forecast" className="card-link">Forecasts <ArrowRight size={13} aria-hidden="true" /></Link>
              </div>
              <p className="bento-copy">
                Next-session returns are bucketed around a <strong>±0.3%</strong> dead-zone while daily conditional variance is annualized with <strong>√252</strong>.
              </p>
              <div className="threshold-pills">
                <span className="threshold-pill down">DOWN &lt; −0.3%</span>
                <span className="threshold-pill sideways">SIDEWAYS [−0.3%, +0.3%]</span>
                <span className="threshold-pill up">UP &gt; +0.3%</span>
              </div>
            </article>

            <article className="panel bento-card spotlight-card" onPointerMove={handleCardPointerMove}>
              <div className="bento-head">
                <div>
                  <p className="eyebrow">Chronological Order</p>
                  <h3>70 / 15 / 15 walk-forward</h3>
                </div>
                <Layers size={17} className="accent-icon" aria-hidden="true" />
              </div>
              <p className="bento-copy">Scalers fit strictly on past observations—no random row shuffling.</p>
              <div className="split-bar" role="img" aria-label="Chronological data split: 70 percent train, 15 percent validation, 15 percent test">
                <span className="split-segment split-train" style={{ width: '70%' }}>70% Train</span>
                <span className="split-segment split-val" style={{ width: '15%' }}>15%</span>
                <span className="split-segment split-test" style={{ width: '15%' }}>15%</span>
              </div>
              <Link to="/comparison" className="capability-link">Compare models <ArrowRight size={13} aria-hidden="true" /></Link>
            </article>

            <article className="panel bento-card spotlight-card" onPointerMove={handleCardPointerMove}>
              <div className="bento-head">
                <div>
                  <p className="eyebrow">Custom Datasets</p>
                  <h3>Bring your own OHLCV CSV</h3>
                </div>
                <UploadCloud size={17} className="accent-icon" aria-hidden="true" />
              </div>
              <div className="schema-chip-row">
                <span className="small-chip">Date</span>
                <span className="small-chip">Open</span>
                <span className="small-chip">High</span>
                <span className="small-chip">Low</span>
                <span className="small-chip">Close</span>
                <span className="small-chip">Volume</span>
              </div>
              <p className="bento-copy">Upload custom series up to 50 MB or switch back to Yahoo Finance anytime.</p>
              <Link to="/dataset" className="capability-link">Explore datasets <ArrowRight size={13} aria-hidden="true" /></Link>
            </article>
          </div>
        </section>

        <section className="news-section" aria-labelledby="news-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="live-dot" aria-hidden="true" /> Live Market Wire</p>
              <h2 id="news-title">Stock market news &amp; investing briefs.</h2>
            </div>
            <div className="news-toolbar">
              <div className="segmented-control" role="group" aria-label="Filter market news category">
                {newsCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={newsCategory === cat.id ? 'segment-active' : ''}
                    aria-pressed={newsCategory === cat.id}
                    onClick={() => {
                      setNewsCategory(cat.id)
                      setNewsExpanded(false)
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => void loadNews(newsCategory, true)}
                disabled={newsLoading}
                aria-label="Refresh market news feed"
                title="Refresh live news"
              >
                <RefreshCw size={15} className={newsLoading ? 'spin-icon' : ''} aria-hidden="true" />
              </button>
            </div>
          </div>

          {newsLoading && newsArticles.length === 0 && (
            <div className="news-skeleton-grid" aria-busy="true" aria-label="Loading live market news">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          )}

          {newsError && (
            <div className="news-error-box">
              <ErrorState message={`Live news feed unavailable: ${newsError}`} />
              <button type="button" className="button button-secondary" onClick={() => void loadNews(newsCategory, true)}>
                Retry feed
              </button>
            </div>
          )}

          {!newsError && !newsLoading && newsArticles.length === 0 && (
            <div className="empty-state">No market news headlines returned for this filter right now.</div>
          )}

          {newsArticles.length > 0 && (
            <>
              <div className="news-grid">
                {(newsExpanded ? newsArticles : newsArticles.slice(0, 5)).map((article, index) => (
                  <article
                    key={article.id}
                    className={`panel news-card spotlight-card${index === 0 ? ' news-card-featured' : ''}`}
                    onPointerMove={handleCardPointerMove}
                  >
                    <div className="news-card-meta">
                      <span className={`small-chip news-cat-${article.category}`}>{article.category_label}</span>
                      <span className="news-source">{article.source}</span>
                      <span className="news-time">
                        <Clock size={12} aria-hidden="true" />
                        {formatRelativeTime(article.published_at)}
                      </span>
                    </div>
                    <h3>
                      <a href={article.url} target="_blank" rel="noopener noreferrer" className="news-headline-link">
                        {article.title}
                      </a>
                    </h3>
                    {article.summary && <p className="news-summary">{article.summary}</p>}
                    <div className="news-card-footer">
                      <a href={article.url} target="_blank" rel="noopener noreferrer" className="capability-link">
                        Read full story <ArrowUpRight size={13} aria-hidden="true" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
              <div className="news-meta-footer">
                <span>
                  <Newspaper size={13} aria-hidden="true" /> Live sources: {newsSources.join(' · ') || 'Financial wires'}
                </span>
                {newsArticles.length > 5 && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setNewsExpanded((prev) => !prev)}
                  >
                    {newsExpanded ? 'Show fewer stories' : `Show all ${newsArticles.length} stories`}
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        <section className="method-strip" aria-labelledby="scope-title">
          <div><p className="eyebrow">Expectations &amp; Scope</p><h2 id="scope-title">Models describe patterns.<br />They do not promise outcomes.</h2></div>
          <p>Financial time series are noisy and regime-dependent. All trend probabilities and volatility ranges are probabilistic research outputs, not investment advice.</p>
          <div className="method-strip-actions">
            <Link to="/methodology" className="text-link">Read the methodology <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
        </section>
      </div>
    </>
  )
}
