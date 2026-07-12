"""Test stdout JSON-line protocol emitter."""

from __future__ import annotations

import io
import json
import sys

import pytest

from yt_common.protocol import (
    emit_started,
    emit_progress,
    emit_cost,
    emit_output_saved,
    emit_retry,
    emit_completed,
    SCHEMA_VERSION,
)


@pytest.fixture
def capture_stdout(capsys):
    """모든 emit_* 가 sys.stdout 으로 1 line JSON 을 보낸다고 가정."""
    return capsys


def _last_event(capsys) -> dict:
    captured = capsys.readouterr()
    lines = [ln for ln in captured.out.splitlines() if ln.strip()]
    assert lines, "no event emitted"
    return json.loads(lines[-1])


def test_emit_started(capture_stdout):
    emit_started(stage="imager", run_id=42, stage_run_id=315)
    ev = _last_event(capture_stdout)
    assert ev["event"] == "started"
    assert ev["schema_version"] == SCHEMA_VERSION
    assert ev["stage"] == "imager"
    assert ev["run_id"] == 42
    assert ev["stage_run_id"] == 315
    assert "ts" in ev


def test_emit_progress(capture_stdout):
    emit_progress(stage="imager", scene=3, total=7, message="이미지 3/7 생성 중")
    ev = _last_event(capture_stdout)
    assert ev["event"] == "progress"
    assert ev["scene"] == 3
    assert ev["total"] == 7
    assert ev["message"] == "이미지 3/7 생성 중"


def test_emit_cost(capture_stdout):
    emit_cost(provider="openai", model="gpt-image-2",
              input_tokens=150, output_tokens=0, cents=12)
    ev = _last_event(capture_stdout)
    assert ev["event"] == "cost"
    assert ev["provider"] == "openai"
    assert ev["cents"] == 12
    assert ev["input_tokens"] == 150


def test_emit_cost_image_gen_no_tokens(capture_stdout):
    """Stage 5 image gen 은 token 없음 — None 허용."""
    emit_cost(provider="openai", model="gpt-image-2",
              input_tokens=None, output_tokens=None, cents=12)
    ev = _last_event(capture_stdout)
    assert ev["input_tokens"] is None
    assert ev["cents"] == 12


def test_emit_output_saved(capture_stdout):
    emit_output_saved(output_id=127, output_type="image",
                      file_path="output/run-42/imager/scene-3.png")
    ev = _last_event(capture_stdout)
    assert ev["event"] == "output_saved"
    assert ev["output_type"] == "image"
    assert ev["file_path"].endswith("scene-3.png")


def test_emit_retry(capture_stdout):
    emit_retry(attempt=2, max_attempts=3, reason="openai_rate_limit")
    ev = _last_event(capture_stdout)
    assert ev["event"] == "retry"
    assert ev["attempt"] == 2
    assert ev["max"] == 3


def test_emit_completed_success(capture_stdout):
    emit_completed(stage_run_id=315, status="completed", total_cost_cents=42)
    ev = _last_event(capture_stdout)
    assert ev["status"] == "completed"
    assert ev["total_cost_cents"] == 42


def test_emit_completed_cancelled_partial(capture_stdout):
    emit_completed(stage_run_id=315, status="cancelled",
                   total_cost_cents=18, partial=True)
    ev = _last_event(capture_stdout)
    assert ev["status"] == "cancelled"
    assert ev["partial"] is True


def test_emit_completed_failed(capture_stdout):
    emit_completed(stage_run_id=315, status="failed",
                   error="openai_quota_exceeded")
    ev = _last_event(capture_stdout)
    assert ev["status"] == "failed"
    assert ev["error"] == "openai_quota_exceeded"


def test_each_emit_writes_single_line(capture_stdout):
    """1 emit = 1 line. 줄바꿈 정확히 1개."""
    emit_progress(stage="x", scene=1, total=1)
    captured = capture_stdout.readouterr()
    out = captured.out
    assert out.count("\n") == 1
    assert out.endswith("\n")


def test_event_is_valid_json(capture_stdout):
    emit_progress(stage="imager", scene=1, total=7, message="test")
    captured = capture_stdout.readouterr()
    line = captured.out.strip()
    parsed = json.loads(line)  # raises if invalid
    assert isinstance(parsed, dict)
