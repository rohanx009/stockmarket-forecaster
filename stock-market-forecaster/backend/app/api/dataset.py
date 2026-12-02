"""
Dataset management and CSV upload endpoints.
"""
from __future__ import annotations

import datetime
import io
import logging
import re
from typing import Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, File, HTTPException, Query, UploadFile

from app.data.fetcher import clear_ticker_cache, fetch_ohlcv, validate_csv
from app.data.upload_store import delete_uploaded_ohlcv, has_uploaded_ohlcv, save_uploaded_ohlcv
from app.features.engineering import build_features

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/upload")
async def upload_csv(file: UploadFile = File(...), ticker: str = Query(...)):
    """
    Upload a CSV file containing OHLCV data.
    Required columns: Date, Open, High, Low, Close, Volume
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")

    ticker = ticker.strip().upper()
    if not re.fullmatch(r"[A-Z0-9.^=-]{1,32}", ticker):
        raise HTTPException(status_code=422, detail="Ticker contains unsupported characters.")

    contents = await file.read()
    if len(contents) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    try:
        raw = pd.read_csv(io.BytesIO(contents))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Cannot parse CSV: {e}")

    try:
        df, warnings = validate_csv(raw)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    save_uploaded_ohlcv(ticker, df)
    clear_ticker_cache(ticker)

    return {
        "status": "valid",
        "ticker": ticker,
        "rows": len(df),
        "start_date": df.index[0].strftime("%Y-%m-%d"),
        "end_date":   df.index[-1].strftime("%Y-%m-%d"),
        "columns": list(df.columns),
        "warnings": warnings,
        "uploaded_at": datetime.datetime.utcnow().isoformat() + "Z",
    }


@router.get("/quality/{ticker}")
async def data_quality(ticker: str, start: Optional[str] = Query(None)):
    """
    Return data quality report for a ticker.
    """
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01")
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    df_feat = build_features(df)

    missing = df[["Open", "High", "Low", "Close", "Volume"]].isna().sum().to_dict()
    missing = {k: int(v) for k, v in missing.items()}

    # Count feature NaNs
    from app.features.engineering import FEATURE_COLUMNS
    feat_missing = df_feat[FEATURE_COLUMNS].isna().sum().to_dict()
    feat_missing = {k: int(v) for k, v in feat_missing.items()}

    # Class distribution of trend labels
    label_map = {0: "DOWN", 1: "SIDEWAYS", 2: "UP"}
    label_dist = {}
    if "trend_label" in df_feat.columns:
        vc = df_feat["trend_label"].dropna().astype(int).value_counts()
        label_dist = {label_map.get(k, str(k)): int(v) for k, v in vc.items()}

    return {
        "ticker": ticker.upper(),
        "source": "Uploaded CSV" if has_uploaded_ohlcv(ticker) else "Yahoo Finance",
        "retrieved_at": datetime.datetime.utcnow().isoformat() + "Z",
        "total_rows": len(df),
        "date_range": {
            "start": df.index[0].strftime("%Y-%m-%d"),
            "end":   df.index[-1].strftime("%Y-%m-%d"),
        },
        "ohlcv_missing": missing,
        "feature_missing": feat_missing,
        "trend_label_distribution": label_dist,
        "features_available": FEATURE_COLUMNS,
    }


@router.delete("/upload/{ticker}")
async def remove_uploaded_dataset(ticker: str):
    """Remove a ticker's uploaded dataset so it uses Yahoo Finance again."""
    try:
        deleted = delete_uploaded_ohlcv(ticker)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    clear_ticker_cache(ticker)
    return {"ticker": ticker.upper(), "deleted": deleted, "source": "Yahoo Finance"}
