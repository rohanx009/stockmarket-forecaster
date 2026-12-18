"""
Model evaluation: classification and volatility metrics.
Walk-forward validation and model comparison.
"""
from __future__ import annotations

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)


# ── Classification ────────────────────────────────────────────────────────────

LABEL_MAP = {0: "DOWN", 1: "SIDEWAYS", 2: "UP"}


def classification_metrics(y_true: np.ndarray, y_pred: np.ndarray, label_map: dict = LABEL_MAP) -> dict:
    acc = float(accuracy_score(y_true, y_pred))
    labels = sorted(np.unique(np.concatenate([y_true, y_pred])).tolist())
    target_names = [label_map.get(int(l), str(l)) for l in labels]

    return {
        "accuracy": round(acc, 4),
        "precision_macro": round(float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_weighted": round(float(f1_score(y_true, y_pred, average="weighted", zero_division=0)), 4),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
        "confusion_labels": target_names,
        "per_class": {
            label_map.get(int(l), str(l)): {
                "precision": round(float(precision_score(y_true, y_pred, labels=[l], average="micro", zero_division=0)), 4),
                "recall":    round(float(recall_score(y_true, y_pred, labels=[l], average="micro", zero_division=0)), 4),
                "f1":        round(float(f1_score(y_true, y_pred, labels=[l], average="micro", zero_division=0)), 4),
                "support":   int((y_true == l).sum()),
            }
            for l in labels
        },
    }


# ── Volatility / Regression ────────────────────────────────────────────────────

def rmse(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.sqrt(np.mean((y_true - y_pred) ** 2)))


def mae(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.mean(np.abs(y_true - y_pred)))


def qlike(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """QLIKE loss: sum(var_t/h_t - log(var_t/h_t) - 1)."""
    eps = 1e-8
    h = np.maximum(y_pred, eps)
    sig2 = y_true ** 2
    return float(np.mean(sig2 / h - np.log(sig2 / h + eps) - 1))


def volatility_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    return {
        "rmse": round(rmse(y_true, y_pred), 6),
        "mae":  round(mae(y_true, y_pred), 6),
        "qlike": round(qlike(y_true, y_pred), 6),
    }


# ── Walk-forward validation ───────────────────────────────────────────────────

def walk_forward_accuracy(
    model,
    X: np.ndarray,
    y: np.ndarray,
    initial_train_size: int,
    step: int = 1,
    is_lstm: bool = False,
    seq_len: int = 20,
) -> dict:
    """
    Expanding-window walk-forward validation.
    At each step, train on all past data and predict one step ahead.
    Returns average accuracy and F1 over all test points.
    """
    preds, trues = [], []

    for end in range(initial_train_size, len(X) - 1, step):
        X_tr, y_tr = X[:end], y[:end]
        X_te, y_te = X[end: end + 1], y[end: end + 1]

        try:
            if is_lstm:
                if len(X_tr) < seq_len + 1:
                    continue
                from app.models.trend_models import _build_lstm_sequences, predict_lstm
                # re-use existing model weights (expensive to retrain every step)
                p = predict_lstm(model, X_tr, seq_len)
                preds.append(p["label_int"])
            else:
                model.fit(X_tr, y_tr)
                preds.append(int(model.predict(X_te)[0]))
            trues.append(int(y_te[0]))
        except Exception:
            continue

    if not preds:
        return {}

    y_true = np.array(trues)
    y_pred = np.array(preds)
    return {
        "walk_forward_accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "walk_forward_f1_macro": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "n_steps": len(preds),
    }
