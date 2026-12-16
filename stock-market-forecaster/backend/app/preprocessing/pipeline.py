"""
Preprocessing pipeline: data splitting, scaling, and leakage prevention.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

from app.features.engineering import FEATURE_COLUMNS, build_features


def chronological_split(
    df: pd.DataFrame,
    train_frac: float = 0.70,
    val_frac: float = 0.15,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    Split DataFrame chronologically — NO random shuffling.
    Returns (train, val, test).
    """
    n = len(df)
    train_end = int(n * train_frac)
    val_end = int(n * (train_frac + val_frac))

    train = df.iloc[:train_end].copy()
    val = df.iloc[train_end:val_end].copy()
    test = df.iloc[val_end:].copy()
    return train, val, test


def prepare_trend_data(
    raw_df: pd.DataFrame,
) -> dict:
    """
    Full preprocessing pipeline for trend classification.
    Returns dict with X/y splits and fitted scaler.

    Key guarantee: scaler is fitted on TRAINING data only.
    """
    df = build_features(raw_df)

    # Drop rows where any feature or label is NaN or non-finite
    cols_needed = FEATURE_COLUMNS + ["trend_label"]
    df = df.replace([np.inf, -np.inf], np.nan).dropna(subset=cols_needed)

    if df.empty:
        raise ValueError("Not enough valid rows after feature engineering to prepare trend data.")

    X = df[FEATURE_COLUMNS].values
    y = df["trend_label"].astype(int).values
    dates = df.index

    # Chronological split
    n = len(df)
    train_end = int(n * 0.70)
    val_end = int(n * 0.85)

    X_train, y_train = X[:train_end], y[:train_end]
    X_val, y_val = X[train_end:val_end], y[train_end:val_end]
    X_test, y_test = X[val_end:], y[val_end:]

    # Fit scaler on training set ONLY
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train)
    X_val = scaler.transform(X_val)
    X_test = scaler.transform(X_test)

    return {
        "X_train": X_train, "y_train": y_train,
        "X_val": X_val,     "y_val": y_val,
        "X_test": X_test,   "y_test": y_test,
        "scaler": scaler,
        "feature_cols": FEATURE_COLUMNS,
        "dates_train": dates[:train_end],
        "dates_val":   dates[train_end:val_end],
        "dates_test":  dates[val_end:],
        "full_df": df,
    }


def prepare_volatility_data(raw_df: pd.DataFrame) -> dict:
    """
    Preprocessing pipeline for volatility forecasting.
    Target: target_vol_1d and target_vol_5d.
    """
    df = build_features(raw_df)
    vol_features = FEATURE_COLUMNS + ["vol_5_ann", "vol_20_ann"]
    targets = ["target_vol_1d", "target_vol_5d"]

    df = df.replace([np.inf, -np.inf], np.nan).dropna(subset=vol_features + targets)
    if df.empty:
        raise ValueError("Not enough valid rows after feature engineering to prepare volatility data.")
    X = df[vol_features].values
    y1d = df["target_vol_1d"].values
    y5d = df["target_vol_5d"].values

    n = len(df)
    train_end = int(n * 0.70)
    val_end = int(n * 0.85)

    scaler = StandardScaler()
    X_train = scaler.fit_transform(X[:train_end])
    X_val = scaler.transform(X[train_end:val_end])
    X_test = scaler.transform(X[val_end:])

    return {
        "X_train": X_train, "y1d_train": y1d[:train_end], "y5d_train": y5d[:train_end],
        "X_val":   X_val,   "y1d_val":   y1d[train_end:val_end], "y5d_val": y5d[train_end:val_end],
        "X_test":  X_test,  "y1d_test":  y1d[val_end:], "y5d_test": y5d[val_end:],
        "scaler": scaler,
        "feature_cols": vol_features,
        "log_returns": df["log_return"].values,
        "log_returns_train": df["log_return"].values[:train_end],
        "full_df": df,
    }
