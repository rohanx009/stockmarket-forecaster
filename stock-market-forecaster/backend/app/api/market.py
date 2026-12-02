"""
Market data endpoints.
"""
from __future__ import annotations

import datetime
import logging
from typing import Optional

import numpy as np
from fastapi import APIRouter, HTTPException, Query

from app.data.fetcher import fetch_ohlcv, get_ticker_info
from app.data.upload_store import has_uploaded_ohlcv
from app.features.engineering import build_features

logger = logging.getLogger(__name__)
router = APIRouter()

DEFAULT_TICKERS = [
    {"ticker": "^NSEI",       "name": "NIFTY 50",        "market": "India"},
    {"ticker": "RELIANCE.NS", "name": "Reliance Industries","market": "India"},
    {"ticker": "TCS.NS",      "name": "TCS",             "market": "India"},
    {"ticker": "INFY.NS",     "name": "Infosys",         "market": "India"},
    {"ticker": "HDFCBANK.NS", "name": "HDFC Bank",       "market": "India"},
    {"ticker": "ICICIBANK.NS","name": "ICICI Bank",      "market": "India"},
    {"ticker": "^GSPC",       "name": "S&P 500",         "market": "US"},
    {"ticker": "AAPL",        "name": "Apple",           "market": "US"},
    {"ticker": "MSFT",        "name": "Microsoft",       "market": "US"},
    {"ticker": "NVDA",        "name": "NVIDIA",          "market": "US"},
    {"ticker": "AMZN",        "name": "Amazon",          "market": "US"},
]


@router.get("/tickers")
async def list_tickers():
    return {"tickers": DEFAULT_TICKERS}


@router.get("/data/{ticker}")
async def get_market_data(
    ticker: str,
    start: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    end: Optional[str] = Query(None, description="End date YYYY-MM-DD"),
    force_refresh: bool = Query(False),
):
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01", end=end, force_refresh=force_refresh)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Data provider error: {e}")

    records = []
    for idx, row in df.iterrows():
        records.append({
            "date":     idx.strftime("%Y-%m-%d"),
            "open":     round(float(row["Open"]), 4),
            "high":     round(float(row["High"]), 4),
            "low":      round(float(row["Low"]), 4),
            "close":    round(float(row["Close"]), 4),
            "adj_close": round(float(row.get("Adj Close", row["Close"])), 4),
            "volume":   int(row["Volume"]),
        })

    return {
        "ticker": ticker.upper(),
        "source": "Uploaded CSV" if has_uploaded_ohlcv(ticker) else "Yahoo Finance (yfinance)",
        "retrieved_at": datetime.datetime.utcnow().isoformat() + "Z",
        "start_date": df.index[0].strftime("%Y-%m-%d"),
        "end_date":   df.index[-1].strftime("%Y-%m-%d"),
        "rows": len(records),
        "data": records,
    }


@router.get("/summary/{ticker}")
async def get_summary(ticker: str):
    try:
        df = fetch_ohlcv(ticker.upper())
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Data provider error: {e}")

    latest = df.iloc[-1]
    prev   = df.iloc[-2]
    price_change = float(latest["Close"] - prev["Close"])
    pct_change   = float(price_change / prev["Close"] * 100)
    uploaded = has_uploaded_ohlcv(ticker)
    info = {"name": ticker.upper(), "currency": "USD"} if uploaded else get_ticker_info(ticker.upper())

    return {
        "ticker": ticker.upper(),
        "name": info.get("name", ticker),
        "currency": info.get("currency", "USD"),
        "latest_close": round(float(latest["Close"]), 4),
        "previous_close": round(float(prev["Close"]), 4),
        "price_change": round(price_change, 4),
        "pct_change": round(pct_change, 4),
        "volume": int(latest["Volume"]),
        "last_trading_date": df.index[-1].strftime("%Y-%m-%d"),
        "all_time_high": round(float(df["High"].max()), 4),
        "all_time_low":  round(float(df["Low"].min()), 4),
        "avg_volume_30d": int(df["Volume"].tail(30).mean()),
        "data_start": df.index[0].strftime("%Y-%m-%d"),
        "total_sessions": len(df),
        "source": "Uploaded CSV" if uploaded else "Yahoo Finance",
        "retrieved_at": datetime.datetime.utcnow().isoformat() + "Z",
    }


@router.get("/indicators/{ticker}")
async def get_indicators(
    ticker: str,
    start: Optional[str] = Query(None),
    end: Optional[str] = Query(None),
    limit: int = Query(252, ge=50, le=2000),
):
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01", end=end)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    df_feat = build_features(df)
    df_feat = df_feat.tail(limit)

    records = []
    for idx, row in df_feat.iterrows():
        def _f(val):
            if val is None or (isinstance(val, float) and np.isnan(val)):
                return None
            return round(float(val), 6)

        records.append({
            "date":        idx.strftime("%Y-%m-%d"),
            "close":       _f(row["Close"]),
            "volume":      int(row["Volume"]) if not np.isnan(row["Volume"]) else None,
            "daily_return": _f(row.get("daily_return")),
            "log_return":  _f(row.get("log_return")),
            "sma_5":       _f(row.get("sma_5")),
            "sma_10":      _f(row.get("sma_10")),
            "sma_20":      _f(row.get("sma_20")),
            "sma_50":      _f(row.get("sma_50")),
            "ema_12":      _f(row.get("ema_12")),
            "ema_26":      _f(row.get("ema_26")),
            "rsi_14":      _f(row.get("rsi_14")),
            "macd":        _f(row.get("macd")),
            "macd_signal": _f(row.get("macd_signal")),
            "macd_hist":   _f(row.get("macd_hist")),
            "bb_upper":    _f(row.get("bb_upper")),
            "bb_lower":    _f(row.get("bb_lower")),
            "bb_width":    _f(row.get("bb_width")),
            "vol_5":       _f(row.get("vol_5")),
            "vol_20":      _f(row.get("vol_20")),
            "vol_5_ann":   _f(row.get("vol_5_ann")),
            "vol_20_ann":  _f(row.get("vol_20_ann")),
            "volume_change": _f(row.get("volume_change")),
            "trend_label": int(row["trend_label"]) if not np.isnan(row.get("trend_label", float("nan"))) else None,
        })

    return {
        "ticker": ticker.upper(),
        "rows": len(records),
        "source": "Uploaded CSV (computed locally)" if has_uploaded_ohlcv(ticker) else "Yahoo Finance (computed locally)",
        "retrieved_at": datetime.datetime.utcnow().isoformat() + "Z",
        "data": records,
    }
