"""
Forecast endpoints — trend and volatility predictions.
"""
from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.data.fetcher import fetch_ohlcv
from app.forecasting.orchestrator import forecast_trend, forecast_volatility, investment_decision

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/trend")
async def trend_forecast(ticker: str = Query(...), start: Optional[str] = Query(None)):
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01")
        result = forecast_trend(ticker.upper(), raw_df=df)
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Trend forecast error for %s", ticker)
        raise HTTPException(status_code=500, detail=f"Forecast error: {e}")


@router.post("/volatility")
async def volatility_forecast(ticker: str = Query(...), start: Optional[str] = Query(None)):
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01")
        result = forecast_volatility(ticker.upper(), raw_df=df)
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Volatility forecast error for %s", ticker)
        raise HTTPException(status_code=500, detail=f"Forecast error: {e}")


@router.post("/all")
async def combined_forecast(ticker: str = Query(...), start: Optional[str] = Query(None)):
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01")
        trend = forecast_trend(ticker.upper(), raw_df=df)
        vol   = forecast_volatility(ticker.upper(), raw_df=df)
        return {
            "ticker": ticker.upper(),
            "trend":  trend,
            "volatility": vol,
            "decision": investment_decision(trend, vol),
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Combined forecast error for %s", ticker)
        raise HTTPException(status_code=500, detail=f"Forecast error: {e}")


@router.post("/decision")
async def decision_forecast(ticker: str = Query(...), start: Optional[str] = Query(None)):
    """Ensemble INVEST / WAIT / AVOID decision from all trend models plus GARCH risk."""
    try:
        df = fetch_ohlcv(ticker.upper(), start=start or "2010-01-01")
        trend = forecast_trend(ticker.upper(), raw_df=df)
        try:
            vol = forecast_volatility(ticker.upper(), raw_df=df)
        except Exception:
            logger.warning("Volatility unavailable for decision on %s", ticker, exc_info=True)
            vol = None
        return {"ticker": ticker.upper(), "forecast_date": trend["forecast_date"], **investment_decision(trend, vol)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Decision forecast error for %s", ticker)
        raise HTTPException(status_code=500, detail=f"Forecast error: {e}")
