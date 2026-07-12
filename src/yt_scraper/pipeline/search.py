"""Orchestrate search.list calls across regions."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Sequence

from yt_scraper.config import (
    DEFAULT_RELEVANCE_LANGUAGE,
    SEARCH_MAX_PAGES,
)


def search_candidates(
    client,
    query: str,
    regions: Sequence[str],
    days: int,
    max_pages_per_region: int = SEARCH_MAX_PAGES,
) -> list[str]:
    """Run search.list for each region, return deduplicated video IDs."""
    published_after = (
        datetime.now(timezone.utc) - timedelta(days=days)
    ).isoformat().replace("+00:00", "Z")

    seen: set[str] = set()
    ordered: list[str] = []
    for region in regions:
        lang = DEFAULT_RELEVANCE_LANGUAGE.get(region, "en")
        ids = client.search(
            query=query,
            region_code=region,
            relevance_language=lang,
            published_after=published_after,
            max_pages=max_pages_per_region,
        )
        for vid in ids:
            if vid not in seen:
                seen.add(vid)
                ordered.append(vid)
    return ordered
