"""Pass 1: extract patterns from Stage 0 candidates via Claude CLI."""

from __future__ import annotations

import hashlib
import json
from typing import Sequence

from yt_scraper.cache import Cache
from yt_benchmarker.claude_runner import call_claude_json
from yt_benchmarker.config import CACHE_TTL, PROMPTS_DIR


def compute_input_hash(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    evidence_packs: Sequence[dict] | None = None,
) -> str:
    """Stable SHA256 hash of the Pass 1 input. Used as cache key."""
    payload = {
        "candidates": sorted(
            [{"video_id": c["video_id"], "title": c.get("title", ""),
              "description": c.get("description", ""),
              "stats": c.get("stats", {}), "scores": c.get("scores", {})}
             for c in candidates],
            key=lambda c: c["video_id"],
        ),
        "transcripts": dict(sorted(transcripts.items())),
        "evidence_packs": evidence_packs,
        "comments": (
            dict(sorted(comments.items())) if comments is not None else None
        ),
    }
    blob = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16]


def _build_prompt(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    source_query: str,
    evidence_packs: Sequence[dict] | None = None,
) -> str:
    """Compose the full prompt: system + user-template-filled."""
    system = (PROMPTS_DIR / "pass1_system.md").read_text(encoding="utf-8")
    user_template = (PROMPTS_DIR / "pass1_user.md.tmpl").read_text(encoding="utf-8")

    candidates_compact = [
        {
            "video_id": c["video_id"],
            "title": c.get("title", ""),
            "description": c.get("description", ""),
            "channel_title": c.get("channel_title", ""),
            "subscriber_count": c.get("subscriber_count", 0),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
            "stats": c.get("stats", {}),
            "scores": c.get("scores", {}),
            "published_at": c.get("published_at", ""),
        }
        for c in candidates
    ]

    if comments is None:
        comments_section = "(없음 — --with-comments 옵션 비활성)"
    else:
        comments_section = f"```json\n{json.dumps(comments, ensure_ascii=False, indent=2)}\n```"

    user = user_template.format(
        source_query=source_query,
        n_candidates=len(candidates),
        candidates_json=json.dumps(candidates_compact, ensure_ascii=False, indent=2),
        transcripts_json=json.dumps(
            _transcript_prompt_payload(transcripts, evidence_packs),
            ensure_ascii=False,
            indent=2,
        ),
        comments_section=comments_section,
    )
    return f"{system}\n\n---\n\n{user}"


def _transcript_prompt_payload(
    transcripts: dict[str, str | None],
    evidence_packs: Sequence[dict] | None,
) -> dict:
    if evidence_packs is not None:
        return {
            "mode": "digest_plus_evidence_chunks",
            "videos": list(evidence_packs),
        }
    return {
        "mode": "raw_transcripts",
        "videos": transcripts,
    }


def extract_patterns(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    source_query: str,
    cache: Cache,
    evidence_packs: Sequence[dict] | None = None,
) -> dict:
    """Run Pass 1 pattern extraction. Cached by input hash."""
    key = compute_input_hash(candidates, transcripts, comments, evidence_packs)
    cached = cache.get("pass1_patterns", key)
    if cached is not None:
        return cached

    prompt = _build_prompt(
        candidates, transcripts, comments, source_query, evidence_packs
    )
    patterns = call_claude_json(prompt)
    cache.set("pass1_patterns", key, patterns, ttl=CACHE_TTL["pass1_patterns"])
    return patterns
