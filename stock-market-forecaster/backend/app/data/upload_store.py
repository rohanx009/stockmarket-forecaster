"""Persistent storage for validated user-uploaded OHLCV datasets."""
from __future__ import annotations

import hashlib
import os
import re
import tempfile
from pathlib import Path
from typing import Optional

import pandas as pd

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploaded_datasets"
_TICKER_PATTERN = re.compile(r"^[A-Z0-9.^=-]{1,32}$")


def _dataset_path(ticker: str) -> Path:
    normalized = ticker.strip().upper()
    if not _TICKER_PATTERN.fullmatch(normalized):
        raise ValueError("Ticker must contain only letters, numbers, '.', '^', '=', or '-'.")
    filename = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    return UPLOAD_DIR / f"{filename}.csv"


def save_uploaded_ohlcv(ticker: str, df: pd.DataFrame) -> None:
    """Atomically save a cleaned OHLCV frame for a ticker."""
    path = _dataset_path(ticker)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    columns = ["Open", "High", "Low", "Close", "Volume"]
    if "Adj Close" in df.columns:
        columns.insert(4, "Adj Close")
    records = df[columns].copy()
    records.index.name = "Date"

    temp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="", suffix=".tmp",
            dir=UPLOAD_DIR, delete=False,
        ) as temp_file:
            temp_path = temp_file.name
            records.to_csv(temp_file, index=True, index_label="Date")
        os.replace(temp_path, path)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


def load_uploaded_ohlcv(ticker: str) -> Optional[pd.DataFrame]:
    """Load a previously uploaded dataset, or return None if none exists."""
    path = _dataset_path(ticker)
    if not path.exists():
        return None

    df = pd.read_csv(path, parse_dates=["Date"])
    df.set_index("Date", inplace=True)
    df.index.name = "Date"
    return df


def has_uploaded_ohlcv(ticker: str) -> bool:
    """Return whether a persisted upload exists without reading its contents."""
    return _dataset_path(ticker).exists()


def delete_uploaded_ohlcv(ticker: str) -> bool:
    """Delete an uploaded dataset and return whether one existed."""
    path = _dataset_path(ticker)
    if not path.exists():
        return False
    path.unlink()
    return True
