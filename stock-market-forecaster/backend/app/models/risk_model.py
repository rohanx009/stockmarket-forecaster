"""
20-day risk classifier: will realised volatility over the next 20 trading days be
HIGH (above the stock's own trailing 1-year volatility) or LOW?

Volatility clusters, so this is far more predictable than next-day direction.
Features are scale-free (volatility ratios), so the model transfers across years and price levels.
"""
from __future__ import annotations

import logging

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

from app.evaluation.metrics import classification_metrics
from app.models.trend_models import MODELS_DIR

logger = logging.getLogger(__name__)

HORIZON = 20
RISK_LABELS = {0: "LOW", 1: "HIGH"}
MODEL_PATH = lambda ticker: MODELS_DIR / f"{ticker}_risk_20d.pkl"


def build_risk_features(raw_df: pd.DataFrame) -> pd.DataFrame:
    d = pd.DataFrame(index=raw_df.index)
    lr = np.log(raw_df["Close"]).diff()
    day_range = np.log(raw_df["High"] / raw_df["Low"])
    ref = lr.rolling(252).std()  # the stock's own "normal" volatility
    d["log_return"], d["ref_vol"] = lr, ref
    for w in (5, 10, 20, 60):
        d[f"vol_{w}"] = lr.rolling(w).std() / ref
        d[f"range_{w}"] = day_range.rolling(w).mean() / ref
    d["abs_ret_1"] = lr.abs() / ref
    d["ret_20"] = lr.rolling(20).sum() / ref
    d["volume_chg_5"] = np.log(raw_df["Volume"].replace(0, np.nan)).diff(5)
    # target: realised vol over t+1..t+HORIZON vs normal vol (NaN for the last HORIZON days)
    future_vol = lr[::-1].rolling(HORIZON).std()[::-1].shift(-1)
    d["target"] = (future_vol > ref).astype(float).where(future_vol.notna())
    return d.replace([np.inf, -np.inf], np.nan)


FEATURES = [f"{k}_{w}" for w in (5, 10, 20, 60) for k in ("vol", "range")] + ["abs_ret_1", "ret_20", "volume_chg_5"]


def _new_model() -> RandomForestClassifier:
    return RandomForestClassifier(n_estimators=300, max_depth=6, min_samples_leaf=20, random_state=42, n_jobs=-1)


def train_risk_model(ticker: str, raw_df: pd.DataFrame) -> dict:
    """Fit on the oldest 85%, score on the newest days (after a HORIZON-day gap), then refit on all labelled data and save."""
    d = build_risk_features(raw_df).dropna(subset=FEATURES + ["target"])
    n = len(d)
    train_end = int(n * 0.85)
    test_start = train_end + HORIZON  # gap: no training label's 20-day window reaches into the test period
    if train_end < 300 or n - test_start < 50:
        raise ValueError("Not enough history to train the 20-day risk model.")
    X, y = d[FEATURES].values, d["target"].astype(int).values

    model = _new_model().fit(X[:train_end], y[:train_end])
    y_te = y[test_start:]
    metrics = classification_metrics(y_te, model.predict(X[test_start:]), RISK_LABELS)
    majority = int(np.bincount(y[:train_end]).argmax())
    baseline = classification_metrics(y_te, np.full(len(y_te), majority), RISK_LABELS)

    final = _new_model().fit(X, y)
    joblib.dump({"model": final, "test_accuracy": metrics["accuracy"], "baseline_accuracy": baseline["accuracy"]},
                MODEL_PATH(ticker))
    return {
        "risk_model": {"model_name": "Risk 20d (Random Forest)", "test_days": len(y_te), **metrics},
        "risk_baseline": {"model_name": "Risk 20d baseline (majority)", "test_days": len(y_te), **baseline},
    }


def predict_risk(ticker: str, raw_df: pd.DataFrame) -> dict | None:
    """HIGH/LOW risk for the next 20 trading days, training the model first if it is not saved yet."""
    path = MODEL_PATH(ticker)
    if not path.exists():
        train_risk_model(ticker, raw_df)
    saved = joblib.load(path)
    latest = build_risk_features(raw_df)[FEATURES].dropna()
    if latest.empty:
        return None
    p_high = float(saved["model"].predict_proba(latest.values[-1:])[0][1])
    return {
        "label": "HIGH" if p_high >= 0.5 else "LOW",
        "probability_high": round(p_high, 4),
        "horizon_days": HORIZON,
        "test_accuracy": saved["test_accuracy"],
        "baseline_accuracy": saved["baseline_accuracy"],
    }
