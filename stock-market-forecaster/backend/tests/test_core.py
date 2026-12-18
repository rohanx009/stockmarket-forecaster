"""
Backend test suite.
Run:  pytest tests/ -v
"""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from io import BytesIO, StringIO
from starlette.datastructures import UploadFile

# ── Synthetic OHLCV for unit tests (never used in production) ─────────────────

def make_ohlcv(n: int = 300) -> pd.DataFrame:
    """Create synthetic OHLCV DataFrame for unit testing only."""
    np.random.seed(42)
    dates = pd.date_range("2018-01-01", periods=n, freq="B")
    prices = 100 + np.cumsum(np.random.randn(n) * 1.5)
    prices = np.maximum(prices, 10)
    df = pd.DataFrame({
        "Open":   prices * (1 + np.random.randn(n) * 0.005),
        "High":   prices * (1 + np.abs(np.random.randn(n)) * 0.01),
        "Low":    prices * (1 - np.abs(np.random.randn(n)) * 0.01),
        "Close":  prices,
        "Volume": np.random.randint(100_000, 1_000_000, n).astype(float),
    }, index=dates)
    df.index.name = "Date"
    return df


# ── Feature engineering tests ─────────────────────────────────────────────────

class TestFeatureEngineering:
    def setup_method(self):
        self.df = make_ohlcv(300)

    def test_returns_calculated(self):
        from app.features.engineering import add_returns
        out = add_returns(self.df)
        assert "daily_return" in out.columns
        assert "log_return" in out.columns
        # First row should be NaN (no previous close)
        assert pd.isna(out["daily_return"].iloc[0])

    def test_moving_averages(self):
        from app.features.engineering import add_moving_averages, add_returns
        df = add_returns(self.df)
        out = add_moving_averages(df)
        for w in [5, 10, 20, 50]:
            assert f"sma_{w}" in out.columns
        # SMA 50 should have NaN for first 49 rows
        assert out["sma_50"].iloc[:49].isna().all()
        assert pd.notna(out["sma_50"].iloc[50])

    def test_rsi_bounded(self):
        from app.features.engineering import add_returns, add_rsi
        df = add_returns(self.df)
        out = add_rsi(df)
        valid_rsi = out["rsi_14"].dropna()
        assert (valid_rsi >= 0).all() and (valid_rsi <= 100).all()

    def test_no_lookahead_in_trend_labels(self):
        """
        Trend label for row t must be derived from return at row t+1.
        No future Close prices may be used for row t's label.
        """
        from app.features.engineering import build_features
        df_feat = build_features(self.df)
        df_feat["manual_next_return"] = df_feat["daily_return"].shift(-1)
        df_feat = df_feat.dropna(subset=["trend_label"])

        # UP label should correspond to next return > 0.3 %
        up_rows = df_feat[df_feat["trend_label"] == 2]
        if len(up_rows):
            assert (up_rows["manual_next_return"] > 0.003).all(), \
                "UP label found on row where next return ≤ 0.3%"

        down_rows = df_feat[df_feat["trend_label"] == 0]
        if len(down_rows):
            assert (down_rows["manual_next_return"] < -0.003).all(), \
                "DOWN label found on row where next return ≥ -0.3%"

    def test_last_row_label_is_nan(self):
        """Last row trend_label must be NaN (no future data)."""
        from app.features.engineering import build_features
        df_feat = build_features(self.df)
        assert pd.isna(df_feat["trend_label"].iloc[-1]), \
            "Last row trend_label must be NaN (no future return available)."


# ── Preprocessing pipeline tests ──────────────────────────────────────────────

class TestPreprocessingPipeline:
    def setup_method(self):
        self.df = make_ohlcv(300)

    def test_chronological_split(self):
        from app.preprocessing.pipeline import prepare_trend_data
        data = prepare_trend_data(self.df)
        n_total = len(data["X_train"]) + len(data["X_val"]) + len(data["X_test"])
        assert n_total > 0

    def test_scaler_fitted_on_train_only(self):
        """
        Verify that scaler's mean is computed only from training data.
        (If fit on the full data the mean would be significantly different.)
        """
        from app.preprocessing.pipeline import prepare_trend_data
        data = prepare_trend_data(self.df)
        scaler = data["scaler"]
        X_all_train = data["X_train"]
        # Scaler mean should approximately match training column means
        # (before scaling, transform should shift back ~0 on training set)
        train_mean_after = data["X_train"].mean(axis=0)
        # After StandardScaler the mean of training features should be ~0
        assert np.allclose(train_mean_after, 0, atol=0.1), \
            f"Training features not centred after scaling: mean = {train_mean_after[:3]}"

    def test_no_data_leakage_dates(self):
        """Train dates must all be before validation and test dates."""
        from app.preprocessing.pipeline import prepare_trend_data
        data = prepare_trend_data(self.df)
        if len(data["dates_train"]) and len(data["dates_val"]):
            assert data["dates_train"][-1] < data["dates_val"][0], \
                "Training dates overlap with validation dates — data leakage!"
        if len(data["dates_val"]) and len(data["dates_test"]):
            assert data["dates_val"][-1] < data["dates_test"][0], \
                "Validation dates overlap with test dates — data leakage!"


# ── Volatility model tests ─────────────────────────────────────────────────────

class TestVolatilityModels:
    def setup_method(self):
        self.df = make_ohlcv(500)
        import sys; sys.path.insert(0, ".")
        from app.features.engineering import build_features
        df_feat = build_features(self.df)
        self.log_returns = df_feat["log_return"].dropna().values

    def test_garch_produces_positive_volatility(self):
        from app.models.volatility_models import fit_garch
        result = fit_garch(self.log_returns)
        assert result["vol_1d_ann"] > 0
        assert result["vol_5d_ann"] > 0

    def test_naive_baseline(self):
        from app.models.volatility_models import naive_persistence_vol
        result = naive_persistence_vol(self.log_returns)
        assert result["vol_1d_ann"] > 0

    def test_moving_average_baseline(self):
        from app.models.volatility_models import moving_average_vol
        result = moving_average_vol(self.log_returns)
        assert result["vol_1d_ann"] > 0


# ── Evaluation metrics tests ───────────────────────────────────────────────────

class TestEvaluationMetrics:
    def test_classification_metrics(self):
        from app.evaluation.metrics import classification_metrics
        y_true = np.array([0, 1, 2, 0, 1, 2])
        y_pred = np.array([0, 1, 2, 1, 1, 0])
        m = classification_metrics(y_true, y_pred)
        assert 0 <= m["accuracy"] <= 1
        assert "confusion_matrix" in m
        assert "f1_macro" in m

    def test_rmse_mae_qlike(self):
        from app.evaluation.metrics import mae, qlike, rmse
        y_true = np.array([0.01, 0.02, 0.015])
        y_pred = np.array([0.011, 0.019, 0.016])
        assert rmse(y_true, y_pred) > 0
        assert mae(y_true, y_pred) > 0
        # QLIKE is defined (no division by zero)
        assert qlike(y_true, y_pred) > 0


# ── CSV validation tests ───────────────────────────────────────────────────────

class TestCSVValidation:
    def test_valid_csv(self):
        from app.data.fetcher import validate_csv
        df = pd.DataFrame({
            "Date": pd.date_range("2020-01-01", periods=100, freq="B").strftime("%Y-%m-%d"),
            "Open": np.random.uniform(100, 200, 100),
            "High": np.random.uniform(200, 210, 100),
            "Low":  np.random.uniform(90, 100, 100),
            "Close": np.random.uniform(100, 200, 100),
            "Volume": np.random.randint(1000, 10000, 100),
        })
        cleaned, warnings = validate_csv(df)
        assert len(cleaned) == 100

    def test_missing_column_raises(self):
        from app.data.fetcher import validate_csv
        df = pd.DataFrame({"Date": ["2020-01-01"], "Open": [100]})
        with pytest.raises(ValueError, match="missing required columns"):
            validate_csv(df)

    def test_duplicate_dates_removed(self):
        from app.data.fetcher import validate_csv
        df = make_ohlcv(51).reset_index()
        df = pd.concat([df.iloc[[0]], df], ignore_index=True)
        cleaned, warnings = validate_csv(df)
        assert len(cleaned) == 51
        assert not cleaned.index.duplicated().any()
        assert any("duplicate" in w.lower() for w in warnings)


@pytest.mark.asyncio
async def test_market_indicators_include_volume_change(monkeypatch):
    from app.api import market

    raw_df = make_ohlcv(100)
    monkeypatch.setattr(market, "fetch_ohlcv", lambda *_args, **_kwargs: raw_df)

    response = await market.get_indicators("TEST", limit=50)
    expected = round(float(raw_df["Volume"].pct_change().iloc[-1]), 6)

    assert response["data"][-1]["volume_change"] == pytest.approx(expected)


@pytest.mark.asyncio
async def test_zero_volume_transitions_produce_finite_json_and_forecasts(monkeypatch):
    import json
    from app.api import forecast, market
    from app.preprocessing.pipeline import prepare_trend_data

    raw_df = make_ohlcv(120)
    raw_df.iloc[80, raw_df.columns.get_loc("Volume")] = 0.0
    raw_df.iloc[118, raw_df.columns.get_loc("Volume")] = 0.0

    monkeypatch.setattr(market, "fetch_ohlcv", lambda *_args, **_kwargs: raw_df)
    monkeypatch.setattr(forecast, "fetch_ohlcv", lambda *_args, **_kwargs: raw_df)

    indicators = await market.get_indicators("ZEROVOL", limit=50)
    serialized = json.dumps(indicators, allow_nan=False)
    assert "inf" not in serialized.lower()
    assert indicators["data"][-1]["volume_change"] is None

    prep = prepare_trend_data(raw_df)
    assert np.isfinite(prep["X_train"]).all()
    assert np.isfinite(prep["X_test"]).all()

    trend_result = await forecast.trend_forecast("ZEROVOL", start=None)
    assert trend_result["ticker"] == "ZEROVOL"


@pytest.mark.asyncio
async def test_csv_upload_is_persisted_and_used_by_market_endpoints(monkeypatch, tmp_path):
    from app.api import dataset, forecast, market
    from app.data import upload_store

    monkeypatch.setattr(upload_store, "UPLOAD_DIR", tmp_path)
    raw_df = make_ohlcv(100).reset_index()
    csv = StringIO()
    raw_df.to_csv(csv, index=False)
    upload_file = UploadFile(
        filename="prices.csv",
        file=BytesIO(csv.getvalue().encode("utf-8")),
    )

    result = await dataset.upload_csv(upload_file, ticker="TESTUPLOAD")
    market_data = await market.get_market_data(
        "TESTUPLOAD", start=None, end=None, force_refresh=False
    )
    indicators = await market.get_indicators(
        "TESTUPLOAD", start=None, end=None, limit=50
    )
    quality = await dataset.data_quality("TESTUPLOAD", start=None)
    monkeypatch.setattr(
        market, "get_ticker_info",
        lambda _ticker: pytest.fail("Uploaded data should not require Yahoo metadata."),
    )
    summary = await market.get_summary("TESTUPLOAD")
    out_of_range_data = await market.get_market_data(
        "TESTUPLOAD", start="2024-01-01", end=None, force_refresh=False
    )
    trend_result = await forecast.trend_forecast("TESTUPLOAD", start=None)
    volatility_result = await forecast.volatility_forecast("TESTUPLOAD", start=None)

    assert result["rows"] == 100
    assert quality["source"] == "Uploaded CSV"
    assert market_data["source"] == "Uploaded CSV"
    assert indicators["source"] == "Uploaded CSV (computed locally)"
    assert market_data["data"][-1]["close"] == pytest.approx(raw_df["Close"].iloc[-1], abs=0.0001)
    assert indicators["rows"] == 50
    assert summary["source"] == "Uploaded CSV"
    assert out_of_range_data["rows"] == 100
    assert trend_result["ticker"] == "TESTUPLOAD"
    assert volatility_result["ticker"] == "TESTUPLOAD"


@pytest.mark.asyncio
async def test_model_comparison_job_reports_trained_and_pending_percentages(monkeypatch, tmp_path):
    import asyncio
    from fastapi import HTTPException
    from app.api import model as model_api
    from app.forecasting import orchestrator
    from app.models import trend_models

    monkeypatch.setattr(orchestrator, "MODELS_DIR", tmp_path)
    monkeypatch.setattr(trend_models, "MODELS_DIR", tmp_path)

    raw_df = make_ohlcv(140)
    monkeypatch.setattr(model_api, "fetch_ohlcv", lambda *_args, **_kwargs: raw_df)

    def fake_train_lstm(X_tr, y_tr, X_va=None, y_va=None, seq_len=20, epochs=20, on_epoch_progress=None):
        if on_epoch_progress is not None:
            on_epoch_progress(1, epochs)
            on_epoch_progress(epochs // 2, epochs)
            on_epoch_progress(epochs, epochs)
        return None, seq_len

    monkeypatch.setattr(orchestrator, "train_lstm", fake_train_lstm)

    progress_history = []
    original_emit = orchestrator._emit_progress

    def capture_emit(callback, step_id, status, progress, stage, detail=None):
        original_emit(callback, step_id, status, progress, stage, detail=detail)

    monkeypatch.setattr(orchestrator, "_emit_progress", capture_emit)

    start_payload = await model_api.start_model_comparison("JOBTEST")
    job_id = start_payload["job_id"]
    assert start_payload["status"] == "running"
    assert start_payload["progress"] + start_payload["pending"] == 100

    for _ in range(100):
        snapshot = await model_api.get_training_job_status(job_id)
        assert snapshot["progress"] + snapshot["pending"] == 100
        assert 0 <= snapshot["progress"] <= 100
        if progress_history:
            assert snapshot["progress"] >= progress_history[-1]
        progress_history.append(snapshot["progress"])
        if snapshot["status"] != "running":
            break
        await asyncio.sleep(0.05)

    final_snapshot = await model_api.get_training_job_status(job_id)
    assert final_snapshot["status"] == "completed"
    assert final_snapshot["progress"] == 100
    assert final_snapshot["pending"] == 0
    assert "logistic_regression" in final_snapshot["result"]["comparison"]
    assert "xgboost" in final_snapshot["result"]["comparison"]

    with pytest.raises(HTTPException) as exc_info:
        await model_api.get_training_job_status("missing-job-id")
    assert exc_info.value.status_code == 404


@pytest.mark.asyncio
async def test_live_market_news_parses_sorts_deduplicates_and_handles_outage(monkeypatch):
    from fastapi import HTTPException
    from app.api import news

    rss_cnbc = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>Central bank signals steady rates ahead</title>
        <description>&lt;p&gt;Bond yields eased after policy guidance.&lt;/p&gt;</description>
        <link>https://example.com/cnbc-rates</link>
        <pubDate>Wed, 16 Dec 2026 18:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""

    rss_et = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>NIFTY rallies on banking strength - Economic Times</title>
        <source url="https://economictimes.indiatimes.com">Economic Times</source>
        <description>&lt;a href="https://example.com"&gt;NIFTY rallies on banking strength&lt;/a&gt;</description>
        <link>https://example.com/et-nifty</link>
        <pubDate>Wed, 16 Dec 2026 19:30:00 GMT</pubDate>
      </item>
      <item>
        <title>Central bank signals steady rates ahead</title>
        <description>Duplicate headline across feeds.</description>
        <link>https://example.com/dup-rates</link>
        <pubDate>Wed, 16 Dec 2026 17:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""

    class FakeResponse:
        def __init__(self, text: str):
            self.text = text

        def raise_for_status(self):
            return None

    class FakeAsyncClient:
        def __init__(self, *_args, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url: str):
            if "cnbc.com" in url:
                return FakeResponse(rss_cnbc)
            return FakeResponse(rss_et)

    news._NEWS_CACHE.clear()
    monkeypatch.setattr(news.httpx, "AsyncClient", FakeAsyncClient)

    result = await news.get_market_news(category="all", limit=10, refresh=True)
    assert result["count"] == 2
    assert result["articles"][0]["title"] == "NIFTY rallies on banking strength"
    assert result["articles"][0]["source"] == "Economic Times"
    assert result["articles"][0]["summary"] == ""
    assert result["articles"][1]["title"] == "Central bank signals steady rates ahead"
    assert result["articles"][1]["summary"] == "Bond yields eased after policy guidance."

    with pytest.raises(HTTPException) as bad_cat:
        await news.get_market_news(category="invalid", limit=10, refresh=True)
    assert bad_cat.value.status_code == 400

    class FailingAsyncClient(FakeAsyncClient):
        async def get(self, url: str):
            raise RuntimeError("upstream unavailable")

    news._NEWS_CACHE.clear()
    monkeypatch.setattr(news.httpx, "AsyncClient", FailingAsyncClient)
    with pytest.raises(HTTPException) as outage:
        await news.get_market_news(category="all", limit=10, refresh=True)
    assert outage.value.status_code == 503


@pytest.mark.asyncio
async def test_fetch_ohlcv_omits_exclusive_end_cutoff_and_forwards_force_refresh(monkeypatch):
    from app.api import market
    from app.data import fetcher

    calls = []
    sample_df = make_ohlcv(60)

    def fake_download(ticker, **kwargs):
        calls.append((ticker, kwargs))
        return sample_df.copy()

    fetcher._cache.clear()
    monkeypatch.setattr(fetcher, "load_uploaded_ohlcv", lambda _t: None)
    monkeypatch.setattr(fetcher.yf, "download", fake_download)

    df_live = fetcher.fetch_ohlcv("LIVETEST", start="2026-12-01")
    assert len(df_live) == 60
    assert "end" not in calls[-1][1]

    fetcher.fetch_ohlcv("LIVETEST", start="2026-12-01", end="2026-12-16")
    assert calls[-1][1]["end"] == "2026-12-17"

    forwarded = []
    monkeypatch.setattr(market, "has_uploaded_ohlcv", lambda _t: False)
    monkeypatch.setattr(market, "get_ticker_info", lambda t: {"ticker": t, "name": t, "currency": "USD"})

    def fake_fetch(ticker, start="2010-01-01", end=None, force_refresh=False):
        forwarded.append((ticker, force_refresh))
        return sample_df

    monkeypatch.setattr(market, "fetch_ohlcv", fake_fetch)
    await market.get_summary("LIVETEST", force_refresh=True)
    assert forwarded[-1] == ("LIVETEST", True)


class TestInvestmentDecision:
    @staticmethod
    def _trend(*probs):
        return {"all_models": {
            f"m{i}": {"label": max(p, key=p.get), "probabilities": p} for i, p in enumerate(probs)
        } | {"lstm": {"label": "N/A", "probabilities": {}}}}

    UP = {"UP": 0.6, "SIDEWAYS": 0.2, "DOWN": 0.2}
    DOWN = {"UP": 0.2, "SIDEWAYS": 0.2, "DOWN": 0.6}
    FLAT = {"UP": 0.3, "SIDEWAYS": 0.4, "DOWN": 0.3}

    def test_invest_when_models_lean_up_and_risk_normal(self):
        from app.forecasting.orchestrator import investment_decision
        r = investment_decision(self._trend(self.UP, self.UP, self.FLAT), {"volatility_regime": "NORMAL"})
        assert r["decision"] == "INVEST"
        assert r["models_used"] == ["m0", "m1", "m2"]  # untrained LSTM ignored

    def test_wait_when_up_but_high_risk(self):
        from app.forecasting.orchestrator import investment_decision
        assert investment_decision(self._trend(self.UP, self.UP), {"volatility_regime": "HIGH"})["decision"] == "WAIT"

    def test_avoid_when_models_lean_down(self):
        from app.forecasting.orchestrator import investment_decision
        assert investment_decision(self._trend(self.DOWN, self.DOWN, self.UP), None)["decision"] == "AVOID"

    def test_wait_when_models_disagree(self):
        from app.forecasting.orchestrator import investment_decision
        assert investment_decision(self._trend(self.UP, self.DOWN, self.FLAT), {"volatility_regime": "LOW"})["decision"] == "WAIT"

    def test_na_without_trained_models(self):
        from app.forecasting.orchestrator import investment_decision
        assert investment_decision({"all_models": {}}, None)["decision"] == "N/A"


class TestVolatilityEvaluation:
    def test_scores_garch_and_baselines_on_holdout(self):
        from app.models.volatility_models import evaluate_volatility_models
        rng = np.random.default_rng(0)
        r = rng.normal(0, 0.01, 2000)
        out = evaluate_volatility_models(r)
        assert set(out) == {"garch", "naive_persistence", "moving_average"}
        for m in out.values():
            assert "error" not in m and m["test_days"] == 300
            assert m["rmse"] > 0 and m["mae"] > 0 and np.isfinite(m["qlike"])

    def test_forecast_uses_only_past_returns(self):
        from app.models.volatility_models import evaluate_volatility_models
        rng = np.random.default_rng(1)
        r = rng.normal(0, 0.01, 2000)
        shocked = r.copy(); shocked[-1] = 0.5  # a huge move on the final day only
        a, b = evaluate_volatility_models(r), evaluate_volatility_models(shocked)
        # the final day's error grows, but no forecast may "see" it: MA error changes only via that one day
        assert b["moving_average"]["mae"] > a["moving_average"]["mae"]
        pred = np.std(r[-21:-1])  # last-day MA forecast must come from the 20 earlier days only
        expected = (abs(0.5 - pred) - abs(abs(r[-1]) - pred)) / 300
        assert abs((b["moving_average"]["mae"] - a["moving_average"]["mae"]) - expected) < 1e-6

    def test_short_history_rejected(self):
        from app.models.volatility_models import evaluate_volatility_models
        with pytest.raises(ValueError):
            evaluate_volatility_models(np.zeros(100))


class TestRiskModel:
    @staticmethod
    def _clustered_ohlcv(n=2500, seed=0):
        # volatility switches between calm and stormy blocks, so future risk is learnable
        rng = np.random.default_rng(seed)
        sigma = np.repeat(rng.choice([0.007, 0.025], size=n // 50 + 1), 50)[:n]
        close = 100 * np.exp(np.cumsum(rng.normal(0, sigma)))
        idx = pd.bdate_range("2010-01-01", periods=n)
        return pd.DataFrame({"Open": close, "High": close * (1 + sigma), "Low": close * (1 - sigma),
                             "Close": close, "Volume": rng.integers(1e6, 2e6, n)}, index=idx)

    def test_train_scores_holdout_and_beats_baseline(self, tmp_path, monkeypatch):
        import app.models.risk_model as rm
        monkeypatch.setattr(rm, "MODEL_PATH", lambda t: tmp_path / f"{t}.pkl")
        out = rm.train_risk_model("SYN", self._clustered_ohlcv())
        assert out["risk_model"]["confusion_labels"] == ["LOW", "HIGH"]
        assert out["risk_model"]["accuracy"] > out["risk_baseline"]["accuracy"]
        pred = rm.predict_risk("SYN", self._clustered_ohlcv())
        assert pred["label"] in ("LOW", "HIGH") and 0 <= pred["probability_high"] <= 1

    def test_target_uses_future_window_only(self):
        from app.models.risk_model import HORIZON, build_risk_features
        d = build_risk_features(self._clustered_ohlcv(600))
        assert d["target"].iloc[-HORIZON:].isna().all()  # no label without a full future window

    def test_decision_uses_risk_model_over_garch(self):
        from app.forecasting.orchestrator import investment_decision
        up = {"UP": 0.6, "SIDEWAYS": 0.2, "DOWN": 0.2}
        trend = {"all_models": {"a": {"label": "UP", "probabilities": up}, "b": {"label": "UP", "probabilities": up}}}
        high = {"label": "HIGH", "probability_high": 0.8}
        low = {"label": "LOW", "probability_high": 0.2}
        assert investment_decision(trend, {"volatility_regime": "NORMAL", "risk_20d": high})["decision"] == "WAIT"
        assert investment_decision(trend, {"volatility_regime": "HIGH", "risk_20d": low})["decision"] == "INVEST"
