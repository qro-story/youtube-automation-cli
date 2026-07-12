"""Channel-relative outlier scoring with fallback."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Sequence

from yt_scraper.cache import Cache
from yt_scraper.config import (
    CACHE_TTL,
    CHANNEL_AVG_EXCLUDE_DAYS,
    CHANNEL_AVG_SAMPLE_SIZE,
)


def _prefetch_channel_metadata(client, cache: Cache, channel_ids: list[str]) -> None:
    """Batch-fetch channel metadata for IDs not already cached."""
    missing = [cid for cid in channel_ids if cache.get("channel_metadata", cid) is None]
    if not missing:
        return
    items = client.channels(list(set(missing)))
    seen_ids: set[str] = set()
    for item in items:
        cid = item["id"]
        seen_ids.add(cid)
        meta = {
            "subscriber_count": int(item.get("statistics", {}).get("subscriberCount", 0)),
            "channel_title": item.get("snippet", {}).get("title", "(unknown)"),
            "uploads_playlist": item.get("contentDetails", {})
                .get("relatedPlaylists", {}).get("uploads"),
        }
        cache.set("channel_metadata", cid, meta, ttl=CACHE_TTL["channel_metadata"])
    # Mark unreturned IDs (deleted channels?) with empty metadata so we don't re-try
    for cid in missing:
        if cid not in seen_ids and cache.get("channel_metadata", cid) is None:
            empty_meta = {
                "subscriber_count": 0,
                "channel_title": "(unknown)",
                "uploads_playlist": None,
            }
            cache.set("channel_metadata", cid, empty_meta, ttl=CACHE_TTL["channel_metadata"])


def _ensure_channel_metadata(client, cache: Cache, channel_id: str) -> dict:
    """Return cached channel metadata, fetching if missing."""
    cached = cache.get("channel_metadata", channel_id)
    if cached is not None:
        return cached
    items = client.channels([channel_id])
    if not items:
        meta = {"subscriber_count": 0, "channel_title": "(unknown)", "uploads_playlist": None}
    else:
        item = items[0]
        meta = {
            "subscriber_count": int(item.get("statistics", {}).get("subscriberCount", 0)),
            "channel_title": item.get("snippet", {}).get("title", "(unknown)"),
            "uploads_playlist": item.get("contentDetails", {})
                .get("relatedPlaylists", {}).get("uploads"),
        }
    cache.set("channel_metadata", channel_id, meta, ttl=CACHE_TTL["channel_metadata"])
    return meta


def compute_channel_avg_views(
    client,
    cache: Cache,
    channel_id: str,
    now_iso: str | None = None,
) -> int | None:
    """Return average view count of channel's recent uploads, excluding videos
    posted within the last `CHANNEL_AVG_EXCLUDE_DAYS` days. Returns None if
    fetching fails."""
    cached = cache.get("channel_recent_avg", channel_id)
    if cached is not None:
        return cached.get("avg_views")

    meta = _ensure_channel_metadata(client, cache, channel_id)
    uploads = meta.get("uploads_playlist")
    if not uploads:
        return None

    items = client.playlist_items(uploads, max_results=CHANNEL_AVG_SAMPLE_SIZE)
    now = (
        datetime.fromisoformat(now_iso.replace("Z", "+00:00"))
        if now_iso
        else datetime.now(timezone.utc)
    )
    cutoff = now - timedelta(days=CHANNEL_AVG_EXCLUDE_DAYS)

    eligible_ids = []
    for it in items:
        snippet = it.get("snippet", {})
        published = datetime.fromisoformat(
            snippet.get("publishedAt", "").replace("Z", "+00:00")
        )
        if published <= cutoff:
            vid = snippet.get("resourceId", {}).get("videoId")
            if vid:
                eligible_ids.append(vid)

    if not eligible_ids:
        cache.set("channel_recent_avg", channel_id, {"avg_views": 0},
                  ttl=CACHE_TTL["channel_recent_avg"])
        return 0

    api_items = client.videos(eligible_ids)
    total = sum(int(v.get("statistics", {}).get("viewCount", 0)) for v in api_items)
    avg = total // len(api_items) if api_items else 0
    cache.set("channel_recent_avg", channel_id, {"avg_views": avg},
              ttl=CACHE_TTL["channel_recent_avg"])
    return avg


def _engagement_rate(stats: dict) -> float:
    views = stats.get("views", 0)
    if views == 0:
        return 0.0
    return (stats.get("likes", 0) + stats.get("comments", 0)) / views


def score_candidates(
    client,
    cache: Cache,
    candidates: Sequence[dict],
) -> list[dict]:
    """Compute outlier scores and return candidates sorted by score (descending)."""
    _prefetch_channel_metadata(client, cache, [c["channel_id"] for c in candidates])
    scored: list[dict] = []
    for c in candidates:
        channel_id = c["channel_id"]
        meta = _ensure_channel_metadata(client, cache, channel_id)
        avg = compute_channel_avg_views(client, cache, channel_id)

        views = c["stats"]["views"]
        subscribers = meta["subscriber_count"]

        if avg and avg > 0:
            score = views / avg
            method = "channel_relative"
        else:
            score = views / max(subscribers, 1000)
            method = "fallback_performance_index"

        c_with_score = dict(c)
        c_with_score["channel_title"] = meta["channel_title"]
        c_with_score["subscriber_count"] = subscribers
        c_with_score["scores"] = {
            "outlier_score": score,
            "score_method": method,
            "channel_recent_avg_views": avg if method == "channel_relative" else None,
            "engagement_rate": _engagement_rate(c["stats"]),
        }
        scored.append(c_with_score)

    scored.sort(key=lambda x: x["scores"]["outlier_score"], reverse=True)
    return scored
