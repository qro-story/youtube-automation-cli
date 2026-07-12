"""parse_script 단위 테스트."""

from pathlib import Path

import pytest

from yt_storyboarder.extract import (
    SceneEntry,
    ScriptDoc,
    ScriptParseError,
    parse_script,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _load_sample() -> str:
    return (FIXTURES / "script_sample.md").read_text(encoding="utf-8")


def test_parse_sample_returns_script_doc():
    doc = parse_script(_load_sample())
    assert isinstance(doc, ScriptDoc)
    assert doc.brief_id == "sample-brief-x"
    assert doc.yt_scriptwriter_version == "0.1.0"
    assert doc.target_length_s == 30
    assert doc.target_type == "short"
    assert "차분한" in doc.style_tone
    assert doc.title_line == "샘플 영상 제목"
    assert len(doc.scenes) == 3


def test_parse_sample_scene_fields():
    doc = parse_script(_load_sample())
    s1, s2, s3 = doc.scenes
    assert isinstance(s1, SceneEntry)
    assert (s1.scene_idx, s1.label, s1.duration_s) == (1, "Hook", 5)
    assert "차분한 풍경" in s1.visual_hint_ko
    assert "오프닝 한 줄." in s1.body
    assert (s2.scene_idx, s2.label, s2.duration_s) == (2, "본문", 15)
    assert (s3.scene_idx, s3.label, s3.duration_s) == (3, "CTA", 10)


def test_parse_empty_string_raises():
    with pytest.raises(ScriptParseError, match="비어"):
        parse_script("")


def test_parse_missing_traceability_raises():
    md = "# 제목\n\n## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    with pytest.raises(ScriptParseError, match="traceability"):
        parse_script(md)


def test_parse_missing_h1_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="H1"):
        parse_script(md)


def test_parse_missing_video_meta_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="영상 메타"):
        parse_script(md)


def test_parse_no_scenes_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n"
    )
    with pytest.raises(ScriptParseError, match="씬"):
        parse_script(md)


def test_parse_scene_idx_not_starting_at_1_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 2 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="scene_idx"):
        parse_script(md)


def test_parse_scene_idx_with_gap_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문1\n\n"
        "## Scene 3 — C\n<!-- duration_s: 5, visual_hint: y -->\n본문3\n"
    )
    with pytest.raises(ScriptParseError, match="scene_idx"):
        parse_script(md)


def test_parse_missing_scene_meta_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="씬 메타"):
        parse_script(md)
