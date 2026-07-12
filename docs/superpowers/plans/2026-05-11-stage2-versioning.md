# Stage 2 (scriptwriter) 버전 관리 / 자연어 재생성 / 인라인 편집 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 2 의 `script.md` 결과물에 대해 (a) 자연어 instructions + 옵션으로 새 V 생성 (script_v{N}.md), (b) 통째 textarea 편집 후 active 버전 덮어쓰기 + DB 의 user_edited 마킹, (c) timeline rail 로 V 선택, (d) 세 분리 entrypoint (Regenerate + Send to N 등) 는 그대로 두되 `Regenerate` → `↻ Re-run` 단일 entrypoint 통합.

**Architecture:** Stage 1 의 4-layer 패턴을 1:1 매핑. `brief` 위치만 `script` 로 치환. stdout_reader 의 brief-only 분기는 본 plan 에서 *generic toggle output_type set* 로 일반화해 미래 stage 들이 같은 mechanism 으로 동작. DB 스키마 변경 0. Stage 2 의 인라인 편집은 통째 markdown 이라 JSON path patch 가 필요 없고 기존 `write_script_file` 위에 DB UPDATE 만 추가.

**Tech Stack:**
- Backend CLI: Python 3.11 + argparse, pytest (`src/yt_scriptwriter/`)
- App backend: Rust + Tauri v2 + rusqlite, cargo test (`src-tauri/`)
- Frontend: SolidJS + TypeScript + vitest + @solidjs/testing-library (`frontend/`)
- 커밋: 컨트롤러가 한국어 conventional commits 로 직접 (Stage 1 사이클과 동일)

**Spec:** `docs/superpowers/specs/2026-05-11-stage2-7-versioning-design.md` (commit `8db11b8`)

**참조 commits (Stage 1 패턴):** `641d9f8..3ace9e8 + bfb70af + 38e8cff + 65cfc5a`

---

## File Structure

### Create
- `frontend/src/views/common/VersionRail.tsx` — `BriefVersionRail` 일반화 (Stage 1 import 도 함께 이동)

### Modify
- `src/yt_scriptwriter/generate.py` — `_build_prompt` / `generate_script` 에 `instructions` 인자
- `src/yt_scriptwriter/output.py` — `save_result` 에 `script_filename_suffix` 인자
- `src/yt_scriptwriter/cli.py` — `--regenerate-instructions`, `--script-version-suffix` flag + pipeline 통합
- `src-tauri/src/commands.rs`
  - `next_script_version_suffix` helper
  - `save_script_edits` command (textarea content 통째 write + DB UPDATE)
  - `set_active_script` command
  - scriptwriter validator allowlist 에 새 flag + `script_v*.md` 파일명 매칭
- `src-tauri/src/stdout_reader.rs` — `persist_output_saved_event` 의 brief 분기를 toggle output_type set 으로 일반화
- `src-tauri/src/lib.rs` — invoke_handler 에 신규 command 등록
- `frontend/src/api/commands.ts` (+ tests) — `saveScriptEdits`, `setActiveScript` 메서드
- `frontend/src/views/stage2/NewRunSheet.tsx` — `nextVersionSuffix` prop + Custom instructions textarea
- `frontend/src/views/stage2/store/script.ts` — `activeScriptOut` / `versions` 산출
- `frontend/src/views/stage2/Stage2Canvas.tsx` — 다중 V fetch / dispatch / Re-run 단일 entrypoint
- `frontend/src/views/stage2/ScriptReview.tsx` — 좌측 VersionRail + Regenerate → Re-run
- `frontend/src/components/stage1/Stage1Canvas.tsx` — `BriefVersionRail` import 를 `VersionRail` 로 변경
- `frontend/src/components/stage1/BriefVersionRail.tsx` + `__tests__/BriefVersionRail.test.tsx` — 삭제 (common 으로 이동)
- `src/yt_scriptwriter/README.md` — 새 flag / 출력 파일 / 다중 V 컨벤션
- `tests/test_scriptwriter/` — 신규 pytest

### 보존 (read-only)
- `src/yt_scriptwriter/render.py`, `prompts/*.md` — generate 가 사용하는 sub-modules
- `frontend/src/views/common/EditableText.tsx`, `useUndoStack.ts` — Stage 2 는 사용 안 함, 다른 stage 용으로 보존
- DB 마이그레이션 (변경 없음)

---

## 진행 공통 규칙

- **TDD**: failing test 먼저, fail 확인, 구현, PASS 확인.
- **자동 commit**: 컨트롤러가 한국어 conventional commits 형식으로 직접 commit (Stage 1 사이클과 동일). subagent 는 commit 금지.
- **테스트 명령**:
  - Python: `.venv/bin/pytest tests/test_scriptwriter/<file>::<fn> -v`
  - Rust: `cargo test --manifest-path src-tauri/Cargo.toml --lib <name> -- --nocapture`
  - Frontend: `cd frontend && pnpm vitest run <path>`
- **회귀**:
  - Python: `.venv/bin/pytest tests/test_scriptwriter -q`
  - Rust: `cargo test --manifest-path src-tauri/Cargo.toml --lib -q`
  - Frontend: `cd frontend && pnpm tsc --noEmit && pnpm vitest run`

---

## Layer 1 — Backend CLI (`yt_scriptwriter`)

### Task 1.1: `generate._build_prompt` / `generate_script` 가 instructions 인자 수용

**Files:**
- Test: `tests/test_scriptwriter/test_generate_instructions.py` (Create)
- Modify: `src/yt_scriptwriter/generate.py:59-73` (`_build_prompt`), `:173-187` (`generate_script`)

- [ ] **Step 1: failing 테스트 작성**

```python
# tests/test_scriptwriter/test_generate_instructions.py
"""generate._build_prompt 가 instructions block 을 prompt 끝에 주입."""

from __future__ import annotations

from yt_scriptwriter.generate import _build_prompt


def _stub_brief():
    return {
        "brief_id": "test",
        "video_proposal": {
            "title_primary": "테스트",
            "target_length_seconds": 60,
            "target_type": "long",
            "hook_first_5s": "h",
        },
        "structure": [{"section": "Hook", "duration_s": 60, "content": "x"}],
        "key_talking_points": [],
    }


def test_build_prompt_includes_instructions_block_when_provided():
    prompt = _build_prompt(_stub_brief(), instructions="hook 좀 더 도발적으로")
    assert "## 사용자 추가 지시사항" in prompt
    assert "hook 좀 더 도발적으로" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    prompt = _build_prompt(_stub_brief(), instructions=None)
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_strengthen_and_instructions_coexist():
    prompt = _build_prompt(
        _stub_brief(), strengthen=True, instructions="reaction 씬 추가"
    )
    assert "이전 응답이 형식 규약을 어겼다" in prompt
    assert "reaction 씬 추가" in prompt
```

- [ ] **Step 2: 디렉토리/테스트 fail 확인**

```bash
mkdir -p tests/test_scriptwriter
touch tests/test_scriptwriter/__init__.py
.venv/bin/pytest tests/test_scriptwriter/test_generate_instructions.py -v
```

Expected: 3 FAIL — `TypeError: _build_prompt() got an unexpected keyword argument 'instructions'`

- [ ] **Step 3: `generate.py` 수정**

`_build_prompt` 시그니처 + 본문에 instructions block 추가:

```python
def _build_prompt(
    brief: dict, strengthen: bool = False, instructions: str | None = None
) -> str:
    """system + user prompt 결합.

    strengthen=True 면 형식 강조 안내. instructions 가 주어지면 prompt 끝에
    사용자 지시사항 block 을 주입해 이전 script 와 다른 방향으로 재생성하도록
    유도.
    """
    system, _ = _load_prompts()
    user = render_user_prompt(brief)
    parts = [system, "", user]
    if strengthen:
        parts.append(
            "\n\n[중요] 이전 응답이 형식 규약을 어겼다. 다음을 엄수:\n"
            "1. 응답 전체를 <output> 와 </output> 마커로 감쌀 것\n"
            "2. <output> 안에는 마크다운만. <parameter>, <function>, <tool>, "
            "기타 XML/태그 절대 사용 금지\n"
            "3. 첫 줄은 # H1 (제목), 두 번째 빈 줄, 세 번째 줄은 영상 메타 주석\n"
            "4. 각 ## Scene N 헤더 다음 라인에 즉시 씬 메타 주석 (빈 줄 없이)"
        )
    if instructions:
        parts.append(
            "\n\n## 사용자 추가 지시사항\n\n"
            "이전 script 를 참고하되, 사용자가 다음 변경을 명시했다. 이 지시를 "
            "최우선으로 반영하라:\n\n"
            f"{instructions}\n"
        )
    return "\n\n".join(parts)
```

`generate_script` / `_generate_oneshot` 에도 `instructions` 인자 추가, `_build_prompt` 호출 시 그대로 전달:

```python
def _generate_oneshot(
    brief: dict,
    cache,
    skip_cache: bool,
    instructions: str | None = None,
) -> tuple[str, dict]:
    h = input_hash(brief)
    # instructions 가 있으면 cache 자체를 건너뛴다 — 자연어 재생성은 결정적이지 않음
    if instructions is not None:
        skip_cache = True
    cache_ns = "script_oneshot"

    if not skip_cache:
        cached = cache.get(cache_ns, h)
        if cached is not None:
            md = cached["markdown"]
            meta = {**cached["meta"], "cache_hit": True}
            return md, meta

    last_err: Exception | None = None
    response = ""
    full_md: str | None = None
    for attempt in range(config.CLAUDE_RETRIES + 1):
        prompt = _build_prompt(
            brief, strengthen=(attempt > 0), instructions=instructions
        )
        response = call_claude(prompt, timeout_s=config.CLAUDE_TIMEOUT_S)
        # … (이하 기존과 동일)
```

```python
def generate_script(
    brief: dict,
    cache,
    strategy: Strategy = "oneshot",
    skip_cache: bool = False,
    instructions: str | None = None,
) -> tuple[str, dict]:
    """brief → (script_markdown, meta_dict).

    instructions 가 주어지면 prompt 끝에 사용자 지시사항 block 을 추가해
    이전 script 와 다른 방향으로 재생성하도록 유도 (cache 자동 우회).
    """
    if strategy == "oneshot":
        return _generate_oneshot(brief, cache, skip_cache, instructions=instructions)
    raise NotImplementedError(f"strategy={strategy} 아직 미구현")
```

- [ ] **Step 4: 테스트 PASS**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_generate_instructions.py -v
```

Expected: 3 PASS

- [ ] **Step 5: 컨트롤러 commit**

```
feat(stage2): generate prompt 에 사용자 instructions 인자 추가
```

---

### Task 1.2: `output.save_result` 가 script 파일명 suffix 수용

**Files:**
- Test: `tests/test_scriptwriter/test_output_script_suffix.py` (Create)
- Modify: `src/yt_scriptwriter/output.py:16-45`

- [ ] **Step 1: failing 테스트**

```python
# tests/test_scriptwriter/test_output_script_suffix.py
"""save_result 가 script 파일명에 _v{N} suffix 를 적용하는지 검증."""

from __future__ import annotations

from pathlib import Path

from yt_scriptwriter.output import save_result


def _inputs():
    brief = {"brief_id": "test-id", "video_proposal": {}, "structure": []}
    meta = {"brief_id": "test-id", "scene_count": 0}
    markdown = "# 테스트\n\n## Scene 1\n\n안녕\n"
    return brief, markdown, meta


def test_save_result_default_filename_unchanged(tmp_path):
    brief, markdown, meta = _inputs()
    out_dir = save_result(tmp_path, brief, markdown, meta)
    assert (out_dir / "script.md").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_with_suffix_writes_script_v2(tmp_path):
    brief, markdown, meta = _inputs()
    out_dir = save_result(
        tmp_path, brief, markdown, meta, script_filename_suffix="v2"
    )
    assert (out_dir / "script_v2.md").exists()
    assert not (out_dir / "script.md").exists()  # v1 안 만듦
    assert (out_dir / "meta.json").exists()      # meta 는 동일 이름


def test_save_result_does_not_clobber_v1(tmp_path):
    brief, markdown, meta = _inputs()
    save_result(
        tmp_path, brief,
        "# v1\n\n## Scene 1\n\nfirst\n",
        meta,
    )
    save_result(
        tmp_path, brief,
        "# v2\n\n## Scene 1\n\nsecond\n",
        meta,
        script_filename_suffix="v2",
    )
    v1 = next(p for p in tmp_path.rglob("script.md"))
    v2 = next(p for p in tmp_path.rglob("script_v2.md"))
    assert "first" in v1.read_text()
    assert "second" in v2.read_text()
```

- [ ] **Step 2: fail 확인**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_output_script_suffix.py -v
```

Expected: `with_suffix`, `does_not_clobber` FAIL — TypeError.

- [ ] **Step 3: `output.py` 수정**

```python
def save_result(
    output_root: Path,
    brief: dict,
    markdown: str,
    meta: dict,
    script_filename_suffix: str | None = None,
) -> Path:
    """결과를 output_root/<safe_brief_id>/ 에 저장.

    script_filename_suffix 가 주어지면 script.md 만 script_<suffix>.md 로 저장.
    meta.json / inputs/brief_snapshot.json 은 항상 동일 이름 (overwrite).
    """
    brief_id = str(brief.get("brief_id", "unknown"))
    out_dir = output_root / _safe_dirname(brief_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "inputs").mkdir(exist_ok=True)

    script_stem = (
        "script" if not script_filename_suffix else f"script_{script_filename_suffix}"
    )
    (out_dir / f"{script_stem}.md").write_text(markdown, encoding="utf-8")
    (out_dir / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "inputs" / "brief_snapshot.json").write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return out_dir
```

- [ ] **Step 4: PASS 확인**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_output_script_suffix.py -v
```

- [ ] **Step 5: commit**

```
feat(stage2): save_result 에 script 파일명 suffix 인자 추가
```

---

### Task 1.3: CLI 에 `--regenerate-instructions` / `--script-version-suffix` flag + pipeline 통합

**Files:**
- Test: `tests/test_scriptwriter/test_cli_regenerate.py` (Create)
- Modify: `src/yt_scriptwriter/cli.py:58-99` (parser/parse_args), `:154-238` (pipeline + emit)

- [ ] **Step 1: failing 테스트 (parser 단위)**

```python
# tests/test_scriptwriter/test_cli_regenerate.py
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
```

- [ ] **Step 2: fail**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_cli_regenerate.py::test_parser_accepts_regenerate_instructions_and_suffix -v
```

- [ ] **Step 3: `cli.py` parser + parse_args 수정**

`_build_parser` 마지막에 두 flag 추가, `parse_args` 에 검증 로직:

```python
def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-scriptwriter",
        description="Stage 2: brief.json → script.md (씬 단위 마크다운 대본)",
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("brief_path", type=Path, nargs='?', default=None,
                   help="Stage 1 brief.json 경로")
    p.add_argument(
        "--output-dir", type=Path, default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (기본 {config.DEFAULT_OUTPUT_DIR})",
    )
    p.add_argument(
        "--strategy", choices=["oneshot", "per_scene", "hybrid"],
        default="oneshot",
        help="생성 전략 (POC는 oneshot 만 구현)",
    )
    p.add_argument(
        "--target-length-s", type=int, default=None,
        help=(
            "대본 목표 길이를 초 단위로 강제. brief.json 의 "
            "video_proposal.target_length_seconds 와 structure duration_s 를 "
            "같은 비율로 조정한 뒤 생성한다."
        ),
    )
    p.add_argument("--no-cache", action="store_true", help="캐시 무시")
    p.add_argument(
        "--cache-db", type=Path, default=config.CACHE_DB_PATH,
        help=f"캐시 DB 경로 (기본 {config.CACHE_DB_PATH})",
    )
    p.add_argument(
        "--regenerate-instructions", type=str, default=None,
        help=(
            "사용자 자연어 지시사항을 prompt 에 추가해 script 를 재생성. "
            "--script-version-suffix 로 새 파일명 지정 권장."
        ),
    )
    p.add_argument(
        "--script-version-suffix", type=str, default=None,
        help=(
            "script 출력 파일명을 script_<suffix>.md 로 저장. "
            "재생성 시 기존 script.md 를 보존하기 위해 사용. "
            "허용 문자: 영숫자, '_', '-'."
        ),
    )
    return p


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.script_version_suffix is not None:
        import re
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.script_version_suffix):
            parser.error(
                "--script-version-suffix 는 영숫자, '_', '-' 만 허용됩니다"
            )
    return args
```

- [ ] **Step 4: parser 테스트 PASS**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_cli_regenerate.py -v
```

2 PASS.

- [ ] **Step 5: pipeline 에 인자 흘려보내기**

`cli.py` 의 `_run_pipeline` 안:

```python
    # generate_script 호출에 instructions 추가
    markdown, meta = generate.generate_script(
        brief, cache=cache,
        strategy=args.strategy, skip_cache=args.no_cache,
        instructions=args.regenerate_instructions,
    )
    # … (예외 처리 그대로)

    # save_result 호출에 suffix 추가
    out_dir = output.save_result(
        output_root=args.output_dir, brief=brief,
        markdown=markdown, meta=meta,
        script_filename_suffix=args.script_version_suffix,
    )

    # … (Summary stderr 출력)
    # script.md 의 실제 파일명을 그대로 보여주도록:
    script_stem = "script" if not args.script_version_suffix else f"script_{args.script_version_suffix}"
    print(f"💾 Saved: {out_dir}/", file=sys.stderr)
    print(f"   ├── {script_stem}.md      ← 검수하고 다듬은 뒤 Stage 3로 넘기세요", file=sys.stderr)
    print("   ├── meta.json", file=sys.stderr)
    print("   └── inputs/brief_snapshot.json", file=sys.stderr)

    emit_output_saved(
        output_id=0, output_type="scriptwriter_script",
        file_path=str(out_dir / f"{script_stem}.md"),
    )
    return 0
```

- [ ] **Step 6: pipeline 통합 테스트**

같은 `test_cli_regenerate.py` 에 추가:

```python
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

    # generate.generate_script 를 monkeypatch — 실 Claude 호출 안 함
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
        lambda **kwargs: (fake_md, fake_meta),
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
```

> `_safe_dirname("fixture")` = `"fixture"`, 그래서 `out_dir/fixture/script_v2.md`.

- [ ] **Step 7: 통합 테스트 PASS**

```bash
.venv/bin/pytest tests/test_scriptwriter/test_cli_regenerate.py::test_pipeline_with_instructions_writes_script_v2 -v
```

- [ ] **Step 8: commit**

```
feat(stage2): yt-scriptwriter CLI 에 자연어 재생성 flag 추가
```

---

### Task 1.4: Layer 1 회귀

- [ ] **Step 1: 전체 stage 2 pytest**

```bash
.venv/bin/pytest tests/test_scriptwriter -q
```

모두 PASS. 호출자 grep:

```bash
grep -rn "generate_script(" src/ tests/ | grep -v "def generate_script"
grep -rn "save_result(" src/yt_scriptwriter tests/test_scriptwriter | grep -v "def save_result"
```

호출자가 default=None 인자 추가에 영향 없는지 확인.

- [ ] **Step 2: commit 없음** — Task 1.3 commit 으로 끝.

---

## Layer 2 — Tauri commands + stdout_reader

### Task 2.1: `next_script_version_suffix` helper

**Files:**
- Test: `src-tauri/src/commands.rs` (`#[cfg(test)] mod brief_edits_tests` 안에 같이 — 또는 별 신규 mod)
- Modify: `src-tauri/src/commands.rs` (Stage 1 의 `next_brief_version_suffix` 옆에 추가)

- [ ] **Step 1: failing 테스트**

`mod brief_edits_tests` 안에 추가:

```rust
    #[test]
    fn next_script_version_suffix_increments() {
        let dir = temp_test_dir("next_script_inc");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            for fp in ["/x/script.md", "/x/script_v2.md"] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'scriptwriter_script', '{}', ?1, 'inactive', 1)",
                    rusqlite::params![fp],
                )?;
            }
            Ok(())
        }).unwrap();
        let s = super::next_script_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v3");
    }

    #[test]
    fn next_script_version_suffix_first_regenerate_returns_v2() {
        let dir = temp_test_dir("next_script_first");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'scriptwriter_script', '{}', '/x/script.md', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();
        let s = super::next_script_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v2");
    }
```

- [ ] **Step 2: 컴파일 fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib next_script_version_suffix -- --nocapture
```

- [ ] **Step 3: 구현**

`commands.rs` 의 `next_brief_version_suffix` 옆에 추가:

```rust
/// 같은 stage_run_id 의 scriptwriter_script output 중 file_path 의 _v{N} suffix
/// 최댓값 + 1 을 "v{N+1}" 로 반환. brief 와 동일 로직, output_type 만 다름.
pub(crate) fn next_script_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='scriptwriter_script'
                AND file_path IS NOT NULL"
        )?;
        let rows: Vec<String> = stmt
            .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }).map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"script(?:_v(\d+))?\.md$").unwrap();
    let mut max_v = 0u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps.get(1).and_then(|m| m.as_str().parse::<u32>().ok()).unwrap_or(1);
            if v > max_v { max_v = v; }
        }
    }
    if max_v == 0 { max_v = 1; }
    Ok(format!("v{}", max_v + 1))
}
```

- [ ] **Step 4: 2 PASS 확인**

- [ ] **Step 5: commit**

```
feat(stage2): next_script_version_suffix Tauri helper 추가
```

---

### Task 2.2: `save_script_edits` command

textarea content 통째 write + DB UPDATE.

**Files:**
- Test: `src-tauri/src/commands.rs` (`mod brief_edits_tests`)
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: failing 테스트**

```rust
    fn temp_db_with_script_in_stage2(content: &str) -> (Arc<crate::db::Db>, std::path::PathBuf, i64) {
        use std::sync::atomic::Ordering;
        use std::time::{SystemTime, UNIX_EPOCH};
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_script_test_{}_{}", nanos, seq);

        let stage2_root = crate::stdout_reader::repo_root().unwrap()
            .join("output").join("stage2").join(&unique);
        std::fs::create_dir_all(&stage2_root).unwrap();
        let script_path = stage2_root.join("script.md");
        std::fs::write(&script_path, content).unwrap();

        let db_dir = temp_test_dir("script_db");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());
        let script_id: i64 = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q', 'completed', 1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1, 'scriptwriter', 2, 'completed')", [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'scriptwriter_script', ?1, ?2, 'active', 1)",
                rusqlite::params![content, script_path.to_str().unwrap()],
            )?;
            Ok(conn.last_insert_rowid())
        }).unwrap();
        (db, script_path, script_id)
    }

    #[test]
    fn save_script_edits_writes_file_and_db() {
        let (db, script_path, sid) = temp_db_with_script_in_stage2("# old\n\n## Scene 1\n\nold body\n");
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_script_edits_inner(
                &db, sid,
                "# new\n\n## Scene 1\n\nnew body\n".into(),
            ).await.unwrap();
        });

        assert!(std::fs::read_to_string(&script_path).unwrap().contains("new body"));

        let (edited, user_edited): (Option<String>, i64) = db.with(|conn| {
            conn.query_row(
                "SELECT edited_data_json, user_edited FROM stage_outputs WHERE id=?1",
                rusqlite::params![sid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            ).map_err(|e| anyhow::anyhow!(e))
        }).unwrap();
        assert!(edited.unwrap().contains("new body"));
        assert_eq!(user_edited, 1);

        let _ = std::fs::remove_dir_all(script_path.parent().unwrap());
    }
```

- [ ] **Step 2: build fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib save_script_edits_writes_file_and_db -- --nocapture
```

- [ ] **Step 3: 구현**

`commands.rs` 의 `save_brief_edits_inner` 옆에 추가:

```rust
/// script.md 통째 write — Stage 2 textarea 통째 편집용. JSON path patch
/// (Stage 1 의 brief 인라인 편집) 와 달리 markdown content 전체를 받는다.
pub(crate) async fn save_script_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    content: String,
) -> Result<(), String> {
    let file_path: String = db.with(|conn| {
        conn.query_row(
            "SELECT file_path FROM stage_outputs
              WHERE id=?1 AND output_type='scriptwriter_script'",
            rusqlite::params![output_id],
            |r| r.get::<_, Option<String>>(0),
        )
        .map(|fp| fp.unwrap_or_default())
        .map_err(|e| anyhow::anyhow!(e))
    }).map_err(|e| e.to_string())?;

    if file_path.is_empty() {
        return Err(format!("script output {} has no file_path", output_id));
    }
    let abs = allowlisted_output_path_for_write(&file_path, "stage2")?;
    write_no_symlink(&abs, content.as_bytes()).map_err(|e| e.to_string())?;

    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs
                SET edited_data_json=?1, user_edited=1
              WHERE id=?2",
            rusqlite::params![content, output_id],
        ).map(|_| ()).map_err(|e| anyhow::anyhow!(e))
    }).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn save_script_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    content: String,
) -> Result<(), String> {
    save_script_edits_inner(db.inner(), output_id, content).await
}
```

- [ ] **Step 4: PASS 확인**

- [ ] **Step 5: commit**

```
feat(stage2): save_script_edits Tauri command 추가
```

---

### Task 2.3: `set_active_script` command

같은 stage_run 의 script 들 중 정확히 1개만 active.

**Files:**
- Test: `src-tauri/src/commands.rs` (`mod brief_edits_tests`)
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: failing 테스트**

```rust
    #[test]
    fn set_active_script_single_active_invariant() {
        let dir = temp_test_dir("set_active_script");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        let (sr, ids): (i64, Vec<i64>) = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            let sr = conn.last_insert_rowid();
            let mut ids = vec![];
            for (status, body) in [("active", "x"), ("active", "y"), ("inactive", "z")] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                     VALUES (?1, 'scriptwriter_script', ?2, ?3, 1)",
                    rusqlite::params![sr, body, status],
                )?;
                ids.push(conn.last_insert_rowid());
            }
            Ok((sr, ids))
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(super::set_active_script_inner(&db, sr, ids[1])).unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs WHERE stage_run_id=?1 AND output_type='scriptwriter_script' ORDER BY id"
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
```

- [ ] **Step 2: fail 확인**

- [ ] **Step 3: 구현**

`commands.rs`:

```rust
pub(crate) async fn set_active_script_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        let belongs: i64 = tx.query_row(
            "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='scriptwriter_script'",
            rusqlite::params![output_id, stage_run_id],
            |r| r.get(0),
        ).map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!("script output {} not found in stage_run {}", output_id, stage_run_id);
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='scriptwriter_script'",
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
pub async fn set_active_script(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_script_inner(db.inner(), stage_run_id, output_id).await
}
```

- [ ] **Step 4: PASS 확인**

- [ ] **Step 5: commit**

```
feat(stage2): set_active_script Tauri command 추가
```

---

### Task 2.4: stdout_reader 의 brief 분기를 generic toggle set 으로 일반화

**Files:**
- Test: `src-tauri/src/stdout_reader.rs` (`#[cfg(test)] mod tests`)
- Modify: `src-tauri/src/stdout_reader.rs:137-180`

- [ ] **Step 1: failing 테스트 추가**

기존 `output_saved_brief_inserts_active_and_demotes_previous` 옆에:

```rust
    #[test]
    fn output_saved_script_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_script");

        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'scriptwriter_script', '{}', '/x/script.md', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "scriptwriter_script",
            "file_path": "/x/script_v2.md",
            "created_at": 2_i64,
        });
        let inserted = persist_output_saved_event(&db, 1, &event).unwrap();
        assert!(inserted);

        let rows: Vec<(String, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path, status FROM stage_outputs
                  WHERE stage_run_id=1 AND output_type='scriptwriter_script' ORDER BY id"
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();
        assert_eq!(rows, vec![
            ("/x/script.md".into(), "inactive".into()),
            ("/x/script_v2.md".into(), "active".into()),
        ]);
    }
```

- [ ] **Step 2: fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib output_saved_script_inserts_active -- --nocapture
```

Expected: 새 row 가 'ready' 로 들어가서 fail.

- [ ] **Step 3: `persist_output_saved_event` 의 분기를 set 으로 일반화**

기존 `let is_brief = output_type == "brief";` 라인을 다음으로 교체:

```rust
    // 같은 stage_run 안에 정확히 1개만 active 가 되어야 하는 output_type 집합.
    // Stage 1 (brief) + Stage 2 (scriptwriter_script). 후속 stage 가 같은 정책을
    // 따르면 여기에 추가만 하면 된다.
    const VERSIONED_OUTPUT_TYPES: &[&str] = &["brief", "scriptwriter_script"];
    let is_versioned = VERSIONED_OUTPUT_TYPES.contains(&output_type);
    db.with_mut(|conn| {
        let tx = conn.transaction()?;
        if is_versioned {
            tx.execute(
                "UPDATE stage_outputs SET status='inactive'
                  WHERE stage_run_id=?1 AND output_type=?2",
                rusqlite::params![stage_run_id, output_type],
            )?;
        }
        let status = if is_versioned { "active" } else { "ready" };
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
```

> 기존 `is_brief` 로 분기하던 `if is_brief { UPDATE ... }` 부분이 위 코드로 대체됨. brief 케이스도 그대로 유지 (set 안에 "brief" 포함).

- [ ] **Step 4: 회귀 + 신규 PASS**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib stdout_reader -- --nocapture
```

기존 brief 테스트 + 신규 script 테스트 + 무관 output_type 테스트 (`output_saved_non_brief_unchanged_status`) 모두 PASS.

- [ ] **Step 5: commit**

```
refactor(stage2): stdout_reader 의 active toggle 을 output_type set 으로 일반화
```

---

### Task 2.5: scriptwriter validator 가 새 flag 받기 + script_v 파일명 인계

**Files:**
- Test: `src-tauri/src/commands.rs` (`mod tests` 의 `spawn_args_accept_only_canonical`)
- Modify: `src-tauri/src/commands.rs:1425-1460` (`validate_scriptwriter_args`)

- [ ] **Step 1: 기존 spawn_args_accept_only_canonical_output_inputs 테스트에 케이스 추가**

```rust
        // Stage 2 자연어 재생성 두 flag 도 통과
        let regenerate_args = vec![
            stage0.to_string_lossy().to_string(),  // 실제로는 brief.json 이어야 하는데
                                                   // 같은 unique 이름 reuse — write_output_file 로 만들 것.
        ];
        // 위 한 줄은 placeholder — 아래에서 brief.json 을 stage1 디렉토리에 만들고 사용.
```

실제 패치 위치는 기존 테스트의 scriptwriter section 옆에 새 케이스 추가:

```rust
        // ... (기존 benchmarker_args 검증 다음)

        // scriptwriter 자연어 재생성 flag — 새 케이스
        let brief_in_stage1 = write_output_file(
            &format!("stage1/{name}/brief.json"), "{}"
        );
        let script_regenerate_args = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            "--regenerate-instructions".to_string(),
            "톤 캐주얼".to_string(),
            "--script-version-suffix".to_string(),
            "v2".to_string(),
        ];
        let accepted = validate_stage_args("scriptwriter", &script_regenerate_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--regenerate-instructions"));
        assert!(accepted.iter().any(|a| a == "v2"));

        // suffix 가 path traversal 이면 거부
        let bad_suffix = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            "--script-version-suffix".to_string(),
            "../etc".to_string(),
        ];
        assert!(validate_stage_args("scriptwriter", &bad_suffix).is_err());
```

> `write_output_file` / `unique_test_name` 헬퍼는 같은 mod 의 다른 테스트에서 이미 사용 중.

- [ ] **Step 2: fail 확인**

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib spawn_args_accept_only_canonical -- --nocapture
```

Expected: `flag not allowed for scriptwriter: --regenerate-instructions` 로 fail.

- [ ] **Step 3: validator 수정**

`validate_scriptwriter_args` 의 while 루프 안 `match flag` 에 두 케이스 추가:

```rust
            "--regenerate-instructions" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty() {
                    return Err(format!("{flag} requires non-empty text"));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--script-version-suffix" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty()
                    || !value
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                {
                    return Err(format!(
                        "{flag} 은 영숫자/'_'/'-' 만 허용 (값: {value:?})"
                    ));
                }
                push_flag_value(&mut out, flag, value);
            }
```

- [ ] **Step 4: PASS 확인**

- [ ] **Step 5: commit**

```
fix(stage2): scriptwriter validator 가 자연어 재생성 flag 허용
```

---

### Task 2.6: lib.rs invoke_handler 등록

**Files:**
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: `tauri::generate_handler![ ... ]` 에 두 command 추가**

기존 `commands::save_brief_edits,` / `commands::set_active_brief,` 옆:

```rust
            commands::save_brief_edits,
            commands::set_active_brief,
            commands::regenerate_brief,
            commands::save_script_edits,
            commands::set_active_script,
```

- [ ] **Step 2: cargo check + 전체 lib 회귀**

```bash
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib -q
```

- [ ] **Step 3: commit**

```
chore(stage2): save_script_edits / set_active_script invoke_handler 등록
```

---

## Layer 3 — Frontend primitives + API

### Task 3.1: `BriefVersionRail` → `VersionRail` 일반화

**Files:**
- Create: `frontend/src/views/common/VersionRail.tsx`
- Create: `frontend/src/views/common/__tests__/VersionRail.test.tsx`
- Delete: `frontend/src/components/stage1/BriefVersionRail.tsx`
- Delete: `frontend/src/components/stage1/__tests__/BriefVersionRail.test.tsx`
- Modify: `frontend/src/components/stage1/Stage1Canvas.tsx` (import 경로 + 타입명)

- [ ] **Step 1: 새 VersionRail.tsx 생성 — composeSlot prop 제거 (Re-run 단일 entrypoint 통합 결과)**

```tsx
// frontend/src/views/common/VersionRail.tsx
import { For } from "solid-js";

export interface VersionEntry {
  id: number;
  label: string;
  createdAt: number;
  isActive: boolean;
}

interface Props {
  versions: VersionEntry[];
  onSelect: (id: number) => void;
}

export function VersionRail(props: Props) {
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

- [ ] **Step 2: 신규 테스트 작성**

```tsx
// frontend/src/views/common/__tests__/VersionRail.test.tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { VersionRail, type VersionEntry } from "../VersionRail";

const versions: VersionEntry[] = [
  { id: 31, label: "V1", createdAt: 1, isActive: false },
  { id: 32, label: "V2", createdAt: 2, isActive: false },
  { id: 33, label: "V3", createdAt: 3, isActive: true },
];

describe("VersionRail", () => {
  it("renders newest version on top", () => {
    render(() => <VersionRail versions={versions} onSelect={() => {}} />);
    const items = screen.getAllByRole("button", { name: /^V/ });
    expect(items.map((i) => i.textContent)).toEqual(["V3", "V2", "V1"]);
  });

  it("marks active visually", () => {
    render(() => <VersionRail versions={versions} onSelect={() => {}} />);
    expect(
      screen.getByRole("button", { name: "V3" }),
    ).toHaveAttribute("data-active", "true");
  });

  it("calls onSelect with version id on click", () => {
    const onSelect = vi.fn();
    render(() => <VersionRail versions={versions} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "V1" }));
    expect(onSelect).toHaveBeenCalledWith(31);
  });
});
```

- [ ] **Step 3: 새 테스트 PASS**

```bash
cd frontend && pnpm vitest run src/views/common/__tests__/VersionRail.test.tsx
```

- [ ] **Step 4: Stage 1 의 import 갱신**

`frontend/src/components/stage1/Stage1Canvas.tsx`:

```tsx
// 변경 전:
import { BriefVersionRail, type BriefVersion } from "./BriefVersionRail";

// 변경 후:
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
```

또한 같은 파일에서 `BriefVersion` 타입 참조를 모두 `VersionEntry` 로 (예: `versions: VersionEntry[]`), `<BriefVersionRail` 을 `<VersionRail` 로. composeSlot prop 제거 (이미 null 만 들어옴):

```tsx
<BriefPanel
  ...
  railSlot={
    <VersionRail
      versions={data()?.versions ?? []}
      onSelect={selectVersion}
    />
  }
  onEditField={saveField}
/>
```

- [ ] **Step 5: 옛 파일 2개 delete**

```bash
rm frontend/src/components/stage1/BriefVersionRail.tsx \
   frontend/src/components/stage1/__tests__/BriefVersionRail.test.tsx
```

- [ ] **Step 6: Stage 1 회귀**

```bash
cd frontend && pnpm vitest run src/components/stage1
```

기존 케이스 모두 PASS (이전과 동일 수, pre-existing 1 fail 무관).

- [ ] **Step 7: commit**

```
refactor(ui-common): BriefVersionRail 을 views/common/VersionRail 로 일반화
```

---

### Task 3.2: API bindings (`api/commands.ts`) — script 2 method

**Files:**
- Modify: `frontend/src/api/commands.ts`
- Modify: `frontend/src/api/__tests__/commands.test.ts`

- [ ] **Step 1: failing 테스트 추가**

`commands.test.ts` 의 "Stage 1 brief feedback commands" describe 옆에:

```ts
describe("Stage 2 script feedback commands", () => {
  it("setActiveScript invokes set_active_script", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.setActiveScript({ stageRunId: 21, outputId: 41 });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "set_active_script",
      { stageRunId: 21, outputId: 41 },
    ]);
  });

  it("saveScriptEdits invokes save_script_edits with content", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.saveScriptEdits({
      outputId: 41,
      content: "# new\n\n## Scene 1\n\nupdated\n",
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "save_script_edits",
      { outputId: 41, content: "# new\n\n## Scene 1\n\nupdated\n" },
    ]);
  });
});
```

- [ ] **Step 2: fail 확인**

```bash
cd frontend && pnpm vitest run src/api/__tests__/commands.test.ts
```

- [ ] **Step 3: `commands.ts` 의 api 객체에 두 메서드 추가**

기존 saveBriefEdits 옆:

```ts
  setActiveScript: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_script", args),

  saveScriptEdits: (args: { outputId: number; content: string }) =>
    invoke<void>("save_script_edits", args),
```

- [ ] **Step 4: PASS 확인**

- [ ] **Step 5: commit**

```
feat(ui-api): setActiveScript / saveScriptEdits 바인딩 추가
```

---

## Layer 4 — Stage 2 UI 통합

### Task 4.1: NewRunSheet 확장 — instructions textarea + nextVersionSuffix prop

**Files:**
- Modify: `frontend/src/views/stage2/NewRunSheet.tsx`

- [ ] **Step 1: 새 prop + state 추가**

```tsx
interface Props {
  open: boolean;
  briefs: RecentStageAsset[];
  initialBrief?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (brief: RecentStageAsset, args: string[]) => void;
  /** 재실행 시 새 script 파일명 suffix (예: "v2"). undefined 이면 script.md. */
  nextVersionSuffix?: string;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialBrief ?? null,
  );
  const [strategy, setStrategy] = createSignal("oneshot");
  const [targetMinutes, setTargetMinutes] = createSignal("8");
  const [skipCache, setSkipCache] = createSignal(false);
  const [instructions, setInstructions] = createSignal("");
  // ... (기존 effect 그대로)
```

- [ ] **Step 2: run() 에서 args 조립 시 instructions + suffix 자동 첨부**

```tsx
  function run() {
    const brief = selected();
    if (!brief) return;
    const args = [brief.file_path, "--strategy", strategy()];
    const target = normalizedTargetSeconds();
    if (target > 0) args.push("--target-length-s", String(target));
    if (skipCache()) args.push("--no-cache");
    const instr = instructions().trim();
    if (instr) {
      args.push("--regenerate-instructions", instr);
    }
    if (props.nextVersionSuffix) {
      args.push("--script-version-suffix", props.nextVersionSuffix);
    }
    props.onRun(brief, args);
  }
```

- [ ] **Step 3: Sheet 본문 끝 (캐시 무시 체크박스 다음) 에 textarea 추가**

```tsx
      <div>
        <label class="field-label">
          Custom instructions <span class="hint">자연어로 방향 지시 (선택)</span>
        </label>
        <textarea
          value={instructions()}
          onInput={(e) => setInstructions(e.currentTarget.value)}
          rows={4}
          placeholder="예: hook 좀 더 도발적으로 / 톤 캐주얼하게 / scene 3 을 더 짧게"
          aria-label="custom instructions"
          style={{
            width: "100%",
            "font-size": "13px",
            "line-height": "1.5",
            padding: "10px",
            "border-radius": "4px",
            border: "1px solid var(--border-hairline)",
            background: "var(--bg-base)",
            color: "var(--text-primary)",
            resize: "vertical",
          }}
        />
        <div class="field-help">
          비우면 현재 옵션만으로 새 script 생성. 적으면 prompt 끝에 우선 지시로
          주입되어 LLM 이 그 방향으로 다시 만든다.
        </div>
      </div>
```

- [ ] **Step 4: 회귀**

```bash
cd frontend && pnpm vitest run src/views/stage2
```

기존 NewRunSheet.test.tsx 가 있으면 깨지지 않는지 확인 (props 가 추가만 됐고 default 가 undefined 라 backward-compat).

- [ ] **Step 5: commit**

```
feat(stage2): NewRunSheet 에 Custom instructions + nextVersionSuffix prop 추가
```

---

### Task 4.2: `store/script.ts` — 다중 V 산출

**Files:**
- Modify: `frontend/src/views/stage2/store/script.ts`

- [ ] **Step 1: store 가 `activeScriptOut` + `versions` 제공하도록 확장**

`scripts` (RecentStageAsset[]) 외에 같은 `stage_run_id` 기준으로 `stage_outputs` 를 가져오는 별도 함수가 더 정확함. 단 RecentStageAsset 만으로도 timeline rail 구성 가능하므로 우선 그쪽으로:

```ts
import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import type { VersionEntry } from "@/views/common/VersionRail";
import { parseScript, type ScriptDoc } from "../lib/parseScript";

export function createScriptStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [briefs, setBriefs] = createSignal<RecentStageAsset[]>([]);
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [stageOutputs, setStageOutputs] = createSignal<
    Array<{ id: number; stage_run_id: number; status: string; file_path: string | null; created_at: number; user_edited: boolean }>
  >([]);
  const [content, setContent] = createSignal("");
  const [doc, setDoc] = createSignal<ScriptDoc | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [activeOutputId, setActiveOutputId] = createSignal<number | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextBriefs, nextScripts] = await Promise.all([
      api.listRecentBriefs(5, currentProjectId),
      api.listRecentScripts(5, currentProjectId),
    ]);
    setBriefs(nextBriefs);
    setScripts(nextScripts);

    // active script 의 stage_run_id 가 있으면 그 stage_run 의 모든 script row 를 가져옴
    const latestScript = nextScripts[0];
    if (latestScript) {
      const outs = await api.listStageOutputs(latestScript.stage_run_id);
      const scriptOuts = outs
        .filter((o) => o.output_type === "scriptwriter_script" || o.output_type === "script")
        .sort((a, b) => a.created_at - b.created_at);
      setStageOutputs(scriptOuts.map((o) => ({
        id: o.id,
        stage_run_id: o.stage_run_id,
        status: o.status,
        file_path: o.file_path,
        created_at: o.created_at,
        user_edited: !!o.user_edited,
      })));
    } else {
      setStageOutputs([]);
    }
  }

  const versions = createMemo<VersionEntry[]>(() =>
    stageOutputs().map((o, idx) => ({
      id: o.id,
      label: `V${idx + 1}`,
      createdAt: o.created_at,
      isActive: o.status === "active" || (activeOutputId() != null && o.id === activeOutputId()),
    })),
  );

  const activeScriptOut = createMemo(() => {
    const outs = stageOutputs();
    if (outs.length === 0) return null;
    const explicitActive = outs.find((o) => o.status === "active");
    if (explicitActive) return explicitActive;
    return outs[outs.length - 1];
  });

  async function load(asset: RecentStageAsset) {
    const raw = await api.readScriptFile(asset.file_path);
    setContent(raw);
    setDoc(parseScript(raw));
  }

  async function loadByOutputId(outputId: number) {
    const out = stageOutputs().find((o) => o.id === outputId);
    if (!out?.file_path) return;
    const raw = await api.readScriptFile(out.file_path);
    setContent(raw);
    setDoc(parseScript(raw));
    setActiveOutputId(outputId);
  }

  async function save(path: string) {
    setSaving(true);
    try {
      // 호출 측에서 outputId 가 알려진 경우엔 saveScriptEdits 로 DB 동기 patch
      // 까지 처리. 그렇지 않으면 기존 writeScriptFile 만 호출.
      const out = activeScriptOut();
      if (out) {
        await api.saveScriptEdits({ outputId: out.id, content: content() });
      } else {
        await api.writeScriptFile(path, content());
      }
    } finally {
      setSaving(false);
    }
  }

  function updateContent(next: string) {
    setContent(next);
    setDoc(parseScript(next));
  }

  function clear() {
    setContent("");
    setDoc(null);
    setActiveOutputId(null);
  }

  return {
    briefs,
    scripts,
    stageOutputs,
    versions,
    activeScriptOut,
    content,
    setContent,
    updateContent,
    doc,
    saving,
    refresh,
    load,
    loadByOutputId,
    save,
    clear,
  };
}

export type ScriptStore = ReturnType<typeof createScriptStore>;
```

> 핵심 변경: `stageOutputs` 신규 signal, `versions` / `activeScriptOut` 신규 memo, `loadByOutputId` 신규 함수, `save` 가 `saveScriptEdits` 우선 호출.

- [ ] **Step 2: 컴파일 확인**

```bash
cd frontend && pnpm tsc --noEmit
```

- [ ] **Step 3: commit**

```
feat(stage2): script store 에 다중 V / activeScriptOut 추가
```

---

### Task 4.3: `Stage2Canvas` — selectVersion / nextSuffix / Re-run 통합

**Files:**
- Modify: `frontend/src/views/stage2/Stage2Canvas.tsx`

- [ ] **Step 1: NewRunSheet 호출에 nextVersionSuffix prop 전달**

```tsx
import { api } from "@/api/commands";
// ...

const nextSuffix = () => {
  const n = store.versions().length;
  return n === 0 ? undefined : `v${n + 1}`;
};

async function selectVersion(outputId: number) {
  const out = store.stageOutputs().find((o) => o.id === outputId);
  if (!out) return;
  await api.setActiveScript({ stageRunId: out.stage_run_id, outputId });
  await store.refresh();
  await store.loadByOutputId(outputId);
}
```

- [ ] **Step 2: ScriptReview 에 versions / onSelectVersion props 전달**

```tsx
<ScriptReview
  asset={selected()}
  doc={store.doc()}
  content={store.content()}
  saving={store.saving()}
  onContentChange={store.updateContent}
  onSave={() => selected() && store.save(selected()!.file_path)}
  onRegenerate={() => setSheetOpen(true)}
  onSend={send}
  versions={store.versions()}
  onSelectVersion={selectVersion}
/>
```

- [ ] **Step 3: NewRunSheet 호출에 nextVersionSuffix 전달**

```tsx
<NewRunSheet
  open={sheetOpen()}
  onOpenChange={setSheetOpen}
  briefs={store.briefs()}
  initialBrief={initial?.brief}
  disabled={!run()}
  onRun={spawn}
  nextVersionSuffix={nextSuffix()}
/>
```

- [ ] **Step 4: 회귀**

```bash
cd frontend && pnpm vitest run src/views/stage2
```

- [ ] **Step 5: commit**

```
feat(stage2): Stage2Canvas — 다중 V dispatch / Re-run modal 에 suffix 전달
```

---

### Task 4.4: `ScriptReview` — 좌측 VersionRail + Re-run 단일 entrypoint

**Files:**
- Modify: `frontend/src/views/stage2/ScriptReview.tsx`

- [ ] **Step 1: props 확장**

```tsx
import { For, Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import type { RecentStageAsset } from "@/api/types";
import { StageHeader } from "@/views/common/StageHeader";
import { EmptyBrick, StageCostChip } from "@/views/common/StagePrimitives";
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
import type { ScriptDoc } from "./lib/parseScript";

interface Props {
  asset: RecentStageAsset | null;
  doc: ScriptDoc | null;
  content: string;
  saving: boolean;
  onContentChange: (next: string) => void;
  onSave: () => void;
  onRegenerate: () => void;
  onSend: (stage: 3 | 4 | 7) => void;
  versions: VersionEntry[];
  onSelectVersion: (outputId: number) => void;
}
```

- [ ] **Step 2: layout — 좌측 VersionRail + 우측 기존 컨텐츠**

기존 `<div class="stage-canvas">` 안에 VersionRail 을 stage-canvas 의 자식으로 추가하기보다 `<div class="script-review-grid">` 의 좌측 column 앞에 VersionRail 70px column 을 두는 게 자연. 즉 grid 를 3-col 로:

```tsx
return (
  <div class="stage-canvas">
    <StageHeader
      stage="Stage 2 · Scriptwriter"
      title={props.doc?.title ?? props.asset?.title ?? "Script editor"}
      meta={
        <span>
          {props.doc?.scenes.length ?? 0} scenes ·{" "}
          {props.doc?.total_duration_s ?? 0}s ·{" "}
          {props.saving ? "saving" : "saved"}
        </span>
      }
      actions={
        <>
          <Button variant="ghost" onClick={props.onRegenerate}>
            ↻ Re-run
          </Button>
          <Button variant="primary" onClick={() => props.onSend(3)}>
            Send to 3
          </Button>
          <Button variant="primary" onClick={() => props.onSend(4)}>
            Send to 4
          </Button>
          <Button variant="primary" onClick={() => props.onSend(7)}>
            Send to 7
          </Button>
        </>
      }
    />
    <Show
      when={props.doc}
      fallback={
        <EmptyBrick title="No script loaded">
          Run Stage 2 or select a recent script.
        </EmptyBrick>
      }
    >
      {(doc) => (
        <div
          style={{
            display: "grid",
            "grid-template-columns": "70px 220px minmax(360px, 1fr)",
            gap: "12px",
            flex: 1,
            "min-height": 0,
          }}
        >
          <VersionRail
            versions={props.versions}
            onSelect={props.onSelectVersion}
          />
          <aside class="scene-rail">
            <For each={doc().scenes}>
              {(scene) => (
                <div class="scene-row">
                  <span class="mono">#{scene.index}</span>
                  <div>
                    <div class="display">{scene.label}</div>
                    <div class="mono muted">{scene.duration_s}s</div>
                  </div>
                </div>
              )}
            </For>
            <div class="scene-rail-footer">
              <StageCostChip amountUsd={0} variant="inline" />
            </div>
          </aside>
          <textarea
            class="script-editor"
            value={props.content}
            onInput={(e) => props.onContentChange(e.currentTarget.value)}
            onBlur={props.onSave}
          />
        </div>
      )}
    </Show>
  </div>
);
```

> `class="script-review-grid"` 는 제거하고 inline grid 로 (3-col). 또는 `.script-review-grid` 의 grid-template-columns 를 `70px 220px minmax(360px, 1fr)` 로 갱신해도 됨. inline 이 더 명시적이라 위 코드에선 inline 채택.

- [ ] **Step 3: Regenerate label → Re-run**

기존 `⟲ Regenerate` → `↻ Re-run` (PanelHeader actions 안). 이미 위 Step 2 의 코드에 반영.

- [ ] **Step 4: 회귀**

```bash
cd frontend && pnpm vitest run src/views/stage2
```

기존 Stage 2 test 가 있으면 (`__tests__/Stage2Canvas.test.tsx`) ScriptReview 의 새 props (versions / onSelectVersion) 에 빈 array / no-op 로 mock 추가 필요할 수 있음. 깨지면 fix.

- [ ] **Step 5: commit**

```
feat(stage2): ScriptReview 에 좌측 VersionRail + Re-run 라벨 통일
```

---

## Layer 5 — 수동 검증 + 문서

### Task 5.1: 수동 E2E 검증

- [ ] **Step 1: dev server**

```bash
# 한 터미널
cd frontend && pnpm dev
# 다른 터미널
cargo tauri dev --manifest-path src-tauri/Cargo.toml
```

- [ ] **Step 2: Stage 2 진입 → V1 active**

기존 script 가 있는 project 에 진입. 좌측에 V1 칩 1개, amber underline. 우측 textarea 에 script 본문.

- [ ] **Step 3: Re-run → instructions 입력 → V2 생성**

`↻ Re-run` 클릭 → NewRunSheet open → Custom instructions 에 "톤 좀 더 캐주얼" → 실행. drafting 후 V2 가 timeline 에 추가, V2 active. textarea 가 V2 내용으로 swap.

- [ ] **Step 4: V1 클릭 → V1 swap**

V1 칩 클릭 → `setActiveScript` dispatch → textarea 가 V1 내용으로 돌아옴.

- [ ] **Step 5: V2 active 로 토글 → textarea 직접 편집 → blur**

V2 의 첫 줄을 다른 텍스트로 변경 → blur (또는 cmd+S 효과의 auto-save) → `saveScriptEdits` 호출 → 파일 `script_v2.md` 확인:

```bash
cat ~/Library/Application\ Support/youtube-automation/.../output/stage2/<run_dir>/script_v2.md | head -3
```

- [ ] **Step 6: Send to 3 → Stage 3 가 V2 의 script_v2.md 를 input 으로 받음**

ActivityFeed 의 tts spawn args 에 그 경로가 들어가는지 확인.

> Stage 3 의 validator (tts) 가 `script.md` 만 받는다면 별도 fix 필요 — Stage 1 의 brief_v 와 같은 회귀 (Stage 7 와 동일 패턴 fix). 발견 시 즉시 fix task 추가.

- [ ] **Step 7: 결과 정리**

발견된 회귀 / 추가 fix 목록을 plan 끝에 punch list 로 적고 별도 task 진행.

---

### Task 5.2: `src/yt_scriptwriter/README.md` 갱신

CLAUDE.md 규칙 1·2 — stage 인터페이스가 바뀌었으므로 README 도 갱신.

- [ ] **Step 1: 새 flag 와 출력 파일 컨벤션 추가**

기존 README 의 "CLI 옵션" 표/리스트 에 추가:
- `--regenerate-instructions <text>` — 자연어 지시사항을 prompt 끝에 주입, script 재생성. `--script-version-suffix` 와 함께 권장.
- `--script-version-suffix <s>` — 출력 파일명을 `script_<s>.md` 로 저장. 허용 `[A-Za-z0-9_-]+`.

출력 파일 표 / "현재 상태 / 제약" 섹션에 추가:
- 자연어 재생성 시 `script_v{N}.md` 가 같은 `<run_dir>/` 안에 누적.
- `stage_outputs.status='active'` 인 script 가 UI 의 V 칩과 매칭. 동시 정확히 1개.
- 직접 textarea 편집은 active script.md 의 file 과 DB `edited_data_json` 을 동시 patch.

- [ ] **Step 2: commit**

```
docs(stage2): README 에 --regenerate-instructions / --script-version-suffix 추가
```

---

### Task 5.3: 메모리 인덱스 갱신

- [ ] **Step 1: `~/.claude/projects/-Users-kyle-Documents-projects-youtube-automation/memory/` 에 신규 메모 + MEMORY.md 인덱스 한 줄**

신규 파일 `project_stage2_versioning_done.md`:

```markdown
---
name: Stage 2 (scriptwriter) 자연어 재생성 + 버전 + textarea 편집 ready
description: Stage 1 의 4-layer 패턴을 script.md 에 적용 완료. NewRunSheet 에 instructions textarea + suffix prop, ScriptReview 에 VersionRail, Tauri save_script_edits + set_active_script, stdout_reader generic toggle set 으로 일반화
type: project
---

Stage 2 도 Stage 1 과 같은 흐름 (2026-05-11 main 머지):
- Re-run 단일 entrypoint → NewRunSheet 가 옵션 + instructions + suffix 자동 산출 → spawn
- 결과는 timeline 에 새 V 누적, 자동 active (stdout_reader 가 토글 set 으로 분기)
- textarea 통째 편집 → save_script_edits 가 file + DB 동기 patch

다음: Stage 4 (storyboarder) plan. spec §7 순서 따라 진행.
```

`MEMORY.md` 인덱스 한 줄 추가.

- [ ] **Step 2: 메모리 파일은 git 외부** — commit 불요.

---

## Self-Review (Plan 저장 전 인라인 점검)

### Spec coverage
- §1.1 한 줄 요약 (Stage 1 4-layer 1:1 매핑) → Layer 1~4 가 각 layer 1:1 대응
- §1.2 4-layer 변경 → Layer 1 (CLI) + Layer 2 (Tauri) + Layer 3 (frontend primitives) + Layer 4 (Stage 2 UI 통합)
- §2 Stage 별 특이점 (Stage 2 script.md, textarea 통째, file suffix) → 모든 task 가 이 분류 따름
- §2.1 fieldPath 없음 → Task 2.2 의 `save_script_edits_inner` 가 content 통째 받음 (path 없음). OK
- §2.3 CLI flag `--script-version-suffix` → Task 1.3 + 2.5
- §3.1 DB schema 변경 없음 → 마이그레이션 task 없음 ✓
- §3.2 file suffix 컨벤션 `script_v{N}.md` → Task 1.2 + 2.5
- §4 UI/UX → Task 4.1 (NewRunSheet) + 4.4 (ScriptReview 의 VersionRail)
- §4.4 Stage 2 의 인라인 편집 = textarea (이미 동작) → Task 4.4 가 기존 textarea + onBlur save 유지, ⌘Z 글로벌 핸들러 안 만듦 (의도된 단순화)
- §5 Errors / Edge cases → Task 4.2 의 saveScriptEdits 가 실패 시 try/finally 로 saving false 복귀
- §6 Testing 정책 → Layer 1~3 의 TDD task 가 pytest / cargo / vitest 각각 커버
- §7 Implementation order (Stage 2 가 1번) → 본 plan
- §8 Out of scope → 본 plan 에 없음

### Placeholder scan
- "TBD" / "TODO" / "implement later" — 0
- "Add appropriate error handling" — 0
- "Similar to Task N" — 0 (각 task 마다 코드 직접 적음)

### Type/이름 일관성
- `save_script_edits` / `save_script_edits_inner` — Task 2.2 정의, Task 2.6 등록, Task 3.2 api binding, Task 4.2 store 호출, Task 4.4 onSave 호출
- `set_active_script` / `set_active_script_inner` — Task 2.3 정의, Task 2.6 등록, Task 3.2 api binding, Task 4.3 selectVersion 호출
- `next_script_version_suffix` — Task 2.1 정의. 단 본 plan 에서는 Tauri command 안에서 호출 안 함 (NewRunSheet 가 `nextVersionSuffix` prop 으로 frontend 가 계산). Backend helper 는 향후 일관성 위해 보존, 사용처는 spec 의 후속 stage 들이 `regenerate_<artifact>` Tauri command 를 만들 때.
  → 정정: 본 plan 의 Frontend 가 `nextSuffix = "v" + (versions.length + 1)` 로 단순 계산 (Stage 1 의 NewRunSheet 패턴 그대로). Backend `next_script_version_suffix` helper 도 같이 만들어두지만 Task 2.x 의 다른 부분에서 직접 사용은 안 함. 미래의 `regenerate_script` command (현재 본 plan 에서는 만들지 않음) 용으로 예비.
- `VersionEntry` / `versions: VersionEntry[]` — Task 3.1 정의, Task 4.2 (store) 산출, Task 4.3 / 4.4 (Canvas / Review) 사용
- `instructions` 인자 — Task 1.1 (generate) / Task 1.3 (cli) 일관
- `script_filename_suffix` — Task 1.2 (output) / Task 1.3 (cli)

### 미흡 / 잠재 위험
- **Stage 3 (tts) validator 가 script_v{N}.md 를 받지 않으면** Task 5.1 Step 6 에서 회귀 발견 — 즉시 fix task 추가. Stage 7 의 brief_v 회귀와 같은 패턴 (commit 38e8cff 참조).
- **NewRunSheet.test.tsx** 가 만약 props 시그니처에 strict 하다면 props 확장 시 깨질 수 있음. Task 4.1 Step 4 의 회귀로 확인.
- **store.save 의 fallback path** — `activeScriptOut()` 이 null 이면 기존 `writeScriptFile` 만 호출. 마이그레이션 안 된 레거시 script 도 편집 가능하지만 DB user_edited 마킹 안 됨. 의도된 fallback.

---

## Done Criteria

1. `.venv/bin/pytest tests/test_scriptwriter -q` PASS (신규 5+ 케이스 포함)
2. `cargo build --manifest-path src-tauri/Cargo.toml && cargo test --manifest-path src-tauri/Cargo.toml --lib -q` PASS
3. `cd frontend && pnpm tsc --noEmit && pnpm vitest run` PASS (Stage 1 의 pre-existing fail 외)
4. 수동 E2E (Task 5.1) 7 step 모두 OK
5. `src/yt_scriptwriter/README.md` 가 새 flag 와 V 컨벤션 문서화
6. 메모리 인덱스에 Stage 2 versioning done 항목 추가
