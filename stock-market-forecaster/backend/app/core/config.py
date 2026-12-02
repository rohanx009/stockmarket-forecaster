"""Application configuration via environment variables."""
from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DEBUG: bool = False
    LOG_LEVEL: str = "INFO"
    DATABASE_URL: str = "sqlite:///./forecaster.db"
    CACHE_TTL_SECONDS: int = 3600
    DATA_START_DATE: str = "2010-01-01"
    MAX_UPLOAD_SIZE_MB: int = 50


settings = Settings()
