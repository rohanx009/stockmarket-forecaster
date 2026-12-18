"""
Forecasting orchestrator — trains all models and returns combined forecast.
"""
from __future__ import annotations

import datetime
import logging
import os
from pathlib import Path
from typing import Callable, Optional

import joblib
import numpy as np

from app.data.fetcher import fetch_ohlcv
from app.evaluation.metrics import classification_metrics, volatility_metrics
from app.models.trend_models import (
    LABEL_MAP,
    load_lstm_model,
    load_sklearn_model,
    predict_lstm,
    predict_sklearn,
    save_lstm_model,
    save_sklearn_model,
    train_logistic_regression,
    train_lstm,
    train_random_forest,
    train_xgboost,
)
from app.models.volatility_models import (
    fit_garch,
    moving_average_vol,
    naive_persistence_vol,
    predict_lstm_volatility,
    train_lstm_volatility,
)
from app.preprocessing.pipeline import prepare_trend_data, prepare_volatility_data

logger = logging.getLogger(__name__)

MODELS_DIR = Path("trained_models")
MODELS_DIR.mkdir(exist_ok=True)

SCALER_PATH = lambda ticker: MODELS_DIR / f"{ticker}_trend_scaler.pkl"
VOL_SCALER_PATH = lambda ticker: MODELS_DIR / f"{ticker}_vol_scaler.pkl"

TREND_TRAINING_STEPS = [
    ("prepare", "Feature engineering & split"),
    ("logistic_regression", "Logistic Regression"),
    ("random_forest", "Random Forest"),
    ("xgboost", "XGBoost"),
    ("lstm", "LSTM neural network"),
    ("naive_baseline", "Naive Majority & metrics"),
]

VOLATILITY_TRAINING_STEPS = [
    ("prepare", "Volatility features & split"),
    ("garch", "GARCH(1,1)"),
    ("lstm_volatility", "LSTM volatility"),
    ("baselines", "Persistence & Moving Average"),
]


def _emit_progress(
    progress_callback: Optional[Callable[[dict], None]],
    step_id: str,
    status: str,
    progress: float,
    stage: str,
    detail: Optional[str] = None,
) -> None:
    if progress_callback is None:
        return
    pct = max(0, min(100, int(round(progress))))
    progress_callback({
        "step_id": step_id,
        "status": status,
        "progress": pct,
        "stage": stage,
        "detail": detail,
    })


def train_all_trend_models(
    ticker: str,
    raw_df=None,
    progress_callback: Optional[Callable[[dict], None]] = None,
) -> dict:
    """Train all trend classification models for a ticker."""
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    _emit_progress(progress_callback, "prepare", "training", 5, "Engineering features & chronological split…")
    data = prepare_trend_data(raw_df)
    X_tr, y_tr = data["X_train"], data["y_train"]
    X_va, y_va = data["X_val"], data["y_val"]
    X_te, y_te = data["X_test"], data["y_test"]
    scaler = data["scaler"]

    # Persist scaler
    joblib.dump(scaler, str(SCALER_PATH(ticker)))
    _emit_progress(progress_callback, "prepare", "done", 14, "Feature matrix ready")

    results = {}

    # Logistic Regression
    _emit_progress(progress_callback, "logistic_regression", "training", 16, "Training Logistic Regression…")
    lr = train_logistic_regression(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(lr, ticker, "logistic_regression")
    preds_lr = lr.predict(X_te)
    results["logistic_regression"] = {
        "model_name": "Logistic Regression",
        **classification_metrics(y_te, preds_lr),
    }
    _emit_progress(progress_callback, "logistic_regression", "done", 24, "Logistic Regression trained")

    # Random Forest
    _emit_progress(progress_callback, "random_forest", "training", 26, "Training Random Forest (200 trees)…")
    rf = train_random_forest(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(rf, ticker, "random_forest")
    preds_rf = rf.predict(X_te)
    results["random_forest"] = {
        "model_name": "Random Forest",
        **classification_metrics(y_te, preds_rf),
    }
    _emit_progress(progress_callback, "random_forest", "done", 38, "Random Forest trained")

    # XGBoost
    _emit_progress(progress_callback, "xgboost", "training", 40, "Training XGBoost gradient booster…")
    xgb = train_xgboost(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(xgb, ticker, "xgboost")
    preds_xgb = xgb.predict(X_te)
    results["xgboost"] = {
        "model_name": "XGBoost",
        **classification_metrics(y_te, preds_xgb),
    }
    _emit_progress(progress_callback, "xgboost", "done", 52, "XGBoost trained")

    # LSTM
    _emit_progress(progress_callback, "lstm", "training", 53, "Training LSTM neural network (epoch 0/20)…", detail="Epoch 0/20")

    def on_lstm_epoch(epoch: int, total: int):
        pct = 53 + (epoch / max(total, 1)) * 40
        _emit_progress(
            progress_callback,
            "lstm",
            "training",
            pct,
            f"Training LSTM neural network (epoch {epoch}/{total})…",
            detail=f"Epoch {epoch}/{total}",
        )

    lstm_model, seq_len = train_lstm(
        X_tr,
        y_tr,
        X_va,
        y_va,
        epochs=20,
        on_epoch_progress=on_lstm_epoch,
    )
    if lstm_model is not None:
        save_lstm_model(lstm_model, ticker, "lstm_trend")
        # Build test predictions
        from app.models.trend_models import _build_lstm_sequences
        X_all = np.concatenate([X_tr, X_va, X_te])
        y_all = np.concatenate([y_tr, y_va, y_te])
        # Use test portion
        offset = len(X_tr) + len(X_va)
        X_test_seq = np.concatenate([X_tr, X_va, X_te])
        X_lstm_input = X_test_seq[offset - seq_len:]
        Xs, ys_lstm = _build_lstm_sequences(X_lstm_input, y_all[offset - seq_len:], seq_len)
        preds_lstm = lstm_model.predict(Xs, verbose=0).argmax(axis=1)
        results["lstm"] = {
            "model_name": "LSTM",
            **classification_metrics(ys_lstm, preds_lstm),
        }
        _emit_progress(progress_callback, "lstm", "done", 94, "LSTM neural network evaluated")
    else:
        results["lstm"] = {"model_name": "LSTM", "error": "TensorFlow unavailable"}
        _emit_progress(progress_callback, "lstm", "skipped", 94, "LSTM skipped (TensorFlow unavailable)", detail="Unavailable")

    # Baseline: Naive (always predict majority class)
    _emit_progress(progress_callback, "naive_baseline", "training", 96, "Computing Naive Majority baseline…")
    from scipy.stats import mode as scipy_mode
    majority_class = int(scipy_mode(y_tr).mode)
    preds_naive = np.full(len(y_te), majority_class)
    results["naive_baseline"] = {
        "model_name": "Naive Majority",
        **classification_metrics(y_te, preds_naive),
    }
    _emit_progress(progress_callback, "naive_baseline", "done", 100, "Trend evaluation complete")

    return {
        "ticker": ticker,
        "train_size": int(len(y_tr)),
        "val_size": int(len(y_va)),
        "test_size": int(len(y_te)),
        "train_period": str(data["dates_train"][0].date()) if len(data["dates_train"]) else "",
        "test_period": str(data["dates_test"][-1].date()) if len(data["dates_test"]) else "",
        "models": results,
    }


def train_all_volatility_models(
    ticker: str,
    raw_df=None,
    progress_callback: Optional[Callable[[dict], None]] = None,
) -> dict:
    """Train/fit all volatility models for a ticker."""
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    _emit_progress(progress_callback, "prepare", "training", 6, "Preparing volatility features & returns…")
    data = prepare_volatility_data(raw_df)
    log_returns_train = data["log_returns_train"]

    joblib.dump(data["scaler"], str(VOL_SCALER_PATH(ticker)))
    _emit_progress(progress_callback, "prepare", "done", 16, "Volatility features ready")

    _emit_progress(progress_callback, "garch", "training", 18, "Fitting GARCH(1,1) conditional variance…")
    garch_result = fit_garch(log_returns_train)
    _emit_progress(progress_callback, "garch", "done", 34, "GARCH(1,1) fitted")

    # LSTM volatility
    _emit_progress(progress_callback, "lstm_volatility", "training", 35, "Training LSTM volatility (epoch 0/20)…", detail="Epoch 0/20")

    def on_vol_epoch(epoch: int, total: int):
        pct = 35 + (epoch / max(total, 1)) * 55
        _emit_progress(
            progress_callback,
            "lstm_volatility",
            "training",
            pct,
            f"Training LSTM volatility (epoch {epoch}/{total})…",
            detail=f"Epoch {epoch}/{total}",
        )

    lstm_vol, seq_len_v = train_lstm_volatility(
        data["X_train"], data["y1d_train"],
        data["X_val"],   data["y1d_val"],
        epochs=20,
        on_epoch_progress=on_vol_epoch,
    )
    if lstm_vol is not None:
        save_lstm_model(lstm_vol, ticker, "lstm_volatility")
        _emit_progress(progress_callback, "lstm_volatility", "done", 90, "LSTM volatility trained")
    else:
        _emit_progress(progress_callback, "lstm_volatility", "skipped", 90, "LSTM volatility skipped", detail="Unavailable")

    # Baselines
    _emit_progress(progress_callback, "baselines", "training", 93, "Computing Naive Persistence & Moving Average…")
    naive = naive_persistence_vol(log_returns_train)
    mav = moving_average_vol(log_returns_train)
    _emit_progress(progress_callback, "baselines", "done", 100, "Volatility training complete")

    return {
        "ticker": ticker,
        "garch": garch_result,
        "naive": naive,
        "moving_average": mav,
        "lstm_trained": lstm_vol is not None,
    }


def forecast_trend(ticker: str, raw_df=None) -> dict:
    """
    Load trained models and produce trend forecasts for the next trading day.
    Returns actual ML predictions from trained models.
    If models are not trained, raises ValueError.
    """
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    from app.features.engineering import FEATURE_COLUMNS, build_features
    full_df = build_features(raw_df).replace([np.inf, -np.inf], np.nan)
    latest_features = full_df[FEATURE_COLUMNS].dropna().values

    if len(latest_features) == 0:
        raise ValueError("Not enough feature data to generate forecast.")

    scaler_path = SCALER_PATH(ticker)
    if scaler_path.exists():
        scaler = joblib.load(str(scaler_path))
    else:
        scaler = prepare_trend_data(raw_df)["scaler"]

    X_scaled = scaler.transform(latest_features)

    forecasts = {}

    for name, loader in [
        ("logistic_regression", lambda: load_sklearn_model(ticker, "logistic_regression")),
        ("random_forest",       lambda: load_sklearn_model(ticker, "random_forest")),
        ("xgboost",             lambda: load_sklearn_model(ticker, "xgboost")),
    ]:
        m = loader()
        if m is not None:
            forecasts[name] = predict_sklearn(m, X_scaled)
        else:
            forecasts[name] = {"error": f"Model '{name}' not trained for {ticker}. Run /api/model/train first."}

    # LSTM
    lstm_m = load_lstm_model(ticker, "lstm_trend")
    forecasts["lstm"] = predict_lstm(lstm_m, X_scaled, seq_len=20)

    # Determine best model (highest confidence among available)
    best = max(
        [v for v in forecasts.values() if "label" in v and v.get("label") not in ("N/A", None)],
        key=lambda x: x.get("confidence", 0),
        default={"label": "N/A", "confidence": 0},
    )

    return {
        "ticker": ticker,
        "forecast_date": (raw_df.index[-1] + datetime.timedelta(days=1)).date().isoformat(),
        "last_trading_date": raw_df.index[-1].date().isoformat(),
        "latest_close": round(float(raw_df["Close"].iloc[-1]), 4),
        "best_prediction": best,
        "all_models": forecasts,
    }


MIN_EDGE = 0.05  # avg P(UP) must beat avg P(DOWN) by 5 points to act


def investment_decision(trend: dict, volatility: dict | None) -> dict:
    """
    Ensemble decision: soft-vote the trend classifiers' probabilities, then gate on GARCH risk regime.
    INVEST = models lean UP (majority vote + edge) and risk is not HIGH.
    AVOID  = models lean DOWN. WAIT = anything else.
    """
    models = {
        name: r for name, r in trend.get("all_models", {}).items()
        if r.get("probabilities") and r.get("label") not in (None, "N/A")
    }
    regime = (volatility or {}).get("volatility_regime", "UNKNOWN")
    risk_20d = (volatility or {}).get("risk_20d") or {}
    high_risk = risk_20d.get("label") == "HIGH" if risk_20d else regime == "HIGH"
    risk_note = (f"20-day risk model: {risk_20d['label']} ({risk_20d['probability_high']:.0%} chance of high risk)."
                 if risk_20d else f"GARCH risk regime: {regime}.")
    if not models:
        return {"decision": "N/A", "reasons": ["No trained trend models are available. Train the models first."],
                "models_used": [], "votes": {}, "avg_probabilities": {}, "edge": 0.0, "risk_regime": regime}

    labels = ("UP", "SIDEWAYS", "DOWN")
    avg = {l: sum(r["probabilities"].get(l, 0.0) for r in models.values()) / len(models) for l in labels}
    votes = {l: sum(r["label"] == l for r in models.values()) for l in labels}
    edge = avg["UP"] - avg["DOWN"]
    majority = len(models) / 2
    reasons = [
        f"{votes['UP']} of {len(models)} models predict UP, {votes['DOWN']} DOWN, {votes['SIDEWAYS']} SIDEWAYS.",
        f"Average probability: UP {avg['UP']:.0%}, DOWN {avg['DOWN']:.0%} (edge {edge:+.0%}).",
        risk_note,
    ]

    if edge >= MIN_EDGE and votes["UP"] >= majority:
        if high_risk:
            decision = "WAIT"
            reasons.append("Models lean UP, but risk is HIGH, so the risk outweighs the signal.")
        else:
            decision = "INVEST"
            reasons.append("Most models lean UP and risk is acceptable.")
    elif edge <= -MIN_EDGE and votes["DOWN"] >= majority:
        decision = "AVOID"
        reasons.append("Most models lean DOWN.")
    else:
        decision = "WAIT"
        reasons.append("The models do not agree strongly enough on a direction.")

    return {
        "decision": decision,
        "reasons": reasons,
        "models_used": list(models),
        "votes": votes,
        "avg_probabilities": {l: round(p, 4) for l, p in avg.items()},
        "edge": round(edge, 4),
        "risk_regime": regime,
        "risk_20d": risk_20d or None,
    }


def forecast_volatility(ticker: str, raw_df=None) -> dict:
    """
    Produce volatility forecasts for the next 1 and 5 trading days.
    """
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    from app.features.engineering import build_features
    df = build_features(raw_df).replace([np.inf, -np.inf], np.nan)
    log_returns = df["log_return"].dropna().values

    garch = fit_garch(log_returns)

    # Try LSTM volatility
    lstm_vol_m = load_lstm_model(ticker, "lstm_volatility")
    lstm_vol_pred = None
    if lstm_vol_m is not None:
        try:
            scaler = joblib.load(str(VOL_SCALER_PATH(ticker)))
            from app.features.engineering import FEATURE_COLUMNS
            vol_features = FEATURE_COLUMNS + ["vol_5_ann", "vol_20_ann"]
            X_latest = df[vol_features].dropna().values
            X_sc = scaler.transform(X_latest)
            lstm_vol_pred = predict_lstm_volatility(lstm_vol_m, X_sc)
        except Exception as e:
            logger.warning("LSTM volatility inference failed: %s", e)

    naive = naive_persistence_vol(log_returns)
    mav = moving_average_vol(log_returns)

    # Determine volatility regime
    current_vol = garch["vol_1d_ann"]
    hist_vol = float(np.std(log_returns[-252:]) * np.sqrt(252)) if len(log_returns) >= 252 else current_vol
    if current_vol < hist_vol * 0.75:
        regime = "LOW"
    elif current_vol > hist_vol * 1.5:
        regime = "HIGH"
    else:
        regime = "NORMAL"

    return {
        "ticker": ticker,
        "forecast_date": (raw_df.index[-1] + datetime.timedelta(days=1)).date().isoformat(),
        "last_trading_date": raw_df.index[-1].date().isoformat(),
        "garch": garch,
        "lstm": {
            "vol_1d_ann": round(lstm_vol_pred, 6) if lstm_vol_pred is not None else None,
            "note": "Trained LSTM" if lstm_vol_pred is not None else "Model not trained",
        },
        "naive": naive,
        "moving_average": mav,
        "best_vol_1d": round(garch["vol_1d_ann"], 4),
        "best_vol_5d": round(garch["vol_5d_ann"], 4),
        "volatility_regime": regime,
        "historical_vol_ann": round(hist_vol, 4),
        "risk_20d": _safe_risk(ticker, raw_df),
    }


def _safe_risk(ticker: str, raw_df) -> dict | None:
    try:
        from app.models.risk_model import predict_risk
        return predict_risk(ticker, raw_df)
    except Exception as e:
        logger.warning("20-day risk prediction unavailable for %s: %s", ticker, e)
        return None
