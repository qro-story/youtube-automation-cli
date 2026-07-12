# Stage 4 Storyboard Regenerate Instructions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 4 (yt-storyboarder) 가 Stage 1/2 와 동일한 패턴으로 자연어 재생성 지시(`--regenerate-instructions <text>`) + 버전 누적(`--storyboard-version-suffix v2`) 을 지원하고, UI 좌측 VersionRail 에서 버전 전환이 가능해진다.

**Architecture:** Stage 2 의 (`brief`, `scriptwriter_script`) 가 쓰는 패턴을 `storyboard` output_type 으로 그대로 복제한다. Python (cli/generate/output) 에 두 flag + instructions block 주입을 추가하고, Rust 의 `VERSIONED_OUTPUT_TYPES` set 에 `"storyboard"` 한 줄을 추가하면 stdout_reader 의 active/inactive 토글이 자동 동작한다. Tauri command 는 `set_active_storyboard` + `next_storyboard_version_suffix` 만 신규로 추가, regenerate 자체는 기존 `spawn_stage_run` 으로 충분 (Stage 2 와 동일 방식). Frontend 는 `VersionRail` 공용 컴포넌트 재사용.

**Tech Stack:** Python 3.12 + argparse + Claude CLI / Rust (Tauri v2) + rusqlite + regex / SolidJS + Vite + vitest / pytest.

**Commit convention:** 이 repo 는 모든 commit 을 `/local-commit` skill 로 만든다 (feedback_use_local_commit memory 기준). 각 task 의 commit step 에서 `git commit -m` 을 직접 실행하지 말고, 스테이징만 한 뒤 `/local-commit` 을 호출한다 — skill 이 staged diff 를 보고 한국어 conventional commit 메시지를 만든다. 제안 메시지는 각 task 에 hint 로만 적었음.

---

## File Structure

### 새로 만들 파일
- `tests/test_storyboarder/test_cli_regenerate.py` — CLI 파서 + e2e regenerate 통합 (monkeypatched LLM)
- `tests/test_storyboarder/test_output_storyboard_suffix.py` — `save_result(storyboard_filename_suffix=...)` 단위
- `tests/test_storyboarder/test_generate_instructions.py` — `build_prompt(instructions=...)` 단위

### 수정 파일
- `src/yt_storyboarder/cli.py` — `parse_args` 함수 추출, 두 flag 추가, `generate_storyboard(instructions=...)` 와 `save_result(storyboard_filename_suffix=...)` 에 wiring
- `src/yt_storyboarder/generate.py` — `build_prompt(doc, *, instructions=None)` + `generate_storyboard(..., instructions=None)` (instructions → skip_cache 강제)
- `src/yt_storyboarder/output.py` — `save_result(*, storyboard_filename_suffix=None)` 추가
- `src/yt_storyboarder/README.md` — 새 flag 2개 + 버전 누적 동작 문서화 (CLAUDE.md 규칙 2)
- `src-tauri/src/commands.rs` — `validate_storyboarder_args` 에 두 flag, `next_storyboard_version_suffix` 추가, `set_active_storyboard_inner` + `#[tauri::command] set_active_storyboard` 추가
- `src-tauri/src/lib.rs` — invoke_handler 에 `set_active_storyboard` 등록
- `src-tauri/src/stdout_reader.rs` — `VERSIONED_OUTPUT_TYPES` 에 `"storyboard"` 추가
- `frontend/src/api/commands.ts` — `setActiveStoryboard` 메서드 추가
- `frontend/src/views/stage4/store/storyboard.ts` — `stageOutputs`/`versions`/`activeOutputId`/`loadByOutputId` 추가 (Stage 2 store 패턴 복제)
- `frontend/src/views/stage4/Stage4Canvas.tsx` — `nextSuffix()` 계산 + `selectVersion()` 콜백 + Sheet 에 prop 전달
- `frontend/src/views/stage4/NewRunSheet.tsx` — `nextVersionSuffix` prop + instructions textarea + args 빌더에 flag 두 개 push
- `frontend/src/views/stage4/StoryboardReview.tsx` — `versions` + `onSelectVersion` props, grid 좌측에 `VersionRail` 추가

---

## Task 1: `save_result` 가 `storyboard_filename_suffix` 를 받게 한다

**Files:**
- Create: `tests/test_storyboarder/test_output_storyboard_suffix.py`
- Modify: `src/yt_storyboarder/output.py`

- [ ] **Step 1: failing test 작성**

`tests/test_storyboarder/test_output_storyboard_suffix.py`:

```python
"""save_result 가 storyboard 파일명에 _v{N} suffix 를 적용하는지 검증."""

from __future__ import annotations

from yt_storyboarder.output import save_result


def _inputs():
    storyboard = {
        "schema_version": "1.0",
        "brief_id": "fixture",
        "aspect_ratio": "9:16",
        "global_style": "cinematic",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "x",
                "description_ko": "y",
                "image_prompt": "a cinematic shot, no text or captions in image",
            }
        ],
    }
    meta = {"brief_id": "fixture", "scene_count": 1}
    script_text = "# T\n\n## Scene 1\n안녕\n"
    return storyboard, meta, script_text


def test_save_result_default_filename_unchanged(tmp_path):
    storyboard, meta, script_text = _inputs()
    out_dir = save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard=storyboard,
        meta=meta,
        script_md_text=script_text,
    )
    assert (out_dir / "storyboard.json").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_with_suffix_writes_storyboard_v2(tmp_path):
    storyboard, meta, script_text = _inputs()
    out_dir = save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard=storyboard,
        meta=meta,
        script_md_text=script_text,
        storyboard_filename_suffix="v2",
    )
    assert (out_dir / "storyboard_v2.json").exists()
    assert not (out_dir / "storyboard.json").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_does_not_clobber_v1(tmp_path):
    storyboard, meta, script_text = _inputs()
    save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard={**storyboard, "global_style": "v1 style"},
        meta=meta,
        script_md_text=script_text,
    )
    save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard={**storyboard, "global_style": "v2 style"},
        meta=meta,
        script_md_text=script_text,
        storyboard_filename_suffix="v2",
    )
    v1 = next(tmp_path.rglob("storyboard.json"))
    v2 = next(tmp_path.rglob("storyboard_v2.json"))
    assert "v1 style" in v1.read_text(encoding="utf-8")
    assert "v2 style" in v2.read_text(encoding="utf-8")
```

- [ ] **Step 2: test 가 실패하는지 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_output_storyboard_suffix.py -v`
Expected: 3 개 중 1번은 PASS (default 동작), 2~3 번은 FAIL — `save_result()` 가 `storyboard_filename_suffix` 인자를 모름 (`TypeError: unexpected keyword argument`).

- [ ] **Step 3: `output.py` 에 suffix 인자 추가**

`src/yt_storyboarder/output.py` 의 `save_result` 함수 전체를 다음으로 교체:

```python
def save_result(
    *,
    output_dir: Path,
    brief_id: str,
    storyboard: dict,
    meta: dict,
    script_md_text: str,
    storyboard_filename_suffix: str | None = None,
) -> Path:
    """output_dir/<safe_brief_id>/ 에 결과 저장. 디렉토리 경로 반환.

    storyboard_filename_suffix 가 주어지면 storyboard.json 만
    storyboard_<suffix>.json 으로 저장 (기존 V1 파일 보존). meta.json /
    inputs/script_snapshot.md 는 항상 동일 이름 (덮어씀).
    """
    output_dir = Path(output_dir)
    target = output_dir / _safe_brief_id(brief_id)
    inputs = target / "inputs"
    inputs.mkdir(parents=True, exist_ok=True)

    stem = (
        "storyboard"
        if not storyboard_filename_suffix
        else f"storyboard_{storyboard_filename_suffix}"
    )
    (target / f"{stem}.json").write_text(
        json.dumps(storyboard, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (target / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (inputs / "script_snapshot.md").write_text(script_md_text, encoding="utf-8")

    return target
```

- [ ] **Step 4: test PASS 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_output_storyboard_suffix.py -v`
Expected: 3 PASS.

- [ ] **Step 5: 기존 output 테스트도 깨지지 않았는지 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_output.py tests/test_storyboarder/test_e2e.py -v`
Expected: 모두 PASS (기존 호출은 suffix 없이 호출하므로 default `None` 으로 동작).

- [ ] **Step 6: 스테이지 + /local-commit**

```bash
git add src/yt_storyboarder/output.py tests/test_storyboarder/test_output_storyboard_suffix.py
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4): save_result 에 storyboard_filename_suffix 추가 (버전 누적용)`.

---

## Task 2: `build_prompt` 와 `generate_storyboard` 가 `instructions` 를 받는다

**Files:**
- Create: `tests/test_storyboarder/test_generate_instructions.py`
- Modify: `src/yt_storyboarder/generate.py`

- [ ] **Step 1: failing test 작성**

`tests/test_storyboarder/test_generate_instructions.py`:

```python
"""build_prompt 가 instructions block 을 prompt 끝에 주입하는지 검증."""

from __future__ import annotations

from yt_storyboarder.extract import ScriptDoc, SceneSpec
from yt_storyboarder.generate import build_prompt


def _stub_doc() -> ScriptDoc:
    return ScriptDoc(
        brief_id="fixture",
        target_length_s=60,
        target_type="long",
        style_tone="casual",
        title_line="# 테스트",
        scenes=[
            SceneSpec(
                scene_idx=1,
                label="Hook",
                duration_s=60,
                visual_hint_ko="신문 클로즈업",
                body="안녕하세요\n오늘은 ...",
            )
        ],
    )


def test_build_prompt_includes_instructions_block_when_provided():
    prompt = build_prompt(_stub_doc(), instructions="씬 3 을 더 어둡게")
    assert "## 사용자 추가 지시사항" in prompt
    assert "씬 3 을 더 어둡게" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    prompt = build_prompt(_stub_doc(), instructions=None)
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_default_call_has_no_instructions():
    prompt = build_prompt(_stub_doc())
    assert "## 사용자 추가 지시사항" not in prompt
```

- [ ] **Step 2: test 실패 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_generate_instructions.py -v`
Expected: 2 PASS (None/default), 1 FAIL — `build_prompt()` 가 `instructions` 인자를 모름.

- [ ] **Step 3: `generate.py` 의 `build_prompt` 시그니처 확장**

`src/yt_storyboarder/generate.py:46` 의 `build_prompt` 함수 전체를 다음으로 교체:

```python
def build_prompt(doc: ScriptDoc, *, instructions: str | None = None) -> str:
    """system + user 프롬프트 합본. Claude CLI 단일 prompt 인자로 넘긴다.

    instructions 가 주어지면 prompt 끝에 "## 사용자 추가 지시사항" 블록을
    append 한다 — LLM 은 이전 storyboard 를 참고하되 사용자 지시를 최우선
    반영한다. (Stage 2 yt-scriptwriter 와 동일 형식.)
    """
    system_md = _load_prompt(SYSTEM_PROMPT_FILE)
    user_tmpl = _load_prompt(USER_PROMPT_TEMPLATE_FILE)

    aspect = aspect_for(doc.target_type)
    scenes_block = "\n\n".join(
        (
            f"### Scene {s.scene_idx} — {s.label}\n"
            f"- duration_s: {s.duration_s}\n"
            f"- visual_hint_ko: {s.visual_hint_ko}\n"
            f"- body (Korean):\n{_indent(s.body)}"
        )
        for s in doc.scenes
    )
    user_msg = user_tmpl.format(
        brief_id=doc.brief_id,
        target_length_s=doc.target_length_s,
        target_type=doc.target_type,
        style_tone=doc.style_tone,
        aspect_ratio=aspect,
        title_line=doc.title_line,
        scene_count=len(doc.scenes),
        scenes_block=scenes_block,
    )

    parts = [system_md, "---", user_msg]
    if instructions:
        parts.append(
            "## 사용자 추가 지시사항\n\n"
            "이전 storyboard 를 참고하되, 사용자가 다음 변경을 명시했다. "
            "이 지시를 최우선으로 반영하라 "
            "(scene 순서 / image_prompt 영문 / no-on-image-text 규칙은 절대 유지):\n\n"
            f"{instructions}\n"
        )
    return "\n\n".join(parts)
```

- [ ] **Step 4: `generate_storyboard` 도 instructions 받게**

같은 파일의 `generate_storyboard` 함수 (line 88) 시그니처와 본문을 다음으로 교체. instructions 가 set 이면 cache 를 read·write 모두 skip (Stage 2 와 동일 정책):

```python
def generate_storyboard(
    doc: ScriptDoc,
    *,
    cache: Cache,
    skip_cache: bool = False,
    instructions: str | None = None,
    timeout_s: int = CLAUDE_TIMEOUT_S,
) -> tuple[dict, dict]:
    """ScriptDoc → (storyboard_dict, extras).

    extras keys: cache_hit (bool), retry_count (0 or 1).

    instructions 가 set 이면 자동으로 skip_cache 가 강제된다 — 사용자 지시는
    매번 다를 수 있으므로 cache hit 가 잘못된 결과를 돌려주는 것을 방지한다.
    """
    expected_idxs = [s.scene_idx for s in doc.scenes]
    expected_aspect = aspect_for(doc.target_type)

    effective_skip_cache = skip_cache or (instructions is not None)

    # 1) cache lookup — script_hash 단일 키
    raw_for_hash = _hashable_repr(doc)
    cache_key = sha256(raw_for_hash.encode("utf-8")).hexdigest()

    if not effective_skip_cache:
        cached = cache.get(CACHE_NAMESPACE, cache_key)
        if cached is not None:
            return cached["storyboard"], {"cache_hit": True, "retry_count": 0}

    # 2) Claude 호출 + 통합 retry 1회
    prompt = build_prompt(doc, instructions=instructions)
    last_err: Exception | None = None
    storyboard: dict | None = None
    retry_count = 0

    for attempt in range(CLAUDE_RETRIES + 1):
        try:
            response = call_claude(prompt, timeout_s=timeout_s)
            storyboard = _extract_output(response)
            validate_storyboard(
                storyboard,
                expected_scene_idxs=expected_idxs,
                expected_aspect_ratio=expected_aspect,
            )
            break
        except (OutputMarkerError, json.JSONDecodeError, StoryboardFormatError) as e:
            last_err = e
            if attempt < CLAUDE_RETRIES:
                retry_count += 1
                continue
            raise

    assert storyboard is not None  # for type checker

    # 3) cache write — instructions 가 있으면 안 씀
    if not effective_skip_cache:
        cache.set(
            CACHE_NAMESPACE,
            cache_key,
            {"storyboard": storyboard, "scene_count": len(storyboard["scenes"])},
            CACHE_TTL,
        )

    return storyboard, {"cache_hit": False, "retry_count": retry_count}
```

- [ ] **Step 5: instructions 단위 test PASS 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_generate_instructions.py -v`
Expected: 3 PASS.

- [ ] **Step 6: 기존 generate 테스트도 깨지지 않았는지 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_generate.py tests/test_storyboarder/test_e2e.py -v`
Expected: 모두 PASS.

- [ ] **Step 7: 스테이지 + /local-commit**

```bash
git add src/yt_storyboarder/generate.py tests/test_storyboarder/test_generate_instructions.py
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4): build_prompt/generate_storyboard 에 instructions 인자 (자연어 재생성)`.

---

## Task 3: CLI 가 `--regenerate-instructions` + `--storyboard-version-suffix` 를 받는다

**Files:**
- Create: `tests/test_storyboarder/test_cli_regenerate.py`
- Modify: `src/yt_storyboarder/cli.py`

- [ ] **Step 1: failing test 작성**

`tests/test_storyboarder/test_cli_regenerate.py`:

```python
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
    script_md = (
        "# 테스트\n"
        "<!-- target_length_s: 60, target_type: long -->\n"
        "<!-- brief_id: fixture -->\n"
        "<!-- style_tone: casual -->\n\n"
        "## Scene 1\n"
        "<!-- duration_s: 60, visual_hint: 신문 클로즈업 -->\n"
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
```

- [ ] **Step 2: test 실패 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_cli_regenerate.py -v`
Expected: 모두 FAIL — `parse_args` import 불가 + flag 미정의.

- [ ] **Step 3: `cli.py` 의 `_build_parser` 를 확장하고 `parse_args` 함수 추출**

`src/yt_storyboarder/cli.py` 파일에서:

1) 파일 상단 import 블록에 `re` 를 추가:

```python
import argparse
import datetime as dt
import json
import os
import re
import sys
```

2) `_build_parser()` 함수 (line 37) 의 마지막 `return p` 직전에 두 argument 를 추가:

```python
    p.add_argument(
        "--regenerate-instructions",
        type=str,
        default=None,
        help=(
            "자연어 재생성 지시 — prompt 끝에 '사용자 추가 지시사항' 블록으로 "
            "주입된다. set 되면 --no-cache 와 동일하게 cache 를 건너뛴다."
        ),
    )
    p.add_argument(
        "--storyboard-version-suffix",
        type=str,
        default=None,
        help=(
            "버전 누적용 파일명 suffix (예: 'v2' → storyboard_v2.json). "
            "영숫자/'_'/'-' 만 허용."
        ),
    )
    return p
```

3) `_build_parser` 바로 아래에 `parse_args` 함수를 신규 추가 (suffix 정규식 검증 포함). 기존 `main` 의 `_build_parser().parse_args(argv)` 호출은 `parse_args(argv)` 로 교체할 거임:

```python
def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.storyboard_version_suffix is not None:
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.storyboard_version_suffix):
            parser.error(
                "--storyboard-version-suffix 는 영숫자/'_'/'-' 만 허용"
            )
    return args
```

4) `main` 함수 (line 66) 안에서 `args = _build_parser().parse_args(argv)` 를 다음으로 교체:

```python
    args = parse_args(argv)
```

그리고 `main` 안의 `_build_parser().error(...)` 두 호출은 그대로 둬도 동작하지만, 일관성을 위해 다음으로 교체해도 됨 (선택):

```python
    if args.run_id is not None:
        parse_args(["--help"])  # 그대로 둬도 됨; 변경 불필요
```

→ **이 4) 의 후반 변경은 하지 말고 그대로 둠.** `_build_parser().error()` 호출은 기존 코드 그대로 유지.

- [ ] **Step 4: `_run_pipeline` 이 새 인자를 generate/save 에 wiring**

`src/yt_storyboarder/cli.py:130-136` 의 `generate_storyboard` 호출을 다음으로 교체:

```python
    try:
        storyboard, extras = generate_storyboard(
            doc,
            cache=cache,
            skip_cache=args.no_cache,
            instructions=args.regenerate_instructions,
        )
```

같은 파일 line 176-183 의 `save_result` 호출을 다음으로 교체:

```python
    try:
        out = save_result(
            output_dir=args.output_dir,
            brief_id=doc.brief_id,
            storyboard=storyboard,
            meta=meta,
            script_md_text=script_text,
            storyboard_filename_suffix=args.storyboard_version_suffix,
        )
```

같은 파일 line 187-191 의 `emit_output_saved` 호출에서 `file_path` 를 suffix 반영 경로로 교체:

```python
    storyboard_stem = (
        "storyboard"
        if not args.storyboard_version_suffix
        else f"storyboard_{args.storyboard_version_suffix}"
    )
    emit_output_saved(
        output_id=0,
        output_type="storyboard",
        file_path=str(out / f"{storyboard_stem}.json"),
    )
```

마지막 stderr 요약 (line 206) `"   ├── storyboard.json    ← 열어보고 OK 면 Stage 5 로"` 를 다음으로 교체:

```python
    print(f"   ├── {storyboard_stem}.json    ← 열어보고 OK 면 Stage 5 로", file=sys.stderr)
```

- [ ] **Step 5: test PASS 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/test_cli_regenerate.py -v`
Expected: 3 PASS.

- [ ] **Step 6: 기존 cli/e2e test 도 PASS 확인**

Run: `.venv/bin/pytest tests/test_storyboarder/ -v`
Expected: storyboarder 의 모든 test PASS.

- [ ] **Step 7: 스테이지 + /local-commit**

```bash
git add src/yt_storyboarder/cli.py tests/test_storyboarder/test_cli_regenerate.py
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4): cli 에 --regenerate-instructions / --storyboard-version-suffix 추가`.

---

## Task 4: Tauri allowlist 가 새 flag 두 개를 허용한다 + `next_storyboard_version_suffix` 추가

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: failing test 작성**

`src-tauri/src/commands.rs` 의 `mod tests` 블록 (line 2208 이후) 안에 다음 두 test 를 추가. 기존 `validate_storyboarder` 관련 test 가 있는 곳 근처에 둠 (없으면 파일 맨 아래 `}` 직전):

```rust
    #[test]
    fn validate_storyboarder_accepts_regenerate_instructions_and_suffix() {
        // script.md 를 output/stage2 에 fixture 로 만들고 path 만 통과시킨다.
        let dir = temp_test_dir("storyboarder_regen");
        let script = dir.join("output").join("stage2").join("fix").join("script.md");
        std::fs::create_dir_all(script.parent().unwrap()).unwrap();
        std::fs::write(&script, "# t\n").unwrap();
        let _g = TempCwd::set(&dir);

        let accepted = validate_storyboarder_args(&[
            script.to_string_lossy().to_string(),
            "--regenerate-instructions".into(),
            "씬 3 을 더 어둡게".into(),
            "--storyboard-version-suffix".into(),
            "v2".into(),
        ]).expect("two flags must be accepted");
        assert!(accepted.iter().any(|a| a == "--regenerate-instructions"));
        assert!(accepted.iter().any(|a| a == "--storyboard-version-suffix"));
        assert!(accepted.iter().any(|a| a == "v2"));

        // 빈 instructions 거부
        let err = validate_storyboarder_args(&[
            script.to_string_lossy().to_string(),
            "--regenerate-instructions".into(),
            "".into(),
        ]).unwrap_err();
        assert!(err.contains("non-empty"));

        // suffix 가 영숫자/_/- 외 문자면 거부
        let err = validate_storyboarder_args(&[
            script.to_string_lossy().to_string(),
            "--storyboard-version-suffix".into(),
            "../etc/passwd".into(),
        ]).unwrap_err();
        assert!(err.contains("영숫자"));
    }

    #[test]
    fn next_storyboard_version_suffix_walks_v_chain() {
        let db = temp_db();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at) \
                 VALUES (1, 'k', 'completed', 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs \
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents) \
                 VALUES (100, 1, 'storyboarder', 4, 'completed', 0, 1, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs \
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                 VALUES \
                    (1, 100, 'storyboard', '{}', 'output/stage4/fix/storyboard.json', 'inactive', 1),\
                    (2, 100, 'storyboard', '{}', 'output/stage4/fix/storyboard_v2.json', 'active', 2)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let suffix = super::next_storyboard_version_suffix(&db, 100).unwrap();
        assert_eq!(suffix, "v3");
    }
```

(만약 `TempCwd` 같은 헬퍼가 같은 module 에 없다면 `validate_storyboarder_accepts_*` test 는 `validate_output_file` 우회를 위해 다른 검증 test 의 패턴을 참고. — 기존 `recent_assets_are_filtered_by_project_id` test (line 2336+) 가 `temp_db()`, `temp_test_dir()`, `TempCwd::set` 패턴의 표본임.)

- [ ] **Step 2: test 실패 확인**

Run: `cd src-tauri && cargo test --lib validate_storyboarder_accepts_regenerate_instructions_and_suffix next_storyboard_version_suffix_walks_v_chain`
Expected: 컴파일 에러 또는 FAIL — `next_storyboard_version_suffix` 미정의, `--regenerate-instructions`/`--storyboard-version-suffix` allowlist 누락.

- [ ] **Step 3: `validate_storyboarder_args` 확장**

`src-tauri/src/commands.rs:1563-1584` 의 `validate_storyboarder_args` 함수를 다음으로 교체:

```rust
fn validate_storyboarder_args(args: &[String]) -> Result<Vec<String>, String> {
    let script = validate_output_file(
        required_positional(args, 0, "script_path")?,
        "stage2",
        "script.md",
    )?;
    let mut out = vec![script];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            "--regenerate-instructions" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty() {
                    return Err(format!("{flag} requires non-empty text"));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--storyboard-version-suffix" => {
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
            _ => return Err(format!("flag not allowed for storyboarder: {flag}")),
        }
    }
    Ok(out)
}
```

- [ ] **Step 4: `next_storyboard_version_suffix` 헬퍼 추가**

`src-tauri/src/commands.rs:1921` (기존 `next_script_version_suffix` 함수 끝, `}` 다음 줄) 바로 아래에 추가:

```rust
/// 같은 stage_run_id 의 storyboard output 중 file_path 의 _v{N} suffix
/// 최댓값 + 1 을 "v{N+1}" 로 반환. brief/script 와 동일 로직, output_type 만 다름.
pub(crate) fn next_storyboard_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='storyboard'
                AND file_path IS NOT NULL"
        )?;
        let rows: Vec<String> = stmt
            .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }).map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"storyboard(?:_v(\d+))?\.json$").unwrap();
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

- [ ] **Step 5: test PASS 확인**

Run: `cd src-tauri && cargo test --lib validate_storyboarder_accepts_regenerate_instructions_and_suffix next_storyboard_version_suffix_walks_v_chain`
Expected: 2 PASS.

- [ ] **Step 6: 전체 Rust unit test 가 깨지지 않았는지 확인**

Run: `cd src-tauri && cargo test --lib`
Expected: 모든 test PASS.

- [ ] **Step 7: 스테이지 + /local-commit**

```bash
git add src-tauri/src/commands.rs
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-tauri): storyboarder allowlist + next_storyboard_version_suffix`.

---

## Task 5: `stdout_reader` 의 `VERSIONED_OUTPUT_TYPES` 에 `"storyboard"` 추가

**Files:**
- Modify: `src-tauri/src/stdout_reader.rs`

- [ ] **Step 1: failing test 작성**

`src-tauri/src/stdout_reader.rs` 의 기존 test 모듈 (line 641 부근의 `output_saved_brief_inserts_active_and_demotes_previous` 와 동일 패턴) 안에 storyboard 버전 토글 검증 test 를 추가. 기존 brief/script test 를 그대로 복제하되 output_type 만 `"storyboard"` 로 교체:

```rust
    #[test]
    fn output_saved_storyboard_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_storyboard");
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at) \
                 VALUES (1, 'k', 'completed', 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs \
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents) \
                 VALUES (1, 1, 'storyboarder', 4, 'running', 0, 1, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                 VALUES (1, 'storyboard', '{}', '/x/storyboard.json', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let event = serde_json::json!({
            "event": "output_saved",
            "output_type": "storyboard",
            "output_id": 0,
            "file_path": "/x/storyboard_v2.json",
        });
        super::handle_output_saved(&db, 1, &event);

        let rows: Vec<(String, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path, status FROM stage_outputs \
                  WHERE stage_run_id=1 AND output_type='storyboard' ORDER BY id"
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();

        assert_eq!(rows, vec![
            ("/x/storyboard.json".into(), "inactive".into()),
            ("/x/storyboard_v2.json".into(), "active".into()),
        ]);
    }
```

`temp_db` / `handle_output_saved` 의 정확한 시그니처는 같은 파일 line 641-684 의 brief test 시그니처를 그대로 따라간다. 만약 함수 이름이 `handle_output_saved` 가 아니라면 그 test 가 부르는 동일 함수 이름으로 교체.

- [ ] **Step 2: test 실패 확인**

Run: `cd src-tauri && cargo test --lib output_saved_storyboard_inserts_active_and_demotes_previous`
Expected: 실패. 새 row 가 `status='ready'` 로 들어가고 기존 `/x/storyboard.json` 이 여전히 `active` (toggle 안 됨).

- [ ] **Step 3: `VERSIONED_OUTPUT_TYPES` set 에 `"storyboard"` 추가**

`src-tauri/src/stdout_reader.rs:167` 의 한 줄을 교체:

기존:

```rust
    const VERSIONED_OUTPUT_TYPES: &[&str] = &["brief", "scriptwriter_script"];
```

신규:

```rust
    const VERSIONED_OUTPUT_TYPES: &[&str] = &["brief", "scriptwriter_script", "storyboard"];
```

위 함수의 주석 (line 164-166) 도 같이 갱신해서 변경 기록을 남긴다. 기존:

```rust
    // 같은 stage_run 안에 정확히 1개만 active 가 되어야 하는 output_type 집합.
    // Stage 1 (brief) + Stage 2 (scriptwriter_script). 후속 stage 가 같은 정책을
    // ...
```

신규:

```rust
    // 같은 stage_run 안에 정확히 1개만 active 가 되어야 하는 output_type 집합.
    // Stage 1 (brief) + Stage 2 (scriptwriter_script) + Stage 4 (storyboard).
    // 후속 stage 가 같은 정책을 따르려면 이 array 에 output_type 한 줄만 추가.
```

- [ ] **Step 4: test PASS 확인**

Run: `cd src-tauri && cargo test --lib output_saved_storyboard_inserts_active_and_demotes_previous`
Expected: PASS. 기존 brief/script test 도 깨지지 않음.

Run: `cd src-tauri && cargo test --lib`
Expected: 모두 PASS.

- [ ] **Step 5: 스테이지 + /local-commit**

```bash
git add src-tauri/src/stdout_reader.rs
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-tauri): VERSIONED_OUTPUT_TYPES 에 storyboard 추가 (active/inactive 자동 토글)`.

---

## Task 6: `set_active_storyboard` Tauri command 추가 + lib.rs 등록

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: failing test 작성**

`src-tauri/src/commands.rs` 의 tests 모듈 안에 (기존 `set_active_brief_single_active_invariant` 와 `set_active_script_single_active_invariant` 패턴 그대로 복제). 두 test 의 row 를 보고 그대로 storyboard 로 교체한 버전:

```rust
    #[test]
    fn set_active_storyboard_single_active_invariant() {
        let dir = temp_test_dir("set_active_storyboard");
        let db = make_db(&dir);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at) VALUES (1, 'k', 'completed', 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs \
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents) \
                 VALUES (10, 1, 'storyboarder', 4, 'completed', 0, 1, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs \
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                 VALUES \
                    (100, 10, 'storyboard', '{}', '/x/storyboard.json', 'active', 1), \
                    (101, 10, 'storyboard', '{}', '/x/storyboard_v2.json', 'inactive', 2), \
                    (102, 10, 'storyboard', '{}', '/x/storyboard_v3.json', 'inactive', 3)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        let ids = vec![100, 101, 102];
        rt.block_on(super::set_active_storyboard_inner(&db, 10, ids[1])).unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs \
                  WHERE stage_run_id=10 AND output_type='storyboard' ORDER BY id"
            )?;
            Ok(stmt.query_map([], |r| Ok((r.get::<_,i64>(0)?, r.get::<_,String>(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?)
        }).unwrap();
        assert_eq!(statuses, vec![
            (100, "inactive".into()),
            (101, "active".into()),
            (102, "inactive".into()),
        ]);
    }

    #[test]
    fn set_active_storyboard_unknown_id_errors() {
        let dir = temp_test_dir("set_active_storyboard_unknown");
        let db = make_db(&dir);
        let rt = tokio::runtime::Runtime::new().unwrap();
        let res = rt.block_on(super::set_active_storyboard_inner(&db, 999, 999));
        assert!(res.is_err());
    }
```

(`temp_test_dir`, `make_db` 헬퍼는 기존 set_active_brief test 가 쓰는 헬퍼와 동일.)

- [ ] **Step 2: test 실패 확인**

Run: `cd src-tauri && cargo test --lib set_active_storyboard_single_active_invariant set_active_storyboard_unknown_id_errors`
Expected: 컴파일 에러 — `set_active_storyboard_inner` 미정의.

- [ ] **Step 3: `set_active_storyboard_inner` + command 추가**

`src-tauri/src/commands.rs:2098` (기존 `set_active_script` command 끝) 바로 아래에 다음 블록 추가:

```rust
pub(crate) async fn set_active_storyboard_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        let belongs: i64 = tx.query_row(
            "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='storyboard'",
            rusqlite::params![output_id, stage_run_id],
            |r| r.get(0),
        ).map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!("storyboard output {} not found in stage_run {}", output_id, stage_run_id);
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='storyboard'",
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
pub async fn set_active_storyboard(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_storyboard_inner(db.inner(), stage_run_id, output_id).await
}
```

- [ ] **Step 4: `lib.rs` 의 invoke_handler 에 등록**

`src-tauri/src/lib.rs:53` 의 `commands::set_active_script,` 다음 줄에 한 줄을 추가:

```rust
            commands::set_active_brief,
            commands::set_active_script,
            commands::set_active_storyboard,
```

- [ ] **Step 5: test PASS 확인**

Run: `cd src-tauri && cargo test --lib set_active_storyboard_single_active_invariant set_active_storyboard_unknown_id_errors`
Expected: 2 PASS.

Run: `cd src-tauri && cargo test --lib`
Expected: 모든 test PASS.

- [ ] **Step 6: 스테이지 + /local-commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-tauri): set_active_storyboard command 추가`.

---

## Task 7: 프론트엔드 API `setActiveStoryboard` 추가

**Files:**
- Modify: `frontend/src/api/commands.ts`

- [ ] **Step 1: API 메서드 추가**

`frontend/src/api/commands.ts:125-126` 의 `setActiveScript` 아래에 한 메서드를 추가:

```typescript
  setActiveScript: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_script", args),

  setActiveStoryboard: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_storyboard", args),
```

- [ ] **Step 2: vitest 가 깨지지 않았는지 확인**

Run: `pnpm --dir frontend run test`
Expected: 모든 frontend test PASS.

- [ ] **Step 3: 스테이지 + /local-commit**

```bash
git add frontend/src/api/commands.ts
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-ui): setActiveStoryboard api 추가`.

---

## Task 8: Stage 4 store 에 `versions` + `loadByOutputId` 추가

**Files:**
- Modify: `frontend/src/views/stage4/store/storyboard.ts`

- [ ] **Step 1: store 확장**

`frontend/src/views/stage4/store/storyboard.ts` 의 전체 내용을 다음으로 교체. `createMemo` import 와 `VersionEntry` import 추가, `stageOutputs`/`activeOutputId`/`versions`/`activeStoryboardOut`/`loadByOutputId` 추가:

```typescript
import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import type { VersionEntry } from "@/views/common/VersionRail";
import { parseStoryboard, type StoryboardDoc } from "../lib/parseStoryboard";

export function createStoryboardStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [storyboards, setStoryboards] = createSignal<RecentStageAsset[]>([]);
  const [stageOutputs, setStageOutputs] = createSignal<
    Array<{
      id: number;
      stage_run_id: number;
      status: string;
      file_path: string | null;
      created_at: number;
    }>
  >([]);
  const [doc, setDoc] = createSignal<StoryboardDoc | null>(null);
  const [content, setContent] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [activeOutputId, setActiveOutputId] = createSignal<number | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextScripts, nextStoryboards] = await Promise.all([
      api.listRecentScripts(5, currentProjectId),
      api.listRecentStoryboards(5, currentProjectId),
    ]);
    setScripts(nextScripts);
    setStoryboards(nextStoryboards);

    const latest = nextStoryboards[0];
    if (latest) {
      const outs = await api.listStageOutputs(latest.stage_run_id);
      const storyboardOuts = outs
        .filter((o) => o.output_type === "storyboard")
        .sort((a, b) => a.created_at - b.created_at);
      setStageOutputs(
        storyboardOuts.map((o) => ({
          id: o.id,
          stage_run_id: o.stage_run_id,
          status: o.status,
          file_path: o.file_path,
          created_at: o.created_at,
        })),
      );
    } else {
      setStageOutputs([]);
    }
  }

  const versions = createMemo<VersionEntry[]>(() =>
    stageOutputs().map((o, idx) => ({
      id: o.id,
      label: `V${idx + 1}`,
      createdAt: o.created_at,
      isActive:
        o.status === "active" ||
        (activeOutputId() != null && o.id === activeOutputId()),
    })),
  );

  const activeStoryboardOut = createMemo(() => {
    const outs = stageOutputs();
    if (outs.length === 0) return null;
    const explicit = outs.find((o) => o.status === "active");
    if (explicit) return explicit;
    return outs[outs.length - 1];
  });

  async function load(asset: RecentStageAsset) {
    let raw: string;
    try {
      raw = await api.readStoryboardFile(asset.file_path);
    } catch {
      raw = asset.meta_json;
    }
    let nextDoc = parseStoryboard(raw);
    if (
      nextDoc.scenes.length === 0 &&
      asset.meta_json &&
      asset.meta_json !== raw
    ) {
      const snapshot = parseStoryboard(asset.meta_json);
      if (snapshot.scenes.length > 0) {
        raw = asset.meta_json;
        nextDoc = snapshot;
      }
    }
    setContent(raw);
    setDoc(nextDoc);
  }

  async function loadByOutputId(outputId: number) {
    const out = stageOutputs().find((o) => o.id === outputId);
    if (!out?.file_path) return;
    const raw = await api.readStoryboardFile(out.file_path);
    setContent(raw);
    setDoc(parseStoryboard(raw));
    setActiveOutputId(outputId);
  }

  function updateContent(next: string) {
    setContent(next);
    try {
      setDoc(parseStoryboard(next));
    } catch {
      // 사용자가 편집 중이면 마지막으로 유효한 preview 유지.
    }
  }

  async function save(path: string) {
    setSaving(true);
    try {
      await api.writeStoryboardFile(path, content());
    } finally {
      setSaving(false);
    }
  }

  function clear() {
    setContent("");
    setDoc(null);
    setActiveOutputId(null);
  }

  return {
    scripts,
    storyboards,
    stageOutputs,
    versions,
    activeStoryboardOut,
    doc,
    content,
    saving,
    updateContent,
    refresh,
    load,
    loadByOutputId,
    save,
    clear,
  };
}

export type StoryboardStore = ReturnType<typeof createStoryboardStore>;
```

- [ ] **Step 2: 타입 컴파일 확인**

Run: `pnpm --dir frontend run test`
Expected: 모든 test PASS. (만약 store 를 import 한 기존 test 가 있다면 통과해야 함.)

만약 추가로 typecheck 만 돌리려면: `pnpm --dir frontend exec tsc --noEmit`

- [ ] **Step 3: 스테이지 + /local-commit**

```bash
git add frontend/src/views/stage4/store/storyboard.ts
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-ui): storyboard store 에 versions / loadByOutputId 추가`.

---

## Task 9: `Stage4Canvas` 에 `nextSuffix` 계산 + `selectVersion` 콜백

**Files:**
- Modify: `frontend/src/views/stage4/Stage4Canvas.tsx`

- [ ] **Step 1: 컴포넌트 확장**

`frontend/src/views/stage4/Stage4Canvas.tsx` 의 다음 위치를 수정:

A) `onMount` 위, `run` createMemo 다음 (line 34 부근) 에 두 헬퍼를 추가:

```typescript
  const nextSuffix = () => {
    const n = store.versions().length;
    return n === 0 ? undefined : `v${n + 1}`;
  };

  async function selectVersion(outputId: number) {
    const out = store.stageOutputs().find((o) => o.id === outputId);
    if (!out) return;
    await api.setActiveStoryboard({
      stageRunId: out.stage_run_id,
      outputId,
    });
    await store.refresh();
    await store.loadByOutputId(outputId);
  }
```

B) JSX 의 `<StoryboardReview ... />` 호출 (line 175-183) 를 다음으로 교체 (versions/onSelectVersion 추가):

```tsx
        <StoryboardReview
          doc={store.doc()}
          content={store.content()}
          saving={store.saving()}
          onContentChange={store.updateContent}
          onSave={() => selected() && store.save(selected()!.file_path)}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage5={sendToStage5}
          versions={store.versions()}
          onSelectVersion={selectVersion}
        />
```

C) JSX 의 `<NewRunSheet ... />` 호출 (line 185-192) 마지막에 한 prop 추가:

```tsx
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        scripts={store.scripts()}
        initialScript={initial?.script}
        disabled={!run()}
        onRun={spawn}
        nextVersionSuffix={nextSuffix()}
      />
```

- [ ] **Step 2: 타입/test 확인**

Run: `pnpm --dir frontend run test`
Expected: PASS (`StoryboardReview` props 와 `NewRunSheet` props 가 다음 task 에서 추가되므로, 이 시점에선 typecheck 가 실패할 수 있음 — 그건 다음 task 끝에서 다 같이 통과시킨다).

→ 만약 이 시점에 타입 에러로 진행이 막히면 그 에러를 캡처하고 **Task 10, 11 까지 묶어서 한 번에 commit**. 하지만 가능하면 Task 별 commit 유지를 위해 다음 두 task 도 함께 작업한 뒤 한 번에 typecheck. (Subagent-driven 모드면 두 task 를 한 subagent 에게 묶어줘도 됨.)

- [ ] **Step 3: 스테이지 + /local-commit**

```bash
git add frontend/src/views/stage4/Stage4Canvas.tsx
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-ui): Stage4Canvas 에 nextSuffix / selectVersion wiring`.

(주의: 이 commit 시점에 frontend 단독으로 typecheck 가 깨질 수 있음. Task 10/11 commit 후 frontend 전체 test 가 PASS 하면 됨. 한 task 단위로 자체 완결을 원한다면 Task 9/10/11 을 한 commit 으로 묶어도 됨.)

---

## Task 10: `NewRunSheet` 에 instructions textarea + `nextVersionSuffix` prop

**Files:**
- Modify: `frontend/src/views/stage4/NewRunSheet.tsx`

- [ ] **Step 1: 컴포넌트 확장**

`frontend/src/views/stage4/NewRunSheet.tsx` 전체를 다음으로 교체:

```typescript
import { createEffect, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { TimeEstimateChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  scripts: RecentStageAsset[];
  initialScript?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (script: RecentStageAsset, args: string[]) => void;
  /** 재실행 시 새 storyboard 파일명 suffix (예: "v2"). undefined 이면 storyboard.json. */
  nextVersionSuffix?: string;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialScript ?? null,
  );
  const [skipCache, setSkipCache] = createSignal(false);
  const [instructions, setInstructions] = createSignal("");

  createEffect(() => {
    if (!selected() && props.scripts.length > 0)
      setSelected(props.initialScript ?? props.scripts[0]);
  });

  function run() {
    const script = selected();
    if (!script) return;
    const args = [script.file_path];
    if (skipCache()) args.push("--no-cache");
    const instr = instructions().trim();
    if (instr) {
      args.push("--regenerate-instructions", instr);
    }
    if (props.nextVersionSuffix) {
      args.push("--storyboard-version-suffix", props.nextVersionSuffix);
    }
    props.onRun(script, args);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 스토리보드 생성"
      crumb="Stage 4 · 이미지 프롬프트"
      primaryLabel="실행"
      primaryDisabled={!selected() || props.disabled}
      onPrimary={run}
      footer={<TimeEstimateChip seconds={30} label="1 Claude call" />}
    >
      <SourcePicker
        label="Script"
        stageType="script"
        sources={props.scripts}
        selectedId={selected()?.id ?? null}
        onSelect={setSelected}
      />
      <div class="stage-option-note">
        <div class="display">스토리보드 생성</div>
        <div class="secondary">
          대본의 씬 구조를 유지하면서 각 장면의 한국어 시각 힌트와 영어 이미지
          프롬프트를 생성합니다.
        </div>
      </div>
      <label
        class={`checkbox ${skipCache() ? "on" : ""}`}
        onClick={() => setSkipCache((v) => !v)}
      >
        <span class="box" /> 캐시 무시{" "}
        <span class="muted">프롬프트를 새로 생성</span>
      </label>
      <div>
        <label class="field-label">
          Custom instructions <span class="hint">자연어로 방향 지시 (선택)</span>
        </label>
        <textarea
          value={instructions()}
          onInput={(e) => setInstructions(e.currentTarget.value)}
          rows={4}
          placeholder="예: scene 3 을 더 어둡게 / palette 를 따뜻한 톤으로 / global_style 에 'film grain' 추가"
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
          비우면 현재 옵션만으로 새 storyboard 생성. 적으면 prompt 끝에 우선
          지시로 주입되어 Claude 가 그 방향으로 다시 만든다. instructions 가
          있으면 캐시는 자동으로 무시된다.
        </div>
      </div>
      <Button
        variant="ghost"
        disabled={!selected() || props.disabled}
        onClick={run}
      >
        스토리보드 생성
      </Button>
    </Sheet>
  );
}
```

- [ ] **Step 2: 스테이지 (typecheck 는 Task 11 후 한 번에)**

```bash
git add frontend/src/views/stage4/NewRunSheet.tsx
```

(commit 은 Task 11 와 묶어도 되고, 단독으로 해도 됨. 단독으로 할 거면 `/local-commit` hint: `feat(stage4-ui): NewRunSheet 에 instructions textarea + nextVersionSuffix`.)

---

## Task 11: `StoryboardReview` 에 `VersionRail` 좌측 배치

**Files:**
- Modify: `frontend/src/views/stage4/StoryboardReview.tsx`

- [ ] **Step 1: 컴포넌트 확장 — props 와 grid 레이아웃**

`frontend/src/views/stage4/StoryboardReview.tsx` 의 전체 내용을 다음으로 교체:

```typescript
import { For, Show, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { StageHeader } from "@/views/common/StageHeader";
import { CacheBadge } from "@/views/common/StagePrimitives";
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
import type { StoryboardDoc } from "./lib/parseStoryboard";
import { GlobalStyleBanner } from "./components/GlobalStyleBanner";
import { SceneCard } from "./components/SceneCard";

interface Props {
  doc: StoryboardDoc | null;
  content: string;
  saving: boolean;
  onContentChange: (next: string) => void;
  onSave: () => void;
  onRegenerate: () => void;
  onSendToStage5: () => void;
  versions: VersionEntry[];
  onSelectVersion: (outputId: number) => void;
}

export function StoryboardReview(props: Props) {
  const [editing, setEditing] = createSignal(false);
  const scenes = () => props.doc?.scenes ?? [];
  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 4 · Storyboarder"
        title="Storyboard Review"
        meta={
          <span>
            {scenes().length} scenes · {props.doc?.aspect_ratio ?? "9:16"}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Regenerate
            </Button>
            <Button variant="ghost" onClick={() => setEditing((v) => !v)}>
              {editing() ? "Preview" : "Edit JSON"}
            </Button>
            <Show when={editing()}>
              <Button
                variant="ghost"
                disabled={props.saving}
                onClick={props.onSave}
              >
                {props.saving ? "저장 중" : "JSON 저장"}
              </Button>
            </Show>
            <Button variant="primary" onClick={props.onSendToStage5}>
              Send to Stage 5
            </Button>
          </>
        }
      />
      <div class="stage-status-row">
        <CacheBadge
          label={props.saving ? "saving storyboard" : "storyboard ready"}
        />
      </div>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "70px minmax(360px, 1fr)",
          gap: "12px",
          flex: 1,
          "min-height": 0,
        }}
      >
        <VersionRail
          versions={props.versions}
          onSelect={props.onSelectVersion}
        />
        <Show
          when={editing()}
          fallback={
            <div>
              <GlobalStyleBanner text={props.doc?.global_style ?? ""} />
              <div class="storyboard-grid">
                <For each={scenes()}>
                  {(scene) => <SceneCard scene={scene} />}
                </For>
              </div>
            </div>
          }
        >
          <textarea
            class="script-editor storyboard-json-editor"
            value={props.content}
            onInput={(e) => props.onContentChange(e.currentTarget.value)}
            onBlur={props.onSave}
          />
        </Show>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 프론트엔드 전체 typecheck + vitest**

Run: `pnpm --dir frontend exec tsc --noEmit`
Expected: 에러 없음.

Run: `pnpm --dir frontend run test`
Expected: 모든 test PASS.

- [ ] **Step 3: 데스크톱 앱 실행 후 수동 검증**

Run (백그라운드): `pnpm --dir frontend run tauri:dev`

Expected:
1. 앱이 뜨고 Stage 4 패널이 열린다.
2. Stage 2 에서 생성된 script 가 있으면 자동 로드, 없으면 NewRunSheet 가 뜬다.
3. NewRunSheet 에 새로 "Custom instructions" textarea 가 보이고, 비우고 실행하면 `storyboard.json` (V1) 이 생성된다.
4. ⟲ Regenerate 를 누르고 instructions 에 "scene 1 을 더 어둡게" 같은 한 줄을 적은 뒤 실행 → `storyboard_v2.json` 이 V1 옆에 생기고, 좌측 VersionRail 에 V1 / V2 두 칸이 보이며 V2 가 active 표시.
5. V1 클릭 → 우측 grid 가 V1 의 storyboard 로 전환되고, `setActiveStoryboard` 호출로 DB 의 active 가 V1 으로 바뀌어야 한다 (앱 재시작 후 V1 으로 다시 뜨면 OK).
6. 동일 stage_run 안에서 한 번에 정확히 1개만 active 인지 — SQL 로 확인하려면:
   ```bash
   sqlite3 "$HOME/Library/Application Support/youtube-automation/db/app.db" \
     "SELECT id, status, file_path FROM stage_outputs WHERE output_type='storyboard' ORDER BY id"
   ```

- [ ] **Step 4: 스테이지 + /local-commit (Task 10 묶음)**

```bash
git add frontend/src/views/stage4/NewRunSheet.tsx frontend/src/views/stage4/StoryboardReview.tsx
```

Then invoke `/local-commit`. Suggested message hint: `feat(stage4-ui): VersionRail + instructions textarea (UI 완성)`.

---

## Task 12: Stage 4 README 갱신 (CLAUDE.md 규칙 2)

**Files:**
- Modify: `src/yt_storyboarder/README.md`

- [ ] **Step 1: README 의 "실행 방법" 섹션에 두 flag 추가**

`src/yt_storyboarder/README.md` 의 "실행 방법" 코드 블록 아래에 다음 두 예시를 추가:

```bash
# 자연어 지시로 재생성 — storyboard_v2.json 으로 저장
yt-storyboarder output/stage2/<run>/script.md \
  --regenerate-instructions "scene 3 을 더 어둡게, global_style 에 film grain 추가" \
  --storyboard-version-suffix v2

# instructions 가 있으면 캐시는 자동으로 무시됨 — --no-cache 별도 지정 불필요.
```

그 아래 CLI 주요 옵션 bullet 목록에 두 줄 추가 (`--cache-db` 위에):

```markdown
- `--regenerate-instructions TEXT` — 자연어 재생성 지시. prompt 끝에 "사용자 추가 지시사항" 블록으로 주입. set 되면 cache read/write 모두 skip.
- `--storyboard-version-suffix SUFFIX` — 버전 누적용 파일명 suffix (예: `v2` → `storyboard_v2.json`). 영숫자/'_'/'-' 만 허용. 기존 V1 파일 보존.
```

- [ ] **Step 2: "현재 상태 / 제약" 섹션에 버전 누적 한 줄 추가**

같은 README 의 "현재 상태 / 제약" 목록 끝에 한 줄 추가:

```markdown
- **버전 누적** — `--regenerate-instructions` + `--storyboard-version-suffix vN` 으로 자연어 재생성 시 `storyboard_v2.json`, `storyboard_v3.json` 누적. `stage_outputs.status` 가 `active`/`inactive` 로 토글되며 (stdout_reader `VERSIONED_OUTPUT_TYPES` 자동 처리), UI 좌측 VersionRail 에서 활성 버전 전환. Tauri command `set_active_storyboard`. Stage 1/2 (brief, scriptwriter_script) 와 동일 패턴.
```

- [ ] **Step 3: 스테이지 + /local-commit**

```bash
git add src/yt_storyboarder/README.md
```

Then invoke `/local-commit`. Suggested message hint: `docs(stage4): README 에 --regenerate-instructions / 버전 누적 동작 문서화`.

---

## 마무리 — 통합 검증

- [ ] **Step 1: 전체 Python test**

Run: `.venv/bin/pytest tests/test_storyboarder/ -v`
Expected: 모든 test PASS.

- [ ] **Step 2: 전체 Rust test**

Run: `cd src-tauri && cargo test --lib`
Expected: 모든 test PASS.

- [ ] **Step 3: 전체 frontend test + typecheck**

Run: `pnpm --dir frontend run test`
Run: `pnpm --dir frontend exec tsc --noEmit`
Expected: 둘 다 에러 없음.

- [ ] **Step 4: ruff / lint**

Run: `.venv/bin/ruff check src/yt_storyboarder tests/test_storyboarder`
Expected: 에러 없음.

- [ ] **Step 5: 수동 e2e (이미 Task 11 에서 했다면 skip 가능)**

`pnpm --dir frontend run tauri:dev` 띄우고:
1. Stage 4 → 기존 storyboard 자동 로드
2. ⟲ Regenerate → instructions 비우고 실행 → V1 갱신 (storyboard.json overwrite 가 아니라 cache hit 면 그대로, miss 면 새로 작성)
3. ⟲ Regenerate → instructions 채우고 실행 → V2 생성, VersionRail 에 V1/V2 표시, V2 active
4. V1 클릭 → grid 전환 + DB 의 active 가 V1 로 옮겨감
5. Stage 5 로 Send → 활성 storyboard (V1 또는 V2) 가 Stage 5 의 입력으로 사용되는지 확인 (현재 active 로 가는 path 가 file_path 기반이라면 그대로 동작; 만약 latest_v 가 가는 거라면 별도 확인)

- [ ] **Step 6 (선택): branch push + PR**

이건 plan 범위 밖. 사용자가 별도로 ship/PR 트리거.

---

## Self-Review 메모

- **Spec coverage**: 사용자가 관찰한 빈 자리 — "스토리보드 생성할 때는 추가적인 프럼프트를 넣을 수가 없고 regenerate 때도 마찬가지" — 는 Task 1~3 (Python instructions 주입) + Task 10/11 (UI textarea + VersionRail) 로 모두 메워진다. 버전 누적은 Stage 1/2 와 동일 패턴이라 추가 학습 곡선 없음.
- **No placeholders**: 모든 단계에 실제 코드 블록을 박았다. test 코드, validator regex, 헬퍼 함수 시그니처 모두 명시.
- **Type consistency**: `storyboard_filename_suffix` (Python kwarg), `--storyboard-version-suffix` (CLI flag), `storyboardVersionSuffix` (TS 안 씀, 대신 `nextVersionSuffix` prop), `set_active_storyboard` (Rust/TS command), `setActiveStoryboard` (TS api method) — 명명 일관 확인 완료. `versions` / `onSelectVersion` props 는 Stage 2 ScriptReview 와 정확히 동일.
- **Open question (plan 외)**: Stage 4 의 active storyboard 가 Stage 5 (yt-imager) 의 입력으로 자동으로 흘러가는지는 별도 확인 필요. 현재 plan 은 Stage 4 안에서의 버전 관리만 다룬다. Stage 5 가 `query_recent_assets("storyboarder", &["storyboard"], ...)` 로 file_path 기반 latest 를 쓰는데, active 가 V2 면 file_path 는 `storyboard_v2.json` 이라 자연스럽게 따라간다 — 검증은 Task 11 Step 3 의 항목 5 에서 수동으로 한다.
