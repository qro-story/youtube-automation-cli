"""yt_tts.extract 단위 테스트."""

import pytest

from yt_tts import extract


SAMPLE_SCRIPT = """<!-- yt-scriptwriter@0.1.0 / brief: ai-news-20260507-103000 / generated: 2026-05-07T11:00:00Z -->

# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유.
"""


def test_extract_plain_text_excludes_headers_and_comments() -> None:
    text, _ = extract.extract_plain_text(SAMPLE_SCRIPT)
    # 헤더 텍스트는 본문에서 제외
    assert "GPT-5 출시 시점 분석" not in text
    assert "Scene 1 — Hook" not in text
    # 주석은 본문에서 제외
    assert "yt-scriptwriter@" not in text
    assert "duration_s" not in text
    assert "visual_hint" not in text
    # 본문은 포함
    assert "지금부터 5분 안에 알려드리는 정황" in text
    assert "OpenAI 가 GPT-5 출시를" in text


def test_extract_meta_brief_id() -> None:
    _, meta = extract.extract_plain_text(SAMPLE_SCRIPT)
    assert meta["brief_id"] == "ai-news-20260507-103000"


def test_extract_meta_video_level() -> None:
    _, meta = extract.extract_plain_text(SAMPLE_SCRIPT)
    assert meta["target_length_s"] == 480
    assert meta["target_type"] == "long"
    assert "차분한 정보 전달" in meta["style_tone"]


def test_extract_meta_scene_durations() -> None:
    _, meta = extract.extract_plain_text(SAMPLE_SCRIPT)
    assert meta["scene_count"] == 2
    assert meta["scene_durations"] == [8, 30]


def test_extract_meta_char_count_matches_text() -> None:
    text, meta = extract.extract_plain_text(SAMPLE_SCRIPT)
    # char_count 는 공백 제외 본문 글자 수
    expected = sum(1 for ch in text if not ch.isspace())
    assert meta["char_count"] == expected


def test_extract_no_brief_id_returns_none() -> None:
    no_trace = "# 제목\n\n본문"
    _, meta = extract.extract_plain_text(no_trace)
    assert meta["brief_id"] is None


def test_extract_empty_body_raises() -> None:
    only_meta = "<!-- yt-scriptwriter@0.1.0 -->\n\n# 제목\n\n## Scene 1\n"
    with pytest.raises(extract.EmptyScriptError):
        extract.extract_plain_text(only_meta)


def test_extract_scenes_single_when_no_headers() -> None:
    """No '## Scene N' headers → returns 1 scene with full body."""
    md = "Just plain text with no scene headers."
    scenes = extract.extract_scenes(md)
    assert len(scenes) == 1
    assert scenes[0]["scene_index"] == 1
    assert "plain text" in scenes[0]["text"]


def test_extract_scenes_two_scene_split() -> None:
    """Two '## Scene N' headers → 2 scenes."""
    md = "## Scene 1\n첫 번째 씬 내용.\n\n## Scene 2\n두 번째 씬 내용."
    scenes = extract.extract_scenes(md)
    assert len(scenes) == 2
    assert scenes[0]["scene_index"] == 1
    assert "첫 번째" in scenes[0]["text"]
    assert scenes[1]["scene_index"] == 2
    assert "두 번째" in scenes[1]["text"]


def test_extract_scenes_multi_paragraph_body() -> None:
    """Scene with multiple paragraphs joins them into one text."""
    md = "## Scene 1\n첫 문단.\n\n두 번째 문단.\n\n## Scene 2\n다른 씬."
    scenes = extract.extract_scenes(md)
    assert len(scenes) == 2
    # First scene should contain both paragraphs
    assert "첫 문단" in scenes[0]["text"]
    assert "두 번째 문단" in scenes[0]["text"]


def test_extract_handles_multiple_paragraphs() -> None:
    multi = """# 제목

## Scene 1
<!-- duration_s: 5 -->

문단 1.

문단 2.

## Scene 2
<!-- duration_s: 10 -->

문단 3.
"""
    text, meta = extract.extract_plain_text(multi)
    assert "문단 1." in text
    assert "문단 2." in text
    assert "문단 3." in text
    assert meta["scene_count"] == 2
