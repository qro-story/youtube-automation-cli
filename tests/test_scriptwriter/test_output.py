"""yt_scriptwriter.output 단위 테스트 (tmp_path)."""

import json
from pathlib import Path

from yt_scriptwriter import output


SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {"title_primary": "X"},
}

SAMPLE_MARKDOWN = "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-07T11:00:00Z -->\n\n# X\n"

SAMPLE_META = {
    "brief_id": "ai-news-20260507-103000",
    "scene_count": 2,
    "duration_seconds_sum": 38,
}


def test_save_result_creates_dir(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    assert out_dir == tmp_path / "ai-news-20260507-103000"
    assert out_dir.is_dir()
    assert (out_dir / "inputs").is_dir()


def test_save_result_writes_script_md(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    script = (out_dir / "script.md").read_text(encoding="utf-8")
    assert script == SAMPLE_MARKDOWN


def test_save_result_writes_meta_json(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["brief_id"] == "ai-news-20260507-103000"
    assert meta["scene_count"] == 2


def test_save_result_writes_brief_snapshot(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    snap = json.loads(
        (out_dir / "inputs" / "brief_snapshot.json").read_text(encoding="utf-8")
    )
    assert snap == SAMPLE_BRIEF


def test_save_result_handles_brief_id_with_special_chars(tmp_path: Path) -> None:
    """brief_id 에 / 가 들어와도 디렉토리 분리되지 않게 sanitize."""
    brief = {**SAMPLE_BRIEF, "brief_id": "weird/id with spaces"}
    out_dir = output.save_result(
        output_root=tmp_path, brief=brief,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    assert "/" not in out_dir.name
    assert out_dir.is_dir()
