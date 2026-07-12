"""save_results 가 brief 파일명에 _v{N} suffix 를 적용하는지 검증."""

from __future__ import annotations

import json
from pathlib import Path

from yt_benchmarker.output import save_results


def _stub_inputs():
    brief = {
        "video_proposal": {"title_primary": "T", "title_alternatives": []},
        "structure": [],
        "key_talking_points": [],
    }
    patterns = {"patterns_observed": []}
    meta = {"source_query": "q"}
    transcripts: dict[str, str | None] = {}
    return brief, patterns, meta, transcripts


def test_save_results_default_filenames_unchanged(tmp_path):
    brief, patterns, meta, transcripts = _stub_inputs()
    paths = save_results(
        brief=brief, patterns=patterns, meta=meta,
        transcripts=transcripts, comments=None,
        output_root=tmp_path, run_dir_name="run-1",
    )
    assert paths["brief_json"].name == "brief.json"
    assert paths["brief_md"].name == "brief.md"
    assert paths["brief_json"].exists()


def test_save_results_with_suffix_writes_brief_v2(tmp_path):
    brief, patterns, meta, transcripts = _stub_inputs()
    paths = save_results(
        brief=brief, patterns=patterns, meta=meta,
        transcripts=transcripts, comments=None,
        output_root=tmp_path, run_dir_name="run-1",
        brief_filename_suffix="v2",
    )
    assert paths["brief_json"].name == "brief_v2.json"
    assert paths["brief_md"].name == "brief_v2.md"
    assert paths["brief_json"].exists()
    assert paths["patterns_json"].name == "patterns.json"


def test_save_results_does_not_clobber_existing_v1(tmp_path):
    """v2 저장이 v1 의 brief.json 을 덮어쓰지 않아야 한다."""
    brief, patterns, meta, transcripts = _stub_inputs()
    p1 = save_results(
        brief={"video_proposal": {"title_primary": "v1"}, "structure": [], "key_talking_points": []},
        patterns=patterns, meta=meta,
        transcripts=transcripts, comments=None,
        output_root=tmp_path, run_dir_name="run-1",
    )
    save_results(
        brief={"video_proposal": {"title_primary": "v2"}, "structure": [], "key_talking_points": []},
        patterns=patterns, meta=meta,
        transcripts=transcripts, comments=None,
        output_root=tmp_path, run_dir_name="run-1",
        brief_filename_suffix="v2",
    )
    assert json.loads(p1["brief_json"].read_text())["video_proposal"]["title_primary"] == "v1"
    v2_path = Path(p1["brief_json"].parent / "brief_v2.json")
    assert json.loads(v2_path.read_text())["video_proposal"]["title_primary"] == "v2"
