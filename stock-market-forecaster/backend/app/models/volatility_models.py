"""
Volatility forecasting models: GARCH(1,1), LSTM volatility, baseline.
"""
from __future__ import annotations

import logging
from typing import Callable, Optional

import numpy as np
import pandas as pd

from app.models import build_keras_epoch_callback

logger = logging.getLogger(__name__)


# ── GARCH(1,1) ───────────────────────────────────────────────────────────────

def fit_garch(log_returns: np.ndarray) -> dict:
    """
    Fit GARCH(1,1) on log returns and produce next-day and 5-day
    volatility forecasts (annualised standard deviation).

    Returns dict with forecast values and model summary.
    """
    try:
        from arch import arch_model

        # Scale by 100 for numerical stability
        scaled = log_returns * 100
        scaled = scaled[~np.isnan(scaled)]

        am = arch_model(scaled, vol="Garch", p=1, q=1, dist="normal")
        res = am.fit(disp="off", show_warning=False)

        # 5-step ahead forecast
        fc = res.forecast(horizon=5, reindex=False)
        var = fc.variance.values[-1]           # shape (5,) — variance per day (scaled)
        daily_var = var / 100 ** 2             # unscale variance

        vol_1d = float(np.sqrt(daily_var[0]) * np.sqrt(252))   # annualised
        vol_5d = float(np.sqrt(np.mean(daily_var[:5])) * np.sqrt(252))

        return {
            "model": "GARCH(1,1)",
            "vol_1d_ann": round(vol_1d, 6),
            "vol_5d_ann": round(vol_5d, 6),
            "vol_1d_daily": round(float(np.sqrt(daily_var[0])), 6),
            "vol_5d_daily": round(float(np.sqrt(np.mean(daily_var[:5]))), 6),
            "aic": round(float(res.aic), 4),
            "bic": round(float(res.bic), 4),
            "params": {k: round(float(v), 6) for k, v in res.params.items()},
            "note": "Daily standard deviation (annualised via √252).",
        }
    except Exception as exc:
        logger.warning("GARCH fit failed: %s", exc)
        # Fallback: historical volatility
        lr = log_returns[~np.isnan(log_returns)]
        vol_1d = float(np.std(lr[-20:]) * np.sqrt(252))
        vol_5d = float(np.std(lr[-20:]) * np.sqrt(252))
        return {
            "model": "Historical Volatility (GARCH unavailable)",
            "vol_1d_ann": round(vol_1d, 6),
            "vol_5d_ann": round(vol_5d, 6),
            "vol_1d_daily": round(float(np.std(lr[-20:])), 6),
            "vol_5d_daily": round(float(np.std(lr[-20:])), 6),
            "error": str(exc),
        }


# ── LSTM Volatility ───────────────────────────────────────────────────────────

def train_lstm_volatility(
    X_train,
    y_train,
    X_val=None,
    y_val=None,
    seq_len: int = 20,
    epochs: int = 30,
    on_epoch_progress: Optional[Callable[[int, int], None]] = None,
):
    """Train an LSTM to regress on realised 1-day volatility."""
    try:
        import tensorflow as tf
        from tensorflow.keras import layers, models

        tf.random.set_seed(42)

        def make_sequences(X, y):
            Xs, ys = [], []
            for i in range(seq_len, len(X)):
                Xs.append(X[i - seq_len: i])
                ys.append(y[i])
            return np.array(Xs), np.array(ys)

        X_seq, y_seq = make_sequences(X_train, y_train)
        n_features = X_seq.shape[2]

        model = models.Sequential([
            layers.Input(shape=(seq_len, n_features)),
            layers.LSTM(64, return_sequences=True),
            layers.Dropout(0.2),
            layers.LSTM(32),
            layers.Dense(1, activation="linear"),
        ])
        model.compile(optimizer="adam", loss="mse", metrics=["mae"])

        val_data = None
        if X_val is not None and y_val is not None:
            X_val_seq, y_val_seq = make_sequences(X_val, y_val)
            if len(X_val_seq):
                val_data = (X_val_seq, y_val_seq)

        callbacks = [tf.keras.callbacks.EarlyStopping(patience=5, restore_best_weights=True)]
        epoch_cb = build_keras_epoch_callback(tf, on_epoch_progress, epochs)
        if epoch_cb is not None:
            callbacks.append(epoch_cb)

        model.fit(
            X_seq, y_seq,
            validation_data=val_data,
            epochs=epochs,
            batch_size=32,
            callbacks=callbacks,
            verbose=0,
        )
        return model, seq_len
    except ImportError:
        logger.warning("TensorFlow not available — skipping LSTM volatility model.")
        return None, seq_len


def predict_lstm_volatility(model, X: np.ndarray, seq_len: int = 20) -> Optional[float]:
    if model is None or len(X) < seq_len:
        return None
    seq = X[-seq_len:].reshape(1, seq_len, -1)
    pred = model.predict(seq, verbose=0)[0][0]
    return float(pred)


# ── Baseline models ───────────────────────────────────────────────────────────

def naive_persistence_vol(log_returns: np.ndarray, window: int = 5) -> dict:
    """Naive persistence: tomorrow's vol = today's rolling vol."""
    lr = log_returns[~np.isnan(log_returns)]
    vol_1d = float(np.std(lr[-window:]) * np.sqrt(252))
    return {
        "model": "Naive Persistence",
        "vol_1d_ann": round(vol_1d, 6),
        "vol_5d_ann": round(vol_1d, 6),
    }


def moving_average_vol(log_returns: np.ndarray, window: int = 20) -> dict:
    """Moving average volatility baseline."""
    lr = log_returns[~np.isnan(log_returns)]
    vol = float(np.std(lr[-window:]) * np.sqrt(252))
    return {
        "model": "Moving Average",
        "vol_1d_ann": round(vol, 6),
        "vol_5d_ann": round(vol, 6),
    }


def evaluate_volatility_models(log_returns: np.ndarray, test_share: float = 0.15) -> dict:
    """
    Holdout scores for GARCH(1,1) and the two baselines on the last `test_share` of days.
    Each day's forecast uses only earlier returns; GARCH parameters are fitted on the training days only.
    Target: realised next-day move |r_t|. RMSE/MAE compare daily sigma with |r_t|; QLIKE compares variance with r_t².
    """
    from app.evaluation.metrics import mae, qlike, rmse

    r = log_returns[~np.isnan(log_returns)]
    start = int(len(r) * (1 - test_share))
    if start < 260 or len(r) - start < 20:
        raise ValueError("Not enough history to evaluate volatility models.")
    actual = np.abs(r[start:])

    def score(name: str, sigma: np.ndarray) -> dict:
        return {"model_name": name, "rmse": round(rmse(actual, sigma), 6), "mae": round(mae(actual, sigma), 6),
                "qlike": round(qlike(actual, sigma ** 2), 6), "test_days": int(len(actual))}

    out = {}
    try:
        from arch import arch_model
        params = arch_model(r[:start] * 100, vol="Garch", p=1, q=1, dist="normal").fit(disp="off", show_warning=False).params
        # Run the train-fitted model over the full series: conditional_volatility[t] uses returns up to t-1 only.
        cond = arch_model(r * 100, vol="Garch", p=1, q=1, dist="normal").fix(params).conditional_volatility
        out["garch"] = score("GARCH(1,1)", np.asarray(cond)[start:] / 100)
    except Exception as e:
        logger.warning("GARCH holdout evaluation failed: %s", e)
        out["garch"] = {"model_name": "GARCH(1,1)", "error": f"GARCH evaluation failed: {e}"}

    out["naive_persistence"] = score("Naive Persistence", np.array([np.std(r[t - 5:t]) for t in range(start, len(r))]))
    out["moving_average"] = score("Moving Average", np.array([np.std(r[t - 20:t]) for t in range(start, len(r))]))
    return out
