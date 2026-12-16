export interface TourStop {
  id: string
  to: string
  title: string
  eyebrow: string
  summary: string
  highlights: string[]
  quickQuestion: string
}

export interface GuideAction {
  label: string
  to?: string
  startTour?: boolean
  ask?: string
}

export interface GuideReply {
  text: string
  bullets?: string[]
  actions?: GuideAction[]
}

export const TOUR_STOPS: TourStop[] = [
  {
    id: 'overview',
    to: '/',
    title: 'Overview & 3D Surface',
    eyebrow: 'Stop 1 · Landing Workbench',
    summary:
      'Start here to explore the interactive 3D volatility surface, inspect the ML architecture pipeline, and jump directly into any research view.',
    highlights: [
      'Switch the 3D surface between Calm, Trending, and Volatile regimes or pause animation.',
      'Browse the Live Market Wire section below to read live investing, global, and India news briefs.',
      'Use Replay intro anytime to re-watch the calibration sequence.',
    ],
    quickQuestion: 'How does the 3D scene work?',
  },
  {
    id: 'dashboard',
    to: '/dashboard',
    title: 'Market Snapshot Dashboard',
    eyebrow: 'Stop 2 · Dashboard',
    summary:
      'See the selected ticker’s latest close, direction prediction, 1-day annualized GARCH volatility, regime classification, and multi-timeframe price chart.',
    highlights: [
      'Toggle history between 30D, 90D, 1Y, and 2Y sessions.',
      'Check Market Trend confidence and Volatility Regime (LOW, NORMAL, HIGH).',
      'Use Refresh in the header to re-fetch live Yahoo Finance or CSV session data.',
    ],
    quickQuestion: 'Why would Dashboard show Not trained?',
  },
  {
    id: 'analysis',
    to: '/analysis',
    title: 'Technical Market Analysis',
    eyebrow: 'Stop 3 · Technical Study',
    summary:
      'Inspect interactive OHLC candlesticks with moving averages and Bollinger bands alongside daily volume, RSI (14), MACD, and 20-day rolling volatility.',
    highlights: [
      'Switch the top price chart between OHLC Candles and Line mode.',
      'Review RSI reference lines at 30 and 70 and MACD histogram divergence.',
      'All indicators are computed across 252 daily trading sessions.',
    ],
    quickQuestion: 'What indicators are shown in Market analysis?',
  },
  {
    id: 'forecast',
    to: '/forecast',
    title: 'Trend & Volatility Forecasts',
    eyebrow: 'Stop 4 · Model Output',
    summary:
      'Inspect next-session class probabilities (UP, SIDEWAYS, DOWN), individual classifier signals, and 1-day / 5-day expected annualized risk bands.',
    highlights: [
      'Direction thresholds: DOWN (< -0.3%), SIDEWAYS [-0.3%, +0.3%], UP (> +0.3%).',
      'If a ticker is untrained, click Train models right in the banner.',
      'Compare GARCH(1,1) against Naive Persistence and Moving Average baselines.',
    ],
    quickQuestion: 'How are UP, SIDEWAYS, and DOWN defined?',
  },
  {
    id: 'comparison',
    to: '/comparison',
    title: 'Model Comparison & Training',
    eyebrow: 'Stop 5 · Evaluation Lab',
    summary:
      'Train and benchmark Logistic Regression, Random Forest, XGBoost, LSTM, and Naive Majority side by side on chronological holdout data.',
    highlights: [
      'Watch real-time Trained % and Pending % counters plus LSTM epoch updates.',
      'Expand any row’s Matrix button to inspect ACTUAL vs PREDICTED counts.',
      'Run Train volatility models to fit GARCH(1,1) and the LSTM volatility regressor.',
    ],
    quickQuestion: 'What metrics appear in Model comparison?',
  },
  {
    id: 'dataset',
    to: '/dataset',
    title: 'Dataset Explorer & CSV Upload',
    eyebrow: 'Stop 6 · Data Quality',
    summary:
      'Audit OHLCV completeness, inspect summary stats across all 18 engineered features, upload custom historical CSVs, or export processed indicators.',
    highlights: [
      'Upload .csv files up to 50 MB with date, open, high, low, close, and volume columns.',
      'Switch back anytime with Use live data to restore Yahoo Finance history.',
      'Click Download processed indicators to export up to 2,000 computed rows.',
    ],
    quickQuestion: 'What format does CSV upload require?',
  },
  {
    id: 'methodology',
    to: '/methodology',
    title: 'Methodology & Risk Notes',
    eyebrow: 'Stop 7 · Research Notes',
    summary:
      'Read the exact mathematical definitions behind GARCH(1,1), 20-step LSTM networks, technical features, and leak-free chronological 70/15/15 splits.',
    highlights: [
      'Scalers fit strictly on the 70% training partition before validation or test scoring.',
      'LSTM uses 20-step sequences with stacked 64-unit and 32-unit layers and 0.2 dropout.',
      'All outputs are quantitative research estimates — not investment advice.',
    ],
    quickQuestion: 'How do you prevent look-ahead leakage?',
  },
]

interface TopicEntry {
  id: string
  keywords: string[]
  phrases: string[]
  route?: string
  build: (context: { pathname: string; ticker: string }) => GuideReply
}

const TOPICS: TopicEntry[] = [
  {
    id: 'tour',
    keywords: ['tour', 'walkthrough', 'guide', 'around', 'intro', 'tutorial', 'explore', 'start'],
    phrases: ['take a tour', 'start tour', 'website tour', 'show me around', 'how to use'],
    build: () => ({
      text: 'I can walk you step by step through all 7 pages of MarketSignal — from the 3D surface and Dashboard to Forecasts, Model Comparison, CSV uploads, and Methodology.',
      bullets: [
        'Use the Guided Tour tab above to step through each page automatically.',
        'At every stop, I’ll navigate to that page and highlight the main controls.',
      ],
      actions: [{ label: 'Start 7-step guided tour', startTour: true }],
    }),
  },
  {
    id: 'current-page',
    keywords: ['here', 'current', 'this page', 'screen', 'where'],
    phrases: ['where am i', 'this page', 'what does this page do', 'help here'],
    build: ({ pathname, ticker }) => {
      const stop = findStopByPath(pathname) ?? TOUR_STOPS[0]
      return {
        text: `You are currently on ${stop.title} (${stop.to}) for ticker ${ticker}. ${stop.summary}`,
        bullets: stop.highlights,
        actions: [{ label: 'Continue tour from here', startTour: true }],
      }
    },
  },
  {
    id: 'train-model',
    keywords: ['train', 'untrained', 'not trained', 'retrain', 'loader', 'percentage', 'pending', 'epoch', 'progress'],
    phrases: ['not trained', 'how to train', 'train a model', 'train models', 'trained percentage'],
    route: '/comparison',
    build: ({ ticker }) => ({
      text: `Only pre-trained symbols show instant predictions on load. You can train classifiers for ${ticker} directly without leaving the browser:`,
      bullets: [
        `In Forecasts (/forecast), click "Train ${ticker} models" inside the notice banner.`,
        `In Model comparison (/comparison), click "Evaluate ${ticker}" to train Logistic Regression, Random Forest, XGBoost, and LSTM while watching live Trained % and Pending % progress.`,
        'You can also run "Train volatility models" in Model comparison to fit GARCH(1,1) and the LSTM volatility model.',
      ],
      actions: [
        { label: 'Open Model comparison', to: '/comparison' },
        { label: 'Open Forecasts', to: '/forecast' },
      ],
    }),
  },
  {
    id: 'comparison',
    keywords: ['comparison', 'compare', 'accuracy', 'f1', 'precision', 'recall', 'confusion', 'matrix', 'xgboost', 'forest', 'logistic', 'rmse', 'mae', 'qlike'],
    phrases: ['confusion matrix', 'model comparison', 'macro f1', 'weighted f1'],
    route: '/comparison',
    build: ({ ticker }) => ({
      text: `Model comparison benchmarks trend classifiers side by side for ${ticker} on chronological holdout test data.`,
      bullets: [
        'Trained models: Logistic Regression, Random Forest (200 trees), XGBoost (300 estimators), LSTM (20 epochs + EarlyStopping), plus Naive Majority.',
        'Click "Matrix" on any trained row to inspect its 3×3 ACTUAL vs PREDICTED confusion matrix.',
        'Dashes ("—") for RMSE, MAE, and QLIKE appear because the comparison endpoint currently exposes classification holdout metrics.',
      ],
      actions: [{ label: 'Go to Model comparison', to: '/comparison' }],
    }),
  },
  {
    id: 'forecast',
    keywords: ['forecast', 'prediction', 'probability', 'probabilities', 'confidence', 'up', 'down', 'sideways', 'regime', 'band', 'bands'],
    phrases: ['next session', 'price target', 'trend forecast', 'volatility regime'],
    route: '/forecast',
    build: ({ ticker }) => ({
      text: `Forecast analysis combines next-trading-day direction probabilities and annualized volatility estimates for ${ticker}.`,
      bullets: [
        'Trend classes map next-day returns into DOWN (< -0.3%), SIDEWAYS [-0.3%, +0.3%], and UP (> +0.3%).',
        'Best prediction highlights the highest-confidence classifier among Logistic Regression, Random Forest, XGBoost, and LSTM.',
        'Volatility forecasts display 1-day & 5-day annualized risk from GARCH(1,1), baselines, and LOW / NORMAL / HIGH regimes.',
      ],
      actions: [{ label: 'Open Forecasts', to: '/forecast' }],
    }),
  },
  {
    id: 'indicators',
    keywords: ['analysis', 'candle', 'candlestick', 'indicator', 'indicators', 'rsi', 'macd', 'bollinger', 'sma', 'ema', 'volume'],
    phrases: ['market analysis', 'technical indicator', 'candlestick chart', 'moving average'],
    route: '/analysis',
    build: ({ ticker }) => ({
      text: `Market analysis computes technical indicators across 252 daily sessions for ${ticker}.`,
      bullets: [
        'Switch between interactive OHLC Candles and Line chart overlaid with SMA 20, EMA 12, and Bollinger bands.',
        'Inspect Daily Volume, RSI (14) with 30/70 reference lines, MACD histogram & signal, and 20-day annualized volatility.',
      ],
      actions: [{ label: 'Open Market analysis', to: '/analysis' }],
    }),
  },
  {
    id: 'dataset-csv',
    keywords: ['csv', 'upload', 'dataset', 'export', 'download', 'missing', 'quality', 'rows', 'file', 'columns'],
    phrases: ['upload csv', 'csv upload', 'custom data', 'use live data', 'dataset explorer'],
    route: '/dataset',
    build: ({ ticker }) => ({
      text: `Dataset explorer lets you audit data quality for ${ticker}, upload your own CSV history, or download processed indicators.`,
      bullets: [
        'CSV requirements: .csv file up to 50 MB containing date, open, high, low, close, and volume columns.',
        'Uploaded files persist per ticker across Market Analysis, Forecasts, and Model Comparison; click "Use live data" anytime to revert to Yahoo Finance.',
        'Click "Download processed indicators" to export up to 2,000 computed rows locally.',
      ],
      actions: [{ label: 'Open Dataset explorer', to: '/dataset' }],
    }),
  },
  {
    id: 'methodology-math',
    keywords: ['garch', 'lstm', 'math', 'formula', 'methodology', 'split', 'leakage', 'walk-forward', 'chronological', 'scaler', 'architecture'],
    phrases: ['look-ahead', 'chronological split', 'how does garch work', 'how does lstm work'],
    route: '/methodology',
    build: () => ({
      text: 'MarketSignal uses strict time-ordered modeling to avoid look-ahead bias.',
      bullets: [
        'Data split: chronological 70% training / 15% validation / 15% test without random shuffling.',
        'Feature scalers fit only on the 70% training slice before transforming validation, test, or live inference rows.',
        'GARCH(1,1) estimates conditional variance scaled annually via √252; LSTM uses 20-step sequences with 64→32 recurrent layers and 0.2 dropout.',
      ],
      actions: [{ label: 'Read Methodology', to: '/methodology' }],
    }),
  },
  {
    id: 'news-wire',
    keywords: ['news', 'blog', 'articles', 'headlines', 'investing', 'feed', 'stories', 'media', 'press'],
    phrases: ['market news', 'live news', 'news blog', 'investing news', 'news feed'],
    route: '/',
    build: () => ({
      text: 'The Live Market Wire section on the Overview page streams real-time stock market and investing headlines directly from financial RSS feeds.',
      bullets: [
        'Filter articles between All, Global Markets, India Markets, and Investing.',
        'Click any card to read the original article, or use Refresh to pull the latest headlines.',
      ],
      actions: [{ label: 'Open Overview news feed', to: '/' }],
    }),
  },
  {
    id: 'symbols-ui',
    keywords: ['ticker', 'tickers', 'symbol', 'nifty', 'reliance', 'tcs', 'apple', 'theme', 'dark', 'light', '3d', 'hero', 'dashboard', 'stock', 'stocks'],
    phrases: ['which stocks', 'supported tickers', 'dark mode', 'light mode', 'change ticker', 'change symbol'],
    build: ({ ticker }) => ({
      text: `Use the SYMBOL dropdown in the top bar anytime to switch markets (currently ${ticker}) or toggle between Dark and Light themes next to it.`,
      bullets: [
        'India symbols: ^NSEI (NIFTY 50), RELIANCE.NS, TCS.NS, INFY.NS, HDFCBANK.NS, ICICIBANK.NS.',
        'US symbols: ^GSPC (S&P 500), AAPL, MSFT, NVDA, AMZN — or upload any custom CSV in Dataset explorer.',
        'Your Light/Dark preference is saved automatically in your browser.',
      ],
      actions: [
        { label: 'Open Dashboard', to: '/dashboard' },
        { label: 'Go to Overview', to: '/' },
      ],
    }),
  },
  {
    id: 'disclaimer',
    keywords: ['advice', 'invest', 'buy', 'sell', 'trading', 'accurate', 'guarantee', 'live', 'yahoo'],
    phrases: ['financial advice', 'should i buy', 'investment advice', 'real money'],
    build: () => ({
      text: 'MarketSignal is a quantitative research and visualization workbench built on historical Yahoo Finance or uploaded CSV data.',
      bullets: [
        'All forecasts, probabilities, and volatility bands are historical statistical estimates — not financial or trading advice.',
        'Transaction costs, slippage, taxes, and market shocks are not modeled.',
      ],
      actions: [{ label: 'View Limitations', to: '/methodology' }],
    }),
  },
]

export function findStopIndexByPath(pathname: string): number {
  if (pathname === '/') return 0
  const index = TOUR_STOPS.findIndex((stop) => stop.to !== '/' && pathname.startsWith(stop.to))
  return index >= 0 ? index : 0
}

export function findStopByPath(pathname: string): TourStop | undefined {
  return TOUR_STOPS[findStopIndexByPath(pathname)]
}

export function getSuggestedQuestions(pathname: string, ticker: string): string[] {
  const stop = findStopByPath(pathname) ?? TOUR_STOPS[0]
  const base = [stop.quickQuestion, 'Start guided tour', `How do I train ${ticker} models?`, 'How do I upload a CSV?']
  return Array.from(new Set(base)).slice(0, 4)
}

export function answerGuideQuestion(
  question: string,
  context: { pathname: string; ticker: string },
): GuideReply {
  const normalized = question.trim().toLowerCase()
  if (!normalized) {
    return {
      text: 'Ask me anything about MarketSignal — pages, indicators, models, CSV uploads — or start the interactive tour.',
      actions: [{ label: 'Start 7-step guided tour', startTour: true }],
    }
  }

  const tokens = normalized.replace(/[^a-z0-9^.\s-]/g, ' ').split(/\s+/).filter(Boolean)

  let bestEntry: TopicEntry | undefined
  let bestScore = 0

  for (const entry of TOPICS) {
    let score = 0
    for (const phrase of entry.phrases) {
      if (normalized.includes(phrase)) score += 5
    }
    for (const keyword of entry.keywords) {
      if (tokens.includes(keyword)) {
        score += 2
      } else if (keyword.length > 3 && normalized.includes(keyword)) {
        score += 1
      }
    }
    if (entry.route && context.pathname.startsWith(entry.route) && score > 0) {
      score += 0.5
    }
    if (score > bestScore) {
      bestScore = score
      bestEntry = entry
    }
  }

  if (bestEntry && bestScore >= 2) {
    return bestEntry.build(context)
  }

  const currentStop = findStopByPath(context.pathname) ?? TOUR_STOPS[0]
  return {
    text: `I’m SignalGuide, your MarketSignal assistant (currently on ${currentStop.title} for ${context.ticker}). Try asking about any page, model, or workflow:`,
    bullets: [
      '"Give me a guided tour" to step across all 7 workspace views.',
      '"How do I train models?" or "What do Accuracy, F1, and Confusion Matrix mean?"',
      '"How do GARCH(1,1) and LSTM work?" or "What format does CSV upload require?"',
    ],
    actions: [
      { label: 'Start 7-step guided tour', startTour: true },
      { label: 'How to upload CSV', ask: 'What format does CSV upload require?' },
    ],
  }
}
