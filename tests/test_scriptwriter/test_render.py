"""yt_scriptwriter.render 단위 테스트."""

import pytest

from yt_scriptwriter import render
from yt_scriptwriter.render import ScriptFormatError


SAMPLE_MARKDOWN_BODY = """# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 -->

지금부터 5분 안에...

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

OpenAI 가...
"""

SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "video_proposal": {
        "title_primary": "GPT-5 출시 시점 분석",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한 정보 전달",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Intro", "duration_s": 30, "content": "..."},
    ],
}


def test_add_traceability_header_prepends_comment() -> None:
    out = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="ai-news-20260507-103000",
        generated_at="2026-05-07T11:00:00Z",
    )
    first_line, _, rest = out.partition("\n")
    assert first_line.startswith("<!-- yt-scriptwriter@0.1.0")
    assert "brief: ai-news-20260507-103000" in first_line
    assert "generated: 2026-05-07T11:00:00Z" in first_line
    # 두 번째 라인은 빈 줄
    assert rest.startswith("\n")
    assert SAMPLE_MARKDOWN_BODY.strip() in out


def test_validate_normal_script_passes() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="ai-news-20260507-103000",
        generated_at="2026-05-07T11:00:00Z",
    )
    # raises 면 fail
    render.validate_script_format(full, SAMPLE_BRIEF)


def test_validate_missing_traceability_raises() -> None:
    with pytest.raises(ScriptFormatError, match="traceability"):
        render.validate_script_format(SAMPLE_MARKDOWN_BODY, SAMPLE_BRIEF)


def test_validate_missing_h1_raises() -> None:
    body_no_h1 = SAMPLE_MARKDOWN_BODY.replace("# GPT-5 출시 시점 분석\n", "")
    full = render.add_traceability_header(
        body_no_h1, version="0.1.0",
        brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    with pytest.raises(ScriptFormatError, match="H1"):
        render.validate_script_format(full, SAMPLE_BRIEF)


def test_validate_scene_count_mismatch_raises() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="x",
        generated_at="2026-05-07T11:00:00Z",
    )
    brief_3_scenes = {
        **SAMPLE_BRIEF,
        "structure": [
            {"section": "A", "duration_s": 1, "content": ""},
            {"section": "B", "duration_s": 1, "content": ""},
            {"section": "C", "duration_s": 1, "content": ""},
        ],
    }
    with pytest.raises(ScriptFormatError, match="Scene 헤더 개수"):
        render.validate_script_format(full, brief_3_scenes)


def test_validate_missing_scene_meta_raises() -> None:
    body_no_meta = SAMPLE_MARKDOWN_BODY.replace(
        "## Scene 1 — Hook\n<!-- duration_s: 8, visual_hint: 클로즈업 -->\n",
        "## Scene 1 — Hook\n",
    )
    full = render.add_traceability_header(
        body_no_meta, version="0.1.0",
        brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    with pytest.raises(ScriptFormatError, match="씬 메타 주석"):
        render.validate_script_format(full, SAMPLE_BRIEF)


def test_parse_scene_durations_returns_ints() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0", brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    durations = render.parse_scene_durations(full)
    assert durations == [8, 30]


def test_count_chars_excludes_markdown_meta() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0", brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    n = render.count_body_chars(full)
    # 본문만: "지금부터 5분 안에..." + "OpenAI 가..." → 헤더/주석 제외
    assert 5 < n < 50  # 본문은 짧지만 0보다 크고 헤더 노이즈 X
