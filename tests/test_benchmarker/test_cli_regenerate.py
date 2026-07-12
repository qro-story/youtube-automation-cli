"""CLI 의 --regenerate-instructions / --brief-version-suffix 동작 검증."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from yt_benchmarker.cli import parse_args


def test_parser_accepts_regenerate_instructions_and_suffix():
    args = parse_args([
        "stage0.json",
        "--skip-pass1",
        "--regenerate-instructions", "hook 좀 더 도발적으로",
        "--brief-version-suffix", "v2",
    ])
    assert args.regenerate_instructions == "hook 좀 더 도발적으로"
    assert args.brief_version_suffix == "v2"
    assert args.skip_pass1 is True


def test_parser_regenerate_without_skip_pass1_is_allowed():
    """--regenerate-instructions 는 --skip-pass1 없이도 단독으로 쓸 수 있다.

    fresh path (Pass 1 부터 새로 돌리면서 brief 에 자연어 가이드 적용) 를 위해
    이전의 '동반 강제' 제약을 제거했다.
    """
    args = parse_args([
        "stage0.json",
        "--regenerate-instructions", "데쿠 톤으로",
    ])
    assert args.regenerate_instructions == "데쿠 톤으로"
    assert args.skip_pass1 is False


def test_parser_brief_version_suffix_validates_filesafe():
    """suffix 는 영숫자/_/- 만 허용 (파일명 안전성)."""
    with pytest.raises(SystemExit):
        parse_args([
            "stage0.json",
            "--skip-pass1",
            "--brief-version-suffix", "../etc/passwd",
        ])


def test_pipeline_skip_pass1_with_instructions_writes_v2(monkeypatch, tmp_path):
    """--skip-pass1 + --regenerate-instructions 가 brief_v2.json 을 만든다."""
    stage0 = tmp_path / "stage0.json"
    stage0.write_text(json.dumps({
        "query": "주식",
        "candidates": [
            {"video_id": "v1", "title": "t", "duration_seconds": 60,
             "type": "long", "scores": {"outlier_score": 5}},
        ],
    }), encoding="utf-8")

    out_root = tmp_path / "out"
    run_dir_name = "stage0"
    (out_root / run_dir_name).mkdir(parents=True)
    (out_root / run_dir_name / "patterns.json").write_text(
        json.dumps({"patterns_observed": []}), encoding="utf-8"
    )

    fake_brief = {
        "video_proposal": {"title_primary": "regenerated", "title_alternatives": [],
                           "hook_first_5s": "h", "target_length_seconds": 60,
                           "target_type": "long"},
        "structure": [],
        "key_talking_points": [],
    }
    monkeypatch.setattr(
        "yt_benchmarker.pass2_brief.call_claude_json",
        lambda prompt: fake_brief,
    )

    from yt_benchmarker.cli import main
    rc = main([
        str(stage0),
        "--skip-pass1",
        "--regenerate-instructions", "hook 도발적으로",
        "--brief-version-suffix", "v2",
        "--output-dir", str(out_root),
        "--no-cache",
    ])
    assert rc == 0
    v2 = out_root / run_dir_name / "brief_v2.json"
    assert v2.exists()
    assert json.loads(v2.read_text())["video_proposal"]["title_primary"] == "regenerated"
