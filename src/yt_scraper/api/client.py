"""YouTube Data API v3 wrapper with quota tracking and retry."""

from __future__ import annotations

import os
import time
from typing import Any, Callable

from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from yt_scraper.api.quota import QuotaTracker

_RETRY_DELAYS_S = [1, 2, 4]  # exponential backoff for 429
_TIMEOUT_S = 30


def build_service(api_key: str | None = None):
    """Construct the googleapiclient resource for YouTube Data API v3."""
    key = api_key or os.environ.get("YOUTUBE_API_KEY")
    if not key:
        raise RuntimeError(
            "YOUTUBE_API_KEY not set. Copy .env.example to .env and fill it in."
        )
    return build("youtube", "v3", developerKey=key, cache_discovery=False)


def _execute_with_retry(request_fn: Callable):
    """Execute a googleapiclient request, retrying on 429 with exponential backoff."""
    last_exc = None
    for attempt, delay in enumerate([0] + _RETRY_DELAYS_S):
        if delay:
            time.sleep(delay)
        try:
            return request_fn()
        except HttpError as e:
            status = getattr(e.resp, "status", None) if hasattr(e, "resp") else None
            if status == 429:
                last_exc = e
                continue
            # Non-retryable: re-raise immediately
            raise
        except TimeoutError as e:
            # network timeout: retry once total (so attempt 0 catches, attempt 1 retries)
            if attempt >= 1:
                raise
            last_exc = e
            continue
    raise last_exc  # type: ignore[misc]


class YouTubeClient:
    """Thin wrapper that charges quota and returns raw API responses."""

    def __init__(self, service, quota: QuotaTracker):
        self._svc = service
        self._quota = quota

    def search(
        self,
        query: str,
        region_code: str,
        relevance_language: str,
        published_after: str,
        max_pages: int = 2,
    ) -> list[str]:
        """Return video IDs matching the query. Charges 100 units per page."""
        video_ids: list[str] = []
        page_token: str | None = None
        for _ in range(max_pages):
            self._quota.check_can_continue()
            params = {
                "part": "snippet",
                "q": query,
                "type": "video",
                "regionCode": region_code,
                "relevanceLanguage": relevance_language,
                "publishedAfter": published_after,
                "maxResults": 50,
                "order": "viewCount",
            }
            if page_token:
                params["pageToken"] = page_token
            resp = _execute_with_retry(lambda: self._svc.search().list(**params).execute())
            self._quota.charge("search.list", 100)
            for item in resp.get("items", []):
                vid = item.get("id", {}).get("videoId")
                if vid:
                    video_ids.append(vid)
            page_token = resp.get("nextPageToken")
            if not page_token:
                break
        return video_ids

    def videos(self, video_ids: list[str]) -> list[dict[str, Any]]:
        """Return raw video items. Charges 1 unit per call (max 50 IDs/call)."""
        items: list[dict[str, Any]] = []
        for batch in _chunked(video_ids, 50):
            self._quota.check_can_continue()
            resp = _execute_with_retry(
                lambda: self._svc.videos()
                .list(part="snippet,contentDetails,statistics", id=",".join(batch))
                .execute()
            )
            self._quota.charge("videos.list", 1)
            items.extend(resp.get("items", []))
        return items

    def channels(self, channel_ids: list[str]) -> list[dict[str, Any]]:
        """Return raw channel items. Charges 1 unit per call (max 50 IDs/call)."""
        items: list[dict[str, Any]] = []
        for batch in _chunked(channel_ids, 50):
            self._quota.check_can_continue()
            resp = _execute_with_retry(
                lambda: self._svc.channels()
                .list(part="snippet,statistics,contentDetails", id=",".join(batch))
                .execute()
            )
            self._quota.charge("channels.list", 1)
            items.extend(resp.get("items", []))
        return items

    def playlist_items(self, playlist_id: str, max_results: int = 15) -> list[dict[str, Any]]:
        """Return raw playlistItem entries. Charges 1 unit per call."""
        self._quota.check_can_continue()
        resp = _execute_with_retry(
            lambda: self._svc.playlistItems()
            .list(part="snippet", playlistId=playlist_id, maxResults=max_results)
            .execute()
        )
        self._quota.charge("playlistItems.list", 1)
        return resp.get("items", [])

    def comment_threads(self, video_id: str, max_results: int = 15) -> list[dict[str, Any]]:
        """Return raw commentThread items ordered by relevance.

        Charges 1 unit per call. Returns [] on commentsDisabled (403 with
        commentsDisabled error reason in content).
        """
        from googleapiclient.errors import HttpError

        self._quota.check_can_continue()
        try:
            resp = _execute_with_retry(
                lambda: self._svc.commentThreads()
                .list(
                    part="snippet",
                    videoId=video_id,
                    order="relevance",
                    maxResults=max_results,
                    textFormat="plainText",
                )
                .execute()
            )
        except HttpError as e:
            status = getattr(e.resp, "status", None) if hasattr(e, "resp") else None
            content = (e.content or b"").decode("utf-8", errors="replace")
            if status == 403 and "commentsDisabled" in content:
                # Comments disabled by uploader — not a quota error
                self._quota.charge("commentThreads.list", 1)
                return []
            raise
        self._quota.charge("commentThreads.list", 1)
        return resp.get("items", [])


def _chunked(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i : i + size]
