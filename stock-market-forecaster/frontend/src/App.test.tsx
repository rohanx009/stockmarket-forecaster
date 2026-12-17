import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/AppShell'
import { DashboardPage } from '@/pages/DashboardPage'
import { ForecastPage } from '@/pages/ForecastPage'
import { LandingPage } from '@/pages/LandingPage'
import { ModelComparisonPage } from '@/pages/ModelComparisonPage'

const mockGetMarketSummary = vi.fn()
const mockGetMarketData = vi.fn()
const mockGetTrendForecast = vi.fn()
const mockGetVolatilityForecast = vi.fn()
const mockGetMarketNews = vi.fn()
const mockStartModelComparisonJob = vi.fn()
const mockStartModelTrainingJob = vi.fn()
const mockRunModelJobWithProgress = vi.fn()

vi.mock('@/services/api', async () => {
  const actual = await vi.importActual<typeof import('@/services/api')>('@/services/api')
  return {
    ...actual,
    getApiErrorMessage: (error: unknown) => String(error),
    getHealth: () => Promise.resolve({ status: 'ok' }),
    getTickers: () => Promise.resolve([]),
    getMarketSummary: (...args: unknown[]) => mockGetMarketSummary(...args),
    getMarketData: (...args: unknown[]) => mockGetMarketData(...args),
    getTrendForecast: (...args: unknown[]) => mockGetTrendForecast(...args),
    getVolatilityForecast: (...args: unknown[]) => mockGetVolatilityForecast(...args),
    getMarketNews: (...args: unknown[]) => (
      mockGetMarketNews.getMockImplementation()
        ? mockGetMarketNews(...args)
        : Promise.resolve({ category: 'all', count: 0, sources: [], retrieved_at: '', articles: [] })
    ),
    startModelComparisonJob: (...args: unknown[]) => mockStartModelComparisonJob(...args),
    startModelTrainingJob: (...args: unknown[]) => mockStartModelTrainingJob(...args),
    runModelJobWithProgress: (...args: unknown[]) => mockRunModelJobWithProgress(...args),
  }
})

vi.mock('@/three/MarketScene', () => ({
  MarketScene: ({ paused, regime = 'trending' }: { paused?: boolean; regime?: string }) => (
    <div data-testid="market-scene" data-paused={String(Boolean(paused))} data-regime={regime} />
  ),
}))

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts')
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 640, height: 260 }}>{children}</div>
    ),
  }
})

describe('application navigation and accessibility', () => {
  it('navigates between the landing page and dashboard with skip link and escape drawer support', async () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<h1>Overview page</h1>} />
            <Route path="dashboard" element={<h1>Dashboard page</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('API connected')

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('heading', { name: 'Overview page' })).toBeInTheDocument()

    const menuToggle = screen.getByRole('button', { name: 'Open navigation' })
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(menuToggle)
    expect(screen.getByRole('button', { name: 'Close navigation' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(screen.getByRole('link', { name: /Dashboard/ }))
    expect(screen.getByRole('heading', { name: 'Dashboard page' })).toBeInTheDocument()
  })

  it('toggles 3D animation pause state, switches regime presets, and replays/skips intro on the landing page', async () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<LandingPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('API connected')
    expect(screen.getByRole('heading', { level: 1, name: /Read the signal/i })).toBeInTheDocument()
    const scene = screen.getByTestId('market-scene')
    expect(scene).toHaveAttribute('data-paused', 'false')
    expect(scene).toHaveAttribute('data-regime', 'trending')

    const volatileBtn = screen.getByRole('button', { name: 'Volatile' })
    fireEvent.click(volatileBtn)
    expect(volatileBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('market-scene')).toHaveAttribute('data-regime', 'volatile')

    const toggle = screen.getByRole('button', { name: 'Pause 3D scene animation' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(toggle)

    expect(screen.getByRole('button', { name: 'Resume 3D scene animation' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('market-scene')).toHaveAttribute('data-paused', 'true')

    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    try {
      fireEvent.click(screen.getByRole('button', { name: /Replay intro/i }))
      expect(screen.getByRole('dialog', { name: 'MarketSignal calibration intro' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Skip intro/i }))
      expect(screen.queryByRole('dialog', { name: 'MarketSignal calibration intro' })).not.toBeInTheDocument()
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })

  it('supports timeframe selection, refresh, and heading hierarchy on the dashboard', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      open: 24000 + i,
      high: 24100 + i,
      low: 23900 + i,
      close: 24050 + i,
      volume: 100000 + i,
    }))
    mockGetMarketSummary.mockResolvedValue({
      ticker: '^NSEI',
      name: 'NIFTY 50',
      currency: 'INR',
      latest_close: 24169,
      price_change: 42.5,
      pct_change: 0.18,
      all_time_high: 26277,
      all_time_low: 21281,
      last_trading_date: '2026-12-16',
    })
    mockGetMarketData.mockResolvedValue({ ticker: '^NSEI', data: rows })
    mockGetTrendForecast.mockResolvedValue({
      ticker: '^NSEI',
      latest_close: 24169,
      best_prediction: { label: 'UP', confidence: 0.64, probabilities: { UP: 0.64, SIDEWAYS: 0.22, DOWN: 0.14 } },
      all_models: {},
    })
    mockGetVolatilityForecast.mockResolvedValue({
      ticker: '^NSEI',
      best_vol_1d: 0.142,
      best_vol_5d: 0.158,
      historical_vol_ann: 0.151,
      volatility_regime: 'Normal',
    })

    render(
      <MemoryRouter initialEntries={['/dashboard']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="dashboard" element={<DashboardPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(await screen.findByText('90 sessions')).toBeInTheDocument()

    const btn30D = screen.getByRole('button', { name: '30D' })
    fireEvent.click(btn30D)
    expect(btn30D).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('30 sessions')).toBeInTheDocument()

    const callsBefore = mockGetMarketSummary.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Refresh dashboard data' }))
    await waitFor(() => expect(mockGetMarketSummary.mock.calls.length).toBeGreaterThan(callsBefore))
    expect(mockGetMarketSummary).toHaveBeenLastCalledWith('^NSEI', true)
    expect(mockGetMarketData).toHaveBeenLastCalledWith('^NSEI', expect.any(String), true)
  })

  it('exposes accessible progressbars on forecast probabilities', async () => {
    mockGetTrendForecast.mockResolvedValue({
      ticker: '^NSEI',
      latest_close: 24169,
      best_prediction: { label: 'UP', confidence: 0.64, probabilities: { UP: 0.64, SIDEWAYS: 0.22, DOWN: 0.14 } },
      all_models: { xgboost: { label: 'UP', confidence: 0.64 } },
    })
    mockGetVolatilityForecast.mockResolvedValue({
      ticker: '^NSEI',
      best_vol_1d: 0.142,
      best_vol_5d: 0.158,
      historical_vol_ann: 0.151,
      volatility_regime: 'Normal',
    })
    mockGetMarketSummary.mockResolvedValue({
      ticker: '^NSEI',
      name: 'NIFTY 50',
      currency: 'INR',
      latest_close: 24169,
      price_change: 42.5,
      pct_change: 0.18,
      all_time_high: 26277,
      all_time_low: 21281,
      last_trading_date: '2026-12-16',
    })

    render(
      <MemoryRouter initialEntries={['/forecast']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="forecast" element={<ForecastPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    const upBar = await screen.findByRole('progressbar', { name: 'UP probability' })
    expect(upBar).toHaveAttribute('aria-valuenow', '64')
    expect(screen.getByRole('progressbar', { name: 'SIDEWAYS probability' })).toHaveAttribute('aria-valuenow', '22')
    expect(screen.getByRole('progressbar', { name: 'DOWN probability' })).toHaveAttribute('aria-valuenow', '14')
  })

  it('switches between dark mode and light mode and persists theme preference', async () => {
    const store = new Map<string, string>()
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value) },
        removeItem: (key: string) => { store.delete(key) },
      },
    })

    try {
      render(
        <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<h1>Theme test</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>,
      )

      await screen.findByText('API connected')
      expect(document.documentElement.dataset.theme).toBe('dark')

      const toLight = screen.getByRole('button', { name: 'Switch to light mode' })
      expect(toLight).toHaveAttribute('aria-pressed', 'false')
      fireEvent.click(toLight)

      expect(document.documentElement.dataset.theme).toBe('light')
      expect(store.get('marketsignal_theme')).toBe('light')

      const toDark = screen.getByRole('button', { name: 'Switch to dark mode' })
      expect(toDark).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(toDark)

      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(store.get('marketsignal_theme')).toBe('dark')
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor)
      }
    }
  })

  it('shows trained and pending percentage progress while training models on comparison page', async () => {
    let pushProgress: ((job: unknown) => void) | undefined
    let resolveComparison: ((value: unknown) => void) | undefined

    mockRunModelJobWithProgress.mockImplementation(
      (_startJob: () => Promise<unknown>, onProgress: (job: unknown) => void) => {
        pushProgress = onProgress
        onProgress({
          job_id: 'job-comp-1',
          ticker: '^NSEI',
          mode: 'comparison',
          status: 'running',
          progress: 42,
          pending: 58,
          stage: 'Training XGBoost gradient booster…',
          steps: [
            { id: 'fetch', label: 'Fetch market data', status: 'done', detail: '1500 rows' },
            { id: 'logistic_regression', label: 'Logistic Regression', status: 'done', detail: 'Done' },
            { id: 'xgboost', label: 'XGBoost', status: 'training', detail: 'Fitting trees' },
            { id: 'lstm', label: 'LSTM neural network', status: 'pending', detail: null },
          ],
          result: null,
          error: null,
        })
        return new Promise((resolve) => {
          resolveComparison = resolve
        })
      },
    )

    render(
      <MemoryRouter initialEntries={['/comparison']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="comparison" element={<ModelComparisonPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { level: 1, name: 'Model comparison' })
    fireEvent.click(screen.getByRole('button', { name: /Evaluate \^NSEI/i }))

    const progressBar = await screen.findByRole('progressbar', { name: /Evaluating \^NSEI trend models/i })
    expect(progressBar).toHaveAttribute('aria-valuenow', '42')
    expect(screen.getByText('42% trained')).toBeInTheDocument()
    expect(screen.getByText('58% pending')).toBeInTheDocument()
    expect(screen.getByText(/2 of 4 stages trained/i)).toBeInTheDocument()
    expect(screen.getByText('Training XGBoost gradient booster…')).toBeInTheDocument()

    act(() => {
      pushProgress?.({
        job_id: 'job-comp-1',
        ticker: '^NSEI',
        mode: 'comparison',
        status: 'running',
        progress: 76,
        pending: 24,
        stage: 'Training LSTM neural network (epoch 10/20)…',
        steps: [
          { id: 'fetch', label: 'Fetch market data', status: 'done', detail: '1500 rows' },
          { id: 'logistic_regression', label: 'Logistic Regression', status: 'done', detail: 'Done' },
          { id: 'xgboost', label: 'XGBoost', status: 'done', detail: 'XGBoost trained' },
          { id: 'lstm', label: 'LSTM neural network', status: 'training', detail: 'Epoch 10/20' },
        ],
        result: null,
        error: null,
      })
    })

    expect(await screen.findByText('76% trained')).toBeInTheDocument()
    expect(screen.getByText('24% pending')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: /Evaluating \^NSEI trend models/i })).toHaveAttribute('aria-valuenow', '76')
    expect(screen.getByText('Epoch 10/20')).toBeInTheDocument()

    act(() => {
      resolveComparison?.({
        ticker: '^NSEI',
        comparison: {
          logistic_regression: {
            model_name: 'Logistic Regression',
            accuracy: 0.625,
            f1_macro: 0.59,
            f1_weighted: 0.61,
            precision_macro: 0.6,
            recall_macro: 0.58,
          },
        },
      })
    })

    expect(await screen.findByText('62.50%')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar', { name: /Evaluating \^NSEI trend models/i })).not.toBeInTheDocument()
  })

  it('answers website questions and navigates pages via the SignalGuide tour bot', async () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<h1>Overview view</h1>} />
            <Route path="dashboard" element={<h1>Dashboard view</h1>} />
            <Route path="dataset" element={<h1>Dataset view</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('API connected')

    fireEvent.click(screen.getByRole('button', { name: 'Open website guide bot' }))
    const dialog = screen.getByRole('dialog', { name: 'SignalGuide assistant and tour guide' })
    expect(dialog).toBeInTheDocument()

    const questionInput = screen.getByRole('textbox', { name: 'Ask SignalGuide a question' })
    fireEvent.change(questionInput, { target: { value: 'How do I upload a CSV?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }))

    expect(await screen.findByText(/Upload \.csv files up to 50 MB|50 MB containing date, open, high, low, close, and volume/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open Dataset explorer' }))
    expect(await screen.findByRole('heading', { name: 'Dataset view' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Guided Tour' }))
    expect(screen.getByText('Step 6 of 7')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveClass('tour-active')

    fireEvent.click(screen.getByRole('button', { name: /Step 1: Overview & 3D Surface/i }))
    expect(await screen.findByRole('heading', { name: 'Overview view' })).toBeInTheDocument()
    expect(screen.getByText('Step 1 of 7')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Next stop/i }))
    expect(await screen.findByRole('heading', { name: 'Dashboard view' })).toBeInTheDocument()
    expect(screen.getByText('Step 2 of 7')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'SignalGuide assistant and tour guide' })).not.toBeInTheDocument()
  })

  it('renders and filters live market news articles on the overview page', async () => {
    mockGetMarketNews.mockImplementation((category: string) =>
      Promise.resolve({
        category,
        count: 1,
        sources: [category === 'india' ? 'Economic Times' : 'CNBC Investing'],
        retrieved_at: '2026-12-16T19:00:00Z',
        articles: [
          {
            id: `${category}-1`,
            title: category === 'india' ? 'NIFTY bank shares advance cleanly' : 'Long-term equity inflows rise sharply',
            summary: 'Institutional positioning adjusted ahead of macro policy commentary.',
            url: 'https://example.com/story-1',
            source: category === 'india' ? 'Economic Times' : 'CNBC Investing',
            category: category === 'india' ? 'india' : 'investing',
            category_label: category === 'india' ? 'India Markets' : 'Investing',
            published_at: new Date().toISOString(),
          },
        ],
      }),
    )

    try {
      render(
        <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<LandingPage />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      )

      expect(await screen.findByText('Long-term equity inflows rise sharply')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Long-term equity inflows rise sharply' })).toHaveAttribute('href', 'https://example.com/story-1')

      fireEvent.click(screen.getByRole('button', { name: 'India' }))
      expect(await screen.findByText('NIFTY bank shares advance cleanly')).toBeInTheDocument()
      expect(screen.getByText(/Live sources: Economic Times/i)).toBeInTheDocument()
    } finally {
      mockGetMarketNews.mockReset()
    }
  })
})
