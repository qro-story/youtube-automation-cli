"""plain_text → 호흡 단위 chunk 분할. Whisper word alignment 의 cue 단위."""

from __future__ import annotations

import re

_BREATH_RE = re.compile(r"([,.!?、。])\s+")
_KOREAN_RE = re.compile(r"[가-힯]")
_LONG_LINE_KOREAN_CHARS = 25
_LONG_LINE_LATIN_CHARS = 50


def _is_long(line: str) -> bool:
    limit = (
        _LONG_LINE_KOREAN_CHARS if _KOREAN_RE.search(line)
        else _LONG_LINE_LATIN_CHARS
    )
    return len(line) > limit


def _split_long_line(line: str) -> list[str]:
    """긴 줄을 호흡 마커 기준으로 추가 분할. 마커 없으면 그대로 한 chunk."""
    parts: list[str] = []
    last = 0
    for m in _BREATH_RE.finditer(line):
        parts.append(line[last:m.end()].strip())
        last = m.end()
    tail = line[last:].strip()
    if tail:
        parts.append(tail)
    return [p for p in parts if p] or [line.strip()]


def split_into_chunks(plain_text: str) -> list[str]:
    """plain_text → cue 후보 chunk list. 빈 줄은 경계로만 사용."""
    chunks: list[str] = []
    for raw_line in plain_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if _is_long(line):
            chunks.extend(_split_long_line(line))
        else:
            chunks.append(line)
    return chunks
