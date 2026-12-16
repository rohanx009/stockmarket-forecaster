"""
Trend classification models.
Logistic Regression, Random Forest, XGBoost, and LSTM.
"""
from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Callable, Optional

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.utils.class_weight import compute_class_weight
from xgboost import XGBClassifier

from app.models import build_keras_epoch_callback

logger = logging.getLogger(__name__)

MODELS_DIR = Path("trained_models")
MODELS_DIR.mkdir(exist_ok=True)

LABEL_MAP = {0: "DOWN", 1: "SIDEWAYS", 2: "UP"}


def _class_weights(y: np.ndarray) -> dict:
    classes = np.unique(y)
    weights = compute_class_weight("balanced", classes=classes, y=y)
    return dict(zip(classes.tolist(), weights.tolist()))


# ── Logistic Regression ───────────────────────────────────────────────────────

def train_logistic_regression(X_train, y_train, X_val=None, y_val=None) -> LogisticRegression:
    cw = _class_weights(y_train)
    model = LogisticRegression(
        max_iter=1000, class_weight=cw, C=0.5, solver="lbfgs", multi_class="multinomial"
    )
    model.fit(X_train, y_train)
    return model


# ── Random Forest ─────────────────────────────────────────────────────────────

def train_random_forest(X_train, y_train, X_val=None, y_val=None) -> RandomForestClassifier:
    cw = _class_weights(y_train)
    cw_arr = {int(k): v for k, v in cw.items()}
    model = RandomForestClassifier(
        n_estimators=200,
        max_depth=10,
        class_weight=cw_arr,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    return model


# ── XGBoost ───────────────────────────────────────────────────────────────────

def train_xgboost(X_train, y_train, X_val=None, y_val=None) -> XGBClassifier:
    # XGBoost handles class imbalance via sample_weight
    classes = np.unique(y_train)
    cw = compute_class_weight("balanced", classes=classes, y=y_train)
    sample_weight = np.array([cw[c] for c in y_train])

    model = XGBClassifier(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        use_label_encoder=False,
        eval_metric="mlogloss",
        random_state=42,
        verbosity=0,
    )
    eval_set = [(X_val, y_val)] if X_val is not None else None
    model.fit(
        X_train, y_train,
        sample_weight=sample_weight,
        eval_set=eval_set,
        verbose=False,
    )
    return model


# ── LSTM ──────────────────────────────────────────────────────────────────────

def _build_lstm_sequences(X: np.ndarray, y: np.ndarray, seq_len: int = 20):
    """Convert flat feature matrix to overlapping sequences for LSTM."""
    Xs, ys = [], []
    for i in range(seq_len, len(X)):
        Xs.append(X[i - seq_len: i])
        ys.append(y[i])
    return np.array(Xs), np.array(ys)


def train_lstm(
    X_train,
    y_train,
    X_val=None,
    y_val=None,
    seq_len: int = 20,
    epochs: int = 30,
    on_epoch_progress: Optional[Callable[[int, int], None]] = None,
):
    try:
        import tensorflow as tf
        from tensorflow.keras import layers, models

        tf.random.set_seed(42)

        X_seq, y_seq = _build_lstm_sequences(X_train, y_train, seq_len)
        n_features = X_seq.shape[2]

        # Class weights
        cw = _class_weights(y_seq)

        model = models.Sequential([
            layers.Input(shape=(seq_len, n_features)),
            layers.LSTM(64, return_sequences=True),
            layers.Dropout(0.2),
            layers.LSTM(32),
            layers.Dropout(0.2),
            layers.Dense(32, activation="relu"),
            layers.Dense(3, activation="softmax"),
        ])
        model.compile(
            optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
            loss="sparse_categorical_crossentropy",
            metrics=["accuracy"],
        )

        callbacks = [
            tf.keras.callbacks.EarlyStopping(patience=5, restore_best_weights=True),
        ]
        epoch_cb = build_keras_epoch_callback(tf, on_epoch_progress, epochs)
        if epoch_cb is not None:
            callbacks.append(epoch_cb)

        val_data = None
        if X_val is not None and y_val is not None:
            X_val_seq, y_val_seq = _build_lstm_sequences(X_val, y_val, seq_len)
            if len(X_val_seq):
                val_data = (X_val_seq, y_val_seq)

        model.fit(
            X_seq, y_seq,
            validation_data=val_data,
            epochs=epochs,
            batch_size=32,
            class_weight=cw,
            callbacks=callbacks,
            verbose=0,
        )
        return model, seq_len
    except ImportError:
        logger.warning("TensorFlow not available — skipping LSTM trend model.")
        return None, seq_len


# ── Predict helpers ───────────────────────────────────────────────────────────

def predict_sklearn(model, X: np.ndarray) -> dict:
    """Predict with any sklearn-compatible classifier."""
    pred = int(model.predict(X[-1:].reshape(1, -1))[0])
    proba = model.predict_proba(X[-1:].reshape(1, -1))[0].tolist()
    return {
        "label": LABEL_MAP[pred],
        "label_int": pred,
        "confidence": float(max(proba)),
        "probabilities": {LABEL_MAP[i]: round(p, 4) for i, p in enumerate(proba)},
    }


def predict_lstm(model, X: np.ndarray, seq_len: int = 20) -> dict:
    """Predict with the Keras LSTM model."""
    if model is None:
        return {"label": "N/A", "label_int": -1, "confidence": 0.0, "probabilities": {}}
    if len(X) < seq_len:
        return {"label": "N/A", "label_int": -1, "confidence": 0.0, "probabilities": {}}
    seq = X[-seq_len:].reshape(1, seq_len, -1)
    proba = model.predict(seq, verbose=0)[0].tolist()
    pred = int(np.argmax(proba))
    return {
        "label": LABEL_MAP[pred],
        "label_int": pred,
        "confidence": float(max(proba)),
        "probabilities": {LABEL_MAP[i]: round(p, 4) for i, p in enumerate(proba)},
    }


# ── Persistence ───────────────────────────────────────────────────────────────

def save_sklearn_model(model, ticker: str, name: str) -> str:
    path = str(MODELS_DIR / f"{ticker}_{name}.pkl")
    joblib.dump(model, path)
    return path


def load_sklearn_model(ticker: str, name: str):
    path = MODELS_DIR / f"{ticker}_{name}.pkl"
    if path.exists():
        return joblib.load(str(path))
    return None


def save_lstm_model(model, ticker: str, name: str) -> str:
    path = str(MODELS_DIR / f"{ticker}_{name}.keras")
    model.save(path)
    return path


def load_lstm_model(ticker: str, name: str):
    try:
        from tensorflow import keras
        path = MODELS_DIR / f"{ticker}_{name}.keras"
        if path.exists():
            return keras.models.load_model(str(path))
    except Exception:
        pass
    return None
