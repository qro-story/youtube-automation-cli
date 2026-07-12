"""Compress transcripts into per-video digests plus query-focused evidence."""

from __future__ import annotations

import hashlib
import json
import re
from typing import Sequence

from yt_benchmarker.claude_runner import call_claude_json
from yt_benchmarker.config import (
    CACHE_TTL,
    TRANSCRIPT_CHUNK_CHARS,
    TRANSCRIPT_CHUNK_OVERLAP_CHARS,
    TRANSCRIPT_DIRECT_MAX_CHARS,
    TRANSCRIPT_EVIDENCE_CHUNKS_PER_VIDEO,
)
from yt_scraper.cache import Cache

_WORD_RE = re.compile(r"[0-9A-Za-z가-힣]+")


def _hash_payload(payload: dict) -> str:
    blob = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:20]


def chunk_transcript(
    text: str,
    *,
    chunk_chars: int = TRANSCRIPT_CHUNK_CHARS,
    overlap_chars: int = TRANSCRIPT_CHUNK_OVERLAP_CHARS,
) -> list[dict]:
    """Split transcript text into overlapping character chunks."""
    clean = " ".join(text.split())
    if not clean:
        return []
    if len(clean) <= chunk_chars:
        return [{"index": 0, "start_char": 0, "end_char": len(clean), "text": clean}]

    chunks: list[dict] = []
    start = 0
    idx = 0
    step = max(1, chunk_chars - overlap_chars)
    while start < len(clean):
        end = min(len(clean), start + chunk_chars)
        chunks.append(
            {
                "index": idx,
                "start_char": start,
                "end_char": end,
                "text": clean[start:end],
            }
        )
        if end >= len(clean):
            break
        start += step
        idx += 1
    return chunks


def _tokens(text: str) -> set[str]:
    return {m.group(0).lower() for m in _WORD_RE.finditer(text) if len(m.group(0)) >= 2}


def select_evidence_chunks(
    transcript: str,
    query_text: str,
    *,
    max_chunks: int = TRANSCRIPT_EVIDENCE_CHUNKS_PER_VIDEO,
) -> list[dict]:
    """Pick chunks relevant to the source query/title/description."""
    chunks = chunk_transcript(transcript)
    if not chunks:
        return []

    query_tokens = _tokens(query_text)
    scored: list[tuple[float, int, dict]] = []
    for chunk in chunks:
        text = chunk["text"]
        chunk_tokens = _tokens(text)
        overlap = len(query_tokens & chunk_tokens)
        substring_hits = sum(1 for tok in query_tokens if tok and tok in text.lower())
        score = overlap * 2 + substring_hits
        # Preserve broad context when query overlap is weak.
        if chunk["index"] == 0:
            score += 0.5
        if chunk["end_char"] >= len(" ".join(transcript.split())):
            score += 0.25
        scored.append((score, chunk["index"], chunk))

    selected = sorted(scored, key=lambda item: (-item[0], item[1]))[:max_chunks]
    return [
        {
            "index": chunk["index"],
            "start_char": chunk["start_char"],
            "end_char": chunk["end_char"],
            "text": chunk["text"],
        }
        for _, _, chunk in sorted(selected, key=lambda item: item[1])
    ]


def _heuristic_digest(transcript: str) -> dict:
    clean = " ".join(transcript.split())
    return {
        "overall_summary": clean[:900],
        "main_claims": [],
        "structure": [],
        "solution_steps": [],
        "tone": "",
        "notable_phrases": [],
        "method": "heuristic_short_transcript",
    }


def _build_digest_prompt(candidate: dict, transcript: str, source_query: str) -> str:
    payload = {
        "source_query": source_query,
        "video": {
            "video_id": candidate["video_id"],
            "title": candidate.get("title", ""),
            "description": candidate.get("description", ""),
            "channel_title": candidate.get("channel_title", ""),
        },
        "transcript": transcript,
    }
    return (
        "# Role\n\n"
        "당신은 YouTube benchmark를 위한 자막 요약가다. 전체 자막의 맥락을 잃지 않게 "
        "다음 영상의 핵심 내용, 구조, 해결 단계, 톤을 압축한다.\n\n"
        "# Output\n\n"
        "`<output>`와 `</output>` 사이에만 JSON 객체로 답한다.\n\n"
        "Schema:\n"
        "```json\n"
        "{\n"
        '  "overall_summary": "영상 전체 내용을 5~8문장으로 요약",\n'
        '  "main_claims": ["핵심 주장"],\n'
        '  "structure": ["도입", "전개", "결론"],\n'
        '  "solution_steps": ["시청자가 따라 할 수 있는 해결 단계"],\n'
        '  "tone": "전문가 상담/강연/고백 등 톤",\n'
        '  "notable_phrases": ["반복되거나 인상적인 표현"]\n'
        "}\n"
        "```\n\n"
        "# Rules\n\n"
        "1. 자막에 없는 내용을 만들지 않는다.\n"
        "2. source_query와 직접 관련된 부분은 solution_steps와 main_claims에 우선 반영한다.\n"
        "3. 한국어로 작성한다.\n\n"
        "# Input\n\n"
        f"```json\n{json.dumps(payload, ensure_ascii=False, indent=2)}\n```\n"
    )


def summarize_transcript(
    candidate: dict,
    transcript: str,
    source_query: str,
    cache: Cache,
) -> dict:
    """Return cached LLM digest for long transcripts; cheap digest for short ones."""
    if len(transcript) <= TRANSCRIPT_DIRECT_MAX_CHARS:
        return _heuristic_digest(transcript)

    key = _hash_payload(
        {
            "version": 1,
            "video_id": candidate["video_id"],
            "title": candidate.get("title", ""),
            "description": candidate.get("description", ""),
            "source_query": source_query,
            "transcript_sha": hashlib.sha256(transcript.encode("utf-8")).hexdigest(),
        }
    )
    cached = cache.get("transcript_digest", key)
    if cached is not None:
        return cached

    digest = call_claude_json(_build_digest_prompt(candidate, transcript, source_query))
    digest["method"] = "llm_digest"
    cache.set("transcript_digest", key, digest, ttl=CACHE_TTL["transcript_digest"])
    return digest


def build_evidence_packs(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    source_query: str,
    cache: Cache,
) -> list[dict]:
    """Build bounded transcript evidence packs for Pass 1."""
    packs: list[dict] = []
    for candidate in candidates:
        video_id = candidate["video_id"]
        transcript = transcripts.get(video_id)
        query_text = " ".join(
            [
                source_query,
                candidate.get("title", ""),
                candidate.get("description", ""),
            ]
        )
        if not transcript:
            packs.append(
                {
                    "video_id": video_id,
                    "title": candidate.get("title", ""),
                    "transcript_available": False,
                    "transcript_chars": 0,
                    "digest": None,
                    "evidence_chunks": [],
                }
            )
            continue

        packs.append(
            {
                "video_id": video_id,
                "title": candidate.get("title", ""),
                "transcript_available": True,
                "transcript_chars": len(transcript),
                "digest": summarize_transcript(candidate, transcript, source_query, cache),
                "evidence_chunks": select_evidence_chunks(transcript, query_text),
            }
        )
    return packs
