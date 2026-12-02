# Stock Market Trend & Volatility Forecaster

A research dashboard for exploring genuine historical OHLCV market data, technical indicators, next-session trend forecasts, and volatility estimates. The application is split into a FastAPI backend and a React + TypeScript frontend.

> Forecasts and model metrics are educational research outputs, not investment advice or guarantees of future returns. Data availability depends on Yahoo Finance and the selected ticker.

## What is included

- Market dashboard, technical analysis, forecast analysis, model comparison, dataset diagnostics, and methodology pages.
- FastAPI endpoints backed by Yahoo Finance data and the project's trend/volatility models.
- Persistent CSV uploads for a selected ticker. Uploaded OHLCV data powers its diagnostics, indicators, market analysis, and forecasts; tickers without an upload continue using Yahoo Finance.
- A decorative Three.js hero illustration; it is not presented as live market data.

See [MODEL_GUIDE.md](./MODEL_GUIDE.md) for a detailed explanation of data handling, features, training, model outputs, evaluation, and limitations.

## Requirements

- Windows 10 or 11
- Python 3.12 (the pinned TensorFlow release requires a compatible runtime)
- Node.js 18 or newer (includes npm)
- Internet access for package installation and Yahoo Finance data requests

## Quick start on Windows

1. Install Python and Node.js if they are not already installed.
2. Open the `stock-market-forecaster` folder in VS Code.
3. Double-click `run_project.bat`, or run it from a VS Code terminal.
4. On first run, the launcher creates a Python virtual environment, installs backend and frontend dependencies, then opens both servers in separate terminal windows.
5. Open **http://localhost:5173**. The API is available at **http://localhost:8000/docs**.

The initial dependency installation can take several minutes, especially when installing the machine-learning packages. Keep both server windows open while using the app.

## Manual setup

### Backend

From the project directory:

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

If PowerShell blocks virtual-environment activation, either use `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` for that terminal or call `.venv\Scripts\python.exe` directly.

### Frontend

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Vite serves the frontend on port 5173 and proxies `/api` requests to the backend on port 8000.

## Tests and production build

Backend tests:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v
```

Frontend tests and production build:

```powershell
cd frontend
npm test
npm run build
```

## Pages and API

The frontend uses the backend endpoints under `/api/market`, `/api/forecast`, `/api/model`, and `/api/dataset`. Swagger UI at `/docs` lists the exact request and response schemas.

| Page | Purpose |
|---|---|
| Overview | Project capabilities, entry points, and limitations |
| Dashboard | Selected symbol snapshot, recent price history, trend and volatility forecast |
| Market analysis | Price/average overlays, volume, RSI, MACD, and rolling volatility |
| Forecast analysis | Class probabilities, model outputs, and annualized volatility estimates |
| Model comparison | On-demand classifier evaluation and confusion matrices |
| Dataset explorer | Data-quality report, persistent OHLCV CSV upload, Yahoo Finance source switching, and processed-indicator download |
| Methodology | Model and feature summaries, validation approach, and limitations |

Some endpoints require trained models or external data access. If an endpoint is unavailable, the frontend shows the returned error rather than substituting fabricated market values. The model-comparison API currently provides classification metrics; it does not expose volatility holdout RMSE, MAE, or QLIKE scores.

## Troubleshooting

- **Frontend cannot connect:** confirm the FastAPI server is running at `http://localhost:8000` and the frontend at `http://localhost:5173`.
- **Ticker data unavailable:** check the symbol and internet access; Yahoo Finance may temporarily rate-limit requests.
- **Forecast endpoint reports missing models:** train models using the API's `POST /api/model/train?ticker=...` endpoint. Training is CPU-intensive and may take time.
- **Python installation fails:** install Python 3.12, confirm `py -3.12 --version` works, and retry in a fresh terminal. The project's pinned ML dependencies do not yet support every newer Python release.
- **Port already in use:** stop the process using port 8000 or 5173, or change the corresponding server command and Vite configuration.
- **3D scene is unavailable:** the landing-page illustration falls back to a browser message when WebGL cannot initialize; the rest of the app remains usable.
