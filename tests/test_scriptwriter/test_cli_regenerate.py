"""CLI 의 --regenerate-instructions / --script-version-suffix 동작 검증."""

from __future__ import annotations

import json

import pytest

from yt_scriptwriter.cli import parse_args


def test_parser_accepts_regenerate_instructions_and_suffix():
    args = parse_args([
        "brief.json",
        "--regenerate-instructions", "hook 좀 더 도발적으로",
        "--script-version-suffix", "v2",
    ])
    assert args.regenerate_instructions == "hook 좀 더 도발적으로"
    assert args.script_version_suffix == "v2"


def test_parser_script_version_suffix_validates_filesafe():
    """suffix 는 영숫자/_/- 만 허용."""
    with pytest.raises(SystemExit):
        parse_args([
            "brief.json",
            "--script-version-suffix", "../etc/passwd",
        ])


def test_pipeline_with_instructions_writes_script_v2(monkeypatch, tmp_path):
    brief = {
        "brief_id": "fixture",
        "video_proposal": {
            "title_primary": "T",
            "target_length_seconds": 60,
            "target_type": "long",
            "hook_first_5s": "h",
            "style_tone": "casual",
        },
        "structure": [{"section": "Hook", "duration_s": 60, "content": "x"}],
        "key_talking_points": [],
    }
    brief_path = tmp_path / "brief.json"
    brief_path.write_text(json.dumps(brief), encoding="utf-8")

    out_dir = tmp_path / "out"

    fake_md = (
        "# T\n\n"
        "<!-- target_length_s: 60, target_type: long -->\n\n"
        "## Scene 1\n"
        "<!-- duration_s: 60, visual_hint: x -->\n"
        "안녕\n"
    )
    fake_meta = {
        "brief_id": "fixture", "scene_count": 1,
        "duration_seconds_sum": 60, "char_count": 2,
        "target_length_s": 60, "length_delta_pct": 0.0,
        "cache_hit": False, "input_hash": "x",
        "yt_scriptwriter_version": "0.1.0", "strategy": "oneshot",
    }
    monkeypatch.setattr(
        "yt_scriptwriter.cli.generate.generate_script",
        lambda *args, **kwargs: (fake_md, fake_meta),
    )

    from yt_scriptwriter.cli import main
    rc = main([
        str(brief_path),
        "--regenerate-instructions", "톤 캐주얼",
        "--script-version-suffix", "v2",
        "--output-dir", str(out_dir),
        "--no-cache",
    ])
    assert rc == 0
    v2 = next(out_dir.rglob("script_v2.md"))
    assert v2.exists()
    assert "안녕" in v2.read_text()
