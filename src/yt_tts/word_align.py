# src/yt_tts/word_align.py
"""Whisper word timestamps ↔ script chunks alignment."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from yt_tts.align import ms_to_srt_timestamp

_PUNCT_RE = re.compile(r"[^\w가-힯\-]+", re.UNICODE)
_KOREAN_RE = re.compile(r"[가-힯]")


def normalize_word(w: str) -> str:
    """NFKC + 양쪽 구두점 제거 + lower."""
    n = unicodedata.normalize("NFKC", w).strip().lower()
    return _PUNCT_RE.sub("", n)


def _korean_stem(w: str) -> str:
    """한국어 단어의 앞 70% (최소 2자) 를 stem 으로."""
    if len(w) <= 2:
        return w
    cut = max(2, int(len(w) * 0.7))
    return w[:cut]


def words_match(a: str, b: str) -> bool:
    """조사 차이 허용하는 단어 매칭."""
    na, nb = normalize_word(a), normalize_word(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    if _KOREAN_RE.search(na) and _KOREAN_RE.search(nb):
        return _korean_stem(na) == _korean_stem(nb)
    return False


@dataclass(frozen=True)
class WhisperWord:
    word: str
    start: float  # seconds
    end: float


def whisper_words_from_response(resp) -> list[WhisperWord]:
    """SDK 응답 객체 또는 dict 에서 words 추출."""
    words = getattr(resp, "words", None)
    if words is None and isinstance(resp, dict):
        words = resp.get("words")
    if not words:
        return []
    out: list[WhisperWord] = []
    for w in words:
        word = getattr(w, "word", None) if not isinstance(w, dict) else w.get("word")
        start = getattr(w, "start", None) if not isinstance(w, dict) else w.get("start")
        end = getattr(w, "end", None) if not isinstance(w, dict) else w.get("end")
        if word is None or start is None or end is None:
            continue
        out.append(WhisperWord(word=str(word), start=float(start), end=float(end)))
    return out


@dataclass(frozen=True)
class AlignedChunk:
    text: str
    start: float | None  # seconds
    end: float | None
    matched: bool


def _first_last_word(chunk: str) -> tuple[str, str]:
    tokens = chunk.split()
    if not tokens:
        return "", ""
    return tokens[0], tokens[-1]


def _find_next(words: list[WhisperWord], target: str, start_idx: int) -> int:
    for i in range(start_idx, len(words)):
        if words_match(words[i].word, target):
            return i
    return -1


def align_chunks_to_words(
    chunks: list[str], words: list[WhisperWord],
) -> list[AlignedChunk]:
    """chunk 순서대로 첫·끝 단어를 word stream 에서 fuzzy match."""
    result: list[AlignedChunk] = []
    cursor = 0
    for chunk in chunks:
        first, last = _first_last_word(chunk)
        if not first:
            result.append(AlignedChunk(text=chunk, start=None, end=None, matched=False))
            continue
        first_idx = _find_next(words, first, cursor)
        if first_idx == -1:
            result.append(AlignedChunk(text=chunk, start=None, end=None, matched=False))
            continue
        last_idx = _find_next(words, last, first_idx) if last != first else first_idx
        if last_idx == -1:
            last_idx = first_idx
        result.append(AlignedChunk(
            text=chunk,
            start=words[first_idx].start,
            end=words[last_idx].end,
            matched=True,
        ))
        cursor = last_idx + 1
    return result


def aligned_chunks_to_srt(chunks: list[AlignedChunk]) -> tuple[str, dict]:
    """매칭된 chunk 는 자체 timing, 미매칭은 이웃 chunk timing 으로 보간."""
    n = len(chunks)
    starts: list[float] = [0.0] * n
    ends: list[float] = [0.0] * n

    # 1차: matched 의 timing 그대로
    for i, c in enumerate(chunks):
        if c.matched and c.start is not None and c.end is not None:
            starts[i] = c.start
            ends[i] = c.end

    # 2차: 미매칭은 직전 end ~ 다음 start 로 보간
    for i, c in enumerate(chunks):
        if c.matched:
            continue
        prev_end = ends[i - 1] if i > 0 else 0.0
        next_start = next(
            (chunks[j].start for j in range(i + 1, n)
             if chunks[j].matched and chunks[j].start is not None),
            prev_end + 1.0,
        )
        starts[i] = prev_end
        ends[i] = max(next_start, prev_end + 0.1)

    cues: list[str] = []
    for idx, (c, s, e) in enumerate(zip(chunks, starts, ends), start=1):
        cues.append(
            f"{idx}\n"
            f"{ms_to_srt_timestamp(int(round(s * 1000)))} --> "
            f"{ms_to_srt_timestamp(int(round(e * 1000)))}\n"
            f"{c.text}\n"
        )
    matched_count = sum(1 for c in chunks if c.matched)
    confidence = matched_count / n if n else 0.0
    return "\n".join(cues), {
        "subtitle_count": n,
        "alignment_confidence": confidence,
        "fallback_cues": n - matched_count,
    }
