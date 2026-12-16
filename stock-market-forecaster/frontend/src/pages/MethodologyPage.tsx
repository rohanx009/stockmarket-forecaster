import { BookOpenCheck, CircleAlert } from 'lucide-react'
import { Card, SectionHeading } from '@/components/ui'

const sections = [
  { id: 'garch', title: 'GARCH(1,1) volatility', text: 'Let εₜ = σₜzₜ be a return innovation with standardized shock zₜ. The conditional variance depends on the previous squared innovation and variance, allowing new shocks to raise volatility while past variance decays over time.', formula: 'σ²ₜ = ω + α ε²ₜ₋₁ + β σ²ₜ₋₁', note: 'ω > 0, α ≥ 0, β ≥ 0. A common covariance-stationarity condition is α + β < 1. The backend annualizes daily standard deviation with √252; fitted parameters and information criteria are diagnostics, not certainty.' },
  { id: 'lstm', title: 'LSTM sequence model', text: 'Long Short-Term Memory networks use input, forget, and output gates to control what enters, remains in, and leaves a cell state. The implementation forms 20-observation sequences, stacks 64-unit and 32-unit recurrent layers with 20% dropout, then uses a dense prediction head.', formula: 'cₜ = fₜ ⊙ cₜ₋₁ + iₜ ⊙ ĉₜ', note: 'Trend classification uses a softmax over three classes; volatility uses a linear regression output. Early stopping and class weighting help training, but sequence models can still overfit and do not imply a causal market edge.' },
  { id: 'indicators', title: 'Technical indicators', text: 'Indicators are deterministic transformations of historical OHLCV observations. Simple and exponential moving averages summarize recent price levels; RSI compares average gains and losses; MACD measures the gap between two exponential averages.', formula: 'MACD = EMA₁₂ − EMA₂₆ · Bands = SMA₂₀ ± 2σ₂₀', note: 'Bollinger width scales the band span by the middle band. Rolling return volatility estimates dispersion and is annualized with √252. These features re-express historical data rather than add independent information.' },
  { id: 'validation', title: 'Chronological validation', text: 'Rows stay time-ordered in a 70% training, 15% validation, and 15% test split. Scalers are fitted only on training observations. Targets are shifted forward, so a row’s label refers to a later return; trend classes use thresholds beyond ±0.3%.', formula: 'Expanding window: fit[1…t] → predict[t+1]', note: 'Walk-forward evaluation repeatedly expands the training history before scoring a later observation. Random shuffling can leak future regimes into the past; chronological testing still cannot remove regime change, survivorship bias, or structural breaks.' },
  { id: 'targets', title: 'Trend and risk targets', text: 'The classifier maps next-session returns into DOWN, SIDEWAYS, and UP labels. Volatility forecasting compares a conditional GARCH estimate with persistence and moving-average baselines.', formula: 'DOWN < −0.3% · SIDEWAYS ∈ [−0.3%, +0.3%] · UP > +0.3%', note: 'QLIKE, RMSE, MAE, accuracy, and F1 summarize different errors and should be interpreted with the evaluation window, class balance, and baseline performance.' },
]

export function MethodologyPage() {
  return (
    <div className="page-stack methodology-page">
      <SectionHeading eyebrow="Research Notes" title="Methodology" action={<span className="small-chip"><BookOpenCheck size={14} aria-hidden="true" /> Model documentation</span>} />
      <div className="method-intro"><p>This page summarizes the analysis methods implemented in the project. Outputs are estimates derived from historical data; they are not investment recommendations.</p></div>
      <div className="methodology-grid">
        {sections.map((section, index) => (
          <Card className="methodology-card" key={section.id}>
            <div className="method-head">
              <p className="eyebrow">{section.id}</p>
              <span className="method-step-pill">0{index + 1}</span>
            </div>
            <h3>{section.title}</h3>
            <p>{section.text}</p>
            <div className="formula-block">{section.formula}</div>
            <p className="method-note">{section.note}</p>
          </Card>
        ))}
      </div>
      <Card className="limitations-card">
        <CircleAlert size={20} aria-hidden="true" />
        <div>
          <p className="eyebrow">Limitations &amp; Market Risk</p>
          <h3>Historical fit is not a forecast guarantee.</h3>
          <p>Prices can move discontinuously, data providers can revise history, and statistical relationships can break. Transaction costs, liquidity, corporate actions, taxes, and investor objectives are not modeled. Confirm data and assumptions independently before relying on any result.</p>
        </div>
      </Card>
    </div>
  )
}
