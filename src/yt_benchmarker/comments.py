"""Fetch YouTube top comments per video with caching."""

from __future__ import annotations

from typing import Iterable

from yt_scraper.cache import Cache
from yt_benchmarker.config import CACHE_TTL


def normalize_comment_thread(thread: dict) -> dict:
    """Extract relevant fields from a raw commentThread item."""
    top = thread.get("snippet", {}).get("topLevelComment", {}).get("snippet", {})
    return {
        "author": top.get("authorDisplayName", ""),
        "text": top.get("textDisplay", ""),
        "like_count": int(top.get("likeCount", 0)),
        "published_at": top.get("publishedAt", ""),
    }


def fetch_comments(
    video_ids: Iterable[str],
    client,
    max_per_video: int,
    cache: Cache,
) -> dict[str, list[dict]]:
    """Return {video_id: [normalized_comment, ...]}.

    Cache key includes max_per_video so changing it invalidates appropriately.
    """
    namespace = f"comments:max{max_per_video}"
    results: dict[str, list[dict]] = {}

    for vid in video_ids:
        cached = cache.get(namespace, vid)
        if cached is not None:
            results[vid] = cached
            continue

        threads = client.comment_threads(video_id=vid, max_results=max_per_video)
        normalized = [normalize_comment_thread(t) for t in threads]
        cache.set(namespace, vid, normalized, ttl=CACHE_TTL["comments"])
        results[vid] = normalized

    return results
