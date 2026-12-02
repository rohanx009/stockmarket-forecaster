"""SQLAlchemy async session and database initialisation."""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

# Convert sqlite:/// → sqlite+aiosqlite:///
_url = settings.DATABASE_URL.replace("sqlite:///", "sqlite+aiosqlite:///", 1)
engine = create_async_engine(_url, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def init_db() -> None:
    from app.database import models  # noqa: F401 — registers table metadata
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
