# Model and Training Guide

This guide describes how the application currently obtains data, creates features, trains its models, produces forecasts, and presents evaluation results. It documents the implementation in this repository; it is not a claim that the models are profitable or that their predictions will be correct.

## Contents

1. [System overview](#system-overview)
2. [Data sources and upload workflow](#data-sources-and-upload-workflow)
3. [Feature engineering and prediction targets](#feature-engineering-and-prediction-targets)
4. [Preprocessing and chronological splits](#preprocessing-and-chronological-splits)
5. [Trend classification models](#trend-classification-models)
6. [Volatility models](#volatility-models)
7. [Training and evaluation workflow](#training-and-evaluation-workflow)
8. [How forecasts are generated](#how-forecasts-are-generated)
9. [Persistence and retraining](#persistence-and-retraining)
10. [How to use the model in the application](#how-to-use-the-model-in-the-application)
11. [Limitations and interpretation](#limitations-and-interpretation)
12. [Relevant code](#relevant-code)

## System overview

The application has a React + TypeScript frontend and a FastAPI backend. The backend downloads or loads OHLCV price history, computes indicators, trains or loads models, and returns JSON results to the frontend.

```text
Yahoo Finance ──┐
                ├─> shared OHLCV fetcher ─> features/targets ─> train or forecast ─> API
Uploaded CSV ───┘                                                        │
                                                                         └─> dashboard pages
```

The selected ticker is passed to the backend for each request. When that ticker has a saved CSV upload, that upload takes precedence over Yahoo Finance. Otherwise, the backend uses Yahoo Finance. No simulated market data is used by the production data-fetching path; synthetic data in the test suite is only test input.

The main stages are:

1. Obtain daily open, high, low, close, and volume values.
2. Sort and validate the observations.
3. Calculate returns and technical indicators from historical prices.
4. Create next-session trend labels or future volatility targets for training.
5. Remove rows that do not have all required features/targets.
6. Split remaining rows chronologically, fit feature scaling on the training portion, and train the selected models.
7. Save trained model artifacts locally and evaluate predictions on the held-out chronological test portion.
8. Reuse artifacts for trend predictions; calculate volatility forecasts from current history and optionally use a trained volatility LSTM.

## Data sources and upload workflow

### Yahoo Finance

For tickers without an upload, `fetch_ohlcv` downloads historical daily data with `yfinance`. The default start date is configured as `2010-01-01`; the end date defaults to the current date. Provider responses are cached in memory using a time-to-live configured by `CACHE_TTL_SECONDS` (default: 3,600 seconds). Yahoo Finance availability, symbol support, and rate limits depend on the external provider and network access.

At least 50 rows are required by the fetcher for Yahoo Finance data. The default ticker list includes NIFTY 50, selected Indian equities, the S&P 500, and selected US equities. Other Yahoo-compatible symbols may be passed to the API.

### Uploading a CSV

On **Dataset explorer**:

1. Select the ticker the CSV should be associated with.
2. Upload a `.csv` file of no more than 50 MB.
3. Include these columns: `Date`, `Open`, `High`, `Low`, `Close`, `Volume`. Column names are normalized for case and spaces.
4. Provide at least 50 rows after cleaning.

The backend parses dates, sorts rows, removes duplicate dates (keeping the last row for a date), and converts the OHLCV fields to numeric values. It reports warnings for missing values and invalid OHLC bounds. Rows with a missing or non-positive close are removed when missing OHLCV values are found; other missing OHLCV values can remain, so review the quality report and warnings before training.

The cleaned data is saved locally under `backend/uploaded_datasets/`, using a ticker-derived filename. It is not stored in the SQL database. The upload replaces the existing upload for that ticker. The shared fetcher then uses the upload for dataset quality, market data, summaries, indicators, model training, and forecasts. A requested date range filters an upload when it overlaps; if it does not overlap, the full upload is returned so a historical CSV is still usable with pages that request a recent window.

Use **Use Yahoo Finance data** in Dataset explorer to delete the ticker's upload and return to the Yahoo Finance source. The uploaded file and the generated model artifacts are separate: changing or deleting an upload does not automatically delete models that were trained earlier.

## Feature engineering and prediction targets

Features are calculated in [engineering.py](./backend/app/features/engineering.py) from the OHLCV observations, in date order. No future price is used to calculate input features. Rolling indicators naturally produce missing values at the beginning of a series.

| Feature | Calculation or meaning |
|---|---|
| `daily_return` | Close percentage change from the prior observation |
| `log_return` | Natural log of current close divided by prior close |
| `sma_5`, `sma_10`, `sma_20`, `sma_50` | Simple moving averages of close |
| `ema_12`, `ema_26` | Exponential moving averages of close |
| `rsi_14` | 14-observation rolling average gains/losses transformed to the 0–100 RSI scale |
| `macd` | EMA 12 minus EMA 26 |
| `macd_signal` | 9-span EMA of MACD |
| `macd_hist` | MACD minus its signal line |
| `bb_upper`, `bb_lower` | 20-observation close average plus/minus two rolling standard deviations |
| `bb_width` | Upper band minus lower band, divided by the 20-observation average |
| `vol_5`, `vol_20` | Rolling standard deviation of log returns |
| `vol_5_ann`, `vol_20_ann` | The corresponding rolling volatility multiplied by √252 |
| `volume_change` | Percentage change in volume |
| `volume_ma20` | 20-observation rolling average volume; calculated for analysis, not included in the classifier feature list |

The 18 classifier input features are `daily_return`, `log_return`, `sma_5`, `sma_10`, `sma_20`, `sma_50`, `ema_12`, `ema_26`, `rsi_14`, `macd`, `macd_signal`, `macd_hist`, `bb_upper`, `bb_lower`, `bb_width`, `vol_5`, `vol_20`, and `volume_change`. The volatility LSTM adds `vol_5_ann` and `vol_20_ann`, for 20 input features.

### Trend classification target

The target for each date is based on the following observation's close return:

- `UP` (class 2): next-observation return is greater than **+0.3%**.
- `DOWN` (class 0): next-observation return is less than **−0.3%**.
- `SIDEWAYS` (class 1): next-observation return is between those thresholds, inclusive.

The final observation has no known next return, so its label is missing and it is excluded from training. This is a one-observation-ahead target; the data is daily, so it normally represents the next trading observation.

### Volatility training targets

The feature pipeline also defines:

- `target_vol_1d`: absolute log return of the next observation.
- `target_vol_5d`: five-observation rolling standard deviation shifted to represent a future window.

The current volatility LSTM is trained on `target_vol_1d`; the five-observation target is constructed but not used by that training call.

## Preprocessing and chronological splits

For trend training, the backend builds features and drops rows with a missing classifier feature or trend label. For volatility training, it drops rows missing any of the volatility input features or either defined volatility target.

The remaining rows are kept in chronological order and divided as follows:

| Portion | Share | Purpose |
|---|---:|---|
| Training | 70% | Fit models and the scaler |
| Validation | 15% | Validation input; supplied to XGBoost and LSTM |
| Test | 15% | Report final classification metrics |

`StandardScaler` is fit on the training features only; validation and test features are transformed using that fitted scaler. This avoids fitting the scaler on the held-out test period. Because the first 50-observation moving average and other rolling features require history, the number of usable training examples can be substantially less than the number of uploaded rows. A 50-row file is only the ingestion minimum, not a guarantee of a useful training set.

The validation data is not used identically by every model. Logistic Regression and Random Forest receive validation arrays through the shared training interface but do not use them in their current fitting functions. XGBoost receives a validation evaluation set, but the code does not configure early stopping. LSTM training uses validation sequences when enough validation observations exist.

## Trend classification models

The trend training routine fits four classifiers and a naive baseline.

### Logistic Regression

- Multinomial logistic regression using the `lbfgs` solver.
- `max_iter=1000`, regularization parameter `C=0.5`.
- Uses balanced class weights so less frequent trend labels have more influence.
- Returns the class with the highest predicted probability and the three class probabilities (when all classes are represented by the fitted estimator).

### Random Forest

- 200 decision trees, maximum depth 10.
- Uses balanced class weights.
- Fixed `random_state=42` and `n_jobs=-1`.
- The forecast probability is taken from the forest's `predict_proba` output.

### XGBoost

- 300 boosting rounds, maximum depth 5, learning rate 0.05.
- Uses 0.8 row subsampling and 0.8 column subsampling.
- Applies balanced per-class sample weights.
- Uses `mlogloss` as its evaluation metric and supplies the validation set to `fit`.
- Uses `random_state=42`.

### LSTM trend classifier

The LSTM converts the feature rows into overlapping sequences of 20 observations. The network has:

1. LSTM layer with 64 units and sequence output.
2. Dropout of 0.2.
3. LSTM layer with 32 units.
4. Dropout of 0.2.
5. Dense layer with 32 ReLU units.
6. Dense layer with three softmax outputs.

It uses Adam with learning rate 0.001, sparse categorical cross-entropy, batch size 32, and class weights. The orchestrator requests 20 epochs; early stopping uses patience 5 and restores the best weights. TensorFlow is an optional runtime dependency for this model; if importing TensorFlow fails, the LSTM is skipped and the other trend models can still be returned.

### Naive trend baseline

The baseline always predicts the most common label in the training portion. It is evaluated on the same held-out test portion as the classifiers and provides a basic comparison point.

## Volatility models

The application combines fitted GARCH output, optional LSTM output, and two historical baselines. Its API does not expose a test-set comparison of volatility RMSE, MAE, or QLIKE at this time.

### GARCH(1,1)

`fit_garch` multiplies log returns by 100 for numerical stability and fits an ARCH-family GARCH model with `p=1`, `q=1`, and a normal error distribution. It forecasts five steps of variance, converts the scaled variance back, and annualizes standard deviation using √252. The output includes one-day and five-day annualized volatility, daily volatility, AIC, BIC, and fitted parameters.

If GARCH fitting raises an exception, the implementation logs a warning and substitutes historical standard deviation over the most recent 20 log returns (annualized by √252) for both the one-day and five-day values. The response identifies this as historical volatility and includes the GARCH error.

### Volatility LSTM

The optional regression LSTM uses the 20 volatility input features described above. It has two LSTM layers (64 and 32 units), dropout on the first recurrent output, and one linear output. It is trained with Adam, mean squared error, batch size 32, early stopping with patience 5, and a 20-observation sequence. The orchestrator requests 20 epochs.

When forecasting, a saved volatility LSTM and its scaler are loaded if available. The model predicts one-day volatility from the latest sequence. If it is unavailable, the response says “Model not trained” and the GARCH/baseline outputs remain available. An inference or scaler error is logged and the LSTM estimate is omitted.

### Historical baselines and regime

- **Naive persistence:** standard deviation of the latest five log returns, annualized by √252.
- **Moving average:** standard deviation of the latest 20 log returns, annualized by √252.
- **Volatility regime:** compares current annualized GARCH volatility with historical annualized volatility (up to 252 observations). It is `LOW` below 75% of the historical reference, `HIGH` above 150%, and `NORMAL` otherwise. With fewer than 252 returns, the current GARCH estimate is used as the historical reference.

The `best_vol_1d` and `best_vol_5d` fields currently use the GARCH result (including the historical-volatility fallback when fitting fails); they are not selected by a holdout performance comparison.

## Training and evaluation workflow

### From the user interface

1. Choose a ticker in the top navigation.
2. Optionally upload a CSV for that ticker in **Dataset explorer**. Confirm that the source and date range shown in the quality report are correct.
3. Open **Model comparison** and select **Evaluate [ticker]**. This request trains the trend classifiers and returns holdout metrics; it can take a few minutes, especially with TensorFlow installed.
4. Select **Train volatility models** to fit the volatility artifacts.
5. Open **Forecast analysis**. Trend forecasts use trained trend artifacts; the volatility forecast can use GARCH and baselines even without a trained volatility LSTM.

The frontend now links to Model comparison when a trend forecast returns `N/A` because no trained trend model is available.

### API endpoints

| Endpoint | Behavior |
|---|---|
| `POST /api/dataset/upload?ticker=AAPL` | Validate and persist a multipart CSV upload for a ticker |
| `DELETE /api/dataset/upload/AAPL` | Remove that upload so the ticker returns to Yahoo Finance |
| `GET /api/dataset/quality/AAPL` | Return OHLCV and feature quality diagnostics |
| `POST /api/model/train?ticker=AAPL&task=trend` | Train trend models |
| `POST /api/model/train?ticker=AAPL&task=volatility` | Fit volatility models |
| `POST /api/model/train?ticker=AAPL&task=all` | Run both training paths; `all` is the default |
| `GET /api/model/comparison/AAPL` | Train trend models and return their classification metrics |
| `GET /api/model/evaluation/AAPL?task=trend` | Train trend models and return evaluation output |
| `POST /api/forecast/trend?ticker=AAPL` | Load trend artifacts and return next-observation class predictions |
| `POST /api/forecast/volatility?ticker=AAPL` | Calculate current GARCH and baseline forecasts; optionally load the volatility LSTM |
| `POST /api/forecast/all?ticker=AAPL` | Return trend and volatility forecasts together |

The model training endpoint runs CPU-intensive training in a thread pool. It returns per-task errors in its result payload if training fails. The model comparison endpoint returns an HTTP error if comparison/training fails.

### Example PowerShell requests

Use `curl.exe` (rather than PowerShell's `curl` alias) when running these examples from Windows:

```powershell
# Upload a local OHLCV CSV and associate it with AAPL
curl.exe -F "file=@C:\data\AAPL.csv" "http://localhost:8000/api/dataset/upload?ticker=AAPL"

# Train the trend classifiers, then train volatility models if desired
curl.exe -X POST "http://localhost:8000/api/model/train?ticker=AAPL&task=trend"
curl.exe -X POST "http://localhost:8000/api/model/train?ticker=AAPL&task=volatility"

# Request current forecasts
curl.exe -X POST "http://localhost:8000/api/forecast/trend?ticker=AAPL"
curl.exe -X POST "http://localhost:8000/api/forecast/volatility?ticker=AAPL"
```

Omit the upload step to use Yahoo Finance, provided the backend has internet access. To stop using an uploaded CSV, call `DELETE /api/dataset/upload/AAPL` or use the Dataset explorer button.

### Training response contents

`POST /api/model/train` returns the ticker, requested task, overall status, and a `results` object. Trend results include training, validation, and test sample counts; the training and test periods; and per-model test metrics. Volatility results include the GARCH fit and baseline results, plus whether an LSTM was trained. When a task fails, its result contains an `error` field. A top-level `"completed"` status means the endpoint finished handling the request; inspect each result for task-specific errors.

Trend forecast responses contain the last trading date, forecast date, latest close, a selected `best_prediction`, and an `all_models` object. Each available classifier can return a label, integer label, confidence, and class probabilities. A missing model is reported in that model's entry rather than automatically trained.

Volatility forecast responses contain GARCH, LSTM (or not-trained note), naive and moving-average results, selected one-day and five-day annualized volatility values, the regime, and the historical annualized reference.

### Classification metrics

Classification results are calculated on the chronological test portion:

- **Accuracy:** fraction of test predictions equal to their labels.
- **Macro precision, recall, and F1:** calculate each class score separately and average the classes equally.
- **Weighted F1:** average per-class F1 weighted by each class's support.
- **Confusion matrix:** counts actual versus predicted labels for classes present in actual or predicted test labels.

No probability calibration is applied. The “best” trend forecast is the available classifier prediction with the highest returned confidence; this is a maximum-confidence selection, not a separately trained ensemble. Model comparison trains models when requested rather than loading and comparing a set of precomputed evaluation records. A walk-forward helper exists in the metrics module but is not called by the current API flow.

## How forecasts are generated

### Trend

The trend endpoint prepares the current ticker history, fits a scaler on the current history's training portion, loads any saved Logistic Regression, Random Forest, and XGBoost artifacts for that ticker, and predicts from the latest feature row. It loads an LSTM artifact if one exists and predicts from the latest 20 scaled feature rows.

If no classifier artifact exists, that model's response contains a “not trained” error. If none of the models returns a label, the endpoint still returns a response with `best_prediction.label` set to `N/A`; the endpoint does not automatically train the missing models.

### Volatility

The volatility endpoint recomputes returns from the currently selected dataset, fits GARCH on the full available return history, calculates historical baselines and the regime, and optionally loads a trained volatility LSTM. The output provides one-day and five-day annualized volatility estimates. The frontend converts annualized volatility into illustrative price ranges using:

```text
range = latest close × annualized volatility × √(horizon / 252)
```

The endpoint's `forecast_date` is currently calculated by adding one calendar day to the last observation. This is not a full exchange calendar calculation and may fall on a weekend or market holiday.

## Persistence and retraining

- **Market-data cache:** in-memory only; expires after the configured TTL.
- **Uploaded CSV:** saved locally under `backend/uploaded_datasets/`; persists across backend restarts and is ignored by Git.
- **Trend classifiers:** joblib `.pkl` files under the relative `trained_models/` directory.
- **LSTM models:** `.keras` files under the same relative directory.
- **Scalers:** trend and volatility scalers are saved as ticker-named joblib files.
- **SQL database:** initialized on application startup for the declared ORM tables, but the current dataset upload and model-training routes persist their artifacts in files rather than recording runs in those tables.

Model artifact filenames are based on the ticker, not a hash/version of the dataset. Replacing an upload does not automatically invalidate an existing model. After changing the data for a ticker, run **Evaluate** again to retrain the trend models and **Train volatility models** again to refresh the volatility LSTM/scaler. The trend forecast code refits a scaler from the current data when making a prediction; it does not load the saved trend scaler, so matching the saved model to the data it was trained on is especially important.

## How to use the model in the application

### Start the services

The Windows launcher is `run_project.bat`. For manual startup, use two terminals from the project directory:

```powershell
# Backend
Set-Location .\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

```powershell
# Frontend
Set-Location .\frontend
npm run dev
```

Open `http://localhost:5173`; the API documentation is at `http://localhost:8000/docs`. Yahoo Finance requests need internet access. CSV-based analysis uses the locally saved upload.

### Recommended CSV checks

- Use one ticker's data per upload and select that ticker before uploading.
- Use a unique date row per session, ascending or descending (the backend sorts it).
- Use numeric prices and volume, with positive closing prices.
- Check the Dataset explorer's missing-value and trend-label diagnostics before training.
- Prefer substantially more than the 50-row minimum for model training; rolling indicators, targets, and the chronological split reduce the usable sample size.

## Limitations and interpretation

- These are research and educational forecasts, not investment advice, guarantees, or trading instructions.
- The target classes are based on fixed ±0.3% next-observation thresholds. They do not model transaction costs, dividends, execution, or risk tolerance.
- Results depend on the input source, ticker, date range, data quality, regime changes, and model artifacts already present on disk.
- A chronological holdout is used, but the current API does not report a full repeated walk-forward backtest or persist a history of forecast-versus-actual results.
- The classifier probability with the highest confidence is displayed; it is not calibrated and should not be read as a guaranteed probability of profit.
- The Model comparison page reports classification metrics. Its volatility RMSE, MAE, and QLIKE columns are placeholders because the current comparison API does not provide those holdout metrics.
- The minimum accepted upload length is an ingestion threshold, not a guarantee that every model can be trained successfully on a short or poorly distributed dataset. Errors may occur if there are too few complete feature rows or training labels.
- Yahoo Finance can be unavailable or rate-limited. If that happens and no upload exists for the selected ticker, the API reports a data-provider error rather than generating substitute prices.
- Uploaded data without ticker metadata uses the ticker as its displayed name and defaults currency metadata to USD.

## Code navigation: where training happens

The training is not implemented in one file. The API accepts a request, the orchestrator coordinates data preparation and model fitting, specialized modules implement each estimator, and the evaluation module scores the held-out predictions.

### Trend training call path

When **Evaluate [ticker]** is clicked:

```text
ModelComparisonPage.loadComparison()
  → services/api.ts:getModelComparison()
  → api/model.py:model_comparison()
  → data/fetcher.py:fetch_ohlcv()
  → forecasting/orchestrator.py:train_all_trend_models()
  → preprocessing/pipeline.py:prepare_trend_data()
  → models/trend_models.py:train_*()
  → evaluation/metrics.py:classification_metrics()
  → trained model files are saved under trained_models/
```

`model_comparison()` trains the models as part of the request; it does not merely retrieve previously stored metrics. The lower-level `POST /api/model/train?ticker=...&task=trend` route reaches the same orchestrator through `train_models()`.

### Volatility training call path

When **Train volatility models** is clicked:

```text
ModelComparisonPage.trainVolatilityModels()
  → services/api.ts:trainModels(ticker, "volatility")
  → api/model.py:train_models()
  → forecasting/orchestrator.py:train_all_volatility_models()
  → preprocessing/pipeline.py:prepare_volatility_data()
  → models/volatility_models.py:fit_garch(), train_lstm_volatility(),
     naive_persistence_vol(), moving_average_vol()
```

GARCH and the baselines are fit/calculated during this call. The volatility LSTM and its scaler are saved when TensorFlow training succeeds. This training action does not calculate or display holdout regression metrics.

### Forecast call path

```text
ForecastPage
  → services/api.ts:getTrendForecast() / getVolatilityForecast()
  → api/forecast.py:trend_forecast() / volatility_forecast()
  → data/fetcher.py:fetch_ohlcv()
  → forecasting/orchestrator.py:forecast_trend() / forecast_volatility()
  → models/*:load model artifacts and calculate predictions
```

Forecast requests do not start trend training automatically. If trend artifacts are absent, the trend API returns model-level “not trained” information and an `N/A` best prediction. The page links to Model comparison so training can be run on the currently selected ticker's active data.

### File-by-file map

| What you want to inspect | File and starting function | What it does |
|---|---|---|
| Upload validation and activation | [DatasetExplorerPage.handleFile](./frontend/src/pages/DatasetExplorerPage.tsx#L87), [api.uploadCsv](./frontend/src/services/api.ts#L72), [dataset.upload_csv](./backend/app/api/dataset.py#L25) | Reads the file, submits it with the selected ticker, validates it, and saves it. |
| CSV cleaning and Yahoo download | [fetcher.fetch_ohlcv](./backend/app/data/fetcher.py#L30), [fetcher.validate_csv](./backend/app/data/fetcher.py#L147) | Selects uploaded versus Yahoo Finance data and normalizes uploaded OHLCV rows. |
| CSV persistence | [upload_store.save_uploaded_ohlcv](./backend/app/data/upload_store.py#L25), [upload_store.load_uploaded_ohlcv](./backend/app/data/upload_store.py#L49) | Writes and reads per-ticker uploaded data on disk. |
| Input indicators and labels | [engineering.build_features](./backend/app/features/engineering.py#L151), [engineering.add_trend_labels](./backend/app/features/engineering.py#L99), [engineering.add_volatility_targets](./backend/app/features/engineering.py#L124) | Creates the shared features, the next-session trend classes, and volatility targets. |
| Filtering, split, and scaling | [pipeline.prepare_trend_data](./backend/app/preprocessing/pipeline.py#L32), [pipeline.prepare_volatility_data](./backend/app/preprocessing/pipeline.py#L79) | Removes rows with missing training fields, makes chronological splits, and fits the scaler on training rows. |
| Trend model algorithms | [trend_models.train_logistic_regression](./backend/app/models/trend_models.py#L35), [trend_models.train_random_forest](./backend/app/models/trend_models.py#L46), [trend_models.train_xgboost](./backend/app/models/trend_models.py#L62), [trend_models.train_lstm](./backend/app/models/trend_models.py#L100) | Defines estimator configuration and calls each library's fit operation. |
| Volatility algorithms | [volatility_models.fit_garch](./backend/app/models/volatility_models.py#L17), [volatility_models.train_lstm_volatility](./backend/app/models/volatility_models.py#L71), [volatility_models.naive_persistence_vol](./backend/app/models/volatility_models.py#L128), [volatility_models.moving_average_vol](./backend/app/models/volatility_models.py#L139) | Fits GARCH and the volatility LSTM, and calculates the two historical baselines. |
| Model orchestration and artifact saving | [orchestrator.train_all_trend_models](./backend/app/forecasting/orchestrator.py#L48), [orchestrator.train_all_volatility_models](./backend/app/forecasting/orchestrator.py#L132) | Calls preprocessing and model fit functions, calculates holdout classifier metrics, and saves artifacts/scalers. |
| Trend artifact save/load and inference helpers | [trend_models.predict_sklearn](./backend/app/models/trend_models.py#L155), [trend_models.predict_lstm](./backend/app/models/trend_models.py#L167), [trend_models.save_sklearn_model](./backend/app/models/trend_models.py#L186), [trend_models.load_sklearn_model](./backend/app/models/trend_models.py#L192) | Converts model output to API prediction fields and persists/loads classifier artifacts. |
| Classification scoring | [metrics.classification_metrics](./backend/app/evaluation/metrics.py#L23) | Calculates accuracy, precision, recall, F1, and confusion matrices. |
| Training API entry points | [model.train_models](./backend/app/api/model.py#L22), [model.model_comparison](./backend/app/api/model.py#L95) | Receives training requests, dispatches CPU-heavy work to a thread pool, and returns results. |
| Forecast generation | [orchestrator.forecast_trend](./backend/app/forecasting/orchestrator.py#L166), [orchestrator.forecast_volatility](./backend/app/forecasting/orchestrator.py#L222) | Loads trend models, creates current trend output, and calculates current volatility estimates. |
| Forecast API entry points | [forecast.trend_forecast](./backend/app/api/forecast.py#L19), [forecast.volatility_forecast](./backend/app/api/forecast.py#L32) | Loads the current ticker data and calls the forecast orchestrator functions. |
| Frontend training controls | [ModelComparisonPage.loadComparison](./frontend/src/pages/ModelComparisonPage.tsx#L33), [ModelComparisonPage.trainVolatilityModels](./frontend/src/pages/ModelComparisonPage.tsx#L46) | Connects the Evaluate and Train volatility buttons to their API operations. |

### Reading a training implementation

For example, to follow Logistic Regression training:

1. Start at [`train_all_trend_models`](./backend/app/forecasting/orchestrator.py#L48). It gets the prepared arrays and invokes the Logistic Regression trainer.
2. Read [`prepare_trend_data`](./backend/app/preprocessing/pipeline.py#L32) to see how features become `X_train`, `y_train`, validation arrays, and test arrays.
3. Read [`train_logistic_regression`](./backend/app/models/trend_models.py#L35) to see class weighting and estimator parameters, then the `.fit()` call.
4. Return to the orchestrator to see model persistence, test predictions, and the call to [`classification_metrics`](./backend/app/evaluation/metrics.py#L23).

The other estimators follow the same orchestration/preparation path; their distinct algorithm settings and fitting code are in their respective functions in `trend_models.py` or `volatility_models.py`.
