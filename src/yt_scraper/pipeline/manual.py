"""Manual YouTube URL import helpers for Stage 0."""

from __future__ import annotations

import re
from urllib.parse import parse_qs, urlparse

YOUTUBE_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
}


def extract_youtube_video_id(value: str) -> str:
    """Extract and validate a YouTube video id from a URL or bare id."""
    raw = value.strip()
    if not raw:
        raise ValueError("YouTube URL is empty")
    if YOUTUBE_VIDEO_ID_RE.fullmatch(raw):
        return raw

    parsed = urlparse(raw)
    host = (parsed.hostname or "").lower()
    if host not in YOUTUBE_HOSTS:
        raise ValueError(f"unsupported YouTube host: {host or '(none)'}")

    candidate = ""
    if host == "youtu.be":
        candidate = parsed.path.strip("/").split("/", 1)[0]
    elif parsed.path == "/watch":
        candidate = parse_qs(parsed.query).get("v", [""])[0]
    else:
        parts = [p for p in parsed.path.split("/") if p]
        if parts and parts[0] in {"shorts", "embed", "live"} and len(parts) >= 2:
            candidate = parts[1]

    if not YOUTUBE_VIDEO_ID_RE.fullmatch(candidate):
        raise ValueError(f"invalid YouTube video id in URL: {value}")
    return candidate


def collect_manual_video_ids(values: list[str]) -> tuple[list[str], dict[str, str]]:
    """Return de-duped video ids and the first source URL/reference per id."""
    ids: list[str] = []
    source_by_id: dict[str, str] = {}
    seen: set[str] = set()
    for value in values:
        video_id = extract_youtube_video_id(value)
        if video_id in seen:
            continue
        seen.add(video_id)
        ids.append(video_id)
        source_by_id[video_id] = value.strip()
    return ids, source_by_id
