# macOS App Foundation Implementation Plan (UI 후순위)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** youtube-automation 파이프라인을 macOS Tauri v2 데스크톱 앱의 **backend foundation** 으로 묶는다. 8개 stage CLI 가 stdout JSON-line protocol 로 Tauri 와 대화하고, app.db (SQLite) 가 메타 SSOT 가 된다. UI 화면 구현은 디자이너 산출물 도착 후 별도 plan 으로 분리.

**Architecture:** Backend-first. Stage CLI 들이 protocol library 를 import 해 통일된 stdout JSON-line 으로 emit + `--run-id` 인자 추가. Tauri Rust backend (`src-tauri/`) 가 `tokio::process::Command` + `setsid` 로 process group spawn → `BufReader` 로 line-by-line stdout 읽기 → SQLite write → lifecycle (caffeinate, menubar tray, crash recovery) 관리. Frontend (Solid + Vite) 는 minimal placeholder (단일 텍스트 페이지) 만 두고 실 화면은 디자이너 산출물 도착 후 별도 plan.

**Tech Stack:** Python 3.10+ (stage CLI), Rust + Tauri v2 (tokio, nix, rusqlite, libc), Node (Stage 6 Remotion 그대로 유지), SQLite WAL, Solid + Vite (placeholder만).

**참조 design doc:** `~/.gstack/projects/qro-story-youtube-automation/kyle-main-design-20260509-112320.md`

---

## File Structure

이 plan 이 만들거나 수정할 파일들:

**Create (신규):**
- `src/yt_common/__init__.py` — 공통 패키지 진입점
- `src/yt_common/protocol.py` — stdout JSON-line emitter
- `src/yt_common/dotenv_loader.py` — cwd-aware .env 로더
- `tests/yt_common/test_protocol.py` — protocol library TDD
- `tests/yt_common/test_dotenv_loader.py` — dotenv 로더 TDD
- `db/migrations/0001_init.sql` — app.db 스키마
- `db/migrate.py` — Python 마이그레이션 스크립트
- `tests/db/test_migrate.py` — 마이그레이션 TDD
- `src-tauri/Cargo.toml` — Rust 의존성
- `src-tauri/tauri.conf.json` — Tauri 설정
- `src-tauri/src/main.rs` — Tauri 진입점
- `src-tauri/src/db.rs` — rusqlite + WAL pragma + 스키마 적용
- `src-tauri/src/spawn.rs` — process group subprocess
- `src-tauri/src/stdout_reader.rs` — JSON-line 파서
- `src-tauri/src/cancel.rs` — SIGINT to -pid via nix
- `src-tauri/src/recovery.rs` — orphan reconciliation
- `src-tauri/src/caffeinate.rs` — sleep prevention holder
- `src-tauri/src/tray.rs` — menubar tray (UI 화면 X)
- `src-tauri/src/cost.rs` — 'cost' 이벤트 → cost_events INSERT
- `src-tauri/src/poll.rs` — external CLI run 의 reconciliation polling
- `src-tauri/build.rs` — tauri-build
- `frontend/package.json` — Solid + Vite (minimal)
- `frontend/index.html` — placeholder
- `frontend/src/main.tsx` — placeholder ("Tauri ready" 한 줄)
- `frontend/vite.config.ts` — Vite + Solid 플러그인
- `frontend/tsconfig.json` — Solid JSX 설정
- `tests/integration/test_full_cycle.py` — Tauri 가 yt_scraper 한 번 돌리기

**Modify (기존):**
- `src/yt_scraper/cli.py` — dotenv_loader + protocol + --run-id
- `src/yt_benchmarker/cli.py` — 동일 패턴
- `src/yt_scriptwriter/cli.py` — 동일 패턴
- `src/yt_tts/cli.py` — protocol + --run-id (dotenv 이미 OK 라 정비 정도)
- `src/yt_storyboarder/cli.py` — 동일 패턴
- `src/yt_imager/cli.py` — 동일 패턴
- `src/yt_editor/cli.py` + `src/yt_editor/render.py` — protocol + streaming + --run-id
- `src/yt_thumbnailer/cli.py` — 동일 패턴
- `pyproject.toml` — yt_common 패키지 등록 + 새 dev deps (pytest 이미 있음)
- `.gitignore` — `src-tauri/target/`, `frontend/node_modules/`, `frontend/dist/` 추가

**Out of scope (다음 plan):**
- 디자이너 산출물 기반의 stage 별 UI 화면 (Stage 0/1/2/.../7)
- DESIGN.md 토큰을 Solid 컴포넌트로
- CodeMirror 6 + 한국어 IME 검증
- Notification UI / Dock badge / activity feed UI
- Distribution (codesign / dmg / installer)

---

## Phase 0 — Stage CLI 사전 정비

### Task 0.1: yt_common 패키지 + cwd-aware dotenv 로더

**Files:**
- Create: `src/yt_common/__init__.py`
- Create: `src/yt_common/dotenv_loader.py`
- Create: `tests/yt_common/__init__.py`
- Create: `tests/yt_common/test_dotenv_loader.py`
- Modify: `pyproject.toml`

- [ ] **Step 1: pyproject.toml 에 yt_common 패키지 등록**

`pyproject.toml` 의 `[tool.setuptools.packages.find]` 섹션 (또는 동등) 에 yt_common 이 자동 검출되도록 한다. 기존 stage 패키지들이 어떻게 등록됐는지 확인:

```bash
grep -A 10 "packages" /Users/kyle/Documents/projects/youtube-automation/pyproject.toml
```

만약 `where = ["src"]` 패턴이면 추가 변경 불필요. 없으면 추가:

```toml
[tool.setuptools.packages.find]
where = ["src"]
```

- [ ] **Step 2: 빈 `src/yt_common/__init__.py` 생성**

```python
"""Common utilities shared by all yt_* stage CLIs."""
```

- [ ] **Step 3: 실패 테스트 작성 — `tests/yt_common/test_dotenv_loader.py`**

```python
"""Test cwd-aware .env loader."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from yt_common.dotenv_loader import load_project_env


def test_loads_env_from_project_root_regardless_of_cwd(tmp_path, monkeypatch):
    """find_dotenv(usecwd=True) 가 cwd 부모 경로 까지 거슬러서 .env 를 찾음."""
    project_root = tmp_path / "proj"
    project_root.mkdir()
    (project_root / ".env").write_text("YT_TEST_KEY=hello\n", encoding="utf-8")

    sub = project_root / "deep" / "nested"
    sub.mkdir(parents=True)
    monkeypatch.chdir(sub)
    monkeypatch.delenv("YT_TEST_KEY", raising=False)

    load_project_env()

    assert os.environ.get("YT_TEST_KEY") == "hello"


def test_returns_silently_when_no_env_file(tmp_path, monkeypatch):
    """프로젝트 .env 가 없어도 raise 안 함 — 환경변수가 직접 set 된 경우 지원."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("YT_TEST_KEY", raising=False)

    load_project_env()  # should not raise

    assert os.environ.get("YT_TEST_KEY") is None
```

빈 `tests/yt_common/__init__.py` 도 같이 생성:

```python
```

- [ ] **Step 4: 테스트 실행 → 실패 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
.venv/bin/pytest tests/yt_common/test_dotenv_loader.py -v
```

Expected: `ModuleNotFoundError: No module named 'yt_common.dotenv_loader'`

- [ ] **Step 5: 최소 구현 — `src/yt_common/dotenv_loader.py`**

```python
"""cwd-aware .env loader for stage CLIs.

Reason: GUI launched Tauri app inherits a different cwd than terminal
invocations. find_dotenv(usecwd=True) traverses parents of the *current
working directory* (not the importing module's path), so the same
project .env loads regardless of how the CLI was launched.
"""

from __future__ import annotations

from dotenv import find_dotenv, load_dotenv


def load_project_env() -> None:
    """Load .env by walking up from cwd. No-op when not found."""
    path = find_dotenv(usecwd=True)
    if path:
        load_dotenv(path)
```

- [ ] **Step 6: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/yt_common/test_dotenv_loader.py -v
```

Expected: 2 passed

- [ ] **Step 7: 커밋**

```bash
git add src/yt_common/__init__.py src/yt_common/dotenv_loader.py \
        tests/yt_common/__init__.py tests/yt_common/test_dotenv_loader.py \
        pyproject.toml
git commit -m "feat(yt_common): cwd-aware dotenv loader for Tauri compatibility"
```

### Task 0.2: 4개 CLI 의 dotenv 패턴을 yt_common.load_project_env 로 통일

**Files:**
- Modify: `src/yt_scraper/cli.py`
- Modify: `src/yt_benchmarker/cli.py`
- Modify: `src/yt_editor/cli.py`
- Modify: `src/yt_thumbnailer/cli.py`

대상은 design doc H1 v3 정정에서 식별된 "bare load_dotenv() 만 호출하는 4개 CLI". yt_tts 는 이미 cwd-aware 패턴이라 다음 task 에서 yt_common 으로만 일관시킨다.

- [ ] **Step 1: yt_scraper/cli.py 의 import 와 첫 호출 수정**

기존 (yt_scraper/cli.py 첫 import 부근):
```python
from dotenv import load_dotenv
```

수정 후:
```python
from yt_common.dotenv_loader import load_project_env
```

`load_dotenv()` 또는 `load_dotenv(...)` 호출이 있는 곳을 찾아 (`grep -n "load_dotenv" src/yt_scraper/cli.py`) `load_project_env()` 로 교체.

- [ ] **Step 2: yt_benchmarker/cli.py 동일 변경**

```bash
grep -n "load_dotenv" /Users/kyle/Documents/projects/youtube-automation/src/yt_benchmarker/cli.py
```

import 와 호출을 동일하게 교체.

- [ ] **Step 3: yt_editor/cli.py 동일 변경**

```bash
grep -n "load_dotenv" /Users/kyle/Documents/projects/youtube-automation/src/yt_editor/cli.py
```

동일.

- [ ] **Step 4: yt_thumbnailer/cli.py 동일 변경**

```bash
grep -n "load_dotenv" /Users/kyle/Documents/projects/youtube-automation/src/yt_thumbnailer/cli.py
```

동일.

- [ ] **Step 5: 4개 CLI smoke — `--help` 가 깨지지 않는지 확인**

```bash
.venv/bin/python -m yt_scraper.cli --help
.venv/bin/python -m yt_benchmarker.cli --help
.venv/bin/python -m yt_editor.cli --help
.venv/bin/python -m yt_thumbnailer.cli --help
```

Expected: 각 CLI 의 usage 출력. import error 없음.

- [ ] **Step 6: cwd 가 다른 곳일 때도 .env 로드 검증**

```bash
cd /tmp && .venv/bin/python -m yt_scraper.cli --help
```

(/tmp 에는 .env 가 없지만 yt_scraper 는 project root 의 .env 를 찾아야 함. silent fallback 이라 error 없이 help 출력되면 OK.)

- [ ] **Step 7: 커밋**

```bash
git add src/yt_scraper/cli.py src/yt_benchmarker/cli.py \
        src/yt_editor/cli.py src/yt_thumbnailer/cli.py
git commit -m "refactor(stages): use yt_common.load_project_env for cwd-aware .env loading"
```

### Task 0.3: yt_tts, yt_scriptwriter, yt_storyboarder, yt_imager 도 yt_common 으로 일관시킴

**Files:**
- Modify: `src/yt_tts/cli.py`
- Modify: `src/yt_scriptwriter/cli.py`
- Modify: `src/yt_storyboarder/cli.py`
- Modify: `src/yt_imager/cli.py`

이 4개도 dotenv 호출 패턴을 yt_common 으로 통일. yt_tts 는 이미 cwd-aware 였지만 ad-hoc 한 코드라 라이브러리로 일관시킴.

- [ ] **Step 1: 4개 CLI 의 dotenv import / 호출 위치 파악**

```bash
grep -n "dotenv\|find_dotenv\|load_dotenv" \
  /Users/kyle/Documents/projects/youtube-automation/src/yt_tts/cli.py \
  /Users/kyle/Documents/projects/youtube-automation/src/yt_scriptwriter/cli.py \
  /Users/kyle/Documents/projects/youtube-automation/src/yt_storyboarder/cli.py \
  /Users/kyle/Documents/projects/youtube-automation/src/yt_imager/cli.py
```

- [ ] **Step 2: 4개 CLI 의 dotenv import 와 호출을 yt_common 으로 교체**

각 파일에서:
- `from dotenv import load_dotenv, find_dotenv` (또는 변형) → `from yt_common.dotenv_loader import load_project_env`
- `load_dotenv(find_dotenv(usecwd=True))` 또는 `load_dotenv()` 호출 → `load_project_env()`

- [ ] **Step 3: 4개 CLI smoke**

```bash
.venv/bin/python -m yt_tts.cli --help
.venv/bin/python -m yt_scriptwriter.cli --help
.venv/bin/python -m yt_storyboarder.cli --help
.venv/bin/python -m yt_imager.cli --help
```

Expected: 모두 정상 usage 출력.

- [ ] **Step 4: 커밋**

```bash
git add src/yt_tts/cli.py src/yt_scriptwriter/cli.py \
        src/yt_storyboarder/cli.py src/yt_imager/cli.py
git commit -m "refactor(stages): consolidate dotenv pattern via yt_common.load_project_env"
```

---

## Phase 1 — Stdout JSON-line Protocol Library

### Task 1.1: yt_common.protocol — TDD

**Files:**
- Create: `src/yt_common/protocol.py`
- Create: `tests/yt_common/test_protocol.py`

design doc 의 A2-protocol 섹션을 그대로 구현. Stage CLI 가 import 해서 emit() 만 호출하면 됨.

- [ ] **Step 1: 실패 테스트 작성 — `tests/yt_common/test_protocol.py`**

```python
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


@pytest.fixture(autouse=True)
def capture_stdout(monkeypatch):
    """모든 emit_* 가 sys.stdout 으로 1 line JSON 을 보낸다고 가정."""
    buf = io.StringIO()
    monkeypatch.setattr(sys, "stdout", buf)
    return buf


def _last_event(buf: io.StringIO) -> dict:
    lines = [ln for ln in buf.getvalue().splitlines() if ln.strip()]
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
    out = capture_stdout.getvalue()
    assert out.count("\n") == 1
    assert out.endswith("\n")


def test_event_is_valid_json(capture_stdout):
    emit_progress(stage="imager", scene=1, total=7, message="test")
    line = capture_stdout.getvalue().strip()
    parsed = json.loads(line)  # raises if invalid
    assert isinstance(parsed, dict)
```

- [ ] **Step 2: 테스트 실행 → 실패**

```bash
.venv/bin/pytest tests/yt_common/test_protocol.py -v
```

Expected: `ModuleNotFoundError: No module named 'yt_common.protocol'`

- [ ] **Step 3: 구현 — `src/yt_common/protocol.py`**

```python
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
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + \
        f"{datetime.now(timezone.utc).microsecond // 1000:03d}Z"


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
```

- [ ] **Step 4: 테스트 실행 → 통과**

```bash
.venv/bin/pytest tests/yt_common/test_protocol.py -v
```

Expected: 10 passed

- [ ] **Step 5: 커밋**

```bash
git add src/yt_common/protocol.py tests/yt_common/test_protocol.py
git commit -m "feat(yt_common): stdout JSON-line protocol library for Tauri IPC"
```

---

## Phase 2 — Stdout Protocol Roll-out (8 stages)

각 stage 가 protocol library 를 import 하고 의미있는 이벤트를 emit. 동시에 기존 `print()` 한국어 로그를 `sys.stderr.write(...)` 또는 `print(..., file=sys.stderr)` 로 옮긴다 (Reviewer Concerns #1).

각 stage 에 대해 같은 패턴이라 yt_scraper 를 pilot 으로 자세히, 나머지 7개는 task 단위로 반복.

### Task 2.1: yt_scraper 에 protocol 적용 (Pilot)

**Files:**
- Modify: `src/yt_scraper/cli.py`
- Modify: `src/yt_scraper/pipeline/*.py` (의미있는 이벤트 발생점)

- [ ] **Step 1: yt_scraper 의 stdout/stderr 사용 위치 매핑**

```bash
grep -rn "print(" /Users/kyle/Documents/projects/youtube-automation/src/yt_scraper/ \
  | grep -v "__pycache__"
```

각 print 가 (a) 사용자에게 보이는 진행 상황 → emit_progress 로 변환할 후보, (b) 디버그/완료 로그 → stderr 로 옮길 대상.

- [ ] **Step 2: cli.py 의 entry point 에서 emit_started + emit_completed 추가**

기존 main() 패턴 (대략):
```python
def main():
    args = parser.parse_args()
    load_project_env()
    # ... 실행 ...
```

수정 후 (개념적):
```python
import sys
from yt_common.protocol import emit_started, emit_completed, emit_progress

def main():
    args = parser.parse_args()
    load_project_env()

    # --run-id 가 있으면 사용, 없으면 0 (Phase 3 에서 추가됨, 0 이 placeholder)
    run_id = getattr(args, "run_id", 0)
    stage_run_id = 0  # Tauri 가 spawn 시 환경변수로 주입 (Phase 6)

    emit_started(stage="scraper", run_id=run_id, stage_run_id=stage_run_id)

    try:
        # 기존 실행 코드. 모든 사용자-facing print 는 stderr 로:
        # print("...") → print("...", file=sys.stderr)
        result = _run(args)
        emit_completed(stage_run_id=stage_run_id, status="completed",
                       total_cost_cents=0)
        return 0
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled",
                       partial=True)
        return 130
    except Exception as e:
        emit_completed(stage_run_id=stage_run_id, status="failed",
                       error=str(e))
        raise
```

- [ ] **Step 3: 모든 user-facing print 를 stderr 로 옮김**

`src/yt_scraper/cli.py` 와 `src/yt_scraper/pipeline/*.py` 안의 모든 `print(...)` 호출을 다음 중 하나로 변환:
- 진행 상황 / 단계 표시 → `emit_progress(stage="scraper", message="...")` (stdout JSON)
- 디버그 / 일반 로그 → `print(..., file=sys.stderr)`

검증 — 변환 후:
```bash
grep -n "print(" src/yt_scraper/ -r | grep -v stderr | grep -v __pycache__
```

Expected: 결과 없음 (또는 모두 emit_* 호출 또는 stderr 로 변환됨).

- [ ] **Step 4: smoke — yt_scraper 한 번 실행 + stdout 이 JSON only 인지 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
.venv/bin/python -m yt_scraper.cli "AI 뉴스" --top-n 3 2>/dev/null \
  | python3 -c "import json,sys; [json.loads(l) for l in sys.stdin if l.strip()]; print('OK')"
```

Expected: `OK` (모든 stdout line 이 valid JSON).

stderr 로 사람-친화적 로그가 잘 가는지도:
```bash
.venv/bin/python -m yt_scraper.cli "AI 뉴스" --top-n 3 2>&1 1>/dev/null | head
```

Expected: 한국어 진행 로그가 보임.

- [ ] **Step 5: 커밋**

```bash
git add src/yt_scraper/
git commit -m "feat(stage0): emit stdout JSON-line protocol, route prose logs to stderr"
```

### Task 2.2: yt_benchmarker 에 protocol 적용

**Files:**
- Modify: `src/yt_benchmarker/cli.py` 및 하위 모듈

- [ ] **Step 1: print 위치 매핑**

```bash
grep -rn "print(" src/yt_benchmarker/ | grep -v __pycache__
```

- [ ] **Step 2: cli.py 에 emit_started/emit_completed/emit_progress 적용**

Task 2.1 의 Step 2 와 동일한 try/except 구조. `stage="benchmarker"` 로 교체.

- [ ] **Step 3: 모든 user-facing print → stderr**

- [ ] **Step 4: smoke**

```bash
.venv/bin/python -m yt_benchmarker.cli --help 2>&1 | head
# 풀 실행은 input 데이터 의존이므로 unit test 또는 fixture 기반은 다음 plan
```

stdout 검증 (인자 부족 시 argparse error 도 stderr 로 가야 함 — argparse default):
```bash
.venv/bin/python -m yt_benchmarker.cli 2>/dev/null
```

Expected: stdout 비어있음.

- [ ] **Step 5: 커밋**

```bash
git add src/yt_benchmarker/
git commit -m "feat(stage1): emit stdout JSON-line protocol"
```

### Task 2.3: yt_scriptwriter 에 protocol 적용

**Files:**
- Modify: `src/yt_scriptwriter/cli.py` 및 하위

- [ ] **Step 1: print 위치 매핑** (`grep -rn "print(" src/yt_scriptwriter/`)
- [ ] **Step 2: emit_started/emit_completed 적용 (`stage="scriptwriter"`)**
- [ ] **Step 3: print → stderr**
- [ ] **Step 4: smoke (`--help` 만)**
- [ ] **Step 5: 커밋**

```bash
git add src/yt_scriptwriter/
git commit -m "feat(stage2): emit stdout JSON-line protocol"
```

### Task 2.4: yt_tts 에 protocol 적용

**Files:**
- Modify: `src/yt_tts/cli.py` 및 하위

- [ ] **Step 1: print 매핑**
- [ ] **Step 2: emit_* 적용 (`stage="tts"`). TTS 는 씬마다 mp3 1개 → 씬 단위 emit_progress + emit_output_saved**
- [ ] **Step 3: print → stderr**
- [ ] **Step 4: smoke**
- [ ] **Step 5: 커밋**

```bash
git add src/yt_tts/
git commit -m "feat(stage3): emit stdout JSON-line protocol"
```

### Task 2.5: yt_storyboarder 에 protocol 적용

**Files:**
- Modify: `src/yt_storyboarder/cli.py`

- [ ] **Step 1: print 매핑**
- [ ] **Step 2: emit_* 적용 (`stage="storyboarder"`)**
- [ ] **Step 3: print → stderr**
- [ ] **Step 4: smoke**
- [ ] **Step 5: 커밋**

```bash
git add src/yt_storyboarder/
git commit -m "feat(stage4): emit stdout JSON-line protocol"
```

### Task 2.6: yt_imager 에 protocol 적용

**Files:**
- Modify: `src/yt_imager/cli.py`

- [ ] **Step 1: print 매핑**
- [ ] **Step 2: emit_* 적용 (`stage="imager"`). 씬 단위 emit_progress + emit_output_saved + emit_cost (이미지 생성 비용)**
- [ ] **Step 3: print → stderr**
- [ ] **Step 4: smoke**
- [ ] **Step 5: 커밋**

```bash
git add src/yt_imager/
git commit -m "feat(stage5): emit stdout JSON-line protocol"
```

### Task 2.7: yt_editor 에 protocol 적용 (+ Remotion stdout streaming)

**Files:**
- Modify: `src/yt_editor/cli.py`
- Modify: `src/yt_editor/render.py`

design doc Reviewer Concerns #2: 현재 `subprocess.run(cmd, capture_output=True, text=True)` 사용. live streaming 으로 rewrite + ANSI progress 파싱 + emit_progress.

- [ ] **Step 1: render.py 의 현재 subprocess 호출 위치 확인**

```bash
grep -n "subprocess" src/yt_editor/render.py
```

- [ ] **Step 2: render.py 를 streaming 으로 rewrite**

기존:
```python
result = subprocess.run(cmd, capture_output=True, text=True)
```

수정 (개념적):
```python
import re
import subprocess
import sys

from yt_common.protocol import emit_progress

_PROGRESS_RE = re.compile(r"(\d+)\s*%")


def render_with_streaming(cmd: list[str]) -> int:
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,  # line-buffered
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        # Remotion ANSI 진행 line 파싱
        m = _PROGRESS_RE.search(line)
        if m:
            pct = int(m.group(1))
            emit_progress(stage="editor", scene=pct, total=100,
                          message="Remotion rendering")
        # 원본 line 은 stderr (사용자가 잡음 보고싶을 때)
        sys.stderr.write(line)
    return proc.wait()
```

- [ ] **Step 3: cli.py 에 emit_started/emit_completed 적용 (`stage="editor"`)**

- [ ] **Step 4: print → stderr (cli.py)**

- [ ] **Step 5: smoke (실 render 는 시간 길어서 dry-run 또는 mock — `--help` 만 확인)**

```bash
.venv/bin/python -m yt_editor.cli --help 2>&1 | head
```

- [ ] **Step 6: 커밋**

```bash
git add src/yt_editor/
git commit -m "feat(stage6): emit JSON-line protocol + Remotion stdout streaming"
```

### Task 2.8: yt_thumbnailer 에 protocol 적용

**Files:**
- Modify: `src/yt_thumbnailer/cli.py`

- [ ] **Step 1: print 매핑**
- [ ] **Step 2: emit_* 적용 (`stage="thumbnailer"`). 후보 이미지마다 emit_output_saved**
- [ ] **Step 3: print → stderr**
- [ ] **Step 4: smoke**
- [ ] **Step 5: 커밋**

```bash
git add src/yt_thumbnailer/
git commit -m "feat(stage7): emit stdout JSON-line protocol"
```

---

## Phase 3 — Stage CLI `--run-id` Input

각 stage CLI 에 `--run-id` argparse 인자 추가. 기존 positional file path 와 mutually exclusive (Reviewer Concerns #12). 1.0 에서는 받기만 하고 stage 코드 내부 동작은 안 바꿈 — Tauri 가 인자 전달할 수 있도록 표면만 추가. 실제 DB 기반 입력 구현은 별도 plan.

### Task 3.1: 8 stage 에 동일 패턴으로 `--run-id` argparse 인자 추가

**Files:**
- Modify: 8 stage 의 cli.py

- [ ] **Step 1: argparse pattern 결정**

각 cli.py 의 argparse 설정에 추가:
```python
parser.add_argument(
    "--run-id",
    type=int,
    default=None,
    help="app.db run id; mutually exclusive with positional file input",
)
```

기존 positional file path 인자가 있으면 mutual exclusion 검사:
```python
args = parser.parse_args()
if args.run_id is not None and getattr(args, "input_path", None):
    parser.error("--run-id and positional file path are mutually exclusive")
```

- [ ] **Step 2: yt_scraper/cli.py 에 적용**

(yt_scraper 는 keyword 가 positional 이라 mutual exclusion 의미 약함 — 그래도 일관성 위해 인자만 추가)

- [ ] **Step 3: yt_benchmarker/cli.py 에 적용**

input file path 가 positional 이면 mutual exclusion 적용.

- [ ] **Step 4: yt_scriptwriter, yt_tts, yt_storyboarder, yt_imager, yt_editor, yt_thumbnailer 에 동일 적용**

각 cli.py 에 `--run-id` 인자 + 적용 가능한 곳에 mutual exclusion.

- [ ] **Step 5: smoke — 8개 CLI 가 `--run-id 42 --help` 등 받을 때 깨지지 않는지**

```bash
for s in yt_scraper yt_benchmarker yt_scriptwriter yt_tts yt_storyboarder yt_imager yt_editor yt_thumbnailer; do
  echo "=== $s ===" >&2
  .venv/bin/python -m $s.cli --run-id 1 --help 2>&1 | head -3
done
```

Expected: 각 CLI 의 usage 출력에 `--run-id` 가 등장.

- [ ] **Step 6: 커밋**

```bash
git add src/yt_*/cli.py
git commit -m "feat(stages): add --run-id argparse argument (Tauri readiness)"
```

---

## Phase 4 — app.db Schema + Migration Script

### Task 4.1: 스키마 SQL 파일 + 마이그레이션 스크립트 — TDD

**Files:**
- Create: `db/migrations/0001_init.sql`
- Create: `db/migrate.py`
- Create: `tests/db/__init__.py`
- Create: `tests/db/test_migrate.py`

design doc B 섹션의 5개 테이블 + WAL pragma. Python 스크립트가 `.sqlite3` connect 후 SQL 실행. Tauri Rust 도 동일 SQL 을 읽을 수 있게 SQL 파일은 단일 SSOT.

- [ ] **Step 1: 0001_init.sql 작성**

`db/migrations/0001_init.sql`:
```sql
-- youtube-automation app.db schema v1
-- Tables: runs, stage_runs, stage_outputs, cost_events, app_meta
-- WAL mode is set by the migration runner (PRAGMA cannot be inside CREATE).

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  keyword TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  total_cost_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stage_runs (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  stage_order INTEGER NOT NULL,
  status TEXT NOT NULL,
  partial INTEGER NOT NULL DEFAULT 0,
  pid INTEGER,
  started_at INTEGER,
  ended_at INTEGER,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_stage_runs_run_id ON stage_runs(run_id);
CREATE INDEX IF NOT EXISTS idx_stage_runs_status ON stage_runs(status);

CREATE TABLE IF NOT EXISTS stage_outputs (
  id INTEGER PRIMARY KEY,
  stage_run_id INTEGER NOT NULL REFERENCES stage_runs(id) ON DELETE CASCADE,
  output_type TEXT NOT NULL,
  original_data_json TEXT NOT NULL,
  edited_data_json TEXT,
  user_edited INTEGER NOT NULL DEFAULT 0,
  file_path TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stage_outputs_stage_run_id ON stage_outputs(stage_run_id);
CREATE INDEX IF NOT EXISTS idx_stage_outputs_type ON stage_outputs(output_type);

CREATE TABLE IF NOT EXISTS cost_events (
  id INTEGER PRIMARY KEY,
  stage_run_id INTEGER NOT NULL REFERENCES stage_runs(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cents INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cost_events_stage_run_id ON cost_events(stage_run_id);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '1');
```

- [ ] **Step 2: 빈 `tests/db/__init__.py` 와 실패 테스트 작성**

`tests/db/__init__.py`:
```python
```

`tests/db/test_migrate.py`:
```python
"""Test app.db migration runner."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from db.migrate import migrate


def test_migrate_creates_5_tables(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)

    conn = sqlite3.connect(db)
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' "
        "AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()
    names = {r[0] for r in rows}
    conn.close()

    assert names == {"runs", "stage_runs", "stage_outputs",
                     "cost_events", "app_meta"}


def test_migrate_sets_wal_mode(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)

    conn = sqlite3.connect(db)
    mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    conn.close()
    assert mode.lower() == "wal"


def test_migrate_is_idempotent(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)
    migrate(db)  # 두 번째 호출은 raise 안 함
    migrate(db)

    conn = sqlite3.connect(db)
    rows = conn.execute("SELECT value FROM app_meta WHERE key='schema_version'").fetchone()
    conn.close()
    assert rows[0] == "1"


def test_migrate_creates_parent_dir(tmp_path):
    db = tmp_path / "deep" / "nested" / "app.db"
    migrate(db)
    assert db.exists()
```

- [ ] **Step 3: 테스트 실행 → 실패**

```bash
.venv/bin/pytest tests/db/test_migrate.py -v
```

Expected: ModuleNotFoundError 또는 동등.

- [ ] **Step 4: `db/migrate.py` 구현**

```python
"""Run all SQL migrations on a target SQLite db.

Usage:
    python -m db.migrate /path/to/app.db
    # or import: from db.migrate import migrate; migrate(Path('app.db'))
"""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def migrate(db_path: Path) -> None:
    """Apply all *.sql files in migrations/ in lexical order. Idempotent."""
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(db_path)
    try:
        # WAL must be set on the connection, not inside a transaction.
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")

        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            sql = sql_file.read_text(encoding="utf-8")
            conn.executescript(sql)
        conn.commit()
    finally:
        conn.close()


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: python -m db.migrate <path-to-app.db>", file=sys.stderr)
        return 2
    migrate(Path(sys.argv[1]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

또한 `db/__init__.py` 를 빈 파일로:
```python
```

- [ ] **Step 5: 테스트 실행 → 통과**

```bash
.venv/bin/pytest tests/db/test_migrate.py -v
```

Expected: 4 passed

- [ ] **Step 6: smoke — 실제 파일 한 번 만들기**

```bash
rm -f /tmp/app.db
.venv/bin/python -m db.migrate /tmp/app.db
sqlite3 /tmp/app.db ".tables"
sqlite3 /tmp/app.db "PRAGMA journal_mode;"
```

Expected: 5개 테이블 + `wal`.

- [ ] **Step 7: 커밋**

```bash
git add db/ tests/db/
git commit -m "feat(db): app.db schema v1 + Python migration runner (WAL, 5 tables)"
```

---

## Phase 5 — Tauri v2 + Solid 스캐폴드 (Frontend Placeholder)

### Task 5.1: Tauri v2 + Vite + Solid 프로젝트 초기화

**Files:**
- Create: `src-tauri/Cargo.toml`
- Create: `src-tauri/tauri.conf.json`
- Create: `src-tauri/build.rs`
- Create: `src-tauri/src/main.rs`
- Create: `src-tauri/src/lib.rs`
- Create: `frontend/package.json`
- Create: `frontend/index.html`
- Create: `frontend/vite.config.ts`
- Create: `frontend/tsconfig.json`
- Create: `frontend/src/main.tsx`
- Modify: `.gitignore`

design doc D5 + Reviewer Concerns #5: 공식 Solid 템플릿이 v2 에 있는지 먼저 확인. 있으면 활용, 없으면 manual setup.

- [ ] **Step 1: Tauri v2 + Solid 공식 템플릿 가용성 확인**

```bash
cd /tmp
npx create-tauri-app@latest test-tauri-solid -- --manager pnpm --template solid-ts --yes 2>&1 | tail
ls test-tauri-solid 2>/dev/null
rm -rf test-tauri-solid
```

(공식 템플릿이 있으면 그 구조를 참조)

- [ ] **Step 2: 프로젝트 root 에 frontend/ 디렉토리 + Solid scaffold 작성**

`frontend/package.json`:
```json
{
  "name": "youtube-automation-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "solid-js": "^1.8.0",
    "@tauri-apps/api": "^2.0.0"
  },
  "devDependencies": {
    "vite": "^5.0.0",
    "vite-plugin-solid": "^2.10.0",
    "typescript": "^5.4.0"
  }
}
```

`frontend/vite.config.ts`:
```typescript
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "esnext",
  },
});
```

`frontend/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "preserve",
    "jsxImportSource": "solid-js",
    "types": ["vite/client"],
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

`frontend/index.html`:
```html
<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <title>youtube-automation</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`frontend/src/main.tsx` (디자이너 산출물 도착 전 placeholder):
```tsx
import { render } from "solid-js/web";

const App = () => (
  <div style={{ "font-family": "ui-monospace, monospace", padding: "2rem" }}>
    <p>youtube-automation backend ready.</p>
    <p>UI 화면은 디자이너 산출물 도착 후 별도 plan 에서 구현됩니다.</p>
  </div>
);

const root = document.getElementById("root");
if (root) render(() => <App />, root);
```

- [ ] **Step 3: Tauri Rust scaffold 작성 — `src-tauri/Cargo.toml`**

```toml
[package]
name = "youtube-automation"
version = "0.1.0"
edition = "2021"

[lib]
name = "youtube_automation_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = ["tray-icon"] }
tauri-plugin-notification = "2"
tokio = { version = "1", features = ["full"] }
rusqlite = { version = "0.31", features = ["bundled"] }
nix = { version = "0.28", features = ["signal", "process"] }
libc = "0.2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
anyhow = "1"
chrono = { version = "0.4", features = ["serde"] }
```

`src-tauri/build.rs`:
```rust
fn main() {
    tauri_build::build()
}
```

`src-tauri/tauri.conf.json`:
```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "youtube-automation",
  "version": "0.1.0",
  "identifier": "com.qro.youtube-automation",
  "build": {
    "beforeDevCommand": "pnpm --dir frontend dev",
    "beforeBuildCommand": "pnpm --dir frontend build",
    "devUrl": "http://localhost:1420",
    "frontendDist": "../frontend/dist"
  },
  "app": {
    "windows": [
      {
        "title": "youtube-automation",
        "width": 1440,
        "height": 900,
        "minWidth": 1280,
        "minHeight": 800
      }
    ],
    "security": {
      "csp": null
    }
  },
  "plugins": {}
}
```

`src-tauri/src/main.rs`:
```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    youtube_automation_lib::run();
}
```

`src-tauri/src/lib.rs`:
```rust
//! Tauri v2 backend for youtube-automation. UI 화면은 디자이너 산출물 도착 후 별도 plan.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_app| Ok(()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 4: .gitignore 에 build artifact 추가**

기존 .gitignore 끝에 append:
```
# Tauri
src-tauri/target/

# Frontend
frontend/node_modules/
frontend/dist/
```

- [ ] **Step 5: frontend deps 설치**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
pnpm install 2>&1 | tail -5
```

(pnpm 이 없으면 `npm install` 또는 `bun install`. 선택은 사용자 환경에 따름.)

- [ ] **Step 6: dev server 부팅 검증 — 그러나 Tauri dev 는 시간 길어서 frontend 만 단독 검증**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
pnpm dev 2>&1 &
DEV_PID=$!
sleep 3
curl -s http://localhost:1420 | head -5
kill $DEV_PID 2>/dev/null
```

Expected: HTML body 가 보임 (placeholder 문구 포함).

- [ ] **Step 7: cargo check (Rust 빌드 검증, 실 build 안 함)**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo check 2>&1 | tail -10
```

Expected: warning 정도 + error 없이 끝남. 첫 cargo check 는 시간 길음 (의존성 다운로드).

- [ ] **Step 8: 커밋**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
git add src-tauri/ frontend/ .gitignore
git commit -m "feat(app): Tauri v2 + Vite + Solid scaffold (UI placeholder)"
```

---

## Phase 6 — Tauri Rust Backend Modules

각 module 을 독립적으로 작성. 모두 `src-tauri/src/<name>.rs` 에. lib.rs 에서 mod 선언.

### Task 6.1: db.rs — SQLite connection + migrations

**Files:**
- Create: `src-tauri/src/db.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: db.rs 작성**

```rust
//! SQLite connection management with WAL pragma + auto-migrate on init.

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 마이그레이션 SQL 은 빌드 시 binary 에 embed (단일 SSOT 는 db/migrations/0001_init.sql).
const MIGRATION_0001: &str = include_str!("../../db/migrations/0001_init.sql");

pub struct Db {
    conn: Mutex<Connection>,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("cannot create db parent {:?}", parent))?;
        }
        let conn = Connection::open(path)
            .with_context(|| format!("opening sqlite at {:?}", path))?;

        // WAL on connection (not inside transaction)
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        // Apply migrations idempotently.
        conn.execute_batch(MIGRATION_0001)
            .context("applying 0001_init.sql")?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn with<F, R>(&self, f: F) -> Result<R>
    where
        F: FnOnce(&Connection) -> Result<R>,
    {
        let conn = self.conn.lock().expect("db mutex poisoned");
        f(&conn)
    }
}

/// `~/Library/Application Support/youtube-automation/db/app.db`
pub fn default_db_path() -> PathBuf {
    let mut p = dirs::data_dir().expect("no data dir");
    p.push("youtube-automation");
    p.push("db");
    p.push("app.db");
    p
}
```

`Cargo.toml` 의 `[dependencies]` 에 `dirs = "5"` 추가:

```toml
dirs = "5"
```

- [ ] **Step 2: lib.rs 에서 mod 선언 + Tauri state 등록**

```rust
mod db;

use db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Db::open(&db::default_db_path())
        .expect("failed to open app.db");

    tauri::Builder::default()
        .manage(db)
        .setup(|_app| Ok(()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -10
```

Expected: 컴파일 OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/Cargo.toml src-tauri/src/db.rs src-tauri/src/lib.rs
git commit -m "feat(app): db module with WAL + auto-migrate (0001_init.sql embedded)"
```

### Task 6.2: spawn.rs — Process group subprocess (setsid)

**Files:**
- Create: `src-tauri/src/spawn.rs`
- Modify: `src-tauri/src/lib.rs`

design doc A1 v3 critical 섹션 그대로 구현. tokio::process::Command + pre_exec(setsid).

- [ ] **Step 1: spawn.rs 작성**

```rust
//! Spawn stage CLI as its own process group via setsid.
//!
//! tauri-plugin-shell does not expose pre_exec, so we drop down to
//! tokio::process::Command. The child's pid == pgid after setsid, so a
//! single column tracks both.

use anyhow::{Context, Result};
use std::os::unix::process::CommandExt;
use std::process::Stdio;
use tokio::process::{Child, Command};

pub struct SpawnResult {
    pub child: Child,
    pub pid: i32,
}

pub fn spawn_stage(program: &str, args: &[&str], env: Vec<(String, String)>)
    -> Result<SpawnResult>
{
    let mut cmd = Command::new(program);
    cmd.args(args);
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    cmd.kill_on_drop(false);

    for (k, v) in env {
        cmd.env(k, v);
    }

    // Make this child the leader of a new session/process group.
    // pid_t == pgid afterward, so kill(-pid, SIGINT) reaches the whole group
    // including ffmpeg/npx descendants spawned by Stage 6.
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() == -1 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }

    let child = cmd.spawn().context("failed to spawn stage subprocess")?;
    let pid = child.id().context("child has no pid")? as i32;

    Ok(SpawnResult { child, pid })
}
```

- [ ] **Step 2: lib.rs 에 mod 선언**

```rust
mod db;
mod spawn;
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -5
```

Expected: 컴파일 OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/spawn.rs src-tauri/src/lib.rs
git commit -m "feat(app): spawn module with setsid process group (Stage 6 child cleanup)"
```

### Task 6.3: stdout_reader.rs — JSON-line parser + frontend emit

**Files:**
- Create: `src-tauri/src/stdout_reader.rs`
- Modify: `src-tauri/src/lib.rs`
- Modify: `src-tauri/Cargo.toml`

- [ ] **Step 1: stdout_reader.rs 작성**

```rust
//! Read stage stdout line-by-line, parse JSON, dispatch.
//!
//! Non-JSON lines are warned + skipped (CLI bug detection).

use anyhow::Result;
use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::ChildStdout;

pub async fn pump(app: AppHandle, stage_run_id: i64, stdout: ChildStdout) -> Result<()> {
    let mut reader = BufReader::new(stdout).lines();

    while let Some(line) = reader.next_line().await? {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(trimmed) {
            Ok(mut v) => {
                if let Value::Object(ref mut map) = v {
                    map.insert("stage_run_id".into(), Value::from(stage_run_id));
                }
                let _ = app.emit("stage-event", v);
            }
            Err(e) => {
                eprintln!(
                    "[stdout_reader] non-JSON line on stage_run_id={} ({}): {:?}",
                    stage_run_id, e, trimmed
                );
            }
        }
    }
    Ok(())
}
```

- [ ] **Step 2: lib.rs 에 mod 선언**

```rust
mod db;
mod spawn;
mod stdout_reader;
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -5
```

Expected: 컴파일 OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/stdout_reader.rs src-tauri/src/lib.rs
git commit -m "feat(app): stdout_reader pumps JSON-line events to frontend"
```

### Task 6.4: cancel.rs — SIGINT to -pid via nix

**Files:**
- Create: `src-tauri/src/cancel.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: cancel.rs 작성**

```rust
//! Cooperative cancel: SIGINT to the entire process group.

use anyhow::Result;
use nix::sys::signal::{kill, Signal};
use nix::unistd::Pid;

/// Send SIGINT to the process group led by `pid`.
/// Stage CLI handles signal cleanly: cleanup + DB mark partial=true + exit 1.
pub fn send_sigint_group(pid: i32) -> Result<()> {
    // Negative pid -> the whole process group.
    kill(Pid::from_raw(-pid), Signal::SIGINT)?;
    Ok(())
}

/// Escalation after timeout: SIGKILL to the process group.
pub fn send_sigkill_group(pid: i32) -> Result<()> {
    kill(Pid::from_raw(-pid), Signal::SIGKILL)?;
    Ok(())
}

/// Liveness probe used by orphan reconciliation.
pub fn is_alive(pid: i32) -> bool {
    // signal 0 doesn't deliver, just checks delivery permission + existence.
    kill(Pid::from_raw(pid), None).is_ok()
}
```

- [ ] **Step 2: lib.rs 에 mod 선언**

```rust
mod cancel;
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -5
```

Expected: OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/cancel.rs src-tauri/src/lib.rs
git commit -m "feat(app): cancel module — SIGINT/SIGKILL to process group via nix"
```

### Task 6.5: recovery.rs — Orphan reconciliation on startup

**Files:**
- Create: `src-tauri/src/recovery.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: recovery.rs 작성**

```rust
//! Crash recovery: stale 'running' rows -> 'failed (orphaned)'.
//!
//! Called once at app startup. Until this finishes, "+ New Run" UI is
//! disabled (Reviewer Concerns #14).

use anyhow::Result;
use crate::cancel::is_alive;
use crate::db::Db;

pub fn reconcile_on_startup(db: &Db) -> Result<usize> {
    db.with(|conn| {
        // Collect stale rows.
        let mut stmt = conn.prepare(
            "SELECT id, pid FROM stage_runs WHERE status = 'running'"
        )?;
        let rows: Vec<(i64, Option<i64>)> = stmt
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);

        let mut orphaned = 0;
        for (id, pid) in rows {
            let alive = pid.map(|p| is_alive(p as i32)).unwrap_or(false);
            if !alive {
                conn.execute(
                    "UPDATE stage_runs
                       SET status = 'failed',
                           partial = 1,
                           error_message = 'orphaned (app crashed)'
                     WHERE id = ?1",
                    [id],
                )?;
                orphaned += 1;
            }
        }
        Ok(orphaned)
    })
}
```

- [ ] **Step 2: lib.rs 에서 startup 시 reconcile 호출**

```rust
mod cancel;
mod db;
mod recovery;
mod spawn;
mod stdout_reader;

use db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Db::open(&db::default_db_path())
        .expect("failed to open app.db");

    let orphaned = recovery::reconcile_on_startup(&db)
        .expect("recovery failed");
    if orphaned > 0 {
        eprintln!("recovered {} orphaned stage_runs", orphaned);
    }

    tauri::Builder::default()
        .manage(db)
        .setup(|_app| Ok(()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -5
```

Expected: OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/recovery.rs src-tauri/src/lib.rs
git commit -m "feat(app): orphan reconciliation on startup — stale 'running' -> 'failed'"
```

### Task 6.6: caffeinate.rs — Sleep prevention holder

**Files:**
- Create: `src-tauri/src/caffeinate.rs`
- Modify: `src-tauri/src/lib.rs`

design doc C5: 활성 stage 동안 `caffeinate -i -s` subprocess 유지. 끝나면 종료.

- [ ] **Step 1: caffeinate.rs 작성**

```rust
//! Hold `caffeinate -i -s` while at least one active stage exists.
//!
//! Limitation: lid-close on battery still sleeps regardless (Reviewer
//! Concerns #4). AC + lid-open is the supported scenario.

use anyhow::Result;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

pub struct Caffeinate {
    holder: Mutex<Option<Child>>,
    active_count: Mutex<usize>,
}

impl Caffeinate {
    pub fn new() -> Self {
        Self {
            holder: Mutex::new(None),
            active_count: Mutex::new(0),
        }
    }

    /// Call when a stage starts.
    pub fn acquire(&self) -> Result<()> {
        let mut count = self.active_count.lock().unwrap();
        *count += 1;
        if *count == 1 {
            let mut h = self.holder.lock().unwrap();
            if h.is_none() {
                let child = Command::new("caffeinate")
                    .args(["-i", "-s"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()?;
                *h = Some(child);
            }
        }
        Ok(())
    }

    /// Call when a stage finishes (any status).
    pub fn release(&self) -> Result<()> {
        let mut count = self.active_count.lock().unwrap();
        if *count > 0 {
            *count -= 1;
        }
        if *count == 0 {
            let mut h = self.holder.lock().unwrap();
            if let Some(mut child) = h.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        Ok(())
    }
}

impl Default for Caffeinate {
    fn default() -> Self {
        Self::new()
    }
}
```

- [ ] **Step 2: lib.rs 에 mod 선언**

```rust
mod caffeinate;
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -5
```

Expected: OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/caffeinate.rs src-tauri/src/lib.rs
git commit -m "feat(app): caffeinate holder — sleep prevention while stages run"
```

### Task 6.7: tray.rs — Menubar tray (UI 화면 X)

**Files:**
- Create: `src-tauri/src/tray.rs`
- Modify: `src-tauri/src/lib.rs`
- Modify: `src-tauri/Cargo.toml`

design doc C1: Tauri v2 tray 플러그인. UI 화면 (popover content 등) 은 다음 plan. 이번엔 tray icon 만 띄움.

- [ ] **Step 1: tray.rs 작성**

```rust
//! Menubar tray icon. Window close hides; app stays in tray.
//!
//! Popover content + amber LED pulse is in the UI plan (post-designer).

use anyhow::Result;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

pub fn install(app: &AppHandle) -> Result<()> {
    let show = MenuItem::with_id(app, "show", "Show window", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, Some("Cmd+Q"))?;
    let menu = Menu::with_items(app, &[&show, &quit])?;

    let _tray = TrayIconBuilder::with_id("main")
        .tooltip("youtube-automation")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}
```

- [ ] **Step 2: lib.rs 에 mod + setup 에서 install 호출**

```rust
mod tray;

// ... in run():
tauri::Builder::default()
    .manage(db)
    .setup(|app| {
        tray::install(app.handle())?;
        Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
```

- [ ] **Step 3: 윈도우 X 닫기 → quit 대신 hide 동작 추가**

`src-tauri/src/lib.rs` 의 Builder 에 window event handler:

```rust
tauri::Builder::default()
    .manage(db)
    .on_window_event(|window, event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    })
    .setup(|app| {
        tray::install(app.handle())?;
        Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
```

- [ ] **Step 4: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -10
```

Expected: 컴파일 OK.

- [ ] **Step 5: 커밋**

```bash
git add src-tauri/src/tray.rs src-tauri/src/lib.rs
git commit -m "feat(app): menubar tray + close-to-hide (UI popover deferred)"
```

### Task 6.8: cost.rs — 'cost' 이벤트를 cost_events 로 INSERT

**Files:**
- Create: `src-tauri/src/cost.rs`
- Modify: `src-tauri/src/lib.rs`

design doc G1 v3: Tauri 가 stdout 'cost' 이벤트 받아 INSERT. CLI 는 storage-agnostic.

- [ ] **Step 1: cost.rs 작성**

```rust
//! Insert cost_events from stdout 'cost' protocol messages.
//!
//! Per design doc G1: CLI is storage-agnostic. Tauri owns the write.

use anyhow::Result;
use chrono::Utc;
use serde::Deserialize;

use crate::db::Db;

#[derive(Debug, Deserialize)]
pub struct CostEvent {
    pub provider: String,
    pub model: String,
    pub cents: i64,
    #[serde(default)]
    pub input_tokens: Option<i64>,
    #[serde(default)]
    pub output_tokens: Option<i64>,
}

pub fn insert(db: &Db, stage_run_id: i64, ev: &CostEvent) -> Result<()> {
    db.with(|conn| {
        conn.execute(
            "INSERT INTO cost_events
                 (stage_run_id, provider, model, input_tokens, output_tokens, cents, ts)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                stage_run_id,
                ev.provider,
                ev.model,
                ev.input_tokens,
                ev.output_tokens,
                ev.cents,
                Utc::now().timestamp(),
            ],
        )?;
        Ok(())
    })
}
```

- [ ] **Step 2: stdout_reader 에 'cost' 이벤트 dispatch**

`src-tauri/src/stdout_reader.rs` 의 `pump()` 안 매칭 부분 확장:

```rust
use crate::cost::{insert as insert_cost, CostEvent};
use crate::db::Db;

pub async fn pump(
    app: AppHandle,
    db: std::sync::Arc<Db>,
    stage_run_id: i64,
    stdout: ChildStdout,
) -> Result<()> {
    let mut reader = BufReader::new(stdout).lines();

    while let Some(line) = reader.next_line().await? {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(trimmed) {
            Ok(mut v) => {
                if let Value::Object(ref mut map) = v {
                    map.insert("stage_run_id".into(), Value::from(stage_run_id));

                    // Side-effect: cost events go to cost_events table.
                    if map.get("event").and_then(Value::as_str) == Some("cost") {
                        match serde_json::from_value::<CostEvent>(Value::Object(map.clone())) {
                            Ok(ev) => {
                                if let Err(e) = insert_cost(&db, stage_run_id, &ev) {
                                    eprintln!("[cost] insert failed: {:?}", e);
                                }
                            }
                            Err(e) => {
                                eprintln!("[cost] parse failed: {:?}", e);
                            }
                        }
                    }
                }
                let _ = app.emit("stage-event", v);
            }
            Err(e) => {
                eprintln!(
                    "[stdout_reader] non-JSON line on stage_run_id={} ({}): {:?}",
                    stage_run_id, e, trimmed
                );
            }
        }
    }
    Ok(())
}
```

- [ ] **Step 3: lib.rs 에 mod 선언**

```rust
mod cost;
```

- [ ] **Step 4: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -10
```

Expected: 컴파일 OK.

- [ ] **Step 5: 커밋**

```bash
git add src-tauri/src/cost.rs src-tauri/src/stdout_reader.rs src-tauri/src/lib.rs
git commit -m "feat(app): cost handler — stdout 'cost' events -> cost_events table"
```

---

## Phase 7 — External CLI Run Polling Reconciliation

### Task 7.1: poll.rs — 5–10초 간격 DB poll

**Files:**
- Create: `src-tauri/src/poll.rs`
- Modify: `src-tauri/src/lib.rs`

design doc A5 v3: 외부 CLI 가 직접 실행한 run 은 stdout push 무관, polling 만으로 잡힘. lag 5–10초 acceptable.

- [ ] **Step 1: poll.rs 작성**

```rust
//! Reconciliation polling for external CLI runs.
//!
//! Stage CLI invoked from terminal writes to app.db directly (future:
//! via --app-db flag). Tauri polls stage_runs every 7s to surface those
//! runs in the activity feed. Lag 5–10s is acceptable per design doc A5.

use anyhow::Result;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

use crate::db::Db;

pub fn spawn(app: AppHandle, db: Arc<Db>) {
    tokio::spawn(async move {
        loop {
            if let Err(e) = poll_once(&app, &db).await {
                eprintln!("[poll] error: {:?}", e);
            }
            sleep(Duration::from_secs(7)).await;
        }
    });
}

async fn poll_once(app: &AppHandle, db: &Db) -> Result<()> {
    let recent = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, run_id, stage, status, started_at, ended_at
               FROM stage_runs
              WHERE started_at > strftime('%s','now','-1 hour')
              ORDER BY started_at DESC LIMIT 50",
        )?;
        let rows: Vec<serde_json::Value> = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, i64>(0)?,
                    "run_id": r.get::<_, i64>(1)?,
                    "stage": r.get::<_, String>(2)?,
                    "status": r.get::<_, String>(3)?,
                    "started_at": r.get::<_, Option<i64>>(4)?,
                    "ended_at": r.get::<_, Option<i64>>(5)?,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })?;

    let _ = app.emit("activity-snapshot", recent);
    Ok(())
}
```

- [ ] **Step 2: lib.rs 에서 mod + setup 시 spawn**

```rust
mod poll;

// in setup closure (after tray::install):
let app_handle = app.handle().clone();
let db_arc = std::sync::Arc::new(/* ... */); // 또는 state 에서 꺼내기
poll::spawn(app_handle, db_arc);
```

(실제로는 Db 를 Arc 로 share 하기 위한 setup 변경 필요. 간략 버전:)

```rust
use std::sync::Arc;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Arc::new(
        Db::open(&db::default_db_path()).expect("failed to open app.db"),
    );

    let orphaned = recovery::reconcile_on_startup(&db)
        .expect("recovery failed");
    if orphaned > 0 {
        eprintln!("recovered {} orphaned stage_runs", orphaned);
    }

    let db_for_state = db.clone();

    tauri::Builder::default()
        .manage(db_for_state)
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(move |app| {
            tray::install(app.handle())?;
            poll::spawn(app.handle().clone(), db.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: cargo check**

```bash
cd src-tauri && cargo check 2>&1 | tail -10
```

Expected: 컴파일 OK.

- [ ] **Step 4: 커밋**

```bash
git add src-tauri/src/poll.rs src-tauri/src/lib.rs
git commit -m "feat(app): polling reconciliation for external CLI runs (7s interval)"
```

---

## Phase 8 — Integration Test (Tauri-less smoke)

### Task 8.1: yt_scraper 가 protocol 따라 emit 하는지 통합 테스트

**Files:**
- Create: `tests/integration/__init__.py`
- Create: `tests/integration/test_protocol_smoke.py`

전체 Tauri integration 은 GUI 환경 의존이라 별도 plan. 여기선 Python 측 protocol 이 일관된지만 검증.

- [ ] **Step 1: 빈 `tests/integration/__init__.py`**

```python
```

- [ ] **Step 2: smoke test 작성**

`tests/integration/test_protocol_smoke.py`:
```python
"""Integration smoke: each stage CLI emits valid JSON-line protocol on stdout."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
PYTHON = REPO / ".venv" / "bin" / "python"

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


@pytest.mark.parametrize("stage", STAGES_WITH_HELP_ONLY)
def test_help_does_not_pollute_stdout_with_non_json(stage):
    """`--help` outputs argparse usage which is fine on stdout — but no rogue prints.

    argparse prints usage to stdout by default (POSIX). For our protocol
    contract, --help is an exception (parser exits before main() runs, so
    no protocol event is emitted). The check: no random Korean status
    prints from module import.
    """
    result = subprocess.run(
        [str(PYTHON), "-m", f"{stage}.cli", "--help"],
        capture_output=True,
        text=True,
        cwd=REPO,
    )
    # argparse 가 stdout 에 usage 를 쏟는 건 정상 (--help 는 protocol 면제).
    # 우리 검증: import 시 Korean 진행 print 가 stdout 에 새지 않는다.
    # usage 문자열엔 한국어가 없어야 한다 (모든 한국어 메시지는 stderr 로 옮김).
    assert "오류" not in result.stdout
    assert "진행" not in result.stdout
    assert "완료" not in result.stdout
    assert result.returncode == 0
```

- [ ] **Step 3: 테스트 실행**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
.venv/bin/pytest tests/integration/test_protocol_smoke.py -v
```

Expected: 8 passed (8 stage 의 --help 가 한국어 진행 print 안 흘림).

- [ ] **Step 4: 실패 시 — 한국어가 stdout 에 남았다는 뜻이라 Phase 2 의 stage 별 task 로 돌아가서 정리.**

- [ ] **Step 5: 커밋**

```bash
git add tests/integration/
git commit -m "test(integration): verify --help does not leak Korean prose to stdout"
```

---

## Phase 9 — README 갱신

### Task 9.1: yt_common 패키지 README + project root README 의 macOS app 섹션

**Files:**
- Create: `src/yt_common/README.md`
- Modify: `README.md` (project root)

CLAUDE.md 규칙: stage 폴더에 README 가 있어야 함. yt_common 도 일관성 위해 README.

- [ ] **Step 1: `src/yt_common/README.md` 작성**

````markdown
# yt_common — 공통 유틸리티

Stage 0~7 의 모든 `yt_*` 패키지가 import 하는 공유 라이브러리. 단독으로 실행되는 CLI 가 아님.

## 모듈

- `dotenv_loader.py` — `load_project_env()`. cwd 부모를 거슬러 .env 를 찾고 로드. Tauri GUI 가 다른 cwd 로 launch 해도 같은 .env 발견.
- `protocol.py` — stdout JSON-line 이벤트 emitter. `emit_started`, `emit_progress`, `emit_cost`, `emit_output_saved`, `emit_retry`, `emit_completed`. Tauri 가 line-by-line 파싱.

## 사용

```python
from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import emit_started, emit_completed, emit_progress

def main():
    load_project_env()
    emit_started(stage="scraper", run_id=run_id, stage_run_id=stage_run_id)
    try:
        # ...
        emit_completed(stage_run_id=stage_run_id, status="completed",
                       total_cost_cents=total)
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled",
                       partial=True)
```

## 계약

- 모든 stage CLI 의 `stdout` 은 valid JSON line 만. 사람-친화 로그는 `stderr`.
- 비-JSON line 은 protocol violation — Tauri 가 warning 로그 후 skip.
- 새 이벤트 타입을 추가할 때 `SCHEMA_VERSION` 을 올리고 Tauri Rust 의 `cost.rs` 등 consumer 도 동시에 갱신.
````

- [ ] **Step 2: project root `README.md` 의 끝에 macOS app 섹션 append**

기존 README.md 내용 유지하고 끝에 추가:

```markdown

---

## macOS 데스크톱 앱 (Backend Foundation, v1.0)

이 repo 는 CLI 묶음 + Tauri v2 backend foundation 을 제공한다. UI 화면은 디자이너 산출물 도착 후 별도 구현.

### 빌드

```bash
# Frontend (Solid placeholder)
cd frontend && pnpm install

# Tauri dev
cd /Users/kyle/Documents/projects/youtube-automation
cargo tauri dev
```

### 데이터 위치

- `app.db`: `~/Library/Application Support/youtube-automation/db/app.db` (auto-migrate on launch)
- `output/`: 기존 project repo 안의 `output/` 그대로 (1.1 에서 Library 로 이전)
- 기존 cache.db 7개: `data/` 안에 그대로 (LLM/API response cache 역할)

### Stage CLI 사용 (변경)

각 stage CLI 가 `--run-id` 인자 받음. stdout 은 JSON-line protocol, 진행 로그는 stderr 로.

```bash
# 단독 실행 (stdout JSON 보임)
.venv/bin/python -m yt_scraper.cli "AI 뉴스" --run-id 42

# Tauri 가 spawn 시
TAURI 가 자동으로 process group setsid + stdout pump
```

### 참조

- 설계 결정: `~/.gstack/projects/qro-story-youtube-automation/kyle-main-design-20260509-112320.md`
- 구현 plan: `docs/superpowers/plans/2026-05-09-macos-app-foundation.md`
```

- [ ] **Step 3: 커밋**

```bash
git add src/yt_common/README.md README.md
git commit -m "docs: yt_common README + macOS app section in project README"
```

---

## Done

이 plan 의 모든 phase 가 끝나면:

- ✓ 8 stage CLI 가 yt_common.protocol 로 stdout JSON-line emit
- ✓ 8 stage CLI 가 `--run-id` 인자 받음 (1.0 에선 표면만, 내부 동작은 다음 plan)
- ✓ app.db 5개 테이블 + WAL pragma + Python 마이그레이션 스크립트
- ✓ Tauri v2 + Solid placeholder scaffold
- ✓ Tauri Rust backend 8개 module: db / spawn / stdout_reader / cancel / recovery / caffeinate / tray / cost / poll
- ✓ Crash recovery on startup
- ✓ External CLI run polling (7초 간격)
- ✓ 통합 smoke test (8 stage 의 stdout 이 깨끗)

**Out of scope (다음 plan 후보):**
- 디자이너 산출물 기반 stage 별 UI 화면 (Stage 0/1/2/.../7)
- DESIGN.md 토큰을 Solid 컴포넌트 라이브러리로
- CodeMirror 6 + 한국어 IME 검증 (Stage 2 대본 에디터)
- Notification UI / Dock badge / activity feed 시각 디자인
- Stage CLI 의 `--run-id` 가 실제로 DB row 를 입력으로 사용하는 인터페이스 (현재는 인자만 받음)
- Distribution (codesign / dmg / installer / 자동 업데이트)
- Reviewer Concerns 의 14개 항목 (대부분 구현 도중 자연스럽게 hit)
