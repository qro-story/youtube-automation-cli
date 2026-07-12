"""Stage 4 end-to-end 통합 (Claude CLI subprocess 만 mock)."""

import json
from pathlib import Path
from unittest.mock import patch

import pytest

from yt_storyboarder.cli import main

FIXTURES = Path(__file__).parent / "fixtures"


def _ok_response() -> str:
    return (FIXTURES / "claude_response_ok.txt").read_text(encoding="utf-8")


def _no_marker_response() -> str:
    return (FIXTURES / "claude_response_no_marker.txt").read_text(encoding="utf-8")


def _validation_fail_response() -> str:
    """씬 idx 가 어긋난 응답 — validate 가 실패하도록."""
    return _ok_response().replace('"scene_idx": 3', '"scene_idx": 99', 1)


def _script() -> Path:
    return FIXTURES / "script_sample.md"


def test_full_pipeline_writes_all_artifacts(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ):
        rc = main(
            [
                str(_script()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert rc == 0
    out = tmp_path / "sample-brief-x"
    sb = json.loads((out / "storyboard.json").read_text(encoding="utf-8"))
    meta = json.loads((out / "meta.json").read_text(encoding="utf-8"))

    assert sb["brief_id"] == "sample-brief-x"
    assert sb["aspect_ratio"] == "9:16"
    assert len(sb["scenes"]) == 3
    for s in sb["scenes"]:
        assert s["image_prompt"].strip()
    assert meta["scene_count"] == 3

    snap = (out / "inputs" / "script_snapshot.md").read_text(encoding="utf-8")
    assert "yt-scriptwriter@" in snap


def test_cache_hit_avoids_second_claude_call(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ) as m:
        main(
            [
                str(_script()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
        main(
            [
                str(_script()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert m.call_count == 1


def test_no_cache_forces_reexecution(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ) as m:
        main(
            [
                str(_script()), "--no-cache",
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
        main(
            [
                str(_script()), "--no-cache",
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert m.call_count == 2


def test_marker_then_recovery_succeeds(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[_no_marker_response(), _ok_response()],
    ) as m:
        rc = main(
            [
                str(_script()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert rc == 0
    assert m.call_count == 2
    meta = json.loads(
        (tmp_path / "sample-brief-x" / "meta.json").read_text(encoding="utf-8")
    )
    assert meta["retry_count"] == 1


def test_validation_fail_twice_exits_2(tmp_path, capsys):
    bad = _validation_fail_response()
    with patch(
        "yt_storyboarder.generate.call_claude", side_effect=[bad, bad]
    ):
        rc = main(
            [
                str(_script()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert rc == 2
    err = capsys.readouterr().err
    assert "StoryboardFormatError" in err or "scene_idx" in err


def test_script_file_missing_exits_1(tmp_path, capsys):
    rc = main(
        [
            str(tmp_path / "nope.md"),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ]
    )
    assert rc == 1
