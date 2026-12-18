<div align="center">

# MarketSignal

### Quantitative Stock Market Trend, Volatility & Risk Forecasting Platform

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.111-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![TensorFlow](https://img.shields.io/badge/TensorFlow-2.16-FF6F00?style=for-the-badge&logo=tensorflow&logoColor=white)](https://www.tensorflow.org/)
[![XGBoost](https://img.shields.io/badge/XGBoost-2.0-189FDD?style=for-the-badge)](https://xgboost.readthedocs.io/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)

An end-to-end quantitative market research workbench built with **FastAPI**, **scikit-learn**, **XGBoost**, **TensorFlow (LSTM)**, **ARCH (`GARCH(1,1)`)**, and a **React + TypeScript + Three.js** dashboard for analyzing historical OHLCV data, forecasting next-session direction, estimating volatility regimes, and benchmarking models without look-ahead leakage.

[Features](#features) · [Architecture](#architecture) · [Models & Evaluation](#models--evaluation) · [Pages](#application-pages) · [Quick Start](#quick-start) · [API Reference](#api-reference) · [Deployment](#deployment)

</div>

---

> [!NOTE]
> **Educational & Research Disclaimer:** All forecasts, risk classifications, and `INVEST` / `WAIT` / `AVOID` decision signals are quantitative research outputs derived from historical OHLCV series. They are not financial advice or guarantees of future market performance.

---

## Features

- **Multi-Model Trend Classification** — Predicts next-session market direction (`UP > +0.3%`, `DOWN < -0.3%`, `SIDEWAYS`) using **Logistic Regression**, **Random Forest**, **XGBoost**, and a **20-step LSTM** alongside a **Naive Majority** baseline.
- **Volatility & 20-Day Risk Engine** — Forecasts 1-day and 5-day annualized volatility with **`GARCH(1,1)`** and an **LSTM volatility** model (benchmarked against Naive Persistence and 20-day Moving Average), plus a scale-free **20-day Random Forest Risk Classifier** (`HIGH` vs `LOW` relative to trailing 1-year volatility).
- **Ensemble `INVEST / WAIT / AVOID` Decision** — Soft-votes trend classifier probabilities (requiring majority consensus and at least a `5%` `UP` vs `DOWN` probability edge) and gates `INVEST` calls against the 20-day risk model (falling back to the `GARCH(1,1)` regime).
- **Real Market Data & Persistent CSV Uploads** — Streams historical data via **Yahoo Finance (`yfinance`)** for NIFTY 50, Indian equities, S&P 500, and US equities (or any valid Yahoo ticker), or lets you upload custom OHLCV CSVs (up to `50 MB`) with automated quality diagnostics.
- **Live Async Training & Progress Tracking** — Trains models asynchronously via background job endpoints with step-by-step progress polling, epoch updates, and resilient network retry handling.
- **Interactive Charts, 3D Hero & Live Market Wire** — Combines **TradingView Lightweight Charts** candlesticks, **Recharts** analytics, a **Three.js / React Three Fiber** volatility surface on the landing page, a live financial RSS **Market Wire** feed, and an interactive **SignalGuide** assistant with a 7-step guided tour.
- **Strict Chronological Evaluation** — Zero shuffling and zero look-ahead leakage: `70% / 15% / 15%` chronological train/validation/test splits, train-only `StandardScaler` fitting, and a 20-day purge gap on the 20-day risk model.

---

## Architecture

```mermaid
flowchart LR
    A["Yahoo Finance (yfinance)"] --> C["FastAPI Backend (/api/*)"]
    B["Uploaded OHLCV CSVs"] --> C
    D["Financial RSS Feeds"] --> C
    C --> E["Feature Engineering (18+ Technical Indicators)"]
    E --> F["Trend & Risk Engine (LR · RF · XGBoost · LSTM · 20d Risk)"]
    E --> G["Volatility Engine (GARCH(1,1) · LSTM · Baselines)"]
    F --> H["Artifacts & SQLite (trained_models/ · forecaster.db)"]
    G --> H
    C <--> I["React + TypeScript + Vite SPA (Charts · Three.js · SignalGuide)"]
```

---

## Models & Evaluation

| Task | Models & Baselines | Inputs & Target | Evaluation & Split |
|---|---|---|---|
| **Next-Day Trend** | Logistic Regression, Random Forest, XGBoost, 20-step LSTM, Naive Majority | 18 indicators (`SMA`, `EMA`, `RSI`, `MACD`, Bollinger Bands, rolling volatility, returns, volume change) → `UP` / `SIDEWAYS` / `DOWN` | Chronological `70% / 15% / 15%` split; Accuracy, Precision, Recall, Macro F1, Confusion Matrix |
| **Volatility** | `GARCH(1,1)`, LSTM Volatility, Naive Persistence (5d), Moving Average (20d) | Log returns (+ annualized rolling volatility for LSTM) → 1d & 5d annualized σ | Holdout test (`15%`) scored against realized `\|r_t\|` via **RMSE**, **MAE**, and **QLIKE** |
| **20-Day Risk** | Random Forest (300 trees, depth 6), Majority Baseline | Scale-free trailing volatility & intraday range ratios (`5d`, `10d`, `20d`, `60d`), volume change → `HIGH` / `LOW` next-20d vol vs 1y trailing vol | `85%` train + **20-day purge gap** + held-out test; Accuracy & F1 |

> For full mathematical, feature, and validation details, see [`stock-market-forecaster/MODEL_GUIDE.md`](./stock-market-forecaster/MODEL_GUIDE.md).

---

## Application Pages

| Route | View | Highlights |
|---|---|---|
| `/` | **Overview** | Interactive Three.js volatility surface (`Calm` / `Trending` / `Volatile`), Live Market Wire news feed, and workspace entry points |
| `/dashboard` | **Dashboard** | Selected ticker snapshot, candlestick price history, next-session trend prediction, and volatility outlook |
| `/analysis` | **Market Analysis** | `SMA` / `EMA` overlays, Bollinger Bands, volume, `RSI(14)`, `MACD`, and rolling annualized volatility charts |
| `/forecast` | **Forecasts** | Ensemble `INVEST / WAIT / AVOID` decision card, per-model class probabilities, `GARCH(1,1)` outlook, and 20-day risk score |
| `/comparison` | **Model Comparison** | Async training job progress, side-by-side trend classifier metrics, confusion matrices, and volatility holdout scores (`RMSE`, `MAE`, `QLIKE`) |
| `/dataset` | **Dataset Explorer** | Missing-value & label-balance diagnostics, persistent OHLCV CSV upload, Yahoo Finance reset, and indicator export |
| `/methodology` | **Methodology** | Feature definitions, chronological split policy, leakage prevention, and model limitations |

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend API** | Python 3.12, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy + `aiosqlite`, HTTPX, Cachetools |
| **ML & Econometrics** | `scikit-learn`, `xgboost`, `tensorflow-cpu` + `keras`, `arch`, `statsmodels`, `pandas`, `numpy`, `yfinance` |
| **Frontend & 3D** | React 18, TypeScript, Vite, React Router, Tailwind CSS, Recharts, Lightweight Charts, Three.js (`@react-three/fiber`, `@react-three/drei`), GSAP, Lenis, Lucide Icons |
| **Testing & Infra** | `pytest` + `pytest-asyncio`, Vitest + Testing Library, Docker, Render, Vercel |

---

## Project Structure

```text
.
├── README.md
├── render.yaml                             # Render backend service configuration
├── vercel.json                             # Vercel static SPA build & routing config
└── stock-market-forecaster/
    ├── MODEL_GUIDE.md                      # Detailed data, feature & model documentation
    ├── README.md                           # Windows launcher & local setup reference
    ├── run_project.bat                     # One-click Windows setup & dev server launcher
    ├── .env.example                        # Environment variable template
    ├── backend/
    │   ├── Dockerfile                      # Python 3.12 slim container image
    │   ├── requirements.txt
    │   ├── app/
    │   │   ├── main.py                     # FastAPI entry point & router registration
    │   │   ├── api/                        # health, market, dataset, model, forecast, news
    │   │   ├── core/                       # Pydantic settings
    │   │   ├── data/                       # yfinance fetcher & persistent CSV store
    │   │   ├── database/                   # Async SQLite setup
    │   │   ├── evaluation/                 # Classification & volatility metrics (RMSE, MAE, QLIKE)
    │   │   ├── features/                   # 18+ technical indicators & target builders
    │   │   ├── forecasting/                # Training orchestrator & ensemble decision logic
    │   │   ├── models/                     # Trend classifiers, GARCH/LSTM vol, 20d risk model
    │   │   └── preprocessing/              # Chronological 70/15/15 splits & train-only scaling
    │   └── tests/                          # Backend pytest suite
    └── frontend/
        ├── package.json
        ├── vite.config.ts                  # Vite dev server (:5173) & /api proxy (:8000)
        └── src/
            ├── pages/                      # 7 application views
            ├── components/                 # AppShell, UI primitives, SignalGuide assistant
            ├── charts/                     # Candlestick & indicator charts
            ├── three/                      # Three.js MarketScene surface
            └── services/                   # Typed API client & polling helpers
```

---

## Quick Start

### Prerequisites
- **Python 3.12** (required by the pinned ML/TensorFlow stack)
- **Node.js 18+** (with `npm`)
- Internet access for package installation and Yahoo Finance data retrieval

### Option 1: One-Click Launcher (Windows)
Open `stock-market-forecaster/` and double-click **`run_project.bat`** (or run it from terminal). It creates `.venv`, installs backend and frontend packages, and starts both servers:
- **Frontend:** http://localhost:5173
- **Swagger API Docs:** http://localhost:8000/docs

### Option 2: Manual Setup

<details>
<summary><strong>1. Start the FastAPI Backend (port 8000)</strong></summary>

```powershell
cd stock-market-forecaster/backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

</details>

<details>
<summary><strong>2. Start the React + Vite Frontend (port 5173)</strong></summary>

```powershell
cd stock-market-forecaster/frontend
npm install
npm run dev
```

Vite serves the UI on `http://localhost:5173` and automatically proxies `/api` requests to `http://localhost:8000`.

</details>

### Running Tests & Production Build

```powershell
# Backend tests
cd stock-market-forecaster/backend
.\.venv\Scripts\python.exe -m pytest tests -v

# Frontend tests & production bundle
cd stock-market-forecaster/frontend
npm test
npm run build
```

---

## API Reference

Interactive schemas are available at **`/docs`** (Swagger UI) when the backend is running.

<details>
<summary><strong>View all API endpoints</strong></summary>

| Group | Method & Path | Purpose |
|---|---|---|
| **Health** | `GET /api/health` | Service status check |
| **Market** | `GET /api/market/tickers` | Default India (`^NSEI`, `.NS`) & US (`^GSPC`, `AAPL`, `MSFT`, `NVDA`, `AMZN`) symbols |
| | `GET /api/market/data/{ticker}` | Historical OHLCV series (`yfinance` or uploaded CSV) |
| | `GET /api/market/summary/{ticker}` | Latest close, change %, 30d avg volume, and highs/lows |
| | `GET /api/market/indicators/{ticker}` | Computed technical indicators & rolling volatilities |
| **Dataset** | `POST /api/dataset/upload?ticker=...` | Upload and validate custom OHLCV CSV (max `50 MB`, min 50 rows) |
| | `GET /api/dataset/quality/{ticker}` | Missing-value diagnostics & trend class distribution |
| | `DELETE /api/dataset/upload/{ticker}` | Remove uploaded CSV and revert ticker to Yahoo Finance |
| **Models** | `POST /api/model/train` | Train trend and/or volatility models (`task=trend\|volatility\|all`) |
| | `POST /api/model/train/start` | Launch async training job with step-by-step progress tracking |
| | `GET /api/model/comparison/{ticker}` | Train & benchmark trend classifiers, `GARCH(1,1)`, baselines & 20d risk |
| | `POST /api/model/comparison/{ticker}/start` | Launch async model comparison job |
| | `GET /api/model/evaluation/{ticker}` | Return evaluation metrics for a ticker |
| | `GET /api/model/jobs/{job_id}` | Poll live job progress, step list, and final payload |
| **Forecast** | `POST /api/forecast/trend?ticker=...` | Next-session trend forecast & class probabilities across all models |
| | `POST /api/forecast/volatility?ticker=...` | `GARCH(1,1)`, LSTM volatility, baselines, regime & 20-day risk prediction |
| | `POST /api/forecast/all?ticker=...` | Combined trend, volatility, and ensemble `INVEST/WAIT/AVOID` decision |
| | `POST /api/forecast/decision?ticker=...` | Ensemble `INVEST / WAIT / AVOID` decision with reasoning |
| **News** | `GET /api/news/feed` | Cached financial RSS feed (`all`, `global`, `india`, `investing`) |

</details>

---

## Deployment

Because [`vercel.json`](./vercel.json) builds and serves only the static React SPA (`stock-market-forecaster/frontend/dist`) and Vercel serverless functions do not bundle heavy ML dependencies (`tensorflow-cpu`, `xgboost`, `scikit-learn`, `arch`), deploy in **two parts**:

1. **Deploy the FastAPI backend first** (`stock-market-forecaster/backend`) using [`render.yaml`](./render.yaml) on Render, Railway, or any Docker host via [`stock-market-forecaster/backend/Dockerfile`](./stock-market-forecaster/backend/Dockerfile) *(recommended `>= 1 GB` RAM if running TensorFlow LSTM training)*. Verify `GET /api/health` returns `200 OK`.
2. **Deploy the frontend on Vercel**:
   - Keep Vercel **Root Directory** blank (`.`) so [`vercel.json`](./vercel.json) runs.
   - Set environment variable **`VITE_API_URL`** to your deployed backend origin (e.g., `https://your-backend.onrender.com`, without `/api`).
   - **Trigger a fresh Redeploy** after setting `VITE_API_URL` (Vite bakes `VITE_*` variables at build time).

---

## Further Reading

- [`stock-market-forecaster/MODEL_GUIDE.md`](./stock-market-forecaster/MODEL_GUIDE.md) — Feature engineering, chronological splits, model hyperparameters, and interpretation notes
- [`stock-market-forecaster/README.md`](./stock-market-forecaster/README.md) — Local Windows setup and troubleshooting
