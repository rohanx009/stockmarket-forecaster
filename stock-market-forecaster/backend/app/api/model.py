"""
Model training and evaluation endpoints.
"""
from __future__ import annotations

import asyncio
import copy
import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

import numpy as np

from fastapi import APIRouter, HTTPException, Query

from app.data.fetcher import fetch_ohlcv
from app.models.risk_model import train_risk_model
from app.models.volatility_models import evaluate_volatility_models
from app.forecasting.orchestrator import (
    TREND_TRAINING_STEPS,
    VOLATILITY_TRAINING_STEPS,
    train_all_trend_models,
    train_all_volatility_models,
)

logger = logging.getLogger(__name__)
router = APIRouter()
_executor = ThreadPoolExecutor(max_workers=2)
_jobs_lock = threading.Lock()
_training_jobs: dict[str, dict] = {}
_MAX_STORED_JOBS = 50


def _build_job_steps(mode: str) -> list[dict]:
    steps = [{"id": "fetch", "label": "Fetch market data", "status": "pending", "detail": None}]
    if mode in ("comparison", "trend"):
        steps.extend({"id": sid, "label": label, "status": "pending", "detail": None} for sid, label in TREND_TRAINING_STEPS)
    elif mode == "volatility":
        steps.extend({"id": sid, "label": label, "status": "pending", "detail": None} for sid, label in VOLATILITY_TRAINING_STEPS)
    else:
        steps.extend({"id": f"trend:{sid}", "label": f"Trend · {label}", "status": "pending", "detail": None} for sid, label in TREND_TRAINING_STEPS)
        steps.extend({"id": f"vol:{sid}", "label": f"Volatility · {label}", "status": "pending", "detail": None} for sid, label in VOLATILITY_TRAINING_STEPS)
    return steps


def _prune_old_jobs_locked() -> None:
    if len(_training_jobs) <= _MAX_STORED_JOBS:
        return
    removable = sorted(
        ((jid, job.get("updated_at", 0.0)) for jid, job in _training_jobs.items() if job.get("status") in ("completed", "failed")),
        key=lambda item: item[1],
    )
    for jid, _ in removable[: len(_training_jobs) - _MAX_STORED_JOBS]:
        _training_jobs.pop(jid, None)


def _create_training_job(ticker: str, mode: str) -> dict:
    job_id = uuid.uuid4().hex
    now = time.time()
    job = {
        "job_id": job_id,
        "ticker": ticker,
        "mode": mode,
        "status": "running",
        "progress": 0,
        "pending": 100,
        "stage": "Queued for training…",
        "steps": _build_job_steps(mode),
        "result": None,
        "error": None,
        "updated_at": now,
    }
    with _jobs_lock:
        _training_jobs[job_id] = job
        _prune_old_jobs_locked()
        return copy.deepcopy(job)


def _update_job_progress(
    job_id: str,
    step_id: str,
    step_status: str,
    raw_progress: float,
    stage: str,
    start_pct: int = 0,
    end_pct: int = 100,
    detail: Optional[str] = None,
    step_prefix: str = "",
) -> None:
    target_step_id = f"{step_prefix}{step_id}"
    clamped_raw = max(0.0, min(100.0, raw_progress))
    mapped = int(round(start_pct + (clamped_raw / 100.0) * (end_pct - start_pct)))

    with _jobs_lock:
        job = _training_jobs.get(job_id)
        if not job:
            return
        pct = max(job["progress"], min(100, mapped))
        job["progress"] = pct
        job["pending"] = 100 - pct
        job["stage"] = stage
        job["updated_at"] = time.time()
        for step in job["steps"]:
            if step["id"] == target_step_id:
                step["status"] = step_status
                if detail is not None:
                    step["detail"] = detail
                break


def _volatility_scores(ticker: str, df) -> dict:
    """Holdout scores for GARCH, volatility baselines and the 20-day risk model; never fails the trend comparison."""
    out = {}
    try:
        out.update(evaluate_volatility_models(np.log(df["Close"]).diff().values))
    except Exception as e:
        logger.warning("Volatility evaluation skipped: %s", e)
        out["garch"] = {"model_name": "GARCH(1,1)", "error": str(e)}
    try:
        out.update(train_risk_model(ticker, df))
    except Exception as e:
        logger.warning("Risk model evaluation skipped: %s", e)
        out["risk_model"] = {"model_name": "Risk 20d (Random Forest)", "error": str(e)}
    return out


def _run_training_job(job_id: str, ticker: str, mode: str, start: Optional[str] = None) -> None:
    fetch_end = 10 if mode == "volatility" else (6 if mode == "all" else 8)
    try:
        _update_job_progress(job_id, "fetch", "training", 25, f"Fetching OHLCV history for {ticker}…", 0, fetch_end)
        df = fetch_ohlcv(ticker, start=start or "2010-01-01") if mode != "comparison" else fetch_ohlcv(ticker)
        _update_job_progress(job_id, "fetch", "done", 100, "Market history loaded", 0, fetch_end, detail=f"{len(df)} rows")

        if mode == "comparison":
            trend_res = train_all_trend_models(
                ticker,
                raw_df=df,
                progress_callback=lambda ev: _update_job_progress(
                    job_id,
                    ev["step_id"],
                    ev["status"],
                    ev["progress"],
                    ev["stage"],
                    start_pct=fetch_end,
                    end_pct=100,
                    detail=ev.get("detail"),
                ),
            )
            payload = {"ticker": ticker, "comparison": {**trend_res["models"], **_volatility_scores(ticker, df)}}
        else:
            results = {}
            prefix = "trend:" if mode == "all" else ""
            if mode in ("trend", "all"):
                trend_end = 55 if mode == "all" else 100
                results["trend"] = train_all_trend_models(
                    ticker,
                    raw_df=df,
                    progress_callback=lambda ev: _update_job_progress(
                        job_id,
                        ev["step_id"],
                        ev["status"],
                        ev["progress"],
                        ev["stage"],
                        start_pct=fetch_end,
                        end_pct=trend_end,
                        detail=ev.get("detail"),
                        step_prefix=prefix,
                    ),
                )
            if mode in ("volatility", "all"):
                vol_start = 55 if mode == "all" else fetch_end
                vol_prefix = "vol:" if mode == "all" else ""
                results["volatility"] = train_all_volatility_models(
                    ticker,
                    raw_df=df,
                    progress_callback=lambda ev: _update_job_progress(
                        job_id,
                        ev["step_id"],
                        ev["status"],
                        ev["progress"],
                        ev["stage"],
                        start_pct=vol_start,
                        end_pct=100,
                        detail=ev.get("detail"),
                        step_prefix=vol_prefix,
                    ),
                )
            payload = {
                "ticker": ticker,
                "task": mode,
                "status": "completed",
                "results": results,
            }

        with _jobs_lock:
            job = _training_jobs.get(job_id)
            if job:
                job["status"] = "completed"
                job["progress"] = 100
                job["pending"] = 0
                job["stage"] = "Completed"
                job["result"] = payload
                job["updated_at"] = time.time()
    except Exception as exc:
        logger.exception("Background training job %s failed for %s (%s)", job_id, ticker, mode)
        with _jobs_lock:
            job = _training_jobs.get(job_id)
            if job:
                job["status"] = "failed"
                job["error"] = str(exc)
                job["stage"] = "Training failed"
                for step in job["steps"]:
                    if step["status"] == "training":
                        step["status"] = "failed"
                        step["detail"] = "Failed"
                job["updated_at"] = time.time()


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
        return {"ticker": ticker.upper(), "comparison": {**result["models"], **_volatility_scores(ticker.upper(), df)}}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.exception("Comparison failed for %s", ticker)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/comparison/{ticker}/start")
async def start_model_comparison(ticker: str):
    """Start an asynchronous model comparison job and return its job ID."""
    ticker_upper = ticker.upper()
    job = _create_training_job(ticker_upper, "comparison")
    loop = asyncio.get_running_loop()
    loop.run_in_executor(_executor, _run_training_job, job["job_id"], ticker_upper, "comparison", None)
    return job


@router.post("/train/start")
async def start_model_training(
    ticker: str = Query(..., description="Yahoo Finance ticker symbol"),
    start: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    task: str = Query("all", description="'trend' | 'volatility' | 'all'"),
):
    """Start an asynchronous model training job and return its job ID."""
    if task not in ("trend", "volatility", "all"):
        raise HTTPException(status_code=400, detail="task must be 'trend', 'volatility', or 'all'")
    ticker_upper = ticker.upper()
    job = _create_training_job(ticker_upper, task)
    loop = asyncio.get_running_loop()
    loop.run_in_executor(_executor, _run_training_job, job["job_id"], ticker_upper, task, start)
    return job


@router.get("/jobs/{job_id}")
async def get_training_job_status(job_id: str):
    """Return live progress snapshot (trained %, pending %, step list) for a training job."""
    with _jobs_lock:
        job = _training_jobs.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Training job '{job_id}' was not found.")
        return copy.deepcopy(job)
