"""load_brief + load_script 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_thumbnailer.load import (
    BriefDoc,
    BriefLoadError,
    ScriptDoc,
    ScriptLoadError,
    load_brief,
    load_script,
)

FIXTURES = Path(__file__).parent / "fixtures"


# ---------- load_brief ----------


def test_load_brief_returns_brief_doc():
    doc = load_brief((FIXTURES / "brief_sample.json").read_text())
    assert isinstance(doc, BriefDoc)


def test_load_brief_extracts_core_fields():
    doc = load_brief((FIXTURES / "brief_sample.json").read_text())
    assert doc.brief_id == "sample-brief-x"
    assert doc.proposed_title.startswith("샘플 제목")
    assert doc.hook
    assert isinstance(doc.key_talking_points, list)
    assert len(doc.key_talking_points) == 3


def test_load_brief_invalid_json_raises():
    with pytest.raises(BriefLoadError, match="JSON"):
        load_brief("not-json{{{")


def test_load_brief_missing_brief_id_raises():
    raw = json.dumps({"video_proposal": {"proposed_title": "x", "hook": "y"}})
    with pytest.raises(BriefLoadError, match="brief_id"):
        load_brief(raw)


def test_load_brief_missing_proposed_title_raises():
    raw = json.dumps({"brief_id": "x", "video_proposal": {"hook": "y"}})
    with pytest.raises(BriefLoadError, match="title_primary"):
        load_brief(raw)


def test_load_brief_uses_stage1_real_schema():
    """Stage 1 의 실 산출물 필드명 (title_primary / hook_first_5s) 을 받는다."""
    raw = json.dumps({
        "brief_id": "stage1-real",
        "video_proposal": {
            "title_primary": "Stage1 실 제목",
            "hook_first_5s": "Stage1 후킹 문장",
            "topic_angle": "긴장",
        },
        "key_talking_points": ["A"],
    })
    doc = load_brief(raw)
    assert doc.proposed_title == "Stage1 실 제목"
    assert doc.hook == "Stage1 후킹 문장"


def test_load_brief_backward_compat_legacy_schema():
    """기존 spec 의 proposed_title / hook 필드명도 fallback 으로 받는다."""
    raw = json.dumps({
        "brief_id": "legacy",
        "video_proposal": {
            "proposed_title": "Legacy 제목",
            "hook": "Legacy 후킹",
        },
        "key_talking_points": [],
    })
    doc = load_brief(raw)
    assert doc.proposed_title == "Legacy 제목"
    assert doc.hook == "Legacy 후킹"


def test_load_brief_prefers_stage1_when_both_present():
    """둘 다 있으면 Stage 1 schema (title_primary / hook_first_5s) 가 우선."""
    raw = json.dumps({
        "brief_id": "both",
        "video_proposal": {
            "title_primary": "신",
            "proposed_title": "구",
            "hook_first_5s": "신 hook",
            "hook": "구 hook",
        },
        "key_talking_points": [],
    })
    doc = load_brief(raw)
    assert doc.proposed_title == "신"
    assert doc.hook == "신 hook"


# ---------- load_script ----------


def test_load_script_returns_script_doc():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert isinstance(doc, ScriptDoc)


def test_load_script_extracts_h1_and_brief_id():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert doc.brief_id == "sample-brief-x"
    assert doc.h1.startswith("샘플 제목")


def test_load_script_extracts_first_scene_text():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert "폭락 신호" in doc.scene1_text


def test_load_script_extracts_style_tone():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert doc.style_tone == "긴장감 있는 경고형 톤"


def test_load_script_missing_header_raises():
    bad = "# 제목\n\n본문"
    with pytest.raises(ScriptLoadError, match="header"):
        load_script(bad)


def test_load_script_missing_h1_raises():
    bad = "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08 -->\n\n본문"
    with pytest.raises(ScriptLoadError, match="H1"):
        load_script(bad)
