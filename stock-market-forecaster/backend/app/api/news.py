"""Live financial news and investing feed endpoints."""
from __future__ import annotations

import asyncio
import datetime
from email.utils import parsedate_to_datetime
import html
import logging
import re
import threading
import xml.etree.ElementTree as ET
from typing import Optional

from cachetools import TTLCache
from fastapi import APIRouter, HTTPException, Query
import httpx

logger = logging.getLogger(__name__)
router = APIRouter()

_NEWS_CACHE: TTLCache = TTLCache(maxsize=16, ttl=600)
_NEWS_LOCK = threading.Lock()
_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"\s+")

FEED_SOURCES = [
    {
        "id": "cnbc_investing",
        "source": "CNBC Investing",
        "category": "investing",
        "category_label": "Investing",
        "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069",
    },
    {
        "id": "cnbc_markets",
        "source": "CNBC Markets",
        "category": "global",
        "category_label": "Global Markets",
        "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",
    },
    {
        "id": "et_markets",
        "source": "Economic Times",
        "category": "india",
        "category_label": "India Markets",
        "url": "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
    },
    {
        "id": "gnews_investing",
        "source": "Market Wire",
        "category": "investing",
        "category_label": "Investing",
        "url": "https://news.google.com/rss/search?q=stock+market+investing+when:7d&hl=en-US&gl=US&ceid=US:en",
    },
    {
        "id": "gnews_india",
        "source": "India Wire",
        "category": "india",
        "category_label": "India Markets",
        "url": "https://news.google.com/rss/search?q=NIFTY+OR+Sensex+stock+market+when:7d&hl=en-IN&gl=IN&ceid=IN:en",
    },
]

_VALID_CATEGORIES = {"all", "global", "india", "investing"}


def _clean_text(value: Optional[str]) -> str:
    if not value:
        return ""
    unescaped = html.unescape(value)
    stripped = _TAG_RE.sub(" ", unescaped)
    return _SPACE_RE.sub(" ", stripped).strip()


def _parse_pub_date(raw_date: Optional[str]) -> tuple[datetime.datetime, str]:
    if raw_date:
        try:
            dt = parsedate_to_datetime(raw_date.strip())
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=datetime.timezone.utc)
            utc_dt = dt.astimezone(datetime.timezone.utc)
            return utc_dt, utc_dt.isoformat().replace("+00:00", "Z")
        except (TypeError, ValueError):
            pass
    fallback = datetime.datetime.now(datetime.timezone.utc)
    return fallback, fallback.isoformat().replace("+00:00", "Z")


def _extract_image_url(item: ET.Element) -> Optional[str]:
    enclosure = item.find("enclosure")
    if enclosure is not None and enclosure.attrib.get("url"):
        mime = enclosure.attrib.get("type", "")
        if not mime or mime.startswith("image/"):
            return enclosure.attrib["url"]
    for elem in item:
        if elem.tag.endswith("content") or elem.tag.endswith("thumbnail"):
            url = elem.attrib.get("url")
            if url:
                return url
    return None


def _parse_rss_feed(xml_text: str, feed_meta: dict, max_per_feed: int = 12) -> list[dict]:
    root = ET.fromstring(xml_text)
    items = root.findall(".//item")
    parsed: list[dict] = []

    for item in items[:max_per_feed]:
        raw_title = _clean_text(item.findtext("title"))
        link = (item.findtext("link") or "").strip()
        if not raw_title or not link:
            continue

        source_el = item.find("source")
        publisher = _clean_text(source_el.text) if source_el is not None and source_el.text else feed_meta["source"]

        # Google News headlines append " - Publisher" at the end
        title = raw_title
        suffix = f" - {publisher}"
        if publisher and title.endswith(suffix) and len(title) > len(suffix) + 8:
            title = title[: -len(suffix)].strip()

        raw_desc = _clean_text(item.findtext("description"))
        if raw_desc.lower().startswith(title.lower()[:24]):
            summary = ""
        elif len(raw_desc) > 240:
            summary = f"{raw_desc[:240].rstrip(' .')}…"
        else:
            summary = raw_desc

        sort_dt, published_at = _parse_pub_date(item.findtext("pubDate"))
        parsed.append({
            "id": f"{feed_meta['id']}:{hash(link) & 0xFFFFFFFF:08x}",
            "title": title,
            "summary": summary,
            "url": link,
            "source": publisher,
            "category": feed_meta["category"],
            "category_label": feed_meta["category_label"],
            "published_at": published_at,
            "image_url": _extract_image_url(item),
            "_sort_ts": sort_dt.timestamp(),
        })

    return parsed


async def _fetch_single_feed(client: httpx.AsyncClient, feed_meta: dict) -> list[dict]:
    try:
        response = await client.get(feed_meta["url"])
        response.raise_for_status()
        return _parse_rss_feed(response.text, feed_meta)
    except Exception as exc:
        logger.warning("News feed '%s' failed: %s", feed_meta["id"], exc)
        return []


async def fetch_live_market_news(category: str = "all", limit: int = 12, force_refresh: bool = False) -> dict:
    selected_category = category.lower().strip()
    if selected_category not in _VALID_CATEGORIES:
        raise ValueError("category must be 'all', 'global', 'india', or 'investing'")

    cache_key = f"{selected_category}:{limit}"
    if not force_refresh:
        with _NEWS_LOCK:
            cached = _NEWS_CACHE.get(cache_key)
            if cached is not None:
                return cached

    sources = (
        FEED_SOURCES
        if selected_category == "all"
        else [s for s in FEED_SOURCES if s["category"] == selected_category]
    )

    headers = {"User-Agent": "Mozilla/5.0 (compatible; MarketSignalResearch/1.0)"}
    async with httpx.AsyncClient(timeout=7.5, follow_redirects=True, headers=headers) as client:
        batches = await asyncio.gather(*(_fetch_single_feed(client, src) for src in sources))

    combined = [article for batch in batches for article in batch]
    if not combined:
        raise RuntimeError("Live market news feeds are temporarily unavailable.")

    combined.sort(key=lambda item: item["_sort_ts"], reverse=True)

    seen_titles: set[str] = set()
    articles: list[dict] = []
    for item in combined:
        norm = re.sub(r"[^a-z0-9]+", " ", item["title"].lower()).strip()
        if norm in seen_titles:
            continue
        seen_titles.add(norm)
        item.pop("_sort_ts", None)
        articles.append(item)
        if len(articles) >= limit:
            break

    active_sources = sorted({article["source"] for article in articles})
    payload = {
        "category": selected_category,
        "count": len(articles),
        "sources": active_sources,
        "retrieved_at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "articles": articles,
    }
    with _NEWS_LOCK:
        _NEWS_CACHE[cache_key] = payload
    return payload


@router.get("/feed")
async def get_market_news(
    category: str = Query("all", description="'all' | 'global' | 'india' | 'investing'"),
    limit: int = Query(12, ge=1, le=40),
    refresh: bool = Query(False),
):
    """Return live stock-market and investing news articles from financial RSS feeds."""
    try:
        return await fetch_live_market_news(category=category, limit=limit, force_refresh=refresh)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
