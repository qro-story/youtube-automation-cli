"""Stdout JSON-line protocol for stage CLI -> Tauri communication.

Contract:
- Every line on stdout MUST be a single valid JSON object.
- Free-form logs (print, traceback) MUST go to stderr.
- Tauri's BufReader parses line-by-line; non-JSON lines are logged + skipped.

Event types: started, progress, cost, output_saved, retry, completed.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from typing import Any

SCHEMA_VERSION = 1


def _now() -> str:
    """ISO 8601 UTC with millisecond precision."""
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def _emit(payload: dict[str, Any]) -> None:
    payload.setdefault("schema_version", SCHEMA_VERSION)
    payload.setdefault("ts", _now())
    line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def emit_started(*, stage: str, run_id: int, stage_run_id: int) -> None:
    _emit({"event": "started", "stage": stage,
           "run_id": run_id, "stage_run_id": stage_run_id})


def emit_progress(*, stage: str, scene: int | None = None,
                  total: int | None = None, message: str = "") -> None:
    payload: dict[str, Any] = {"event": "progress", "stage": stage,
                               "message": message}
    if scene is not None:
        payload["scene"] = scene
    if total is not None:
        payload["total"] = total
    _emit(payload)


def emit_cost(*, provider: str, model: str, cents: int,
              input_tokens: int | None = None,
              output_tokens: int | None = None) -> None:
    _emit({"event": "cost", "provider": provider, "model": model,
           "input_tokens": input_tokens, "output_tokens": output_tokens,
           "cents": cents})


def emit_output_saved(*, output_id: int, output_type: str,
                      file_path: str) -> None:
    _emit({"event": "output_saved", "output_id": output_id,
           "output_type": output_type, "file_path": file_path})


def emit_retry(*, attempt: int, max_attempts: int, reason: str) -> None:
    _emit({"event": "retry", "attempt": attempt, "max": max_attempts,
           "reason": reason})


def emit_completed(*, stage_run_id: int, status: str,
                   total_cost_cents: int = 0,
                   partial: bool = False,
                   error: str | None = None) -> None:
    payload: dict[str, Any] = {"event": "completed",
                               "stage_run_id": stage_run_id,
                               "status": status,
                               "total_cost_cents": total_cost_cents}
    if partial:
        payload["partial"] = True
    if error is not None:
        payload["error"] = error
    _emit(payload)
