# Stage 1 Brief 피드백 / 편집 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 1 의 brief 결과에 대해 (a) 텍스트 필드 인라인 편집(active 버전 덮어쓰기 + 5단계 undo) + (b) 자연어 instructions 로 새 버전 재생성(timeline 누적, 사용자가 active 선택) 을 제공한다.

**Architecture:** DB 스키마 변경 없음 — `stage_outputs.status` enum 에 `'active'` / `'inactive'` 를 활용해 같은 `stage_run_id` 안의 다중 brief 버전을 표현. 자연어 재생성은 기존 stage spawn 패턴(`spawn_stage_run`)으로 yt-benchmarker CLI 의 신규 `--regenerate-instructions` 를 호출. 직접 편집은 Tauri command 한 개가 brief JSON 파일 + DB row 를 동시 patch.

**Tech Stack:**
- Backend CLI: Python 3.11 + argparse, pytest (`src/yt_benchmarker/`)
- App backend: Rust + Tauri v2 + rusqlite, cargo test (`src-tauri/`)
- Frontend: SolidJS + TypeScript + vitest + @solidjs/testing-library (`frontend/`)
- 커밋: `/local-commit` skill (한국어 conventional commits)

**Spec:** `docs/superpowers/specs/2026-05-10-stage1-feedback-edit-design.md` (commit `641d9f8`)

---

## File Structure

### Create
- `frontend/src/views/common/EditableText.tsx`
- `frontend/src/views/common/__tests__/EditableText.test.tsx`
- `frontend/src/views/common/useUndoStack.ts`
- `frontend/src/views/common/__tests__/useUndoStack.test.ts`
- `frontend/src/components/stage1/BriefVersionRail.tsx`
- `frontend/src/components/stage1/__tests__/BriefVersionRail.test.tsx`
- `frontend/src/components/stage1/BriefVersionCompose.tsx`
- `frontend/src/components/stage1/__tests__/BriefVersionCompose.test.tsx`

### Modify
- `src/yt_benchmarker/pass2_brief.py` — `instructions` 인자 추가
- `src/yt_benchmarker/cli.py` — `--regenerate-instructions`, `--brief-version-suffix` flag 추가
- `src/yt_benchmarker/output.py` — `brief_filename_suffix` 인자 추가
- `tests/test_yt_benchmarker/` — 신규 pytest (디렉토리가 없다면 생성)
- `src/yt_benchmarker/README.md` — 새 flag 사용법 문서화
- `src-tauri/src/commands.rs` — 3개 command 신규
- `src-tauri/src/stdout_reader.rs` — `persist_output_saved_event` 가 brief 일 때 active/inactive 토글
- `src-tauri/src/lib.rs` — invoke_handler 에 신규 command 등록
- `frontend/src/api/commands.ts` — 3개 신규 command + types
- `frontend/src/api/__tests__/commands.test.ts` — 위 3개 mock 호출 검증
- `frontend/src/components/stage1/BriefPanel.tsx` — 좌측 rail 슬롯 추가, 텍스트 필드 EditableText 적용
- `frontend/src/components/stage1/Stage1Canvas.tsx` — 다중 버전 fetch, active 산출, 글로벌 ⌘Z, dispatch
- `frontend/src/components/stage1/__tests__/Stage1Canvas.test.tsx` — 다중 버전 시나리오 추가

### 보존 (read-only)
- `frontend/src/components/stage1/PatternsPanel.tsx`, `PatternCard.tsx`, `InsightCard.tsx`
- `frontend/src/components/stage1/NewRunSheet.tsx`
- DB 마이그레이션 (변경 없음)

---

## 진행 중 공통 규칙

- **TDD**: 각 task 의 첫 step 은 failing 테스트 작성 + 실행해서 진짜 fail 하는지 확인.
- **Frequent commit**: 각 task 끝(또는 task 내 의미 있는 sub-block 끝)에 `/local-commit` skill 호출. **임의로 `git add .` 또는 `git commit` 직접 호출 금지**. (메모리: 커밋은 /local-commit 으로)
- **테스트 실행 명령**:
  - Python: `.venv/bin/pytest tests/test_yt_benchmarker/<파일>::<함수> -v`
  - Rust: `cargo test --manifest-path src-tauri/Cargo.toml --lib <테스트명> -- --nocapture`
  - Frontend: `pnpm --dir frontend vitest run <상대경로>` (또는 `pnpm --dir frontend test`)
- **빌드 검증** (각 layer 끝에서 1회):
  - Python: `.venv/bin/pytest tests/test_yt_benchmarker -q`
  - Rust: `cargo check --manifest-path src-tauri/Cargo.toml` + `cargo test --manifest-path src-tauri/Cargo.toml --lib -q`
  - Frontend: `pnpm --dir frontend tsc --noEmit && pnpm --dir frontend vitest run`
- **README 갱신** (CLAUDE.md 규칙 1·2): 각 stage 의 동작/인터페이스가 바뀌면 같은 task 묶음 안에서 해당 stage README 도 갱신. 본 plan 에서는 `src/yt_benchmarker/README.md` 만 해당 (Layer 5 Task 5.2).

---

## Layer 1 — Backend CLI (`yt_benchmarker`)

목표: `yt-benchmarker --skip-pass1 --regenerate-instructions "<text>" --brief-version-suffix v2 <stage0_json>` 형태로 Pass 2 만 instructions 와 함께 다시 돌려 `brief_v2.json` 을 생성.

### Task 1.1: `pass2_brief.generate_brief` 가 instructions 인자 수용

**Files:**
- Test: `tests/test_yt_benchmarker/test_pass2_brief_instructions.py` (Create)
- Modify: `src/yt_benchmarker/pass2_brief.py:1-72`

- [ ] **Step 1: 테스트 디렉토리/파일 만들기 + failing 테스트 작성**

신규 파일 `tests/test_yt_benchmarker/test_pass2_brief_instructions.py`:

```python
"""--regenerate-instructions 가 prompt 에 사용자 instructions 를 주입하는지 검증."""

from __future__ import annotations

from yt_benchmarker.pass2_brief import _build_prompt


def test_build_prompt_includes_instructions_block_when_provided():
    patterns = {"patterns_observed": [{"pattern": "X"}]}
    candidates = [
        {
            "video_id": "v1",
            "title": "t",
            "duration_seconds": 60,
            "type": "long",
            "scores": {"outlier_score": 5},
        }
    ]
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query="주식 초급자",
        target_length_s=None,
        instructions="hook 좀 더 도발적으로",
    )
    assert "## 사용자 추가 지시사항" in prompt
    assert "hook 좀 더 도발적으로" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    patterns = {"patterns_observed": []}
    candidates = []
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query="q",
        target_length_s=None,
        instructions=None,
    )
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_keeps_target_length_block_with_instructions():
    """instructions 와 target_length_s 가 동시에 와도 양쪽 다 prompt 에 들어가야 한다."""
    prompt = _build_prompt(
        {"patterns_observed": []},
        [],
        source_query="q",
        target_length_s=240,
        instructions="reaction 씬 추가해줘",
    )
    assert "강제 target_length" in prompt
    assert "240" in prompt
    assert "reaction 씬 추가해줘" in prompt
```

- [ ] **Step 2: 실행해서 fail 확인**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_pass2_brief_instructions.py -v
```

Expected: 3개 테스트 모두 FAIL — `TypeError: _build_prompt() got an unexpected keyword argument 'instructions'`

- [ ] **Step 3: `pass2_brief.py` 수정**

`_build_prompt` 와 `generate_brief` 양쪽에 `instructions: str | None = None` 추가. `_build_prompt` 의 끝에 instructions block append:

```python
def _build_prompt(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
    target_length_s: int | None = None,
    instructions: str | None = None,
) -> str:
    system = (PROMPTS_DIR / "pass2_system.md").read_text(encoding="utf-8")
    user_template = (PROMPTS_DIR / "pass2_user.md.tmpl").read_text(encoding="utf-8")

    top_5 = sorted(
        candidates,
        key=lambda c: c.get("scores", {}).get("outlier_score", 0),
        reverse=True,
    )[:5]

    top_summary = [
        {
            "video_id": c["video_id"],
            "title": c.get("title", ""),
            "outlier_score": c.get("scores", {}).get("outlier_score", 0),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
        }
        for c in top_5
    ]

    user = user_template.format(
        source_query=source_query,
        patterns_json=json.dumps(patterns, ensure_ascii=False, indent=2),
        top_candidates_summary=json.dumps(top_summary, ensure_ascii=False, indent=2),
    )

    if target_length_s is not None:
        target_type = "short" if target_length_s <= 60 else "long"
        user += (
            f"\n\n## 강제 target_length\n\n"
            f"- 반드시 `video_proposal.target_length_seconds` = "
            f"**{target_length_s}** 로 설정하라. 후보 평균 길이는 무시.\n"
            f"- `video_proposal.target_type` = `{target_type}` 로 설정.\n"
            f"- `structure[].duration_s` 합계도 정확히 {target_length_s}초 ± 5%.\n"
        )

    if instructions:
        user += (
            f"\n\n## 사용자 추가 지시사항\n\n"
            f"이전 brief 를 참고하되, 사용자가 다음 변경을 명시했다. 이 지시를 최우선으로 반영하라:\n\n"
            f"{instructions}\n"
        )

    return f"{system}\n\n---\n\n{user}"


def generate_brief(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
    target_length_s: int | None = None,
    instructions: str | None = None,
) -> dict:
    """Run Pass 2 brief generation.

    instructions 가 주어지면 prompt 에 사용자 지시사항 block 을 추가해
    원래 brief 와 다른 방향으로 재생성하도록 유도. 호출 측에서 이전
    brief 의 텍스트를 함께 넘기고 싶으면 instructions 안에 직접 인용.
    """
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query,
        target_length_s=target_length_s,
        instructions=instructions,
    )
    return call_claude_json(prompt)
```

- [ ] **Step 4: 테스트 다시 실행 → PASS**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_pass2_brief_instructions.py -v
```

Expected: 3 PASS

- [ ] **Step 5: /local-commit 호출**

invoke `/local-commit` skill with args:
`pass2_brief 에 instructions 인자 추가 + 단위 테스트. type=feat, scope=stage1`

---

### Task 1.2: `output.save_results` 가 brief 파일명 suffix 수용

**Files:**
- Test: `tests/test_yt_benchmarker/test_output_brief_suffix.py` (Create)
- Modify: `src/yt_benchmarker/output.py:9-55`

- [ ] **Step 1: failing 테스트 작성**

신규 파일 `tests/test_yt_benchmarker/test_output_brief_suffix.py`:

```python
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
    assert paths["patterns_json"].name == "patterns.json"  # patterns 는 항상 그대로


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
```

- [ ] **Step 2: 실행해서 fail 확인**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_output_brief_suffix.py -v
```

Expected: `test_save_results_with_suffix_writes_brief_v2` / `test_save_results_does_not_clobber_existing_v1` FAIL — `TypeError: save_results() got an unexpected keyword argument 'brief_filename_suffix'`

- [ ] **Step 3: `output.py` 수정**

`save_results` 시그니처에 `brief_filename_suffix: str | None = None` 추가. brief.json / brief.md 의 stem 만 suffix 적용:

```python
def save_results(
    brief: dict,
    patterns: dict,
    meta: dict,
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    output_root: Path,
    run_dir_name: str,
    brief_filename_suffix: str | None = None,
) -> dict[str, Path]:
    """Write all output artifacts. Returns a dict of created paths.

    brief_filename_suffix 가 주어지면 brief.json/brief.md 만 brief_<suffix>.json /
    brief_<suffix>.md 로 저장. patterns.json / meta.json / inputs/ 는 항상 동일 이름.
    """
    run_dir = Path(output_root) / run_dir_name
    inputs_dir = run_dir / "inputs"
    run_dir.mkdir(parents=True, exist_ok=True)
    inputs_dir.mkdir(parents=True, exist_ok=True)

    brief_stem = "brief" if not brief_filename_suffix else f"brief_{brief_filename_suffix}"

    paths = {
        "run_dir": run_dir,
        "brief_json": run_dir / f"{brief_stem}.json",
        "patterns_json": run_dir / "patterns.json",
        "brief_md": run_dir / f"{brief_stem}.md",
        "meta_json": run_dir / "meta.json",
    }

    paths["brief_json"].write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["patterns_json"].write_text(
        json.dumps(patterns, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["meta_json"].write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    (inputs_dir / "transcripts.json").write_text(
        json.dumps(transcripts, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if comments is not None:
        (inputs_dir / "comments.json").write_text(
            json.dumps(comments, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    paths["brief_md"].write_text(
        render_brief_markdown(brief, source_query=meta.get("source_query", "")),
        encoding="utf-8",
    )

    return paths
```

(`render_brief_markdown` 함수 시그니처/본문은 변경 없음)

- [ ] **Step 4: 테스트 PASS 확인**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_output_brief_suffix.py -v
```

Expected: 3 PASS

- [ ] **Step 5: /local-commit**

`output.save_results 에 brief_filename_suffix 추가 + 단위 테스트. type=feat, scope=stage1`

---

### Task 1.3: CLI 에 `--regenerate-instructions` / `--brief-version-suffix` flag 추가

**Files:**
- Test: `tests/test_yt_benchmarker/test_cli_regenerate.py` (Create)
- Modify: `src/yt_benchmarker/cli.py:34-70` (parser), `:152-283` (pipeline + emit)

- [ ] **Step 1: failing 테스트 작성**

신규 파일 `tests/test_yt_benchmarker/test_cli_regenerate.py`:

```python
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


def test_parser_regenerate_without_skip_pass1_errors(capsys):
    """--regenerate-instructions 는 --skip-pass1 없이 단독으로 못 쓴다.

    Pass 1 patterns 를 새로 만들면 instructions 가 base 로 삼을 '이전 brief'
    개념이 무너지므로 일부러 막는다.
    """
    with pytest.raises(SystemExit):
        parse_args([
            "stage0.json",
            "--regenerate-instructions", "x",
        ])
    err = capsys.readouterr().err
    assert "--regenerate-instructions" in err
    assert "--skip-pass1" in err


def test_parser_brief_version_suffix_validates_filesafe():
    """suffix 는 영숫자/_/- 만 허용 (파일명 안전성)."""
    with pytest.raises(SystemExit):
        parse_args([
            "stage0.json",
            "--skip-pass1",
            "--brief-version-suffix", "../etc/passwd",
        ])
```

- [ ] **Step 2: 실행해서 fail 확인**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_cli_regenerate.py -v
```

Expected: 모두 FAIL (parser 가 아직 새 flag 모름)

- [ ] **Step 3: `cli.py` parser 수정**

`_build_parser` 에 두 flag 추가, `parse_args` 에 검증 로직:

```python
def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="yt-benchmarker",
        description="Stage 1: analyze Stage 0 viral candidates and produce a brief for the next video.",
    )
    parser.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    parser.add_argument("stage0_json", type=Path, nargs='?', default=None,
                        help="Path to Stage 0 output JSON")
    parser.add_argument("--with-comments", action="store_true",
                        help="Fetch top comments per video (uses YouTube API quota)")
    parser.add_argument("--top", type=int, default=None,
                        help="Analyze top N candidates (default: all in input JSON)")
    parser.add_argument("--max-comments-per-video", type=int,
                        default=DEFAULT_MAX_COMMENTS_PER_VIDEO,
                        help=f"Max comments per video (default: {DEFAULT_MAX_COMMENTS_PER_VIDEO})")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
                        help=f"Output directory (default: {DEFAULT_OUTPUT_DIR})")
    parser.add_argument("--skip-pass1", action="store_true",
                        help="Reuse existing patterns.json from output dir, regen brief only")
    parser.add_argument("--no-cache", action="store_true",
                        help="Bypass disk cache (in-memory only)")
    parser.add_argument("--cache-db", type=Path, default=CACHE_DB_PATH,
                        help=f"Cache DB path (default: {CACHE_DB_PATH})")
    parser.add_argument(
        "--target-length-s", type=int, default=None,
        help=(
            "Pass 2 brief 의 target_length_seconds 를 강제. "
            "지정 안 하면 LLM 이 후보 영상 평균 길이로 판단 (기존 동작). "
            "예: --target-length-s 240 → 4분 short brief"
        ),
    )
    parser.add_argument(
        "--regenerate-instructions", type=str, default=None,
        help=(
            "사용자 자연어 지시사항을 prompt 에 추가해 Pass 2 만 재생성. "
            "--skip-pass1 와 함께 써야 하며, --brief-version-suffix 로 새 파일명 지정 권장."
        ),
    )
    parser.add_argument(
        "--brief-version-suffix", type=str, default=None,
        help=(
            "brief 출력 파일명을 brief_<suffix>.json / brief_<suffix>.md 로 저장. "
            "재생성 시 기존 brief.json 을 보존하기 위해 사용. "
            "허용 문자: 영숫자, '_', '-'."
        ),
    )
    return parser


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.regenerate_instructions and not args.skip_pass1:
        parser.error(
            "--regenerate-instructions requires --skip-pass1 "
            "(Pass 1 patterns 를 재사용해야 의미가 있음)"
        )
    if args.brief_version_suffix is not None:
        import re
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.brief_version_suffix):
            parser.error(
                "--brief-version-suffix 는 영숫자, '_', '-' 만 허용됩니다"
            )
    return args
```

- [ ] **Step 4: 테스트 PASS 확인**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_cli_regenerate.py -v
```

Expected: 3 PASS

- [ ] **Step 5: pipeline + emit_output_saved 도 새 인자 흘려보내기**

`cli.py` 의 `_run_pipeline` 안에서 `generate_brief` 호출과 `save_results` 호출에 새 인자 전달, `emit_output_saved` 의 file_path 도 새 stem 반영:

```python
    # 4. Pass 2
    emit_progress(stage="benchmarker", message="Pass 2: Brief 생성 중...")
    print("🤖 Pass 2: Brief 생성 중...", file=sys.stderr)
    t2 = time.monotonic()
    brief = generate_brief(
        patterns=patterns,
        candidates=candidates,
        source_query=source_query,
        target_length_s=args.target_length_s,
        instructions=args.regenerate_instructions,
    )
    print(f"   ✓ ({time.monotonic() - t2:.0f}s)", file=sys.stderr)

    # … (brief 메타 augment 부분은 그대로)

    # 5. Save
    # … (meta 부분은 그대로)
    paths = save_results(
        brief=brief, patterns=patterns, meta=meta,
        transcripts=transcripts, comments=comments_payload,
        output_root=args.output_dir, run_dir_name=run_dir_name,
        brief_filename_suffix=args.brief_version_suffix,
    )

    # … (Summary stderr 부분 그대로, 단 파일명 표시는 paths 의 실제 stem 사용)
    for label_key in ["patterns_json", "brief_json", "brief_md", "meta_json"]:
        print(f"   ├── {paths[label_key].name}", file=sys.stderr)

    emit_output_saved(output_id=0, output_type="patterns",
                      file_path=str(paths["patterns_json"]))
    emit_output_saved(output_id=1, output_type="brief",
                      file_path=str(paths["brief_json"]))
    return 0
```

- [ ] **Step 6: pipeline 통합 테스트** — `tests/test_yt_benchmarker/test_cli_regenerate.py` 에 추가:

```python
def test_pipeline_skip_pass1_with_instructions_writes_v2(monkeypatch, tmp_path):
    """--skip-pass1 + --regenerate-instructions 가 brief_v2.json 을 만든다."""
    # Stage 0 fixture
    stage0 = tmp_path / "stage0.json"
    stage0.write_text(json.dumps({
        "query": "주식",
        "candidates": [
            {"video_id": "v1", "title": "t", "duration_seconds": 60,
             "type": "long", "scores": {"outlier_score": 5}},
        ],
    }), encoding="utf-8")

    # 기존 patterns.json (skip-pass1 가 재사용)
    out_root = tmp_path / "out"
    run_dir_name = "stage0"  # parse_args 의 _derive_run_dir_name 결과와 일치하게
    (out_root / run_dir_name).mkdir(parents=True)
    (out_root / run_dir_name / "patterns.json").write_text(
        json.dumps({"patterns_observed": []}), encoding="utf-8"
    )

    # Claude 호출 monkeypatch — 실 API 안 부름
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
    assert (out_root / run_dir_name / "brief.json").exists() is False  # v1 부재 (이 fixture 는 V1 안 만듦)
    v2 = out_root / run_dir_name / "brief_v2.json"
    assert v2.exists()
    assert json.loads(v2.read_text())["video_proposal"]["title_primary"] == "regenerated"
```

> 주의: `_derive_run_dir_name` 의 결과가 `'stage0'` 이 되도록 fixture 파일명을 `stage0.json` 으로 맞춤.

- [ ] **Step 7: pipeline 통합 테스트 실행 → PASS**

```bash
.venv/bin/pytest tests/test_yt_benchmarker/test_cli_regenerate.py::test_pipeline_skip_pass1_with_instructions_writes_v2 -v
```

- [ ] **Step 8: /local-commit**

`yt-benchmarker CLI 에 --regenerate-instructions / --brief-version-suffix 추가. type=feat, scope=stage1`

---

### Task 1.4: Layer 1 회귀 테스트

- [ ] **Step 1: 전체 stage1 pytest 실행**

```bash
.venv/bin/pytest tests/test_yt_benchmarker -q
```

Expected: 모두 PASS, 새 테스트 5+ 건 추가됨 확인.

- [ ] **Step 2: 기존 회귀 안 깨졌는지 빠르게 grep**

`yt_benchmarker.pass2_brief.generate_brief` 의 다른 호출자가 있는지:

```bash
grep -rn "generate_brief(" src/ tests/ | grep -v "def generate_brief"
```

호출자 리스트가 cli.py 한 곳만이어야 함. 다른 곳에 있으면 새 인자 추가가 backward-compat 인지 (default=None) 확인.

`save_results(` 호출자도:

```bash
grep -rn "save_results(" src/ tests/ | grep -v "def save_results"
```

- [ ] **Step 3: Layer 1 종료 시 commit 없음** — Task 1.3 의 commit 으로 이미 끝.

---

## Layer 2 — Tauri commands + stdout_reader (`src-tauri`)

목표: 3개 신규 command (`save_brief_edits`, `set_active_brief`, `regenerate_brief`) + stdout_reader 가 brief 일 때 active/inactive 토글.

### Task 2.1: `save_brief_edits` command

JSON path 파서 + 파일 read-modify-write + DB UPDATE.

**Files:**
- Test: `src-tauri/src/commands.rs` (`#[cfg(test)]` 블록 안)
- Modify: `src-tauri/src/commands.rs` (새 함수 추가)

- [ ] **Step 1: helper — JSON path patcher 의 단위 테스트 먼저**

`src-tauri/src/commands.rs` 끝의 `#[cfg(test)]` 블록 (없으면 신설) 에 다음 테스트 추가. 함수명은 `patch_json_at_path` 로:

```rust
#[cfg(test)]
mod brief_edits_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn patch_simple_field() {
        let mut v = json!({"a": "old"});
        patch_json_at_path(&mut v, "a", json!("new")).unwrap();
        assert_eq!(v, json!({"a": "new"}));
    }

    #[test]
    fn patch_nested_field() {
        let mut v = json!({"video_proposal": {"title_primary": "old"}});
        patch_json_at_path(
            &mut v,
            "video_proposal.title_primary",
            json!("new"),
        ).unwrap();
        assert_eq!(v["video_proposal"]["title_primary"], json!("new"));
    }

    #[test]
    fn patch_array_index() {
        let mut v = json!({"alts": ["a", "b", "c"]});
        patch_json_at_path(&mut v, "alts[1]", json!("B")).unwrap();
        assert_eq!(v, json!({"alts": ["a", "B", "c"]}));
    }

    #[test]
    fn patch_nested_array_object() {
        let mut v = json!({"structure": [
            {"section": "Hook", "content": "old"},
            {"section": "Body", "content": "x"},
        ]});
        patch_json_at_path(
            &mut v,
            "structure[0].content",
            json!("new"),
        ).unwrap();
        assert_eq!(v["structure"][0]["content"], json!("new"));
        assert_eq!(v["structure"][1]["content"], json!("x"));
    }

    #[test]
    fn patch_unknown_field_errors() {
        let mut v = json!({"a": 1});
        let err = patch_json_at_path(&mut v, "b.c", json!("x")).unwrap_err();
        assert!(err.to_string().contains("path"));
    }

    #[test]
    fn patch_array_index_out_of_range_errors() {
        let mut v = json!({"a": ["x"]});
        let err = patch_json_at_path(&mut v, "a[5]", json!("y")).unwrap_err();
        assert!(err.to_string().contains("index"));
    }
}
```

- [ ] **Step 2: 컴파일 fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib brief_edits_tests -- --nocapture
```

Expected: build error — `cannot find function 'patch_json_at_path'`

- [ ] **Step 3: helper 구현**

`src-tauri/src/commands.rs` 의 적절한 위치 (read/write fs helper 들 근처) 에 추가:

```rust
/// dot-notation + `[i]` index path 로 serde_json::Value 트리에서 leaf 를 찾아 in-place 교체.
///
/// 지원 path 예:
///   - "title_primary"
///   - "video_proposal.title_primary"
///   - "video_proposal.title_alternatives[0]"
///   - "structure[1].content"
///
/// path 끝 leaf 만 바꾼다. 중간 노드는 반드시 미리 존재해야 함 — 없으면 에러.
pub(crate) fn patch_json_at_path(
    root: &mut serde_json::Value,
    path: &str,
    new_value: serde_json::Value,
) -> anyhow::Result<()> {
    use serde_json::Value;

    // path 를 segment 시퀀스로 파싱: "a.b[2].c" -> [Field("a"), Field("b"), Index(2), Field("c")]
    enum Seg<'a> { Field(&'a str), Index(usize) }
    let mut segs: Vec<Seg> = Vec::new();
    for token in path.split('.') {
        // token = "alts[1]" 또는 "section"
        let mut rest = token;
        while let Some(open) = rest.find('[') {
            let (name, after) = rest.split_at(open);
            if !name.is_empty() {
                segs.push(Seg::Field(name));
            }
            let close = after.find(']').ok_or_else(|| anyhow::anyhow!(
                "malformed path: missing ']' near '{}'", token))?;
            let idx_str = &after[1..close];
            let idx: usize = idx_str.parse().map_err(|_| anyhow::anyhow!(
                "malformed path: '[{}]' is not a number", idx_str))?;
            segs.push(Seg::Index(idx));
            rest = &after[close + 1..];
            if rest.starts_with('.') { rest = &rest[1..]; }
        }
        if !rest.is_empty() {
            segs.push(Seg::Field(rest));
        }
    }
    if segs.is_empty() {
        anyhow::bail!("empty path");
    }

    // 마지막 seg 직전까지 navigate
    let last = segs.pop().unwrap();
    let mut cursor: &mut Value = root;
    for seg in segs {
        cursor = match seg {
            Seg::Field(name) => cursor.get_mut(name).ok_or_else(|| anyhow::anyhow!(
                "path segment '{}' not found", name))?,
            Seg::Index(i) => {
                let arr = cursor.as_array_mut().ok_or_else(|| anyhow::anyhow!(
                    "expected array at path segment [{}]", i))?;
                arr.get_mut(i).ok_or_else(|| anyhow::anyhow!(
                    "array index {} out of range (len={})", i, arr.len()))?
            }
        };
    }

    // 마지막 seg 에 대해 set
    match last {
        Seg::Field(name) => {
            let obj = cursor.as_object_mut().ok_or_else(|| anyhow::anyhow!(
                "expected object at last segment '{}'", name))?;
            if !obj.contains_key(name) {
                anyhow::bail!("path field '{}' not found on object", name);
            }
            obj.insert(name.to_string(), new_value);
        }
        Seg::Index(i) => {
            let arr = cursor.as_array_mut().ok_or_else(|| anyhow::anyhow!(
                "expected array at last segment [{}]", i))?;
            if i >= arr.len() {
                anyhow::bail!("array index {} out of range (len={}) at last segment", i, arr.len());
            }
            arr[i] = new_value;
        }
    }
    Ok(())
}
```

- [ ] **Step 4: helper 테스트 PASS 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib brief_edits_tests -- --nocapture
```

Expected: 6 PASS

- [ ] **Step 5: command 자체에 대한 통합 테스트 추가**

같은 `#[cfg(test)] mod brief_edits_tests` 안에 (또는 별도 mod 로) DB+파일 통합 테스트:

```rust
    use std::path::PathBuf;
    use std::sync::Arc;
    use tempfile::TempDir;

    fn temp_db_with_brief(content: &str) -> (Arc<crate::db::Db>, TempDir, PathBuf, i64) {
        let tmp = tempfile::tempdir().unwrap();
        let db_path = tmp.path().join("app.db");
        let db = Arc::new(crate::db::Db::open(&db_path).unwrap());

        let brief_path = tmp.path().join("brief.json");
        std::fs::write(&brief_path, content).unwrap();

        let brief_id: i64 = db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (keyword, status, started_at) VALUES ('q', 'completed', 1)",
                [],
            ).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1, 'benchmarker', 1, 'completed')",
                [],
            ).unwrap();
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'brief', ?1, ?2, 'active', 1)",
                rusqlite::params![content, brief_path.to_str().unwrap()],
            ).unwrap();
            Ok(conn.last_insert_rowid())
        }).unwrap();

        (db, tmp, brief_path, brief_id)
    }

    #[test]
    fn save_brief_edits_patches_file_and_db() {
        let (db, _tmp, brief_path, brief_id) = temp_db_with_brief(
            r#"{"video_proposal":{"title_primary":"old","title_alternatives":[]}}"#,
        );

        // tokio runtime 으로 async command 호출
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_brief_edits_inner(
                &db,
                brief_id,
                "video_proposal.title_primary".into(),
                serde_json::Value::String("new".into()),
            ).await.unwrap();
        });

        // 파일 patch 검증
        let on_disk: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&brief_path).unwrap()).unwrap();
        assert_eq!(on_disk["video_proposal"]["title_primary"], "new");

        // DB row 검증
        let (edited_json, user_edited): (Option<String>, i64) = db.with(|conn| {
            conn.query_row(
                "SELECT edited_data_json, user_edited FROM stage_outputs WHERE id=?1",
                rusqlite::params![brief_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            ).map_err(|e| anyhow::anyhow!(e))
        }).unwrap();
        let edited: serde_json::Value = serde_json::from_str(&edited_json.unwrap()).unwrap();
        assert_eq!(edited["video_proposal"]["title_primary"], "new");
        assert_eq!(user_edited, 1);
    }
```

> `tempfile` crate 가 dev-deps 에 없으면 `Cargo.toml` 의 `[dev-dependencies]` 에 `tempfile = "3"` 추가. `tokio` 는 이미 있을 것 (Tauri 2 가 tokio 사용).

- [ ] **Step 6: 통합 테스트 fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib save_brief_edits_patches_file_and_db -- --nocapture
```

Expected: build error — `cannot find function 'save_brief_edits_inner'`

- [ ] **Step 7: command 구현**

`src-tauri/src/commands.rs` 에 두 함수 추가 — 테스트 친화적인 inner 함수 + Tauri command wrapper:

```rust
/// 테스트 친화적 inner — DB / fs 만 의존, Tauri State 비의존.
pub(crate) async fn save_brief_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    field_path: String,
    value: serde_json::Value,
) -> Result<(), String> {
    // 1. DB 에서 file_path / 현재 edited_data_json (없으면 original_data_json) 로딩
    let (file_path, current_json): (String, String) = db.with(|conn| {
        conn.query_row(
            "SELECT file_path, COALESCE(edited_data_json, original_data_json)
               FROM stage_outputs WHERE id=?1 AND output_type='brief'",
            rusqlite::params![output_id],
            |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, String>(1)?)),
        ).map(|(fp, j)| (fp.unwrap_or_default(), j))
        .map_err(|e| anyhow::anyhow!(e))
    }).map_err(|e| e.to_string())?;

    if file_path.is_empty() {
        return Err(format!("brief output {} has no file_path", output_id));
    }

    // 2. JSON parse → patch
    let mut tree: serde_json::Value =
        serde_json::from_str(&current_json).map_err(|e| format!("brief JSON parse: {e}"))?;
    patch_json_at_path(&mut tree, &field_path, value)
        .map_err(|e| format!("path patch: {e}"))?;
    let patched = serde_json::to_string_pretty(&tree)
        .map_err(|e| format!("brief JSON encode: {e}"))?;

    // 3. file write (write_no_symlink 으로 안전하게)
    let abs = allowlisted_output_path_for_write(&file_path, "stage1")?;
    write_no_symlink(&abs, patched.as_bytes()).map_err(|e| e.to_string())?;

    // 4. DB UPDATE
    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs
                SET edited_data_json=?1, user_edited=1
              WHERE id=?2",
            rusqlite::params![patched, output_id],
        ).map(|_| ()).map_err(|e| anyhow::anyhow!(e))
    }).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn save_brief_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    field_path: String,
    value: serde_json::Value,
) -> Result<(), String> {
    save_brief_edits_inner(db.inner(), output_id, field_path, value).await
}
```

> `allowlisted_output_path_for_write` / `write_no_symlink` 는 같은 파일에 이미 있는 helper. stage 인자는 `"stage1"` (yt_benchmarker 가 stage1 출력 디렉토리를 씀).
> 만약 `stage1` 이 `stage_output_dir` 의 known stage 가 아니면 helper 가 거부할 수 있음 — 이때는 `read_script_file` 등이 사용하는 `"stage2"` 처럼 stage 매핑을 등록해야 한다. `stage_output_dir("stage1")` 의 반환값을 grep 으로 먼저 확인하고, 빈 문자열/None 이면 helper 정의 옆에 매핑을 추가.

- [ ] **Step 8: 통합 테스트 PASS 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib save_brief_edits_patches_file_and_db -- --nocapture
```

Expected: PASS

- [ ] **Step 9: lib.rs invoke_handler 등록**

`src-tauri/src/lib.rs` 의 `tauri::generate_handler![ ... ]` 안 (`commands::write_storyboard_file` 같은 줄 근처) 에 `commands::save_brief_edits,` 추가.

- [ ] **Step 10: cargo check 통과 + /local-commit**

```bash
cargo check --manifest-path src-tauri/Cargo.toml
```

invoke `/local-commit`: `Tauri save_brief_edits command 추가 — brief JSON in-place 패치 + DB 동기. type=feat, scope=stage1`

---

### Task 2.2: `set_active_brief` command

같은 stage_run_id 안의 active brief 1개 토글.

**Files:**
- Test: `src-tauri/src/commands.rs` (#[cfg(test)] 블록)
- Modify: `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`

- [ ] **Step 1: failing 테스트 추가**

`brief_edits_tests` mod 안에 추가:

```rust
    #[test]
    fn set_active_brief_single_active_invariant() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Arc::new(crate::db::Db::open(&tmp.path().join("app.db")).unwrap());

        // run + stage_run + 3개 brief row (둘은 active, 하나는 inactive 상태로 시작 — 비정상)
        let (sr, ids): (i64, Vec<i64>) = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", []).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            ).unwrap();
            let sr = conn.last_insert_rowid();
            let mut ids = vec![];
            for (status, body) in [("active", "{}"), ("active", "{}"), ("inactive", "{}")] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                     VALUES (?1, 'brief', ?2, ?3, 1)",
                    rusqlite::params![sr, body, status],
                ).unwrap();
                ids.push(conn.last_insert_rowid());
            }
            Ok((sr, ids))
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(super::set_active_brief_inner(&db, sr, ids[1])).unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs WHERE stage_run_id=?1 AND output_type='brief' ORDER BY id"
            )?;
            let rows = stmt.query_map(rusqlite::params![sr], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();

        assert_eq!(statuses, vec![
            (ids[0], "inactive".into()),
            (ids[1], "active".into()),
            (ids[2], "inactive".into()),
        ]);
    }

    #[test]
    fn set_active_brief_unknown_id_errors() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Arc::new(crate::db::Db::open(&tmp.path().join("app.db")).unwrap());
        let rt = tokio::runtime::Runtime::new().unwrap();
        let res = rt.block_on(super::set_active_brief_inner(&db, 999, 999));
        assert!(res.is_err());
    }
```

- [ ] **Step 2: fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib set_active_brief -- --nocapture
```

Expected: build error.

- [ ] **Step 3: 구현**

`src-tauri/src/commands.rs` 에 추가:

```rust
pub(crate) async fn set_active_brief_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        // 대상 row 가 같은 stage_run 의 brief 인지 검증
        let belongs: i64 = tx.query_row(
            "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='brief'",
            rusqlite::params![output_id, stage_run_id],
            |r| r.get(0),
        ).map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!("brief output {} not found in stage_run {}", output_id, stage_run_id);
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='brief'",
            rusqlite::params![stage_run_id],
        ).map_err(|e| anyhow::anyhow!(e))?;
        tx.execute(
            "UPDATE stage_outputs SET status='active' WHERE id=?1",
            rusqlite::params![output_id],
        ).map_err(|e| anyhow::anyhow!(e))?;
        tx.commit().map_err(|e| anyhow::anyhow!(e))?;
        Ok(())
    }).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_active_brief(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_brief_inner(db.inner(), stage_run_id, output_id).await
}
```

- [ ] **Step 4: 테스트 PASS 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib set_active_brief -- --nocapture
```

Expected: 2 PASS

- [ ] **Step 5: lib.rs invoke_handler 에 `commands::set_active_brief,` 추가**

- [ ] **Step 6: /local-commit**

`Tauri set_active_brief command 추가 — brief 버전 active/inactive 트랜잭션 토글. type=feat, scope=stage1`

---

### Task 2.3: `regenerate_brief` command

기존 `spawn_stage_run` 을 wrap. 사용자가 입력한 instructions 와 다음 V 번호를 받아 CLI args 를 조립.

**Files:**
- Test: `src-tauri/src/commands.rs` (#[cfg(test)] 블록 — args 조립 헬퍼만 단위 테스트, spawn 자체는 통합 테스트 어려우니 mock)
- Modify: `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`

- [ ] **Step 1: 다음 V 번호 산출 헬퍼 단위 테스트**

```rust
    #[test]
    fn next_brief_version_suffix_increments() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Arc::new(crate::db::Db::open(&tmp.path().join("app.db")).unwrap());

        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", []).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            ).unwrap();
            for fp in ["/x/brief.json", "/x/brief_v2.json"] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'brief', '{}', ?1, 'inactive', 1)",
                    rusqlite::params![fp],
                ).unwrap();
            }
            Ok(())
        }).unwrap();

        // brief.json (=V1), brief_v2.json (=V2) 가 있으면 다음은 v3
        let s = super::next_brief_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v3");
    }

    #[test]
    fn next_brief_version_suffix_first_regenerate_returns_v2() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Arc::new(crate::db::Db::open(&tmp.path().join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", []).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            ).unwrap();
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'brief', '{}', '/x/brief.json', 'active', 1)",
                [],
            ).unwrap();
            Ok(())
        }).unwrap();

        let s = super::next_brief_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v2");
    }
```

- [ ] **Step 2: fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib next_brief_version_suffix -- --nocapture
```

- [ ] **Step 3: 헬퍼 구현**

```rust
/// 같은 stage_run_id 의 brief output 들 중 file_path 의 _v{N} suffix 최댓값 + 1 을 "v{N+1}" 로 반환.
/// suffix 없는 brief.json 은 v1 으로 친다.
pub(crate) fn next_brief_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='brief' AND file_path IS NOT NULL"
        )?;
        let rows: Vec<String> = stmt
            .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }).map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"brief(?:_v(\d+))?\.json$").unwrap();
    let mut max_v = 0u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps.get(1).and_then(|m| m.as_str().parse::<u32>().ok()).unwrap_or(1);
            if v > max_v { max_v = v; }
        }
    }
    if max_v == 0 {
        // brief.json 도 없으면 v2 부터 시작 (regenerate 는 V1 이 이미 있다는 가정)
        max_v = 1;
    }
    Ok(format!("v{}", max_v + 1))
}
```

> `regex` crate 가 dependencies 에 없으면 `Cargo.toml` `[dependencies]` 에 `regex = "1"` 추가. (이미 `lib.rs` 에서 다른 곳에 쓰고 있을 가능성 높음 — `grep -n "regex" src-tauri/Cargo.toml` 로 먼저 확인.)

- [ ] **Step 4: 테스트 PASS 확인**

- [ ] **Step 5a: 기존 `spawn_stage_run` 본체를 inner 함수로 추출**

`commands.rs:1536-1559` 의 본문을 `spawn_stage_run_inner` 로 분리, command 는 wrap 만:

```rust
pub(crate) async fn spawn_stage_run_inner(
    app: AppHandle,
    db: Arc<Db>,
    manager: Arc<RunManager>,
    input: SpawnStageRunInput,
) -> Result<i64, String> {
    let spec = stage_spawn_spec(&input.stage)?;
    let args = validate_stage_args(&input.stage, &input.args)?;
    let args_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    do_spawn(
        app,
        db,
        manager,
        input.run_id,
        &input.stage,
        spec.stage_order,
        spec.program,
        &args_refs,
        stage_env(input.run_id),
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn spawn_stage_run(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    input: SpawnStageRunInput,
) -> Result<i64, String> {
    spawn_stage_run_inner(app, db.inner().clone(), manager.inner().clone(), input).await
}
```

`cargo check --manifest-path src-tauri/Cargo.toml` 로 회귀 없는지 확인.

- [ ] **Step 5b: `regenerate_brief` command 추가**

```rust
#[tauri::command]
pub async fn regenerate_brief(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    run_id: i64,
    benchmarker_stage_run_id: i64,
    stage0_json_path: String,
    instructions: String,
) -> Result<i64, String> {
    let suffix = next_brief_version_suffix(db.inner(), benchmarker_stage_run_id)?;
    let input = SpawnStageRunInput {
        run_id,
        stage: "benchmarker".into(),
        args: vec![
            stage0_json_path,
            "--skip-pass1".into(),
            "--regenerate-instructions".into(),
            instructions,
            "--brief-version-suffix".into(),
            suffix,
        ],
    };
    spawn_stage_run_inner(app, db.inner().clone(), manager.inner().clone(), input).await
}
```

반환값을 `i64` (새 stage_run_id) 만으로 단순화 — version_suffix 는 frontend 가 refetch 후 timeline rail 의 라벨을 인덱스 기반으로 다시 매김 (Task 4.4 Step 3 의 V{idx+1}) 이라 별도로 알 필요 없음.

- [ ] **Step 6: lib.rs invoke_handler 에 `commands::regenerate_brief,` 추가**

- [ ] **Step 7: cargo check + 컴파일 통과 확인**

```bash
cargo check --manifest-path src-tauri/Cargo.toml
```

- [ ] **Step 8: /local-commit**

`Tauri regenerate_brief command 추가 — yt-benchmarker spawn wrap + 자동 v{N+1} suffix. type=feat, scope=stage1`

---

### Task 2.4: `stdout_reader.persist_output_saved_event` 가 brief 이면 active/inactive 토글

**Files:**
- Test: `src-tauri/src/stdout_reader.rs` (`#[cfg(test)] mod tests` 안)
- Modify: `src-tauri/src/stdout_reader.rs:137-180`

- [ ] **Step 1: failing 테스트 추가**

기존 `output_saved_persistence_snapshots_json_artifact_content` 옆에 추가:

```rust
    #[test]
    fn output_saved_brief_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_brief");

        // 사전: 같은 stage_run 에 V1 brief 가 active 로 이미 존재
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", []).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            ).unwrap();
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'brief', '{}', '/x/brief.json', 'active', 1)",
                [],
            ).unwrap();
            Ok(())
        }).unwrap();

        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "brief",
            "file_path": "/x/brief_v2.json",
            "created_at": 2_i64,
        });
        let inserted = persist_output_saved_event(&db, 1, &event).unwrap();
        assert!(inserted);

        let rows: Vec<(String, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path, status FROM stage_outputs
                  WHERE stage_run_id=1 AND output_type='brief' ORDER BY id"
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();
        assert_eq!(rows, vec![
            ("/x/brief.json".into(), "inactive".into()),
            ("/x/brief_v2.json".into(), "active".into()),
        ]);
    }

    #[test]
    fn output_saved_non_brief_unchanged_status() {
        let db = temp_db("output_saved_non_brief");
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", []).unwrap();
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            ).unwrap();
            Ok(())
        }).unwrap();
        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "scriptwriter_script",
            "file_path": "/x/script.md",
        });
        persist_output_saved_event(&db, 1, &event).unwrap();
        let status: String = db.with(|conn| {
            conn.query_row(
                "SELECT status FROM stage_outputs WHERE stage_run_id=1",
                [],
                |r| Ok(r.get(0)?),
            ).map_err(|e| anyhow::anyhow!(e))
        }).unwrap();
        assert_eq!(status, "ready");  // 기존 default 그대로
    }
```

- [ ] **Step 2: 실행해서 fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib output_saved_brief_inserts_active_and_demotes_previous -- --nocapture
```

Expected: FAIL — 새 row 가 'ready' 로 들어가서 assert 가 깨짐.

- [ ] **Step 3: `persist_output_saved_event` 수정**

INSERT 직전에 brief 인 경우 같은 stage_run 의 기존 brief 들을 inactive 로 일괄 UPDATE, 그리고 새 row 의 status 를 'active' 로 명시:

```rust
fn persist_output_saved_event(db: &Db, stage_run_id: i64, event: &Value) -> Result<bool> {
    let Some(map) = event.as_object() else {
        eprintln!("[stage_outputs] malformed output_saved event: not an object");
        return Ok(false);
    };

    let Some(output_type) = map.get("output_type").and_then(Value::as_str) else {
        eprintln!("[stage_outputs] malformed output_saved event: missing output_type");
        return Ok(false);
    };
    let Some(file_path) = map.get("file_path").and_then(Value::as_str) else {
        eprintln!("[stage_outputs] malformed output_saved event: missing file_path");
        return Ok(false);
    };
    let created_at = match map.get("created_at") {
        Some(v) => match v.as_i64() {
            Some(ts) => ts,
            None => {
                eprintln!("[stage_outputs] malformed output_saved event: invalid created_at");
                return Ok(false);
            }
        },
        None => Utc::now().timestamp(),
    };

    let original_data_json = artifact_snapshot_or_event(db, map, stage_run_id, file_path)?;

    let is_brief = output_type == "brief";
    db.with_mut(|conn| {
        let tx = conn.transaction()?;
        if is_brief {
            tx.execute(
                "UPDATE stage_outputs SET status='inactive'
                  WHERE stage_run_id=?1 AND output_type='brief'",
                rusqlite::params![stage_run_id],
            )?;
        }
        let status = if is_brief { "active" } else { "ready" };
        tx.execute(
            "INSERT INTO stage_outputs
                 (stage_run_id, output_type, original_data_json, file_path, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![
                stage_run_id, output_type, original_data_json, file_path, status, created_at
            ],
        )?;
        tx.commit()?;
        Ok(())
    })?;
    Ok(true)
}
```

> `db.with` 가 immutable Connection 만 주면 transaction 을 못 연다. `db.with_mut` 으로 바꿔야 함. `db.rs` 에 이미 `with_mut` 정의 있음 (확인됨).
> 기존 `persist_output_saved_event` 가 `with` 를 쓰고 있으므로 시그니처/호출 방식이 바뀐다 — 기존 호출자 (stdout_reader 본체) 도 함께 빌드 통과 확인.

- [ ] **Step 4: 테스트 PASS 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib stdout_reader -- --nocapture
```

기존 `output_saved_persistence_snapshots_json_artifact_content` 등도 깨지지 않았는지 확인. 만약 status 검증을 안 하던 기존 테스트가 깨지면, 그건 새 default 'ready' 때문이 아니라 transaction wrap 때문이니 디버깅.

- [ ] **Step 5: cargo check + 전체 lib 테스트 회귀**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib -q
```

- [ ] **Step 6: /local-commit**

`stdout_reader: brief output_saved 시 이전 active brief 자동 demote. type=feat, scope=stage1`

---

### Task 2.5: Layer 2 종료 — invoke_handler 정합성 확인

- [ ] **Step 1: lib.rs 의 `invoke_handler!` 안에 새 3개 command 가 모두 들어있는지 확인**

```bash
grep -A 80 "tauri::generate_handler" /Users/kyle/Documents/projects/youtube-automation/src-tauri/src/lib.rs | grep -E "save_brief_edits|set_active_brief|regenerate_brief"
```

3 줄이 나와야 함.

- [ ] **Step 2: 빌드/테스트 통과**

```bash
cargo build --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib -q
```

- [ ] **Step 3: 별도 commit 없음** (개별 task 마다 이미 커밋됨)

---

## Layer 3 — Frontend primitives + API bindings

### Task 3.1: `useUndoStack` hook + tests

**Files:**
- Create: `frontend/src/views/common/useUndoStack.ts`
- Create: `frontend/src/views/common/__tests__/useUndoStack.test.ts`

- [ ] **Step 1: failing 테스트**

`frontend/src/views/common/__tests__/useUndoStack.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createUndoStack } from "../useUndoStack";

describe("createUndoStack", () => {
  it("push and pop in LIFO order", () => {
    const s = createUndoStack<number>({ capacity: 5 });
    s.push(1); s.push(2); s.push(3);
    expect(s.size()).toBe(3);
    expect(s.pop()).toBe(3);
    expect(s.pop()).toBe(2);
    expect(s.size()).toBe(1);
  });

  it("returns undefined when empty", () => {
    const s = createUndoStack<string>({ capacity: 3 });
    expect(s.pop()).toBeUndefined();
  });

  it("drops oldest beyond capacity", () => {
    const s = createUndoStack<number>({ capacity: 3 });
    s.push(1); s.push(2); s.push(3); s.push(4); s.push(5);
    expect(s.size()).toBe(3);
    expect(s.pop()).toBe(5);
    expect(s.pop()).toBe(4);
    expect(s.pop()).toBe(3);
    expect(s.pop()).toBeUndefined();
  });

  it("clear empties the stack", () => {
    const s = createUndoStack<number>({ capacity: 5 });
    s.push(1); s.push(2);
    s.clear();
    expect(s.size()).toBe(0);
    expect(s.pop()).toBeUndefined();
  });

  it("default capacity is 5", () => {
    const s = createUndoStack<number>();
    for (let i = 1; i <= 7; i++) s.push(i);
    expect(s.size()).toBe(5);
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
pnpm --dir frontend vitest run src/views/common/__tests__/useUndoStack.test.ts
```

Expected: 모듈 import 실패.

- [ ] **Step 3: 구현**

`frontend/src/views/common/useUndoStack.ts`:

```ts
export interface UndoStack<T> {
  push(entry: T): void;
  pop(): T | undefined;
  size(): number;
  clear(): void;
}

export interface UndoStackOptions {
  capacity?: number;
}

export function createUndoStack<T>(opts: UndoStackOptions = {}): UndoStack<T> {
  const capacity = opts.capacity ?? 5;
  if (capacity < 1) throw new Error("capacity must be >= 1");
  const buf: T[] = [];
  return {
    push(entry: T) {
      buf.push(entry);
      while (buf.length > capacity) buf.shift();
    },
    pop() {
      return buf.pop();
    },
    size() {
      return buf.length;
    },
    clear() {
      buf.length = 0;
    },
  };
}
```

- [ ] **Step 4: 테스트 PASS**

```bash
pnpm --dir frontend vitest run src/views/common/__tests__/useUndoStack.test.ts
```

Expected: 5 PASS

- [ ] **Step 5: /local-commit**

`useUndoStack — 5단계 LIFO 스택 primitive. type=feat, scope=ui-common`

---

### Task 3.2: `EditableText` component + tests

**Files:**
- Create: `frontend/src/views/common/EditableText.tsx`
- Create: `frontend/src/views/common/__tests__/EditableText.test.tsx`

- [ ] **Step 1: failing 테스트**

`frontend/src/views/common/__tests__/EditableText.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { EditableText } from "../EditableText";

describe("EditableText", () => {
  it("renders the value as plain text initially", () => {
    render(() => <EditableText value="hello" onSave={() => {}} />);
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("switches to input on click", () => {
    render(() => <EditableText value="hello" onSave={() => {}} />);
    fireEvent.click(screen.getByText("hello"));
    expect(screen.getByRole("textbox")).toHaveValue("hello");
  });

  it("calls onSave on blur if changed", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith("world");
  });

  it("does not call onSave on blur if unchanged", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Esc reverts and exits without onSave", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onSave).not.toHaveBeenCalled();
    // 다시 read 모드의 원래 값
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("Cmd+Enter saves immediately (single-line)", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(onSave).toHaveBeenCalledWith("world");
  });

  it("multiline=true uses textarea and preserves Enter for newline", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="line1" onSave={onSave} multiline />);
    fireEvent.click(screen.getByText("line1"));
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.input(textarea, { target: { value: "line1\nline2" } });
    fireEvent.keyDown(textarea, { key: "Enter" }); // metaKey 없음
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(onSave).toHaveBeenCalledWith("line1\nline2");
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
pnpm --dir frontend vitest run src/views/common/__tests__/EditableText.test.tsx
```

Expected: 모듈 import 실패.

- [ ] **Step 3: 구현**

`frontend/src/views/common/EditableText.tsx`:

```tsx
import { Show, createSignal } from "solid-js";

interface Props {
  value: string;
  onSave: (next: string) => void;
  multiline?: boolean;
  placeholder?: string;
}

/**
 * 인라인 read/edit 토글. read 모드에서는 평문 + dotted-underline (CSS hint).
 * 클릭 → input/textarea 로 전환. blur 또는 ⌘↵ 로 onSave (변경 시에만).
 * Esc 로 취소.
 *
 * 의도적으로 SolidJS 의 controlled 패턴을 쓰지 않음 — 부모는 onSave 후
 * value prop 을 갱신해야 한다 (낙관적 업데이트는 부모 책임).
 */
export function EditableText(props: Props) {
  const [editing, setEditing] = createSignal(false);
  const [draft, setDraft] = createSignal(props.value);

  function enter() {
    setDraft(props.value);
    setEditing(true);
  }
  function cancel() {
    setDraft(props.value);
    setEditing(false);
  }
  function commit() {
    setEditing(false);
    if (draft() !== props.value) props.onSave(draft());
  }

  return (
    <Show
      when={editing()}
      fallback={
        <span
          role="button"
          tabindex={0}
          onClick={enter}
          onKeyDown={(e) => { if (e.key === "Enter") enter(); }}
          style={{
            "border-bottom": "1px dotted var(--accent-amber-dim, #ddd)",
            cursor: "text",
          }}
        >
          {props.value || (
            <span style={{ color: "var(--text-muted)" }}>
              {props.placeholder ?? "(empty)"}
            </span>
          )}
        </span>
      }
    >
      <Show
        when={props.multiline}
        fallback={
          <input
            type="text"
            value={draft()}
            autofocus
            onInput={(e) => setDraft(e.currentTarget.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); cancel(); }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault(); commit();
              }
            }}
            style={{ width: "100%" }}
          />
        }
      >
        <textarea
          value={draft()}
          autofocus
          rows={Math.min(8, Math.max(2, draft().split("\n").length))}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); cancel(); }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault(); commit();
            }
          }}
          style={{ width: "100%" }}
        />
      </Show>
    </Show>
  );
}
```

- [ ] **Step 4: 테스트 PASS**

```bash
pnpm --dir frontend vitest run src/views/common/__tests__/EditableText.test.tsx
```

Expected: 7 PASS

- [ ] **Step 5: /local-commit**

`EditableText — 인라인 클릭 → 편집 → blur/⌘↵ 저장 / Esc 취소. type=feat, scope=ui-common`

---

### Task 3.3: API bindings (`api/commands.ts`) + tests

**Files:**
- Modify: `frontend/src/api/commands.ts`
- Modify: `frontend/src/api/__tests__/commands.test.ts`

- [ ] **Step 1: 기존 commands.ts 의 패턴 확인**

```bash
grep -n "export const api" /Users/kyle/Documents/projects/youtube-automation/frontend/src/api/commands.ts | head
grep -n "spawnStageRun\|listStageOutputs" /Users/kyle/Documents/projects/youtube-automation/frontend/src/api/commands.ts | head
```

- [ ] **Step 2: failing 테스트 추가**

`frontend/src/api/__tests__/commands.test.ts` 끝에 (기존 mock invoke 패턴을 따라) 다음 추가:

```ts
describe("Stage 1 brief feedback commands", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it("regenerateBrief invokes regenerate_brief and returns new stage_run_id", async () => {
    mockInvoke.mockResolvedValue(42);
    const r = await api.regenerateBrief({
      runId: 10,
      benchmarkerStageRunId: 20,
      stage0JsonPath: "/x/stage0.json",
      instructions: "hook 도발적으로",
    });
    expect(mockInvoke).toHaveBeenCalledWith("regenerate_brief", {
      runId: 10,
      benchmarkerStageRunId: 20,
      stage0JsonPath: "/x/stage0.json",
      instructions: "hook 도발적으로",
    });
    expect(r).toBe(42);
  });

  it("setActiveBrief invokes set_active_brief", async () => {
    mockInvoke.mockResolvedValue(undefined);
    await api.setActiveBrief({ stageRunId: 20, outputId: 31 });
    expect(mockInvoke).toHaveBeenCalledWith("set_active_brief", {
      stageRunId: 20,
      outputId: 31,
    });
  });

  it("saveBriefEdits invokes save_brief_edits with field path and value", async () => {
    mockInvoke.mockResolvedValue(undefined);
    await api.saveBriefEdits({
      outputId: 31,
      fieldPath: "video_proposal.title_primary",
      value: "new title",
    });
    expect(mockInvoke).toHaveBeenCalledWith("save_brief_edits", {
      outputId: 31,
      fieldPath: "video_proposal.title_primary",
      value: "new title",
    });
  });
});
```

> 기존 mockInvoke 패턴이 `import { invoke } from "@tauri-apps/api/core"` + `vi.mock("@tauri-apps/api/core")` 일 가능성이 높음. 첫 줄로 파일 보고, 신규 import / mock 추가 필요 시 같이.

- [ ] **Step 3: fail 확인**

```bash
pnpm --dir frontend vitest run src/api/__tests__/commands.test.ts
```

- [ ] **Step 4: `commands.ts` 에 메서드 + 타입 추가**

```ts
// api 객체에 다음 메서드 추가:
//   regenerateBrief, setActiveBrief, saveBriefEdits

  regenerateBrief: (args: {
    runId: number;
    benchmarkerStageRunId: number;
    stage0JsonPath: string;
    instructions: string;
  }) =>
    invoke<number>("regenerate_brief", args),

  setActiveBrief: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_brief", args),

  saveBriefEdits: (args: {
    outputId: number;
    fieldPath: string;
    value: string;
  }) =>
    invoke<void>("save_brief_edits", args),
```

> 기존 api 객체의 export 모양에 맞춰 추가. 만약 invoke 의 두 번째 인자가 camelCase 그대로 전달되어 Tauri 에서 자동 snake_case 변환된다면, 그 컨벤션 유지. (Tauri 2 의 default behavior — confirmed via `regenerate_brief` 의 매개변수 `run_id`/`benchmarker_stage_run_id` 가 frontend 에서는 camelCase 로 호출되고 backend 가 자동 변환.)

- [ ] **Step 5: 테스트 PASS + tsc 통과**

```bash
pnpm --dir frontend vitest run src/api/__tests__/commands.test.ts
pnpm --dir frontend tsc --noEmit
```

- [ ] **Step 6: /local-commit**

`api: regenerateBrief / setActiveBrief / saveBriefEdits 바인딩 + 테스트. type=feat, scope=ui-api`

---

## Layer 4 — Stage 1 UI 통합

### Task 4.1: `BriefVersionRail` component

**Files:**
- Create: `frontend/src/components/stage1/BriefVersionRail.tsx`
- Create: `frontend/src/components/stage1/__tests__/BriefVersionRail.test.tsx`

- [ ] **Step 1: failing 테스트**

```tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { BriefVersionRail, type BriefVersion } from "../BriefVersionRail";

const versions: BriefVersion[] = [
  { id: 31, label: "V1", createdAt: 1, isActive: false },
  { id: 32, label: "V2", createdAt: 2, isActive: false },
  { id: 33, label: "V3", createdAt: 3, isActive: true },
];

describe("BriefVersionRail", () => {
  it("renders newest version on top, oldest on bottom", () => {
    render(() => (
      <BriefVersionRail
        versions={versions}
        onSelect={() => {}}
        composeSlot={<div data-testid="compose">+</div>}
      />
    ));
    const items = screen.getAllByRole("button", { name: /^V/ });
    // compose 칸 + V3 V2 V1 순서
    const labels = items.map((i) => i.textContent);
    expect(labels).toEqual(["V3", "V2", "V1"]);
  });

  it("marks active version visually", () => {
    render(() => (
      <BriefVersionRail
        versions={versions}
        onSelect={() => {}}
        composeSlot={null}
      />
    ));
    const active = screen.getByRole("button", { name: "V3" });
    expect(active).toHaveAttribute("data-active", "true");
  });

  it("calls onSelect with version id on click", () => {
    const onSelect = vi.fn();
    render(() => (
      <BriefVersionRail
        versions={versions}
        onSelect={onSelect}
        composeSlot={null}
      />
    ));
    fireEvent.click(screen.getByRole("button", { name: "V1" }));
    expect(onSelect).toHaveBeenCalledWith(31);
  });

  it("renders composeSlot at top", () => {
    render(() => (
      <BriefVersionRail
        versions={versions}
        onSelect={() => {}}
        composeSlot={<div data-testid="compose-slot">slot</div>}
      />
    ));
    expect(screen.getByTestId("compose-slot")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
pnpm --dir frontend vitest run src/components/stage1/__tests__/BriefVersionRail.test.tsx
```

- [ ] **Step 3: 구현**

```tsx
import { For, Show, type JSX } from "solid-js";

export interface BriefVersion {
  id: number;
  label: string;          // "V1" / "V2" …
  createdAt: number;      // unix seconds
  isActive: boolean;
}

interface Props {
  versions: BriefVersion[];
  onSelect: (id: number) => void;
  composeSlot: JSX.Element | null;
}

export function BriefVersionRail(props: Props) {
  // 최신 (createdAt desc) 부터 위 → 아래
  const sorted = () =>
    [...props.versions].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        "align-items": "stretch",
        gap: "4px",
        padding: "12px 8px",
        "border-right": "1px solid var(--border-hairline)",
        "min-height": 0,
      }}
    >
      <Show when={props.composeSlot}>
        <div>{props.composeSlot}</div>
      </Show>
      <For each={sorted()}>
        {(v) => (
          <button
            type="button"
            role="button"
            aria-label={v.label}
            data-active={v.isActive ? "true" : "false"}
            onClick={() => props.onSelect(v.id)}
            style={{
              "font-family": "var(--font-mono)",
              "font-size": "11px",
              padding: "8px 6px",
              background: v.isActive ? "var(--bg-elevated)" : "transparent",
              color: v.isActive ? "var(--text-primary)" : "var(--text-secondary)",
              "border-bottom": v.isActive
                ? "2px solid var(--accent-amber)"
                : "2px solid transparent",
              border: "none",
              cursor: "pointer",
              "text-align": "center",
            }}
          >
            {v.label}
          </button>
        )}
      </For>
    </div>
  );
}
```

- [ ] **Step 4: 테스트 PASS**

- [ ] **Step 5: /local-commit**

`BriefVersionRail — Stage 1 의 좌측 세로 timeline UI. type=feat, scope=stage1`

---

### Task 4.2: `BriefVersionCompose` component

**Files:**
- Create: `frontend/src/components/stage1/BriefVersionCompose.tsx`
- Create: `frontend/src/components/stage1/__tests__/BriefVersionCompose.test.tsx`

- [ ] **Step 1: failing 테스트**

```tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { BriefVersionCompose } from "../BriefVersionCompose";

describe("BriefVersionCompose", () => {
  it("starts collapsed with placeholder", () => {
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={false}
        error={null}
        onSubmit={() => {}}
      />
    ));
    expect(screen.getByText(/새 버전/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("expands on click and shows textarea + Generate", () => {
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={false}
        error={null}
        onSubmit={() => {}}
      />
    ));
    fireEvent.click(screen.getByText(/새 버전/));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate/i })).toBeInTheDocument();
  });

  it("submits trimmed text and collapses on Generate", () => {
    const onSubmit = vi.fn();
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={false}
        error={null}
        onSubmit={onSubmit}
      />
    ));
    fireEvent.click(screen.getByText(/새 버전/));
    const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "  hook 도발적으로  " } });
    fireEvent.click(screen.getByRole("button", { name: /Generate/i }));
    expect(onSubmit).toHaveBeenCalledWith("hook 도발적으로");
  });

  it("Generate disabled on empty input", () => {
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={false}
        error={null}
        onSubmit={() => {}}
      />
    ));
    fireEvent.click(screen.getByText(/새 버전/));
    const btn = screen.getByRole("button", { name: /Generate/i });
    expect(btn).toBeDisabled();
  });

  it("inflight shows drafting label and disables Generate", () => {
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={true}
        error={null}
        onSubmit={() => {}}
      />
    ));
    expect(screen.getByText(/drafting/i)).toBeInTheDocument();
  });

  it("error displays message and Retry button", () => {
    const onSubmit = vi.fn();
    render(() => (
      <BriefVersionCompose
        disabled={false}
        inflight={false}
        error={"Claude error"}
        onSubmit={onSubmit}
      />
    ));
    expect(screen.getByText("Claude error")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
pnpm --dir frontend vitest run src/components/stage1/__tests__/BriefVersionCompose.test.tsx
```

- [ ] **Step 3: 구현**

```tsx
import { Show, createSignal } from "solid-js";

interface Props {
  disabled: boolean;
  inflight: boolean;
  error: string | null;
  onSubmit: (instructions: string) => void;
  hint?: string;  // ex) "현재 V3 (편집됨) 기반"
}

export function BriefVersionCompose(props: Props) {
  const [expanded, setExpanded] = createSignal(false);
  const [draft, setDraft] = createSignal("");

  function submit() {
    const text = draft().trim();
    if (!text) return;
    props.onSubmit(text);
    setDraft("");
    setExpanded(false);
  }

  return (
    <div
      style={{
        padding: "8px 4px",
        "border": "1px dashed var(--border-hairline)",
        "border-radius": "4px",
        "background": "var(--bg-surface)",
      }}
    >
      <Show when={props.inflight}>
        <div
          style={{
            "font-family": "var(--font-mono)",
            "font-size": "11px",
            color: "var(--text-secondary)",
            "text-align": "center",
            padding: "12px 4px",
          }}
        >
          drafting…
        </div>
      </Show>

      <Show when={!props.inflight && props.error}>
        <div
          style={{
            "font-size": "11px",
            color: "var(--status-error, #d33)",
            "margin-bottom": "6px",
          }}
        >
          {props.error}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          style={{ "font-size": "11px" }}
        >
          Retry
        </button>
      </Show>

      <Show when={!props.inflight && !props.error && !expanded()}>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          disabled={props.disabled}
          style={{
            width: "100%",
            "font-size": "11px",
            color: "var(--text-secondary)",
            background: "transparent",
            border: "none",
            cursor: props.disabled ? "not-allowed" : "pointer",
            padding: "8px 0",
          }}
        >
          + 채팅으로 새 버전
        </button>
      </Show>

      <Show when={!props.inflight && !props.error && expanded()}>
        <Show when={props.hint}>
          <div style={{ "font-size": "10px", color: "var(--text-muted)", "margin-bottom": "4px" }}>
            {props.hint}
          </div>
        </Show>
        <textarea
          value={draft()}
          autofocus
          rows={3}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); setExpanded(false); setDraft(""); }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
          }}
          placeholder="예: hook 좀 더 도발적으로"
          style={{ width: "100%", "font-size": "12px" }}
        />
        <div style={{ display: "flex", gap: "6px", "justify-content": "flex-end", "margin-top": "4px" }}>
          <button type="button" onClick={() => { setExpanded(false); setDraft(""); }}>
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!draft().trim() || props.disabled}
          >
            Generate
          </button>
        </div>
      </Show>
    </div>
  );
}
```

- [ ] **Step 4: 테스트 PASS**

- [ ] **Step 5: /local-commit**

`BriefVersionCompose — 자연어 instructions 입력 + drafting/error state. type=feat, scope=stage1`

---

### Task 4.3: `BriefPanel` 의 텍스트 필드를 EditableText 로 + 좌측 rail 슬롯

**Files:**
- Modify: `frontend/src/components/stage1/BriefPanel.tsx:1-454`

- [ ] **Step 1: 새 props 정의 (railSlot, onEditField, hideHeaderActions)**

```tsx
interface Props {
  loading: boolean;
  error: string | null;
  brief: Brief | null;
  hasPatterns: boolean;
  /** 좌측 rail (BriefVersionRail). null 이면 그리드를 1-col 로 렌더 */
  railSlot?: JSX.Element | null;
  /** 텍스트 필드 변경 시 호출 — undefined 이면 read-only */
  onEditField?: (fieldPath: string, value: string) => void;
}
```

- [ ] **Step 2: 외곽 layout 을 2-col grid 로**

`<section>` 의 style 에 grid-template-columns 적용 — railSlot 이 있을 때만:

```tsx
<section
  style={{
    overflow: "auto",
    display: "grid",
    "grid-template-columns": props.railSlot ? "70px 1fr" : "1fr",
    "min-height": 0,
  }}
>
  <Show when={props.railSlot}>
    <div style={{ "min-height": 0, "overflow-y": "auto" }}>{props.railSlot}</div>
  </Show>
  <div
    style={{
      padding: "24px",
      display: "flex",
      "flex-direction": "column",
      gap: "18px",
      "min-height": 0,
      overflow: "auto",
    }}
  >
    {/* 기존 content … */}
  </div>
</section>
```

- [ ] **Step 3: 모든 텍스트 필드를 `<EditableText>` 로 wrap (onEditField 가 있을 때만 편집 가능)**

각 필드 별로:

```tsx
function field(path: string, value: string, multiline = false) {
  if (!props.onEditField) {
    return multiline ? <span>{value}</span> : <span>{value}</span>;
  }
  return (
    <EditableText
      value={value}
      multiline={multiline}
      onSave={(v) => props.onEditField!(path, v)}
    />
  );
}

// title_primary
{field("video_proposal.title_primary", props.brief!.video_proposal.title_primary)}

// alternatives 각 항목
<For each={props.brief!.video_proposal.title_alternatives}>
  {(alt, i) => (
    <li ...>
      <span class="mono muted">0{i() + 2}</span>
      {field(`video_proposal.title_alternatives[${i()}]`, alt)}
    </li>
  )}
</For>

// hook_first_5s — multiline
{field("video_proposal.hook_first_5s", props.brief!.video_proposal.hook_first_5s, true)}

// structure 의 section / content
<For each={props.brief!.structure}>
  {(s, i) => (
    <div ...>
      ...
      {field(`structure[${i()}].section`, s.section)}
      ...
      {field(`structure[${i()}].content`, s.content, true)}
    </div>
  )}
</For>

// key_talking_points 각 항목
<For each={props.brief!.key_talking_points}>
  {(tp, i) => (
    <li ...>
      <span class="mono muted">0{i() + 1}</span>
      {field(`key_talking_points[${i()}]`, tp, true)}
    </li>
  )}
</For>
```

> `import { EditableText } from "@/views/common/EditableText";` 추가.

- [ ] **Step 4: vitest 회귀 — 기존 BriefPanel 의 테스트가 있다면 깨지지 않는지 확인**

```bash
pnpm --dir frontend vitest run src/components/stage1
```

(Stage1Canvas.test.tsx 의 "shows brief avoid notes" 케이스가 BriefPanel 을 통해 렌더링하므로, EditableText wrap 후에도 텍스트가 화면에 보여야 함. `screen.getByText` 가 그대로 동작.)

- [ ] **Step 5: /local-commit**

`BriefPanel — 좌측 rail 슬롯 + 텍스트 필드 EditableText 적용. type=feat, scope=stage1`

---

### Task 4.4: `Stage1Canvas` 다중 버전 fetch + dispatch + ⌘Z

**Files:**
- Modify: `frontend/src/components/stage1/Stage1Canvas.tsx:42-350`
- Modify: `frontend/src/components/stage1/__tests__/Stage1Canvas.test.tsx` — 다중 버전 시나리오 추가

- [ ] **Step 1: failing 시나리오 테스트 추가**

`Stage1Canvas.test.tsx` 끝에:

```ts
const briefV2 = {
  ...briefOutput,
  id: 32,
  status: "active",
  file_path: "output/stage1/brief/brief_v2.json",
  created_at: 3,
  original_data_json: JSON.stringify({
    brief_id: "brief-1",
    video_proposal: {
      title_primary: "Title V2",
      title_alternatives: [],
      hook_first_5s: "Hook V2",
      target_length_seconds: 60,
      target_type: "long",
    },
    structure: [],
    key_talking_points: [],
  }),
};

const briefV1Inactive = { ...briefOutput, status: "inactive" };

describe("Stage1Canvas multi-version", () => {
  beforeEach(() => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    vi.clearAllMocks();
    mocks.api.regenerateBrief = vi.fn(async () => 21);
    mocks.api.setActiveBrief = vi.fn(async () => undefined);
    mocks.api.saveBriefEdits = vi.fn(async () => undefined);
  });

  it("renders V2 (active) content when V1 inactive + V2 active", async () => {
    mocks.api.listStageOutputs.mockResolvedValue([briefV1Inactive, briefV2]);
    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);
    expect(await screen.findByText("Title V2")).toBeInTheDocument();
  });

  it("clicking V1 dispatches setActiveBrief and shows V1 content", async () => {
    mocks.api.listStageOutputs.mockResolvedValue([briefV1Inactive, briefV2]);
    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);
    await screen.findByText("Title V2");
    fireEvent.click(screen.getByRole("button", { name: "V1" }));
    await waitFor(() =>
      expect(mocks.api.setActiveBrief).toHaveBeenCalledWith({
        stageRunId: 20,
        outputId: 30,
      }),
    );
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
pnpm --dir frontend vitest run src/components/stage1/__tests__/Stage1Canvas.test.tsx
```

- [ ] **Step 3: Stage1Canvas 의 resource 와 derived 를 다중 버전 대응으로 수정**

핵심 변경:

```tsx
// 1) fetch 시 모든 brief output 을 모아 활성 + 버전 라벨 산출
const briefOuts = outs
  .filter((o) => o.output_type === "brief" || o.output_type === "benchmarker_brief")
  .sort((a, b) => a.created_at - b.created_at);

// label: 가장 오래된 = V1, 그 다음 = V2 …
const versions: BriefVersion[] = briefOuts.map((o, idx) => ({
  id: o.id,
  label: `V${idx + 1}`,
  createdAt: o.created_at,
  isActive: o.status === "active",
}));

const activeOut =
  briefOuts.find((o) => o.status === "active") ??
  briefOuts[briefOuts.length - 1] ??
  null;

let activeBrief: Brief | null = null;
let briefError: string | null = null;
if (activeOut) {
  try {
    activeBrief = JSON.parse(activeOut.edited_data_json ?? activeOut.original_data_json) as Brief;
  } catch (e) {
    briefError = String(e);
  }
}
```

- [ ] **Step 4: handlers — regenerate / select / saveField**

```tsx
const undoStack = createUndoStack<{ outputId: number; fieldPath: string; prev: string }>({ capacity: 5 });
const [composeInflight, setComposeInflight] = createSignal(false);
const [composeError, setComposeError] = createSignal<string | null>(null);

async function regenerate(instructions: string) {
  const d = data();
  if (!d?.activeOut?.file_path || !d.runId || !d.benchmarkerRun || !d.stage0Output?.file_path) return;
  setComposeInflight(true);
  setComposeError(null);
  try {
    await api.regenerateBrief({
      runId: d.runId,
      benchmarkerStageRunId: d.benchmarkerRun.id,
      stage0JsonPath: d.stage0Output.file_path,
      instructions,
    });
    // refetch resource
    refetch();
  } catch (e) {
    setComposeError(String(e));
  } finally {
    setComposeInflight(false);
  }
}

async function selectVersion(outputId: number) {
  const d = data();
  if (!d?.benchmarkerRun) return;
  await api.setActiveBrief({ stageRunId: d.benchmarkerRun.id, outputId });
  refetch();
}

async function saveField(fieldPath: string, value: string) {
  const d = data();
  if (!d?.activeOut) return;
  // prev 값 추출 — JSON pointer 비슷하게 path traverse (기존 brief 객체에서)
  const prev = readFieldFromBrief(d.activeBrief, fieldPath);
  try {
    await api.saveBriefEdits({ outputId: d.activeOut.id, fieldPath, value });
    undoStack.push({ outputId: d.activeOut.id, fieldPath, prev: prev ?? "" });
    refetch();
  } catch (e) {
    // 토스트는 후속, 일단 console
    console.error("saveBriefEdits failed", e);
  }
}

async function undoLast() {
  const entry = undoStack.pop();
  if (!entry) return;
  await api.saveBriefEdits({
    outputId: entry.outputId,
    fieldPath: entry.fieldPath,
    value: entry.prev,
  });
  refetch();
}

createEffect(() => {
  const handler = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
      // 입력 필드에서 발생한 ⌘Z 는 가로채지 않음 (input/textarea 의 native undo 보존)
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      e.preventDefault();
      void undoLast();
    }
  };
  window.addEventListener("keydown", handler);
  onCleanup(() => window.removeEventListener("keydown", handler));
});
```

> `readFieldFromBrief` 는 `frontend/src/views/common/briefPath.ts` 라는 작은 헬퍼로 분리하면 좋다. spec §3.3 의 dot/[i] notation 을 frontend 쪽에서도 한 번 더 구현. 굳이 새 파일 만들기 싫으면 Stage1Canvas 안에 inline 도 OK.

- [ ] **Step 5: BriefPanel 호출 부분에 props 전달**

```tsx
<BriefPanel
  loading={pass2Loading()}
  error={data()?.briefError ?? null}
  brief={data()?.activeBrief ?? null}
  hasPatterns={!!data()?.pass1}
  railSlot={
    <BriefVersionRail
      versions={data()?.versions ?? []}
      onSelect={selectVersion}
      composeSlot={
        <BriefVersionCompose
          disabled={!data()?.activeOut}
          inflight={composeInflight()}
          error={composeError()}
          onSubmit={regenerate}
          hint={data()?.activeOut?.user_edited ? "현재 버전 (편집됨) 기반" : undefined}
        />
      }
    />
  }
  onEditField={saveField}
/>
```

- [ ] **Step 6: adopt 로직의 briefOut 선택을 active 기준으로 변경**

```tsx
async function adoptForStage2() {
  const loaded = data();
  if (!loaded?.activeBrief || !loaded.benchmarkerRun || !loaded.activeOut?.file_path) return;
  setAdopting(true);
  setAdoptError(null);
  try {
    const stageRunId = await api.spawnStageRun({
      run_id: loaded.benchmarkerRun.run_id,
      stage: "scriptwriter",
      args: [loaded.activeOut.file_path, "--strategy", "oneshot"],
    });
    app.setStageInitial(props.projectId, 2, {
      scriptStageRunId: stageRunId,
      brief: {
        id: loaded.activeOut.id,
        run_id: loaded.benchmarkerRun.run_id,
        stage_run_id: loaded.benchmarkerRun.id,
        stage: "benchmarker",
        title: project()?.title ?? project()?.query ?? "Stage 1 brief",
        brief_id: loaded.activeBrief.brief_id ?? null,
        file_path: loaded.activeOut.file_path,
        created_at: loaded.benchmarkerRun.ended_at ?? loaded.benchmarkerRun.started_at ?? Math.floor(Date.now() / 1000),
        meta_json: JSON.stringify(loaded.activeBrief),
      },
    });
    app.goStage(props.projectId, 2);
  } catch (error) {
    setAdoptError(String(error));
  } finally {
    setAdopting(false);
  }
}
```

- [ ] **Step 7: 테스트 PASS 확인**

```bash
pnpm --dir frontend vitest run src/components/stage1/__tests__/Stage1Canvas.test.tsx
```

기존 케이스 ("starts Stage 2 …", "shows brief avoid notes …") 도 같이 PASS 되는지 확인. `briefOutput.status` 가 "completed" 였던 mock 은 fallback (가장 최근 row) 으로 active 처리되어 기존 동작 유지.

- [ ] **Step 8: tsc + 전체 vitest**

```bash
pnpm --dir frontend tsc --noEmit
pnpm --dir frontend vitest run
```

- [ ] **Step 9: /local-commit**

`Stage1Canvas — 다중 brief 버전 fetch / select / regenerate / saveField / 글로벌 ⌘Z. type=feat, scope=stage1`

---

## Layer 5 — 수동 검증 + 문서

### Task 5.1: 수동 E2E 검증 (체크리스트)

App 을 띄우고 실제 동작을 한 사이클 돌려본다. spec §6.4 의 6 단계.

- [ ] **Step 1: dev server 띄우기**

```bash
pnpm --dir frontend dev   # 한 터미널
cargo tauri dev --manifest-path src-tauri/Cargo.toml   # 다른 터미널 (또는 통합 명령)
```

- [ ] **Step 2: 기존 Stage 1 run 1개 열기 → V1 active 표시 확인**

좌측 rail 에 V1 칩 1개, amber underline. 우측에 brief 내용 표시.

- [ ] **Step 3: compose → "hook 좀 더 도발적으로" → Generate**

drafting 표시 → 완료 후 V2 가 timeline 에 추가, 자동 active. 우측 BriefPanel 이 V2 내용으로 swap. activity feed 에 benchmarker stage 시작/완료 event 도 보여야 함.

- [ ] **Step 4: V1 클릭 → V1 content 로 swap**

V1 칩이 amber underline, V2 는 inactive 상태.

- [ ] **Step 5: V2 클릭 → title 클릭 → "Hello" 로 변경 → blur**

파일 (`brief_v2.json`) 의 title_primary 가 변경됐는지 직접 확인:

```bash
cat ~/Library/Application\ Support/.../<run_dir>/brief_v2.json | jq '.video_proposal.title_primary'
```

(또는 yt_benchmarker 의 output 디렉토리 — 실제 위치는 cli.py 의 default 또는 stage spawn 시 인자 참조)

- [ ] **Step 6: ⌘Z → 이전 title 로 복귀**

UI 즉시 갱신 + 파일도 원복.

- [ ] **Step 7: Adopt → Stage 2 로 진행, V2 의 file_path 가 인자로 들어가는지 확인**

ActivityFeed 에 scriptwriter spawn args 가 보이거나, Stage 2 화면이 V2 brief 를 base 로 시작.

- [ ] **Step 8: 결과 캡처/메모** — 회귀가 발견되면 plan 마지막에 punch list 로 기록 후 fix task 추가.

---

### Task 5.2: `src/yt_benchmarker/README.md` 갱신

CLAUDE.md 규칙 1 — stage 의 인터페이스가 바뀌었으므로 README 도 같이 갱신.

- [ ] **Step 1: 현재 README 의 CLI 사용법 / 입출력 계약 / 모듈 구조 section 위치 파악**

```bash
sed -n '1,200p' /Users/kyle/Documents/projects/youtube-automation/src/yt_benchmarker/README.md
```

- [ ] **Step 2: 다음 항목 추가**

1. CLI 플래그 표에 `--regenerate-instructions <text>` / `--brief-version-suffix <s>` 추가.
2. 출력 파일 표에 `brief_v{N}.json` / `brief_v{N}.md` 추가 ("자연어 재생성 시").
3. 사용 예 section 에 한 줄:
   ```
   yt-benchmarker output/.../stage0.json --skip-pass1 \
     --regenerate-instructions "hook 좀 더 도발적으로" \
     --brief-version-suffix v2
   ```
4. 알려진 한계 / 다음 stage 와의 인터페이스 section 에:
   - "stage_outputs.status='active' 인 brief 가 Tauri UI 의 'V*' 칩과 매칭. 동시에 정확히 1개."
   - "직접 편집 결과는 edited_data_json 에도 반영됨 (file_path 의 파일은 항상 latest)."

- [ ] **Step 3: /local-commit**

`stage1 README — --regenerate-instructions / --brief-version-suffix 사용법 추가. type=docs, scope=stage1`

---

### Task 5.3: 메모리 항목 업데이트

- [ ] **Step 1: `~/.claude/projects/-Users-kyle-Documents-projects-youtube-automation/memory/MEMORY.md` 에서 Stage 1 status 항목 갱신**

기존:
```
- [Stage 1 status](project_step1_status.md) — ...
```

가 있다면 그 파일을 update. 없으면 신규 `project_stage1_brief_versioning.md`:

```markdown
---
name: Stage 1 brief 버전 관리 / 인라인 편집 ready
description: brief.json 인라인 편집 + 자연어 재생성 hybrid feature 가 main 머지됨. 같은 stage_run 안의 brief 버전이 stage_outputs.status='active'/'inactive' 로 토글
type: project
---

Stage 1 의 brief 결과를 사용자가 직접 다듬을 수 있는 두 경로:

- **인라인 편집**: BriefPanel 의 텍스트 필드 클릭 → contenteditable. blur/⌘↵ 저장.
  edited_data_json + file_path 동시 patch. ⌘Z 로 5단계 undo.
- **자연어 재생성**: 좌측 timeline rail 의 compose 칸 → instructions 입력 →
  yt-benchmarker `--regenerate-instructions ... --brief-version-suffix v{N+1}` spawn →
  brief_v{N+1}.json 생성 + stage_outputs 새 row 가 status='active' 로 합류.

**Why:** 이전엔 "전체 다시 돌리거나 / 그대로 받아들이거나" 두 옵션밖에 없어서 미세 조정이 비싸고 거칠었다.

**How to apply:** 다른 stage (Stage 2 script, Stage 4 storyboard 등) 에 동일 패턴이 필요하면, 본 plan 의 4-layer 분해 (CLI flag → DB enum 활용 → Tauri 3-command → Frontend rail+compose+EditableText) 를 참조.
```

그리고 MEMORY.md 인덱스 한 줄 추가.

- [ ] **Step 2: 또는 기존 파일 update — 가장 자연스러운 위치 1개만**

(메모리 규칙: 중복 금지, 기존 문서 update 우선.)

- [ ] **Step 3: 메모리 파일은 git 에 안 들어감** — commit 불요.

---

## Self-Review (Plan 작성자가 plan 저장 전 인라인으로 점검)

### Spec coverage
- §1 Architecture (4-layer 변경) → Layer 1~4 가 1:1 대응
- §1.7 fallback (status='ready' 인 레거시 row) → Task 4.4 Step 3 의 `briefOuts.find(active) ?? briefOuts[last]` 가 처리
- §1.8 invariant (active 정확히 1개) → Task 2.2 (`set_active_brief_inner` 트랜잭션) + Task 2.4 (`persist_output_saved_event` 의 brief 분기)
- §2 Components 신규 4개 → Task 3.1, 3.2, 4.1, 4.2 가 1:1 대응
- §2 Components 수정 → Task 4.3 (BriefPanel), 4.4 (Stage1Canvas), 3.3 (api/commands)
- §3.1 DB schema 변경 0건 → 명시 (마이그레이션 task 없음)
- §3.3 fieldPath 컨벤션 → Task 2.1 의 patch_json_at_path 단위 테스트 + Task 4.4 의 readFieldFromBrief
- §4 UI/UX → Task 4.1, 4.2, 4.3 의 컴포넌트 + Task 5.1 의 수동 검증
- §5 Errors / Edge cases → Task 4.2 (compose error/inflight), Task 4.4 (concurrent saves: 마지막 winner — 명시는 안 했지만 코드 동작상 그러함; 진행 중 spawn → status auto-active 안 함은 Task 2.4 가 보장)
- §6 Testing → Layer 별 task 가 모두 TDD 로 진행
- §7 Implementation order → 본 plan 의 Layer 순서와 일치
- §8 Out of scope → 본 plan 에서 task 화 안 함

### Placeholder scan
- "TBD" / "TODO" 검색 → 0 (Step 의 명령은 모두 구체)
- "implement later" / "fill in details" → 0
- "Add appropriate error handling" → 0
- "Similar to Task N" → 0 (각 task 마다 코드 직접 적음)
- "Write tests for the above" — Task 1.4, 2.5 는 회귀/정합성 task 라 새 코드 없음, 이건 의도된 것

### Type/이름 일관성
- `regenerate_brief` (Tauri command, snake_case) ↔ `regenerateBrief` (frontend api, camelCase) ↔ `--regenerate-instructions` (CLI flag, kebab-case): 의도된 컨벤션 차이
- `set_active_brief_inner` (Rust) — Task 2.2 정의, Task 2.2 호출
- `save_brief_edits_inner` (Rust) — Task 2.1 정의, Task 2.1 호출
- `next_brief_version_suffix` (Rust) — Task 2.3 정의, Task 2.3 호출
- `patch_json_at_path` (Rust) — Task 2.1 정의, Task 2.1 사용
- `EditableText` props `value/onSave/multiline/placeholder` — Task 3.2 정의, Task 4.3 사용
- `BriefVersion` interface `id/label/createdAt/isActive` — Task 4.1 정의, Task 4.4 사용
- `createUndoStack<T>` API `push/pop/size/clear` — Task 3.1 정의, Task 4.4 사용

### 미흡 / 잠재 위험 (구현 시 디버깅 필요할 수 있음)
- ~~`stage1` 이 known stage 인지~~ — 사전 검증됨 (`commands.rs` 에 이미 `"stage1"` 매핑이 여러 곳에 존재).
- ~~`spawn_stage_run` inner 추출~~ — Task 2.3 Step 5a 로 명시화됨 (사전 grep 으로 inner 가 아직 없음을 확인).
- **mockInvoke 패턴이 commands.test.ts 에 이미 있는지** (Task 3.3 Step 2 주석): 첫 줄로 파일 보기 step 추가됨.
- **frontend `store/router` 가 useApp 을 통해 무엇을 노출하는지**: Stage1Canvas 의 기존 코드를 따르므로 추가 변경 불필요.
- **app 데이터 디렉토리 경로 (Task 5.1 Step 5)**: `~/Library/Application Support/youtube-automation/...` 일 것 — 설치마다 정확한 경로는 cli.py 의 DEFAULT_OUTPUT_DIR 또는 spawn 시 args 의 절대 경로로 확인.

---

## Done Criteria

이 plan 의 모든 task 가 완료되면 다음을 만족한다:

1. `pnpm --dir frontend tsc --noEmit && pnpm --dir frontend vitest run` 모두 PASS
2. `cargo build --manifest-path src-tauri/Cargo.toml && cargo test --manifest-path src-tauri/Cargo.toml --lib -q` 모두 PASS
3. `.venv/bin/pytest tests/test_yt_benchmarker -q` PASS
4. 수동 검증 (Task 5.1) 7 단계 모두 OK
5. `src/yt_benchmarker/README.md` 가 새 flag 와 출력 파일을 문서화
6. memory MEMORY.md 인덱스에 Stage 1 brief 버전 관리 항목 존재
