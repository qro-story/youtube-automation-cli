import json
from pathlib import Path

import pytest

from yt_benchmarker.output import (
    save_results,
    render_brief_markdown,
)


SAMPLE_BRIEF = {
    "video_proposal": {
        "title_primary": "테스트 제목",
        "title_alternatives": ["alt1"],
        "hook_first_5s": "안녕하세요.",
        "topic_angle": "각도",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한",
        "thumbnail_concept": "...",
        "cta": "구독!"
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."}
    ],
    "key_talking_points": ["포인트 1"],
    "analysis": {
        "patterns_observed": ["패턴 1"],
        "top_outlier_insights": [{"video_id": "v1", "title": "T", "why_it_worked": "이유"}],
        "what_to_avoid": ["금지 1"]
    }
}

SAMPLE_PATTERNS = {
    "patterns_observed": [{"pattern": "p1", "evidence": ["v1"]}],
    "top_outlier_insights": [],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

SAMPLE_META = {
    "model": "claude-opus-4-7",
    "tokens_estimated": 95000,
    "captions_ok": 25,
    "captions_total": 30,
    "comments_analyzed": 0,
    "duration_s": 70,
}


def test_save_writes_all_files(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF,
        patterns=SAMPLE_PATTERNS,
        meta=SAMPLE_META,
        transcripts={"v1": "t"},
        comments=None,
        output_root=tmp_path,
        run_dir_name="AI_뉴스__20260507_103000",
    )
    assert paths["brief_json"].exists()
    assert paths["patterns_json"].exists()
    assert paths["brief_md"].exists()
    assert paths["meta_json"].exists()
    assert (paths["run_dir"] / "inputs" / "transcripts.json").exists()


def test_save_skips_comments_when_none(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF, patterns=SAMPLE_PATTERNS, meta=SAMPLE_META,
        transcripts={}, comments=None,
        output_root=tmp_path, run_dir_name="r",
    )
    assert not (paths["run_dir"] / "inputs" / "comments.json").exists()


def test_save_writes_comments_when_provided(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF, patterns=SAMPLE_PATTERNS, meta=SAMPLE_META,
        transcripts={}, comments={"v1": [{"author": "x", "text": "y", "like_count": 1, "published_at": "..."}]},
        output_root=tmp_path, run_dir_name="r",
    )
    cf = paths["run_dir"] / "inputs" / "comments.json"
    assert cf.exists()
    assert json.loads(cf.read_text(encoding="utf-8"))["v1"][0]["text"] == "y"


def test_save_writes_transcript_evidence_when_provided(tmp_path):
    packs = [{"video_id": "v1", "digest": {"overall_summary": "요약"}}]
    paths = save_results(
        brief=SAMPLE_BRIEF,
        patterns=SAMPLE_PATTERNS,
        meta=SAMPLE_META,
        transcripts={"v1": "t"},
        comments=None,
        output_root=tmp_path,
        run_dir_name="r",
        evidence_packs=packs,
    )
    ef = paths["run_dir"] / "inputs" / "transcript_evidence.json"
    assert ef.exists()
    assert json.loads(ef.read_text(encoding="utf-8"))[0]["video_id"] == "v1"


def test_render_brief_markdown_includes_title():
    md = render_brief_markdown(SAMPLE_BRIEF, source_query="test")
    assert "테스트 제목" in md
    assert "안녕하세요." in md
    assert "키 포인트" in md or "Key" in md or "포인트" in md


def test_render_brief_markdown_includes_alternatives():
    md = render_brief_markdown(SAMPLE_BRIEF, source_query="test")
    assert "alt1" in md
