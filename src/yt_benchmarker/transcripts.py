"""Fetch YouTube video transcripts with caching."""

from __future__ import annotations

import time
from typing import Iterable

from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    NoTranscriptFound,
    TranscriptsDisabled,
    VideoUnavailable,
)

from yt_scraper.cache import Cache
from yt_benchmarker.config import (
    CACHE_TTL,
    TRANSCRIPT_LANGUAGES,
    TRANSCRIPT_RETRY,
    TRANSCRIPT_RETRY_DELAYS_S,
)

_UNAVAILABLE_SENTINEL = "<<UNAVAILABLE>>"
_CACHE_KEY_PREFIX = "ytapi-v2:"


def normalize_transcript(segments: list[dict]) -> str:
    """Join transcript segments into a single text block."""
    return " ".join(seg.get("text", "").strip() for seg in segments if seg.get("text"))


def _cache_key(video_id: str) -> str:
    return f"{_CACHE_KEY_PREFIX}{video_id}"


def _fetch_segments(video_id: str) -> list[dict]:
    """Fetch transcript segments across youtube-transcript-api versions."""
    api = YouTubeTranscriptApi()
    if hasattr(api, "fetch"):
        fetched = api.fetch(video_id, languages=TRANSCRIPT_LANGUAGES)
        if hasattr(fetched, "to_raw_data"):
            return fetched.to_raw_data()
        return [
            {
                "text": getattr(seg, "text", ""),
                "start": getattr(seg, "start", 0),
                "duration": getattr(seg, "duration", 0),
            }
            for seg in fetched
        ]

    # youtube-transcript-api < 1.0 compatibility.
    return YouTubeTranscriptApi.get_transcript(
        video_id, languages=TRANSCRIPT_LANGUAGES
    )


def _fetch_one(video_id: str) -> str | None:
    """Fetch a single video's transcript with retries. Return None if unavailable."""
    last_exc: Exception | None = None
    for attempt, delay in enumerate([0] + TRANSCRIPT_RETRY_DELAYS_S):
        if delay:
            time.sleep(delay)
        try:
            segments = _fetch_segments(video_id)
            return normalize_transcript(segments)
        except (TranscriptsDisabled, NoTranscriptFound, VideoUnavailable):
            return None  # Not retryable: caption permanently absent
        except Exception as e:
            last_exc = e
            if attempt >= TRANSCRIPT_RETRY:
                break
    # Treat persistent errors as "no transcript available"
    return None


def fetch_transcripts(
    video_ids: Iterable[str],
    cache: Cache,
) -> dict[str, str | None]:
    """Return {video_id: transcript_text or None}.

    Transcripts are cached for `CACHE_TTL['transcript']`. Missing transcripts
    are stored using a sentinel so we don't repeatedly retry.
    """
    results: dict[str, str | None] = {}
    for vid in video_ids:
        key = _cache_key(vid)
        cached = cache.get("transcript", key)
        if cached is not None:
            if cached == _UNAVAILABLE_SENTINEL:
                results[vid] = None
            else:
                results[vid] = cached
            continue

        legacy_cached = cache.get("transcript", vid)
        if legacy_cached is not None and legacy_cached != _UNAVAILABLE_SENTINEL:
            results[vid] = legacy_cached
            cache.set("transcript", key, legacy_cached, ttl=CACHE_TTL["transcript"])
            continue

        transcript = _fetch_one(vid)
        cache.set(
            "transcript",
            key,
            transcript if transcript is not None else _UNAVAILABLE_SENTINEL,
            ttl=CACHE_TTL["transcript"],
        )
        if transcript is not None:
            cache.set("transcript", vid, transcript, ttl=CACHE_TTL["transcript"])
        results[vid] = transcript
    return results
