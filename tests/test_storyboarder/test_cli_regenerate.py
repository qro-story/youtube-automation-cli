"""CLI 의 --regenerate-instructions / --storyboard-version-suffix 동작 검증."""

from __future__ import annotations

import json

import pytest

from yt_storyboarder.cli import parse_args


def test_parser_accepts_regenerate_instructions_and_suffix():
    args = parse_args([
        "script.md",
        "--regenerate-instructions", "씬 3 을 더 어둡게",
        "--storyboard-version-suffix", "v2",
    ])
    assert args.regenerate_instructions == "씬 3 을 더 어둡게"
    assert args.storyboard_version_suffix == "v2"


def test_parser_storyboard_version_suffix_validates_filesafe():
    """suffix 는 영숫자/_/- 만 허용 (path traversal 차단)."""
    with pytest.raises(SystemExit):
        parse_args([
            "script.md",
            "--storyboard-version-suffix", "../etc/passwd",
        ])


def test_pipeline_with_instructions_writes_storyboard_v2(monkeypatch, tmp_path):
    # parse_script 가 요구하는 형식: traceability 주석 → H1 → video meta → Scene
    # target_type=long → aspect_ratio=16:9 (ASPECT_BY_TARGET_TYPE 확인)
    script_md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: fixture / generated: 2026-05-14T00:00:00Z -->\n"
        "\n"
        "# 테스트 제목\n"
        "\n"
        "<!-- target_length_s: 60, target_type: long, style_tone: casual -->\n"
        "\n"
        "## Scene 1 — Hook\n"
        "<!-- duration_s: 60, visual_hint: 신문 클로즈업 -->\n"
        "\n"
        "안녕하세요\n"
    )
    script_path = tmp_path / "script.md"
    script_path.write_text(script_md, encoding="utf-8")

    out_dir = tmp_path / "out"
    cache_db = tmp_path / "cache.db"

    fake_storyboard = {
        "schema_version": "1.0",
        "brief_id": "fixture",
        "aspect_ratio": "16:9",
        "global_style": "cinematic, 16:9",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 60,
                "visual_hint_ko": "신문 클로즈업",
                "description_ko": "어두운 책상 위 신문 클로즈업.",
                "image_prompt": "a cinematic close-up of a newspaper on a dark desk, 16:9, no text or captions in image",
            }
        ],
    }
    monkeypatch.setattr(
        "yt_storyboarder.cli.generate_storyboard",
        lambda doc, **kw: (fake_storyboard, {"cache_hit": False, "retry_count": 0}),
    )

    from yt_storyboarder.cli import main
    rc = main([
        str(script_path),
        "--regenerate-instructions", "씬 3 을 더 어둡게",
        "--storyboard-version-suffix", "v2",
        "--output-dir", str(out_dir),
        "--cache-db", str(cache_db),
        "--no-cache",
    ])
    assert rc == 0
    v2 = next(out_dir.rglob("storyboard_v2.json"))
    assert "cinematic" in v2.read_text(encoding="utf-8")
