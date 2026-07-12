"""한국어 자막 layout — 어절 단위 줄바꿈 + 긴 cue 자동 분할.

Whisper SRT 의 cue 한 개가 70자 이상으로 길면 9:16 화면에서 5+ 줄로
wrap 되어 영상이 가려진다. 이 모듈이 cue 를 다음과 같이 변환한다:

1) 어절(공백) 기준으로 한 줄당 max_chars_per_line 자 안에 묶음
2) 줄 수가 max_lines 초과면 다음 sub-cue 로 분할
3) sub-cue 시간은 글자수 비례 분배 (frame 합은 원 cue 와 일치)

aspect 별 max_chars_per_line 기본값은 720p 기준 안전한 값:
  9:16 (720x1280): 한 줄 ≈ 11자
  16:9 (1280x720): 한 줄 ≈ 20자
"""

from __future__ import annotations

import re

from yt_editor.srt import SubtitleSegment

DEFAULT_MAX_CHARS_PER_LINE = {"9:16": 11, "16:9": 20}
DEFAULT_MAX_LINES = 2


def wrap_korean(text: str, max_chars: int) -> list[str]:
    """공백 어절 기준 한 줄 max_chars 자 안에 묶어 줄 리스트 반환.

    한 어절이 max_chars 보다 길면 그 어절을 강제 분할.
    빈 입력은 빈 리스트.
    """
    if max_chars <= 0:
        raise ValueError(f"max_chars must be positive, got {max_chars}")
    words = text.split()
    if not words:
        return []
    lines: list[str] = []
    current = ""
    for word in words:
        if len(word) > max_chars:
            # 너무 긴 단일 어절 강제 분할
            if current:
                lines.append(current)
                current = ""
            for i in range(0, len(word), max_chars):
                chunk = word[i : i + max_chars]
                if i + max_chars < len(word):
                    lines.append(chunk)
                else:
                    current = chunk
            continue
        candidate = (current + " " + word) if current else word
        if len(candidate) <= max_chars:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def split_for_layout(
    segment: SubtitleSegment,
    *,
    aspect: str,
    max_chars_per_line: int | None = None,
    max_lines: int = DEFAULT_MAX_LINES,
) -> list[SubtitleSegment]:
    """한 cue 를 layout 룰에 맞게 sub-cue 로 분할.

    줄 수가 max_lines 안에 들어가면 줄바꿈만 적용된 단일 cue 반환.
    초과면 max_lines 단위로 sub-cue 들로 나누고 frame 을 글자수 비례 분배.
    """
    if max_chars_per_line is None:
        max_chars_per_line = DEFAULT_MAX_CHARS_PER_LINE.get(aspect, 11)
    if max_lines <= 0:
        raise ValueError(f"max_lines must be positive, got {max_lines}")

    flat = re.sub(r"\s+", " ", segment.text).strip()
    if not flat:
        return [segment]

    lines = wrap_korean(flat, max_chars_per_line)
    if len(lines) <= max_lines:
        return [
            SubtitleSegment(
                from_frame=segment.from_frame,
                duration_frames=segment.duration_frames,
                text="\n".join(lines),
            )
        ]

    groups = [lines[i : i + max_lines] for i in range(0, len(lines), max_lines)]
    total_chars = sum(sum(len(line) for line in g) for g in groups) or 1
    sub_segments: list[SubtitleSegment] = []
    accum = segment.from_frame
    remaining = segment.duration_frames

    for i, group in enumerate(groups):
        is_last = i == len(groups) - 1
        if is_last:
            dur = remaining
        else:
            group_chars = sum(len(line) for line in group)
            dur = max(
                1,
                round(segment.duration_frames * group_chars / total_chars),
            )
            # 남은 그룹 수만큼 최소 1 frame 씩 남겨두기
            dur = min(dur, remaining - (len(groups) - 1 - i))
            dur = max(1, dur)
        sub_segments.append(
            SubtitleSegment(
                from_frame=accum,
                duration_frames=dur,
                text="\n".join(group),
            )
        )
        accum += dur
        remaining -= dur
    return sub_segments


def layout_subtitles(
    segments: list[SubtitleSegment],
    *,
    aspect: str,
    max_chars_per_line: int | None = None,
    max_lines: int = DEFAULT_MAX_LINES,
) -> list[SubtitleSegment]:
    """전체 cue 리스트를 layout-friendly sub-cue 리스트로 변환."""
    out: list[SubtitleSegment] = []
    for seg in segments:
        out.extend(
            split_for_layout(
                seg,
                aspect=aspect,
                max_chars_per_line=max_chars_per_line,
                max_lines=max_lines,
            )
        )
    return out
