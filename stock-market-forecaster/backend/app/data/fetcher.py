"""Yahoo Finance data fetcher with caching and strict validation."""
from __future__ import annotations

import datetime
import logging
import time
from typing import Optional

import numpy as np
import pandas as pd
import yfinance as yf
from cachetools import TTLCache

from app.core.config import settings
from app.data.upload_store import load_uploaded_ohlcv

logger = logging.getLogger(__name__)

# In-memory TTL cache: max 128 tickers, capped at 60s for live intraday updates
_cache: TTLCache = TTLCache(maxsize=128, ttl=min(settings.CACHE_TTL_SECONDS, 60))

REQUIRED_COLUMNS = {"Open", "High", "Low", "Close", "Volume"}
DEFAULT_START = settings.DATA_START_DATE


def _cache_key(ticker: str, start: str, end: str) -> str:
    return f"{ticker}|{start}|{end}"


def _inclusive_yf_end(end: Optional[str]) -> Optional[str]:
    """Advance an explicit YYYY-MM-DD end date by 1 day because yfinance treats `end` as exclusive."""
    if not end:
        return None
    try:
        parsed = datetime.date.fromisoformat(end.strip()[:10])
        return (parsed + datetime.timedelta(days=1)).isoformat()
    except ValueError:
        return end


def fetch_ohlcv(
    ticker: str,
    start: str = DEFAULT_START,
    end: Optional[str] = None,
    force_refresh: bool = False,
) -> pd.DataFrame:
    """
    Download genuine OHLCV data from Yahoo Finance.

    Returns a cleaned DataFrame with columns:
        Date (index), Open, High, Low, Close, Adj Close, Volume

    Raises ValueError if the ticker is invalid or data unavailable.
    Never returns synthetic or simulated data.
    """
    end_key = end or "latest"
    key = _cache_key(ticker, start, end_key)

    uploaded = load_uploaded_ohlcv(ticker)
    if uploaded is not None:
        uploaded_full = uploaded
        if start:
            uploaded = uploaded[uploaded.index >= pd.Timestamp(start)]
        if end:
            uploaded = uploaded[uploaded.index <= pd.Timestamp(end)]
        if uploaded.empty:
            logger.info("Requested range does not overlap uploaded data for %s; using the full upload.", ticker)
            uploaded = uploaded_full
        return uploaded.copy()

    if not force_refresh and key in _cache:
        logger.info("Cache hit for %s (%s → %s)", ticker, start, end_key)
        return _cache[key].copy()

    logger.info("Fetching %s from Yahoo Finance (%s → %s) …", ticker, start, end_key)
    try:
        download_kwargs = {
            "start": start,
            "auto_adjust": False,
            "progress": False,
            "threads": False,
            "timeout": 10,
        }
        yf_end = _inclusive_yf_end(end)
        if yf_end is not None:
            download_kwargs["end"] = yf_end
        raw = yf.download(ticker, **download_kwargs)
    except Exception as exc:
        raise ValueError(f"Yahoo Finance request failed for '{ticker}': {exc}") from exc

    if raw is None or raw.empty:
        raise ValueError(
            f"No data returned for ticker '{ticker}'. "
            "Verify the symbol is valid and has data in the requested date range."
        )

    # Flatten multi-level columns produced by yfinance ≥ 0.2.x
    if isinstance(raw.columns, pd.MultiIndex):
        raw.columns = [col[0] for col in raw.columns]

    missing_cols = REQUIRED_COLUMNS - set(raw.columns)
    if missing_cols:
        raise ValueError(
            f"Yahoo Finance response for '{ticker}' is missing columns: {missing_cols}"
        )

    df = raw[list(REQUIRED_COLUMNS | ({"Adj Close"} & set(raw.columns)))].copy()
    df.index = pd.to_datetime(df.index)
    df.index.name = "Date"
    df.sort_index(inplace=True)
    df = df[~df.index.duplicated(keep="last")]

    # Drop rows where Close is NaN or ≤ 0
    df = df[df["Close"].notna() & (df["Close"] > 0)]

    if len(df) < 50:
        raise ValueError(
            f"Insufficient data for '{ticker}': only {len(df)} trading sessions found "
            f"(minimum 50 required for analysis)."
        )

    logger.info(
        "Fetched %d sessions for %s (%s → %s)",
        len(df),
        ticker,
        df.index[0].date(),
        df.index[-1].date(),
    )
    _cache[key] = df.copy()
    return df


def clear_ticker_cache(ticker: str) -> None:
    """Remove cached provider responses for a ticker."""
    prefix = f"{ticker.upper()}|"
    for key in list(_cache.keys()):
        if key.startswith(prefix):
            del _cache[key]


def get_ticker_info(ticker: str) -> dict:
    """Return basic metadata for a ticker symbol."""
    try:
        t = yf.Ticker(ticker)
        info = t.info or {}
        return {
            "ticker": ticker,
            "name": info.get("longName") or info.get("shortName") or ticker,
            "currency": info.get("currency", "USD"),
            "exchange": info.get("exchange", ""),
            "sector": info.get("sector", ""),
            "industry": info.get("industry", ""),
            "country": info.get("country", ""),
        }
    except Exception as exc:
        logger.warning("Could not fetch info for %s: %s", ticker, exc)
        return {"ticker": ticker, "name": ticker}


def validate_csv(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """
    Validate a user-uploaded CSV DataFrame.
    Returns (cleaned_df, list_of_warnings).
    Raises ValueError for critical problems.
    """
    warnings: list[str] = []

    # Normalise column names
    df.columns = [c.strip().title().replace(" ", "") for c in df.columns]
    rename = {
        "Adjclose": "Adj Close",
        "Adj_Close": "Adj Close",
        "Adjusted Close": "Adj Close",
    }
    df.rename(columns=rename, inplace=True)

    required = ["Date", "Open", "High", "Low", "Close", "Volume"]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"CSV is missing required columns: {missing}")

    # Parse date
    try:
        df["Date"] = pd.to_datetime(df["Date"])
    except Exception:
        raise ValueError("Cannot parse 'Date' column — ensure dates are in YYYY-MM-DD format.")

    df.set_index("Date", inplace=True)
    df.sort_index(inplace=True)

    # Check for duplicates
    n_dup = df.index.duplicated().sum()
    if n_dup:
        warnings.append(f"Removed {n_dup} duplicate date(s).")
        df = df[~df.index.duplicated(keep="last")]

    # Coerce numerics
    for col in ["Open", "High", "Low", "Close", "Volume"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    n_missing = df[["Open", "High", "Low", "Close", "Volume"]].isna().sum().sum()
    if n_missing:
        warnings.append(f"{n_missing} NaN values found in OHLCV columns — rows with all-NaN Close dropped.")
        df = df[df["Close"].notna() & (df["Close"] > 0)]

    # Validate OHLC bounds
    invalid_ohlc = ((df["Low"] > df["Open"]) | (df["Low"] > df["Close"]) |
                    (df["High"] < df["Open"]) | (df["High"] < df["Close"])).sum()
    if invalid_ohlc:
        warnings.append(f"{invalid_ohlc} rows have invalid OHLC bounds (Low > Open/Close or High < Open/Close).")

    if len(df) < 50:
        raise ValueError(f"Dataset has only {len(df)} rows after cleaning — minimum 50 required.")

    return df, warnings
