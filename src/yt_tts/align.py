"""Whisper alignment + verbose_json → SRT segment 변환 + 캐싱."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

from yt_tts import config


# ─── audio hash ──────────────────────────────────────────────────────

def audio_hash(audio_path: Path) -> str:
    """audio 파일 bytes 의 SHA256 hex digest."""
    h = hashlib.sha256()
    with open(audio_path, "rb") as f:
        for chunk in iter(lambda: f.read(64 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


# ─── timestamp 포맷 ──────────────────────────────────────────────────

def ms_to_srt_timestamp(ms: int) -> str:
    """ms → 'HH:MM:SS,mmm' 포맷."""
    hours = ms // 3_600_000
    minutes = (ms % 3_600_000) // 60_000
    seconds = (ms % 60_000) // 1_000
    millis = ms % 1_000
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{millis:03d}"


# ─── segment → SRT 변환 ──────────────────────────────────────────────

# 한국어/CJK 글자 범위
_CJK_RE = re.compile(
    r"[぀-ヿ㐀-䶿一-鿿가-힯]"
)

# 자연 호흡 마커 (쉼표/마침표/물음표/느낌표 + 공백)
_BREATH_RE = re.compile(r"([,.!?、。])\s+")


def _has_korean(text: str) -> bool:
    return bool(_CJK_RE.search(text))


def _wrap_text(text: str) -> str:
    """길이 가이드 초과 시 자연 호흡 기준 \\n 줄바꿈 1회."""
    text = text.strip()
    is_korean = _has_korean(text)
    limit = (
        config.SUBTITLE_KOREAN_CHARS_MAX if is_korean
        else config.SUBTITLE_LATIN_CHARS_MAX
    )
    if len(text) <= limit:
        return text

    # 자연 호흡 위치 찾기 — 텍스트 가운데에 가장 가까운 호흡 마커
    matches = list(_BREATH_RE.finditer(text))
    if matches:
        mid = len(text) // 2
        # 가운데에 가장 가까운 호흡 위치 선택
        best = min(matches, key=lambda m: abs(m.end() - mid))
        split_at = best.end()
        return text[:split_at].rstrip() + "\n" + text[split_at:].lstrip()

    # 호흡 없으면 가운데 공백 기준 분할
    mid = len(text) // 2
    space_pos = text.find(" ", mid)
    if space_pos == -1:
        space_pos = text.rfind(" ", 0, mid)
    if space_pos == -1:
        return text  # 분할 불가능
    return text[:space_pos] + "\n" + text[space_pos + 1:]


def segments_to_srt(segments: list[dict]) -> tuple[str, dict]:
    """Whisper segments → (SRT text, meta dict).

    각 segment 가 1 cue. 텍스트 길이 가이드 초과 시 \\n 줄바꿈 1회.
    """
    cues: list[str] = []
    for idx, seg in enumerate(segments, start=1):
        start_ms = int(round(seg["start"] * 1000))
        end_ms = int(round(seg["end"] * 1000))
        text = _wrap_text(seg["text"])
        cue = (
            f"{idx}\n"
            f"{ms_to_srt_timestamp(start_ms)} --> {ms_to_srt_timestamp(end_ms)}\n"
            f"{text}\n"
        )
        cues.append(cue)
    srt = "\n".join(cues)
    return srt, {"subtitle_count": len(segments)}


# ─── Whisper API 호출 ────────────────────────────────────────────────

def whisper_transcribe(
    audio_path: Path,
    language: str,
    client: Any,
    prompt: str | None = None,
) -> dict:
    """OpenAI Whisper API → verbose_json (segments + words)."""
    kwargs: dict[str, Any] = {
        "model": config.WHISPER_MODEL,
        "response_format": "verbose_json",
        "language": language,
        "timestamp_granularities": ["word", "segment"],
    }
    if prompt:
        kwargs["prompt"] = prompt[: config.WHISPER_PROMPT_MAX_CHARS]

    with open(audio_path, "rb") as audio_file:
        response = client.audio.transcriptions.create(
            file=audio_file,
            timeout=config.OPENAI_TIMEOUT_S,
            **kwargs,
        )

    segments = []
    if hasattr(response, "segments") and response.segments is not None:
        segments = [
            {"start": s.start, "end": s.end, "text": s.text}
            for s in response.segments
        ]
    elif isinstance(response, dict):
        segments = response.get("segments", [])

    words = []
    if hasattr(response, "words") and response.words is not None:
        words = [
            {"word": w.word, "start": w.start, "end": w.end}
            for w in response.words
        ]
    elif isinstance(response, dict):
        words = response.get("words", [])

    return {"segments": segments, "words": words}


# ─── 캐시 통합 ───────────────────────────────────────────────────────

def align_to_srt(
    audio_path: Path,
    language: str,
    cache,
    client: Any,
    skip_cache: bool = False,
    script_text: str | None = None,
) -> tuple[str, dict]:
    """audio.mp3 → (srt_text, meta).

    script_text 가 주어지면 word-level alignment 사용 (cue 텍스트=script 원문).
    신뢰도 미달 시 segment fallback. script_text 없으면 기존 segment 흐름.
    """
    # 함수 내부 import — word_align 이 ms_to_srt_timestamp 를 이 모듈에서
    # 가져오므로 모듈 레벨 import 시 순환 참조가 발생한다. 함수 내 lazy import 로 회피.
    from yt_tts import script_chunks as _chunks_mod  # noqa: PLC0415
    from yt_tts import word_align as _wa  # noqa: PLC0415

    a_hash = audio_hash(audio_path)
    cache_ns = "align_whisper_v2"
    script_hash = (
        hashlib.sha256(script_text.encode("utf-8")).hexdigest()[:16]
        if script_text else "noscript"
    )
    cache_key = f"{config.WHISPER_MODEL}:{language}:{a_hash}:{script_hash}"

    if not skip_cache:
        cached = cache.get(cache_ns, cache_key)
        if cached is not None:
            return cached["srt"], {
                **cached["meta"],
                "audio_hash": a_hash,
                "cache_hit": True,
            }

    prompt = script_text[: config.WHISPER_PROMPT_MAX_CHARS] if script_text else None
    response = whisper_transcribe(audio_path, language, client, prompt=prompt)

    srt: str
    meta_extra: dict

    if script_text:
        chunks = _chunks_mod.split_into_chunks(script_text)
        words = _wa.whisper_words_from_response(response)
        aligned = _wa.align_chunks_to_words(chunks, words)
        srt_word, meta_word = _wa.aligned_chunks_to_srt(aligned)

        if meta_word["alignment_confidence"] >= config.ALIGNMENT_MIN_CONFIDENCE:
            srt = srt_word
            meta_extra = {**meta_word, "alignment_method": "word"}
        else:
            srt, sub_meta = segments_to_srt(response["segments"])
            meta_extra = {
                **sub_meta,
                "alignment_method": "segment_fallback",
                "alignment_confidence": meta_word["alignment_confidence"],
                "fallback_cues": meta_word["subtitle_count"],
            }
    else:
        srt, sub_meta = segments_to_srt(response["segments"])
        meta_extra = {**sub_meta, "alignment_method": "segment"}

    meta = {**meta_extra, "audio_hash": a_hash, "cache_hit": False}

    if not skip_cache:
        cache.set(
            cache_ns, cache_key,
            {"srt": srt, "meta": meta_extra},
            config.CACHE_TTL["align_whisper"],
        )
    return srt, meta
