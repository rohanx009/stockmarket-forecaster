import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Database, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MarketScene } from '@/three/MarketScene'

const capabilities = [
  { icon: Database, title: 'OHLCV ingestion', text: 'Inspect real historical price series, missing-value diagnostics, and computed indicator distributions.' },
  { icon: BarChart3, title: 'Trend classification', text: 'Compare Logistic Regression, Random Forest, XGBoost, and LSTM for next-session direction.' },
  { icon: ArrowDownRight, title: 'Conditional volatility', text: 'Estimate 1-day and 5-day annualized risk using GARCH(1,1) alongside transparent baselines.' },
  { icon: ShieldCheck, title: 'Walk-forward splits', text: 'Strict chronological 70/15/15 evaluation without shuffling or look-ahead data leakage.' },
]

export function LandingPage() {
  return (
    <div className="landing-page">
      <section className="hero-grid">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="live-dot" /> QUANTITATIVE RESEARCH WORKBENCH</div>
          <h1>Read the signal.<br /><span>Quantify the risk.</span></h1>
          <p>Explore genuine historical market structure, evaluate directional classifiers, and track conditional volatility in one calm, time-ordered workspace.</p>
          <div className="hero-actions">
            <Link to="/dashboard" className="button button-primary">Open dashboard <ArrowRight size={15} /></Link>
            <Link to="/analysis" className="button button-secondary">Market analysis</Link>
            <Link to="/methodology" className="button button-secondary">Methodology</Link>
          </div>
          <div className="hero-meta">
            <span><ArrowUpRight size={14} /> Next-session direction</span>
            <span><ArrowDownRight size={14} /> GARCH(1,1) volatility</span>
          </div>
        </div>
        <div className="hero-viewport">
          <MarketScene />
          <div className="hero-viewport-caption">
            <span>REGIME &amp; VOLATILITY SURFACE</span>
            <span>GARCH · LSTM · XGBOOST</span>
          </div>
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <div><p className="eyebrow">Research Pipeline</p><h2>From raw OHLCV to calibrated outlook.</h2></div>
          <p className="section-intro">Every module connects directly to live FastAPI endpoints with transparent error reporting and zero fabricated figures.</p>
        </div>
        <div className="capability-grid">
          {capabilities.map(({ icon: Icon, title, text }, index) => (
            <article className="capability-card" key={title}>
              <div className="capability-top"><span>0{index + 1}</span><Icon size={18} /></div>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="method-strip">
        <div><p className="eyebrow">Expectations &amp; Scope</p><h2>Models describe patterns.<br />They do not promise outcomes.</h2></div>
        <p>Financial time series are noisy and regime-dependent. All trend probabilities and volatility ranges are probabilistic research outputs, not investment advice.</p>
        <Link to="/methodology" className="text-link">Read the methodology <ArrowRight size={15} /></Link>
      </section>
    </div>
  )
}
