"""
Forecasting orchestrator — trains all models and returns combined forecast.
"""
from __future__ import annotations

import datetime
import logging
import os
from pathlib import Path
from typing import Optional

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


def train_all_trend_models(ticker: str, raw_df=None) -> dict:
    """Train all trend classification models for a ticker."""
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    data = prepare_trend_data(raw_df)
    X_tr, y_tr = data["X_train"], data["y_train"]
    X_va, y_va = data["X_val"], data["y_val"]
    X_te, y_te = data["X_test"], data["y_test"]
    scaler = data["scaler"]

    # Persist scaler
    joblib.dump(scaler, str(SCALER_PATH(ticker)))

    results = {}

    # Logistic Regression
    lr = train_logistic_regression(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(lr, ticker, "logistic_regression")
    preds_lr = lr.predict(X_te)
    results["logistic_regression"] = {
        "model_name": "Logistic Regression",
        **classification_metrics(y_te, preds_lr),
    }

    # Random Forest
    rf = train_random_forest(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(rf, ticker, "random_forest")
    preds_rf = rf.predict(X_te)
    results["random_forest"] = {
        "model_name": "Random Forest",
        **classification_metrics(y_te, preds_rf),
    }

    # XGBoost
    xgb = train_xgboost(X_tr, y_tr, X_va, y_va)
    save_sklearn_model(xgb, ticker, "xgboost")
    preds_xgb = xgb.predict(X_te)
    results["xgboost"] = {
        "model_name": "XGBoost",
        **classification_metrics(y_te, preds_xgb),
    }

    # LSTM
    lstm_model, seq_len = train_lstm(X_tr, y_tr, X_va, y_va, epochs=20)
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
    else:
        results["lstm"] = {"model_name": "LSTM", "error": "TensorFlow unavailable"}

    # Baseline: Naive (always predict majority class)
    from scipy.stats import mode as scipy_mode
    majority_class = int(scipy_mode(y_tr).mode)
    preds_naive = np.full(len(y_te), majority_class)
    results["naive_baseline"] = {
        "model_name": "Naive Majority",
        **classification_metrics(y_te, preds_naive),
    }

    return {
        "ticker": ticker,
        "train_size": int(len(y_tr)),
        "val_size": int(len(y_va)),
        "test_size": int(len(y_te)),
        "train_period": str(data["dates_train"][0].date()) if len(data["dates_train"]) else "",
        "test_period": str(data["dates_test"][-1].date()) if len(data["dates_test"]) else "",
        "models": results,
    }


def train_all_volatility_models(ticker: str, raw_df=None) -> dict:
    """Train/fit all volatility models for a ticker."""
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    data = prepare_volatility_data(raw_df)
    log_returns_train = data["log_returns_train"]

    joblib.dump(data["scaler"], str(VOL_SCALER_PATH(ticker)))

    garch_result = fit_garch(log_returns_train)

    # LSTM volatility
    lstm_vol, seq_len_v = train_lstm_volatility(
        data["X_train"], data["y1d_train"],
        data["X_val"],   data["y1d_val"],
        epochs=20,
    )
    if lstm_vol is not None:
        save_lstm_model(lstm_vol, ticker, "lstm_volatility")

    # Baselines
    naive = naive_persistence_vol(log_returns_train)
    mav = moving_average_vol(log_returns_train)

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

    from app.preprocessing.pipeline import prepare_trend_data
    data = prepare_trend_data(raw_df)
    scaler = data["scaler"]
    full_df = data["full_df"]

    from app.features.engineering import FEATURE_COLUMNS
    latest_features = full_df[FEATURE_COLUMNS].dropna().values

    if len(latest_features) == 0:
        raise ValueError("Not enough feature data to generate forecast.")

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


def forecast_volatility(ticker: str, raw_df=None) -> dict:
    """
    Produce volatility forecasts for the next 1 and 5 trading days.
    """
    if raw_df is None:
        raw_df = fetch_ohlcv(ticker)

    from app.features.engineering import build_features
    df = build_features(raw_df)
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
    }
