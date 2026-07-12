"""yt_editor.srt 단위 테스트."""

import pytest

from yt_editor.srt import SubtitleSegment, parse_srt


SAMPLE = """1
00:00:00,000 --> 00:00:02,500
첫 번째 자막입니다.

2
00:00:02,500 --> 00:00:05,000
두 번째는 조금 더 길게,
두 줄로 표시.

3
00:00:05,000 --> 00:00:07,500
세 번째 자막.

4
00:00:07,500 --> 00:00:10,000
마지막 자막입니다.
"""


def test_parse_srt_returns_segments():
    segs = parse_srt(SAMPLE, fps=30)
    assert len(segs) == 4
    assert isinstance(segs[0], SubtitleSegment)


def test_parse_srt_first_segment_text_and_timing():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[0].text == "첫 번째 자막입니다."
    assert segs[0].from_frame == 0
    assert segs[0].duration_frames == round(2.5 * 30)  # 75


def test_parse_srt_multiline_segment_joined_with_newline():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[1].text == "두 번째는 조금 더 길게,\n두 줄로 표시."


def test_parse_srt_third_segment_timing():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[2].from_frame == round(5.0 * 30)
    assert segs[2].duration_frames == round(2.5 * 30)


def test_parse_srt_empty_string_returns_empty_list():
    assert parse_srt("", fps=30) == []
    assert parse_srt("   \n\n  ", fps=30) == []


def test_parse_srt_handles_crlf_line_endings():
    crlf = SAMPLE.replace("\n", "\r\n")
    segs = parse_srt(crlf, fps=30)
    assert len(segs) == 4
    assert segs[0].text == "첫 번째 자막입니다."


def test_parse_srt_invalid_timecode_raises():
    bad = "1\nbroken --> bad\nhello\n"
    with pytest.raises(ValueError, match="timecode"):
        parse_srt(bad, fps=30)


def test_parse_srt_segment_has_positive_duration():
    segs = parse_srt(SAMPLE, fps=30)
    for seg in segs:
        assert seg.duration_frames > 0
