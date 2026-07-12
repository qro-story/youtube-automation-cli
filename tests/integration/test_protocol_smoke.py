"""Integration smoke: each stage CLI emits valid JSON-line protocol on stdout."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
PYTHON = sys.executable
SRC = REPO / "src"

STAGES_WITH_HELP_ONLY = [
    # CLIs that exit cleanly on --help without invoking pipeline.
    "yt_scraper",
    "yt_benchmarker",
    "yt_scriptwriter",
    "yt_tts",
    "yt_storyboarder",
    "yt_imager",
    "yt_editor",
    "yt_thumbnailer",
]

RUN_ID_UNSUPPORTED_CASES = [
    ("yt_scraper", ["--run-id", "1"]),
    ("yt_scraper", ["--run-id", "1", "smoke-keyword"]),
    ("yt_benchmarker", ["--run-id", "1"]),
    ("yt_benchmarker", ["--run-id", "1", "dummy-stage0.json"]),
    ("yt_scriptwriter", ["--run-id", "1"]),
    ("yt_scriptwriter", ["--run-id", "1", "dummy-brief.json"]),
    ("yt_tts", ["--run-id", "1"]),
    ("yt_tts", ["--run-id", "1", "dummy-script.md"]),
    ("yt_storyboarder", ["--run-id", "1"]),
    ("yt_storyboarder", ["--run-id", "1", "dummy-script.md"]),
    ("yt_imager", ["--run-id", "1"]),
    ("yt_imager", ["--run-id", "1", "dummy-storyboard.json"]),
    ("yt_editor", ["--run-id", "1"]),
    ("yt_editor", ["--run-id", "1", "dummy-stage5-dir"]),
    ("yt_thumbnailer", ["--run-id", "1"]),
    ("yt_thumbnailer", ["--run-id", "1", "dummy-brief.json", "dummy-script.md"]),
]

RESERVED_RUN_ID_ERROR = "--run-id is reserved for DB-backed input lookup"


def _subprocess_env() -> dict[str, str]:
    env = os.environ.copy()
    pythonpath = env.get("PYTHONPATH")
    env["PYTHONPATH"] = (
        str(SRC) if not pythonpath else os.pathsep.join([str(SRC), pythonpath])
    )
    env["YOUTUBE_API_KEY"] = ""
    env["OPENAI_API_KEY"] = ""
    return env


@pytest.mark.parametrize("stage", STAGES_WITH_HELP_ONLY)
def test_help_does_not_pollute_stdout_with_non_json(stage):
    """`--help` outputs argparse usage which is fine on stdout — but no rogue prints.

    argparse prints usage to stdout by default (POSIX). For our protocol
    contract, --help is an exception (parser exits before main() runs, so
    no protocol event is emitted). The check: no random Korean status
    prints from module import.
    """
    result = subprocess.run(
        [PYTHON, "-m", f"{stage}.cli", "--help"],
        capture_output=True,
        text=True,
        cwd=REPO,
        env=_subprocess_env(),
    )
    # argparse 가 stdout 에 usage 를 쏟는 건 정상 (--help 는 protocol 면제).
    # 우리 검증: import 시 Korean 진행 print 가 stdout 에 새지 않는다.
    # usage 문자열엔 한국어가 없어야 한다 (모든 한국어 메시지는 stderr 로 옮김).
    assert "오류" not in result.stdout
    assert "진행" not in result.stdout
    assert "완료" not in result.stdout
    assert result.returncode == 0


@pytest.mark.parametrize(("stage", "args"), RUN_ID_UNSUPPORTED_CASES)
def test_unsupported_run_id_paths_fail_before_protocol_events(stage, args):
    result = subprocess.run(
        [PYTHON, "-m", f"{stage}.cli", *args],
        capture_output=True,
        text=True,
        cwd=REPO,
        env=_subprocess_env(),
    )

    assert result.returncode == 2
    assert result.stdout == ""
    assert "Traceback" not in result.stderr
    assert RESERVED_RUN_ID_ERROR in result.stderr
