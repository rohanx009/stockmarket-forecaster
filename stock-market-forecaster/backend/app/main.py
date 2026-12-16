"""
Stock Market Trend & Volatility Forecaster — FastAPI Backend
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.database.session import init_db
from app.api import health, market, forecast, model, dataset, news

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL, "INFO"),
    format="%(asctime)s | %(levelname)-8s | %(name)s — %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting up — initialising database …")
    await init_db()
    logger.info("Database ready.")
    yield
    logger.info("Shutting down.")


app = FastAPI(
    title="Stock Market Forecaster API",
    description="Trend classification and volatility forecasting using real historical data.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(health.router, prefix="/api", tags=["Health"])
app.include_router(market.router, prefix="/api/market", tags=["Market Data"])
app.include_router(dataset.router, prefix="/api/dataset", tags=["Dataset"])
app.include_router(model.router, prefix="/api/model", tags=["Models"])
app.include_router(forecast.router, prefix="/api/forecast", tags=["Forecast"])
app.include_router(news.router, prefix="/api/news", tags=["News"])


@app.get("/", include_in_schema=False)
async def root():
    return {"message": "Stock Market Forecaster API — visit /docs for Swagger UI"}
