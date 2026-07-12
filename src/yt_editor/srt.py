"""SRT 파싱 → SubtitleSegment 리스트 (frame 단위 timing)."""

from __future__ import annotations

import re
from dataclasses import dataclass


_TIMECODE_RE = re.compile(
    r"^(?P<h>\d{1,2}):(?P<m>\d{2}):(?P<s>\d{2})[,.](?P<ms>\d{3})\s*-->\s*"
    r"(?P<h2>\d{1,2}):(?P<m2>\d{2}):(?P<s2>\d{2})[,.](?P<ms2>\d{3})$"
)


@dataclass(frozen=True)
class SubtitleSegment:
    from_frame: int
    duration_frames: int
    text: str


def _timecode_to_seconds(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def parse_srt(srt_text: str, fps: int) -> list[SubtitleSegment]:
    """SRT 텍스트 → SubtitleSegment 리스트.

    빈 입력은 빈 리스트. 타임코드 형식 오류는 ValueError.
    """
    if not srt_text.strip():
        return []

    # CRLF / CR 정규화
    text = srt_text.replace("\r\n", "\n").replace("\r", "\n")

    # 빈 줄(연속 \n\n) 기준으로 블록 분리
    blocks = re.split(r"\n\s*\n", text.strip())

    segments: list[SubtitleSegment] = []
    for block in blocks:
        lines = [ln for ln in block.split("\n") if ln.strip() != ""]
        if not lines:
            continue
        # 첫 줄이 sequence number 면 스킵
        if lines[0].strip().isdigit():
            lines = lines[1:]
        if not lines:
            continue
        m = _TIMECODE_RE.match(lines[0].strip())
        if not m:
            raise ValueError(f"잘못된 timecode 라인: {lines[0]!r}")
        start_s = _timecode_to_seconds(m["h"], m["m"], m["s"], m["ms"])
        end_s = _timecode_to_seconds(m["h2"], m["m2"], m["s2"], m["ms2"])
        text_body = "\n".join(lines[1:]).strip()
        segments.append(
            SubtitleSegment(
                from_frame=round(start_s * fps),
                duration_frames=max(1, round((end_s - start_s) * fps)),
                text=text_body,
            )
        )
    return segments
