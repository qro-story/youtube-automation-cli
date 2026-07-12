"""yt_editor.subtitle_layout 단위 — 한국어 어절 wrapping + cue 분할."""

from __future__ import annotations

import pytest

from yt_editor.srt import SubtitleSegment
from yt_editor.subtitle_layout import (
    DEFAULT_MAX_CHARS_PER_LINE,
    layout_subtitles,
    split_for_layout,
    wrap_korean,
)


# ---------- wrap_korean ----------


def test_wrap_korean_single_short_word_stays_one_line():
    assert wrap_korean("가나다", max_chars=11) == ["가나다"]


def test_wrap_korean_groups_words_within_limit():
    text = "유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽"
    out = wrap_korean(text, max_chars=11)
    # 한 줄당 ≤ 11자, 어절 깨지지 않음
    assert all(len(line) <= 11 for line in out)
    assert all(
        not (line.startswith(" ") or line.endswith(" ")) for line in out
    )
    # 모든 원래 어절 보존 (순서대로)
    flat = " ".join(out).split()
    assert flat == text.split()


def test_wrap_korean_long_single_word_force_split():
    """공백 없는 70자 단일 어절이 max_chars 단위로 강제 분할."""
    long_word = "가" * 25
    out = wrap_korean(long_word, max_chars=11)
    assert len(out) == 3  # 11 + 11 + 3
    assert out[0] == "가" * 11
    assert out[2] == "가" * 3


def test_wrap_korean_empty_returns_empty():
    assert wrap_korean("", max_chars=11) == []
    assert wrap_korean("   ", max_chars=11) == []


def test_wrap_korean_invalid_max_chars_raises():
    with pytest.raises(ValueError, match="max_chars"):
        wrap_korean("가나", max_chars=0)


# ---------- split_for_layout ----------


def test_split_for_layout_short_cue_returns_single_with_wrapped_text():
    seg = SubtitleSegment(from_frame=0, duration_frames=60, text="짧은 자막")
    out = split_for_layout(seg, aspect="9:16")
    assert len(out) == 1
    assert out[0].from_frame == 0
    assert out[0].duration_frames == 60
    assert out[0].text == "짧은 자막"


def test_split_for_layout_two_lines_no_subdivision():
    """22자 이하는 11자/줄 × 2줄 안에 들어가 단일 cue."""
    text = "한국이 보낸 답신 폴란드 무릎"  # 13자 + 공백
    seg = SubtitleSegment(from_frame=0, duration_frames=120, text=text)
    out = split_for_layout(seg, aspect="9:16")
    assert len(out) == 1
    assert out[0].text.count("\n") == 1  # 정확히 2 줄


def test_split_for_layout_long_cue_splits_into_sub_cues():
    """70자 cue 는 11자/줄 × 2줄 = 22자 chunk 로 sub-cue 분할."""
    text = (
        "유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽 "
        "폴란드 국방장관은 한국이 보낸 단 한 줄의 답신 앞에 "
        "결국 무너지고 말았습니다"
    )
    seg = SubtitleSegment(from_frame=0, duration_frames=300, text=text)
    out = split_for_layout(seg, aspect="9:16")
    assert len(out) >= 2  # 최소 2 sub-cue
    # frame 합은 원본 보존
    assert sum(s.duration_frames for s in out) == 300
    # 시작 frame 연속성
    accum = 0
    for s in out:
        assert s.from_frame == accum
        accum += s.duration_frames
    # 각 sub-cue 의 줄 수는 ≤ 2
    for s in out:
        assert s.text.count("\n") <= 1


def test_split_for_layout_16_9_uses_wider_max():
    """16:9 는 max 20자/줄 → 같은 text 가 더 적은 줄로 들어감."""
    text = "한국이 보낸 답신 폴란드 국방장관 무릎 꿇음"
    seg = SubtitleSegment(from_frame=0, duration_frames=120, text=text)
    out_p = split_for_layout(seg, aspect="9:16")
    out_l = split_for_layout(seg, aspect="16:9")
    assert out_p[0].text.count("\n") >= out_l[0].text.count("\n")


def test_split_for_layout_unknown_aspect_uses_fallback():
    """모르는 aspect 는 fallback (11자) 사용."""
    seg = SubtitleSegment(from_frame=0, duration_frames=60, text="짧은 자막")
    out = split_for_layout(seg, aspect="weird:1")
    assert len(out) == 1


def test_split_for_layout_max_lines_zero_raises():
    seg = SubtitleSegment(from_frame=0, duration_frames=60, text="가")
    with pytest.raises(ValueError, match="max_lines"):
        split_for_layout(seg, aspect="9:16", max_lines=0)


# ---------- layout_subtitles ----------


def test_layout_subtitles_preserves_short_cues():
    segs = [
        SubtitleSegment(0, 60, "가"),
        SubtitleSegment(60, 60, "나"),
    ]
    out = layout_subtitles(segs, aspect="9:16")
    assert out == segs


def test_layout_subtitles_expands_long_cues_only():
    short = SubtitleSegment(0, 60, "짧음")
    long_text = (
        "유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽 "
        "폴란드 국방장관은 무너지고 말았습니다 진짜로"
    )
    long_seg = SubtitleSegment(60, 240, long_text)
    out = layout_subtitles([short, long_seg], aspect="9:16")
    assert out[0] == short  # 짧은 cue 그대로
    assert len(out) >= 3  # 짧은 1 + 긴 cue 가 ≥ 2 sub-cue


def test_layout_subtitles_total_frames_preserved_per_input_cue():
    long_seg = SubtitleSegment(
        from_frame=100, duration_frames=300,
        text=" ".join(["단어"] * 30),
    )
    out = layout_subtitles([long_seg], aspect="9:16")
    assert sum(s.duration_frames for s in out) == 300
    assert out[0].from_frame == 100


# ---------- DEFAULT_MAX_CHARS_PER_LINE ----------


def test_default_max_chars_includes_known_aspects():
    assert "9:16" in DEFAULT_MAX_CHARS_PER_LINE
    assert "16:9" in DEFAULT_MAX_CHARS_PER_LINE
    assert DEFAULT_MAX_CHARS_PER_LINE["9:16"] < DEFAULT_MAX_CHARS_PER_LINE["16:9"]
