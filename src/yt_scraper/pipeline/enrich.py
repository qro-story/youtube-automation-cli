"""Enrich video IDs with metadata from videos.list, with cache."""

from __future__ import annotations

import re
from typing import Sequence

from yt_scraper.cache import Cache
from yt_scraper.config import CACHE_TTL

_DURATION_RE = re.compile(
    r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"
)


def parse_iso8601_duration(s: str) -> int:
    """Parse 'PT1H2M3S' style duration to total seconds."""
    m = _DURATION_RE.fullmatch(s)
    if not m:
        return 0
    hours = int(m.group(1) or 0)
    minutes = int(m.group(2) or 0)
    seconds = int(m.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def _normalize_video(item: dict) -> dict:
    """Convert raw API video item into pipeline-friendly dict."""
    snippet = item["snippet"]
    stats = item.get("statistics", {})
    return {
        "video_id": item["id"],
        "channel_id": snippet["channelId"],
        "duration_seconds": parse_iso8601_duration(item["contentDetails"]["duration"]),
        "stats": {
            "views": int(stats.get("viewCount", 0)),
            "likes": int(stats.get("likeCount", 0)),
            "comments": int(stats.get("commentCount", 0)),
        },
        "published_at": snippet["publishedAt"],
        "title": snippet["title"],
        "channel_title": snippet["channelTitle"],
        "thumbnail_url": snippet.get("thumbnails", {}).get("high", {}).get("url", ""),
        "description": snippet.get("description", ""),
    }


def enrich_videos(client, cache: Cache, video_ids: Sequence[str]) -> list[dict]:
    """Fetch metadata for each video ID, using cache when fresh."""
    results: list[dict] = []
    missing: list[str] = []

    for vid in video_ids:
        cached = cache.get("video_stats", vid)
        if cached is not None:
            results.append(cached)
        else:
            missing.append(vid)

    if missing:
        api_items = client.videos(missing)
        for item in api_items:
            normalized = _normalize_video(item)
            cache.set(
                "video_stats",
                normalized["video_id"],
                normalized,
                ttl=CACHE_TTL["video_stats"],
            )
            results.append(normalized)

    return results
