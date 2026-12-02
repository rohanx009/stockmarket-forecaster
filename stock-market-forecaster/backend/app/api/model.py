"""
Model training and evaluation endpoints.
"""
from __future__ import annotations

import asyncio
import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.data.fetcher import fetch_ohlcv
from app.forecasting.orchestrator import train_all_trend_models, train_all_volatility_models

logger = logging.getLogger(__name__)
router = APIRouter()
_executor = ThreadPoolExecutor(max_workers=2)


@router.post("/train")
async def train_models(
    ticker: str = Query(..., description="Yahoo Finance ticker symbol"),
    start: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    task: str = Query("all", description="'trend' | 'volatility' | 'all'"),
):
    """
    Train ML models for a given ticker.
    This is a CPU-intensive operation; it runs in a thread pool.
    """
    try:
        loop = asyncio.get_event_loop()
        df = await loop.run_in_executor(
            _executor,
            lambda: fetch_ohlcv(ticker.upper(), start=start or "2010-01-01"),
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    results = {}

    if task in ("trend", "all"):
        try:
            trend_res = await loop.run_in_executor(
                _executor,
                lambda: train_all_trend_models(ticker.upper(), raw_df=df),
            )
            results["trend"] = trend_res
        except Exception as e:
            logger.exception("Trend training failed for %s", ticker)
            results["trend"] = {"error": str(e)}

    if task in ("volatility", "all"):
        try:
            vol_res = await loop.run_in_executor(
                _executor,
                lambda: train_all_volatility_models(ticker.upper(), raw_df=df),
            )
            results["volatility"] = vol_res
        except Exception as e:
            logger.exception("Volatility training failed for %s", ticker)
            results["volatility"] = {"error": str(e)}

    return {
        "ticker": ticker.upper(),
        "task": task,
        "status": "completed",
        "results": results,
    }


@router.get("/evaluation/{ticker}")
async def model_evaluation(ticker: str, task: str = Query("trend")):
    """Return stored evaluation metrics for a trained model."""
    try:
        df = fetch_ohlcv(ticker.upper())
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    loop = asyncio.get_event_loop()
    if task == "trend":
        try:
            result = await loop.run_in_executor(
                _executor,
                lambda: train_all_trend_models(ticker.upper(), raw_df=df),
            )
            return {"ticker": ticker.upper(), "task": "trend", "evaluation": result}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
    else:
        raise HTTPException(status_code=400, detail="task must be 'trend'")


@router.get("/comparison/{ticker}")
async def model_comparison(ticker: str):
    """
    Quick model comparison — trains all models and returns metrics side by side.
    """
    try:
        loop = asyncio.get_event_loop()
        df = await loop.run_in_executor(
            _executor,
            lambda: fetch_ohlcv(ticker.upper()),
        )
        result = await loop.run_in_executor(
            _executor,
            lambda: train_all_trend_models(ticker.upper(), raw_df=df),
        )
        return {"ticker": ticker.upper(), "comparison": result["models"]}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.exception("Comparison failed for %s", ticker)
        raise HTTPException(status_code=500, detail=str(e))
