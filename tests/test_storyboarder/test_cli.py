"""yt_storyboarder.cli main() 단위 테스트 (Claude CLI subprocess mock)."""

from pathlib import Path
from unittest.mock import patch

import pytest

from yt_storyboarder.cli import main

FIXTURES = Path(__file__).parent / "fixtures"


def _ok_response() -> str:
    return (FIXTURES / "claude_response_ok.txt").read_text(encoding="utf-8")


def _no_marker_response() -> str:
    return (FIXTURES / "claude_response_no_marker.txt").read_text(encoding="utf-8")


def _script_path() -> Path:
    return FIXTURES / "script_sample.md"


def test_main_happy_path(tmp_path, capsys):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ):
        rc = main(
            [
                str(_script_path()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "cache.db"),
            ]
        )
    assert rc == 0
    out_dir = tmp_path / "sample-brief-x"
    assert (out_dir / "storyboard.json").is_file()
    captured = capsys.readouterr()
    # prose logs go to stderr; stdout is now JSON-line protocol only
    assert "Saved" in captured.err


def test_main_missing_script_returns_1(tmp_path, capsys):
    rc = main(
        [
            str(tmp_path / "nope.md"),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "cache.db"),
        ]
    )
    assert rc == 1
    err = capsys.readouterr().err
    assert "nope.md" in err


def test_main_unparseable_script_returns_1(tmp_path, capsys):
    bad = tmp_path / "bad.md"
    bad.write_text("not a script", encoding="utf-8")
    rc = main(
        [str(bad), "--output-dir", str(tmp_path), "--cache-db", str(tmp_path / "c.db")]
    )
    assert rc == 1
    err = capsys.readouterr().err
    assert "traceability" in err or "ScriptParseError" in err or "형식" in err


def test_main_marker_failure_returns_2(tmp_path, capsys):
    bad = _no_marker_response()
    with patch(
        "yt_storyboarder.generate.call_claude", side_effect=[bad, bad]
    ):
        rc = main(
            [
                str(_script_path()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert rc == 2


def test_main_no_cache_skips_caching(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ) as m:
        main(
            [
                str(_script_path()), "--no-cache",
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
        main(
            [
                str(_script_path()), "--no-cache",
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert m.call_count == 2  # cache 사용 안 함


def test_main_cache_hit_second_call(tmp_path):
    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ) as m:
        main(
            [
                str(_script_path()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
        main(
            [
                str(_script_path()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    assert m.call_count == 1  # 두 번째는 cache hit


def test_main_writes_meta_with_correct_fields(tmp_path):
    import json

    with patch(
        "yt_storyboarder.generate.call_claude", return_value=_ok_response()
    ):
        main(
            [
                str(_script_path()),
                "--output-dir", str(tmp_path),
                "--cache-db", str(tmp_path / "c.db"),
            ]
        )
    meta = json.loads(
        (tmp_path / "sample-brief-x" / "meta.json").read_text(encoding="utf-8")
    )
    assert meta["brief_id"] == "sample-brief-x"
    assert meta["scene_count"] == 3
    assert meta["target_length_s"] == 30
    assert meta["target_type"] == "short"
    assert meta["aspect_ratio"] == "9:16"
    assert meta["cache_hit"] is False
    assert meta["retry_count"] == 0
    assert "script_hash" in meta
    assert "yt_storyboarder_version" in meta


def test_main_help_exits_zero(capsys):
    with pytest.raises(SystemExit) as e:
        main(["--help"])
    assert e.value.code == 0
    out = capsys.readouterr().out
    assert "yt-storyboarder" in out or "script_path" in out
