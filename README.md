# MarketSignal — Stock Market Trend & Volatility Forecaster

**MarketSignal** is a quantitative market research platform built with **FastAPI**, **scikit-learn / XGBoost / TensorFlow LSTM / ARCH (GARCH(1,1))**, and a **React + TypeScript + Vite + Three.js** frontend.

See [`stock-market-forecaster/README.md`](./stock-market-forecaster/README.md) for local setup, tests, and architecture details.

## Deploying Backend + Frontend (Vercel)

Because `vercel.json` builds and serves only the static React frontend (`stock-market-forecaster/frontend/dist`) and Vercel serverless functions do not bundle heavy ML dependencies (`tensorflow-cpu`, `xgboost`, `scikit-learn`, `arch`), deploy in **two parts**:

1. **Deploy the FastAPI backend first** (`stock-market-forecaster/backend`) using [`render.yaml`](./render.yaml) on Render, Railway, or any Docker host via [`stock-market-forecaster/backend/Dockerfile`](./stock-market-forecaster/backend/Dockerfile) (recommended >=1 GB RAM if running TensorFlow LSTM training). Verify `/api/health` returns `200 OK`.
2. **Deploy the frontend on Vercel**:
   - Keep Vercel **Root Directory** blank (`.`) so [`vercel.json`](./vercel.json) runs.
   - Add Environment Variable **`VITE_API_URL`** set to your deployed backend origin (for example `https://your-backend.onrender.com`, without `/api` needed).
   - **Trigger a fresh Redeploy** after adding `VITE_API_URL` (Vite bakes `VITE_*` variables at build time).
