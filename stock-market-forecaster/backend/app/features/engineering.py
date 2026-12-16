"""
Feature engineering pipeline.

All indicators are calculated exclusively on historical data.
No future information is used.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

TREND_UP_THRESHOLD = 0.003    # +0.3 %
TREND_DOWN_THRESHOLD = -0.003  # -0.3 %


# ── Core return calculations ─────────────────────────────────────────────────

def add_returns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["daily_return"] = df["Close"].pct_change().replace([np.inf, -np.inf], np.nan)
    df["log_return"] = np.log(df["Close"] / df["Close"].shift(1)).replace([np.inf, -np.inf], np.nan)
    return df


# ── Moving averages ──────────────────────────────────────────────────────────

def add_moving_averages(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    for w in [5, 10, 20, 50]:
        df[f"sma_{w}"] = df["Close"].rolling(window=w).mean()
    for s in [12, 26]:
        df[f"ema_{s}"] = df["Close"].ewm(span=s, adjust=False).mean()
    return df


# ── RSI ──────────────────────────────────────────────────────────────────────

def _rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0).rolling(period).mean()
    loss = (-delta.clip(upper=0)).rolling(period).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - 100 / (1 + rs)


def add_rsi(df: pd.DataFrame, period: int = 14) -> pd.DataFrame:
    df = df.copy()
    df[f"rsi_{period}"] = _rsi(df["Close"], period)
    return df


# ── MACD ─────────────────────────────────────────────────────────────────────

def add_macd(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    ema12 = df["Close"].ewm(span=12, adjust=False).mean()
    ema26 = df["Close"].ewm(span=26, adjust=False).mean()
    df["macd"] = ema12 - ema26
    df["macd_signal"] = df["macd"].ewm(span=9, adjust=False).mean()
    df["macd_hist"] = df["macd"] - df["macd_signal"]
    return df


# ── Bollinger Bands ───────────────────────────────────────────────────────────

def add_bollinger(df: pd.DataFrame, window: int = 20, num_std: float = 2.0) -> pd.DataFrame:
    df = df.copy()
    sma = df["Close"].rolling(window).mean()
    std = df["Close"].rolling(window).std()
    df["bb_upper"] = sma + num_std * std
    df["bb_lower"] = sma - num_std * std
    df["bb_width"] = ((df["bb_upper"] - df["bb_lower"]) / sma.replace(0, np.nan)).replace([np.inf, -np.inf], np.nan)
    return df


# ── Volatility features ───────────────────────────────────────────────────────

def add_volatility_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["vol_5"] = df["log_return"].rolling(5).std()
    df["vol_20"] = df["log_return"].rolling(20).std()
    # Annualised (√252)
    df["vol_5_ann"] = df["vol_5"] * np.sqrt(252)
    df["vol_20_ann"] = df["vol_20"] * np.sqrt(252)
    return df


# ── Volume change ─────────────────────────────────────────────────────────────

def add_volume_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    prev_vol = df["Volume"].shift(1).replace(0, np.nan)
    df["volume_change"] = ((df["Volume"] - prev_vol) / prev_vol).replace([np.inf, -np.inf], np.nan)
    df["volume_ma20"] = df["Volume"].rolling(20).mean()
    return df


# ── Trend labels ─────────────────────────────────────────────────────────────

def add_trend_labels(df: pd.DataFrame) -> pd.DataFrame:
    """
    Add next-day trend label (shifted so we predict TOMORROW's return).
    Label:
        2 → UP   (next-day return > +0.3 %)
        0 → DOWN (next-day return < -0.3 %)
        1 → SIDEWAYS (between -0.3 % and +0.3 %)

    Uses .shift(-1) so the label for row t is the return at row t+1.
    The last row will be NaN (future unknown) and is later dropped.
    """
    df = df.copy()
    next_return = df["daily_return"].shift(-1)

    df["trend_label"] = 1  # default: SIDEWAYS
    df.loc[next_return > TREND_UP_THRESHOLD, "trend_label"] = 2    # UP
    df.loc[next_return < TREND_DOWN_THRESHOLD, "trend_label"] = 0  # DOWN

    # Mark the last row as NaN — no known future
    df.loc[df.index[-1], "trend_label"] = np.nan
    return df


# ── Volatility targets ───────────────────────────────────────────────────────

def add_volatility_targets(df: pd.DataFrame) -> pd.DataFrame:
    """
    Forward-looking realised volatility targets.
    target_vol_1d  = |log_return| of NEXT day (shifted by -1)
    target_vol_5d  = rolling 5-day std of log_return shifted back by 5
    Both are NaN for the last few rows (no future data).
    """
    df = df.copy()
    df["target_vol_1d"] = df["log_return"].abs().shift(-1)
    df["target_vol_5d"] = df["log_return"].rolling(5).std().shift(-5)
    return df


# ── Full pipeline ─────────────────────────────────────────────────────────────

FEATURE_COLUMNS = [
    "daily_return", "log_return",
    "sma_5", "sma_10", "sma_20", "sma_50",
    "ema_12", "ema_26",
    "rsi_14",
    "macd", "macd_signal", "macd_hist",
    "bb_upper", "bb_lower", "bb_width",
    "vol_5", "vol_20",
    "volume_change",
]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Run the complete feature engineering pipeline on a raw OHLCV DataFrame."""
    df = add_returns(df)
    df = add_moving_averages(df)
    df = add_rsi(df)
    df = add_macd(df)
    df = add_bollinger(df)
    df = add_volatility_features(df)
    df = add_volume_features(df)
    df = add_trend_labels(df)
    df = add_volatility_targets(df)
    return df
