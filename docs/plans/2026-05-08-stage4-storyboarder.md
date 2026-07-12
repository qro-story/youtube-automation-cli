# Stage 4: 스토리보드 (`yt-storyboarder`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 2 가 생성한 `script.md` 를 입력으로 받아 Claude CLI 한 번 호출로 씬별 영어 이미지 프롬프트가 담긴 `storyboard.json` 을 만드는 Python CLI 도구를 만든다. 마커 추출 + JSON 파싱 + 형식 검증을 통합 retry 1회 로 처리하며, `script_hash` 단일 키 SQLite 캐시로 같은 입력에 대한 재호출을 막는다.

**Architecture:** 단방향 파이프라인 — `script.md 로드 → ScriptDoc 파싱 → 캐시 확인 → Claude CLI(prompt = system.md + user.md.tmpl 채워 넣기) → <output> 마커 안 JSON 추출 → 형식 검증 (씬 1:1 일치, image_prompt 비어있지 않음) → 결과 저장`. `yt_benchmarker.claude_runner.call_claude` 를 wrapper 로 재사용, 마커 추출·검증·retry 는 storyboarder 자체 로직.

**Tech Stack:** Python 3.10+, Claude CLI (subscription), pytest, SQLite (Stage 0 `Cache` 재사용).

**Spec:** [docs/specs/2026-05-08-stage4-storyboarder-design.md](../specs/2026-05-08-stage4-storyboarder-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | `yt-storyboarder` entry point 추가 (수정) | +1 |
| `src/yt_storyboarder/__init__.py` | 버전 export | ~3 |
| `src/yt_storyboarder/config.py` | VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 정규식, aspect 매핑, prompts 경로 | ~70 |
| `src/yt_storyboarder/extract.py` | `ScriptDoc`/`SceneEntry` dataclass + `parse_script` (`ScriptParseError`) | ~140 |
| `src/yt_storyboarder/validate.py` | `StoryboardFormatError` + `validate_storyboard` (필수 키, scene_idx 1:1, 빈 prompt 금지) | ~90 |
| `src/yt_storyboarder/generate.py` | prompt 빌드 + Claude CLI 호출 + 마커 추출 + 캐시 + retry | ~180 |
| `src/yt_storyboarder/output.py` | `save_result` (디렉토리 + storyboard.json + meta.json + inputs/snapshot) | ~60 |
| `src/yt_storyboarder/cli.py` | argparse + 오케스트레이션 + exit code 분기 | ~180 |
| `src/yt_storyboarder/prompts/system.md` | Claude system prompt (한 → 영 production prompt 변환 규약) | ~60 |
| `src/yt_storyboarder/prompts/user.md.tmpl` | ScriptDoc 정보 + 씬 리스트를 채우는 템플릿 | ~40 |
| `src/yt_storyboarder/README.md` | Stage 4 사용 설명서 (CLAUDE.md 룰) | ~80 |
| `tests/test_storyboarder/__init__.py` | 빈 파일 | 0 |
| `tests/test_storyboarder/test_config.py` | 상수 sanity (정규식 컴파일 등) | ~40 |
| `tests/test_storyboarder/test_extract.py` | parse_script 단위 (8 tests) | ~250 |
| `tests/test_storyboarder/test_validate.py` | validate_storyboard 단위 (10 tests) | ~220 |
| `tests/test_storyboarder/test_generate.py` | generate_storyboard 단위 (8 tests, subprocess mock) | ~280 |
| `tests/test_storyboarder/test_output.py` | save_result 단위 (5 tests, tmp_path) | ~110 |
| `tests/test_storyboarder/test_cli.py` | argparse + main exit code (8 tests) | ~180 |
| `tests/test_storyboarder/test_e2e.py` | 전체 파이프라인 (Claude CLI subprocess 만 mock) (6 tests) | ~220 |
| `tests/test_storyboarder/fixtures/__init__.py` | 빈 파일 | 0 |
| `tests/test_storyboarder/fixtures/script_sample.md` | Stage 2 형식의 mini script.md (3씬) | ~25 |
| `tests/test_storyboarder/fixtures/claude_response_ok.txt` | 정상 `<output>{...}</output>` 응답 | ~25 |
| `tests/test_storyboarder/fixtures/claude_response_no_marker.txt` | 마커 없는 응답 | ~5 |
| `tests/test_storyboarder/fixtures/claude_response_invalid_json.txt` | 마커 안에 깨진 JSON | ~3 |
| `docs/ARCHITECTURE.md` | Stage 4 상태 ✅ 완료 + 다음 후보 갱신 (수정) | +diff |

**참고**: `yt_storyboarder` 는 `yt_scraper.cache.Cache` 와 `yt_benchmarker.claude_runner.call_claude` 만 import 재사용. `yt_scriptwriter` 의 정규식·검증 로직은 의도적으로 복제 (디커플링). prompts 패키지 데이터는 `importlib.resources` 로 로드하여 install 후에도 동작.

---

## Task 1: 패키지 스캐폴드 + config + pyproject entry point

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_storyboarder/__init__.py`
- Create: `src/yt_storyboarder/config.py`
- Create: `src/yt_storyboarder/prompts/__init__.py`
- Create: `tests/test_storyboarder/__init__.py`
- Create: `tests/test_storyboarder/fixtures/__init__.py`
- Create: `tests/test_storyboarder/test_config.py`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_storyboarder/prompts \
         tests/test_storyboarder/fixtures
```

- [ ] **Step 2: `src/yt_storyboarder/__init__.py` 작성**

```python
"""yt-storyboarder — Stage 4: script.md → storyboard.json (씬별 영어 이미지 프롬프트)."""

__version__ = "0.1.0"
```

- [ ] **Step 3: `src/yt_storyboarder/prompts/__init__.py` 작성** (빈 파일이지만 패키지 데이터 디렉토리로 인식되도록)

```python
"""yt-storyboarder Claude prompt assets (system.md, user.md.tmpl)."""
```

- [ ] **Step 4: `src/yt_storyboarder/config.py` 작성**

```python
"""yt-storyboarder 상수: VERSION, 스키마, 캐시, 정규식, prompts 경로."""

from datetime import timedelta
from pathlib import Path

from yt_storyboarder import __version__

VERSION = __version__

# storyboard.json 의 schema_version (다운스트림 호환성 표시)
SCHEMA_VERSION = "1.0"

# 캐시 (script.md 내용이 같으면 결과 재사용)
CACHE_DB_PATH = Path("data/stage4_cache.db")
CACHE_NAMESPACE = "storyboard_oneshot"
CACHE_TTL = timedelta(days=7)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage4")

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 300
CLAUDE_RETRIES = 1  # 통합 retry 1회 (마커 + JSON + 검증)

# script.md 파싱용 정규식 (Stage 2 와 의도적으로 복제 — 디커플링 유지)
TRACEABILITY_PATTERN = (
    r"^<!--\s*yt-scriptwriter@(?P<version>[\w\d.-]+)\s*/\s*"
    r"brief:\s*(?P<brief_id>[\w\d._-]+)\s*/\s*"
    r"generated:\s*(?P<generated_at>[\d\-T:Z+.]+)\s*-->$"
)

VIDEO_META_PATTERN = (
    r"^<!--\s*target_length_s:\s*(?P<target_length_s>\d+)\s*,\s*"
    r"target_type:\s*(?P<target_type>\w+)\s*,\s*"
    r"style_tone:\s*(?P<style_tone>.+?)\s*-->$"
)

SCENE_HEADER_PATTERN = r"^##\s+Scene\s+(?P<scene_idx>\d+)\s+[—\-]+\s+(?P<label>.+?)\s*$"

SCENE_META_PATTERN = (
    r"^<!--\s*duration_s:\s*(?P<duration_s>\d+)\s*,\s*"
    r"visual_hint:\s*(?P<visual_hint>.+?)\s*-->$"
)

# aspect_ratio 매핑
ASPECT_BY_TARGET_TYPE = {
    "short": "9:16",
    "long": "16:9",
}
ASPECT_DEFAULT = "16:9"  # 알 수 없는 target_type → 16:9 fallback

# brief_id → 디렉토리명 sanitize (Stage 2 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"

# prompts 디렉토리 (importlib.resources 로 접근)
PROMPTS_PACKAGE = "yt_storyboarder.prompts"
SYSTEM_PROMPT_FILE = "system.md"
USER_PROMPT_TEMPLATE_FILE = "user.md.tmpl"
```

- [ ] **Step 5: pyproject.toml 의 `[project.scripts]` 에 entry point 추가**

`pyproject.toml` 의 `[project.scripts]` 섹션을 다음과 같이 수정:

```toml
[project.scripts]
yt-scraper = "yt_scraper.cli:main"
yt-benchmarker = "yt_benchmarker.cli:main"
yt-scriptwriter = "yt_scriptwriter.cli:main"
yt-tts = "yt_tts.cli:main"
yt-storyboarder = "yt_storyboarder.cli:main"
```

- [ ] **Step 6: `tests/test_storyboarder/__init__.py` 와 `tests/test_storyboarder/fixtures/__init__.py` 생성** (빈 파일)

```bash
touch tests/test_storyboarder/__init__.py tests/test_storyboarder/fixtures/__init__.py
```

- [ ] **Step 7: 실패 테스트 작성 — `tests/test_storyboarder/test_config.py`**

```python
"""yt_storyboarder.config 상수 sanity."""

import re
from datetime import timedelta
from pathlib import Path

from yt_storyboarder import config


def test_version_matches_package():
    from yt_storyboarder import __version__

    assert config.VERSION == __version__


def test_schema_version_is_string():
    assert isinstance(config.SCHEMA_VERSION, str)
    assert config.SCHEMA_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_is_timedelta():
    assert isinstance(config.CACHE_TTL, timedelta)
    assert config.CACHE_TTL.days >= 1


def test_traceability_pattern_compiles_and_matches_sample():
    sample = "<!-- yt-scriptwriter@0.1.0 / brief: my-brief-1 / generated: 2026-05-07T12:00:00Z -->"
    m = re.match(config.TRACEABILITY_PATTERN, sample)
    assert m is not None
    assert m.group("brief_id") == "my-brief-1"
    assert m.group("version") == "0.1.0"


def test_video_meta_pattern_matches_sample():
    sample = "<!-- target_length_s: 55, target_type: short, style_tone: 긴장감 있는 톤. 빠른 컷 전환. -->"
    m = re.match(config.VIDEO_META_PATTERN, sample)
    assert m is not None
    assert m.group("target_length_s") == "55"
    assert m.group("target_type") == "short"
    assert "긴장감" in m.group("style_tone")


def test_scene_header_pattern_matches_em_dash():
    sample = "## Scene 3 — 경고 1 — 외국인 순매도 전환"
    m = re.match(config.SCENE_HEADER_PATTERN, sample)
    assert m is not None
    assert m.group("scene_idx") == "3"
    # label 안에 추가 em-dash 가 있어도 끝까지 캡처
    assert "외국인" in m.group("label")


def test_scene_meta_pattern_matches_sample():
    sample = "<!-- duration_s: 12, visual_hint: 코스피 차트가 빨갛게 갈라지는 인서트 -->"
    m = re.match(config.SCENE_META_PATTERN, sample)
    assert m is not None
    assert m.group("duration_s") == "12"
    assert "코스피" in m.group("visual_hint")


def test_aspect_mapping_short_and_long():
    assert config.ASPECT_BY_TARGET_TYPE["short"] == "9:16"
    assert config.ASPECT_BY_TARGET_TYPE["long"] == "16:9"
    assert config.ASPECT_DEFAULT == "16:9"
```

- [ ] **Step 8: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_config.py -v
```

Expected: 9 PASS

- [ ] **Step 9: editable install 갱신 (entry point 등록을 위해 한 번 필요)**

```bash
.venv/bin/pip install -e .
```

Expected: `Successfully installed yt-scraper-0.1.0` (또는 동일) 라인. 그 후:

```bash
.venv/bin/yt-storyboarder --help 2>&1 | head -3
```

Expected: `Traceback ... ModuleNotFoundError: yt_storyboarder.cli` (cli.py 가 아직 없으므로). entry point 만 정상 등록됐는지가 핵심.

- [ ] **Step 10: Commit**

```bash
git add pyproject.toml \
        src/yt_storyboarder/__init__.py \
        src/yt_storyboarder/config.py \
        src/yt_storyboarder/prompts/__init__.py \
        tests/test_storyboarder/__init__.py \
        tests/test_storyboarder/fixtures/__init__.py \
        tests/test_storyboarder/test_config.py
git commit -m "feat(stage4): 패키지 스캐폴드 + config + pyproject entry"
```

---

## Task 2: extract — script.md → ScriptDoc 파싱

**Files:**
- Create: `src/yt_storyboarder/extract.py`
- Create: `tests/test_storyboarder/fixtures/script_sample.md`
- Create: `tests/test_storyboarder/test_extract.py`

- [ ] **Step 1: 실패 테스트 fixture 작성 — `tests/test_storyboarder/fixtures/script_sample.md`**

(3씬짜리 mini Stage 2 산출물)

```markdown
<!-- yt-scriptwriter@0.1.0 / brief: sample-brief-x / generated: 2026-05-08T00:00:00Z -->

# 샘플 영상 제목

<!-- target_length_s: 30, target_type: short, style_tone: 차분한 다큐 톤. 단정한 어휘. -->

## Scene 1 — Hook
<!-- duration_s: 5, visual_hint: 차분한 풍경 인서트 + 단호한 클로즈업 -->

오프닝 한 줄.
짧은 두 번째 줄.

## Scene 2 — 본문
<!-- duration_s: 15, visual_hint: 도시 야경과 데이터 그래프 분할 -->

본문 첫 문장.

본문 두 번째 단락.

## Scene 3 — CTA
<!-- duration_s: 10, visual_hint: 댓글창 클로즈업 + 좋아요 강조 -->

마지막 코멘트 부탁드립니다.
```

- [ ] **Step 2: 실패 테스트 작성 — `tests/test_storyboarder/test_extract.py`**

```python
"""parse_script 단위 테스트."""

from pathlib import Path

import pytest

from yt_storyboarder.extract import (
    SceneEntry,
    ScriptDoc,
    ScriptParseError,
    parse_script,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _load_sample() -> str:
    return (FIXTURES / "script_sample.md").read_text(encoding="utf-8")


def test_parse_sample_returns_script_doc():
    doc = parse_script(_load_sample())
    assert isinstance(doc, ScriptDoc)
    assert doc.brief_id == "sample-brief-x"
    assert doc.yt_scriptwriter_version == "0.1.0"
    assert doc.target_length_s == 30
    assert doc.target_type == "short"
    assert "차분한" in doc.style_tone
    assert doc.title_line == "샘플 영상 제목"
    assert len(doc.scenes) == 3


def test_parse_sample_scene_fields():
    doc = parse_script(_load_sample())
    s1, s2, s3 = doc.scenes
    assert isinstance(s1, SceneEntry)
    assert (s1.scene_idx, s1.label, s1.duration_s) == (1, "Hook", 5)
    assert "차분한 풍경" in s1.visual_hint_ko
    assert "오프닝 한 줄." in s1.body
    assert (s2.scene_idx, s2.label, s2.duration_s) == (2, "본문", 15)
    assert (s3.scene_idx, s3.label, s3.duration_s) == (3, "CTA", 10)


def test_parse_empty_string_raises():
    with pytest.raises(ScriptParseError, match="비어"):
        parse_script("")


def test_parse_missing_traceability_raises():
    md = "# 제목\n\n## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    with pytest.raises(ScriptParseError, match="traceability"):
        parse_script(md)


def test_parse_missing_h1_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="H1"):
        parse_script(md)


def test_parse_missing_video_meta_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="영상 메타"):
        parse_script(md)


def test_parse_no_scenes_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n"
    )
    with pytest.raises(ScriptParseError, match="씬"):
        parse_script(md)


def test_parse_scene_idx_not_starting_at_1_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 2 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="scene_idx"):
        parse_script(md)


def test_parse_scene_idx_with_gap_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n<!-- duration_s: 5, visual_hint: x -->\n본문1\n\n"
        "## Scene 3 — C\n<!-- duration_s: 5, visual_hint: y -->\n본문3\n"
    )
    with pytest.raises(ScriptParseError, match="scene_idx"):
        parse_script(md)


def test_parse_missing_scene_meta_raises():
    md = (
        "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08T00:00:00Z -->\n\n"
        "# 제목\n\n"
        "<!-- target_length_s: 10, target_type: short, style_tone: t -->\n\n"
        "## Scene 1 — A\n본문\n"
    )
    with pytest.raises(ScriptParseError, match="씬 메타"):
        parse_script(md)
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_extract.py -v
```

Expected: ImportError on `yt_storyboarder.extract`.

- [ ] **Step 4: 구현 — `src/yt_storyboarder/extract.py`**

```python
"""script.md → ScriptDoc 파싱 (순수 함수)."""

from __future__ import annotations

import re
from dataclasses import dataclass

from yt_storyboarder.config import (
    SCENE_HEADER_PATTERN,
    SCENE_META_PATTERN,
    TRACEABILITY_PATTERN,
    VIDEO_META_PATTERN,
)


class ScriptParseError(ValueError):
    """script.md 형식 위반."""


@dataclass(frozen=True)
class SceneEntry:
    scene_idx: int
    label: str
    duration_s: int
    visual_hint_ko: str
    body: str


@dataclass(frozen=True)
class ScriptDoc:
    brief_id: str
    yt_scriptwriter_version: str | None
    target_length_s: int
    target_type: str
    style_tone: str
    title_line: str
    scenes: list[SceneEntry]


_TRACE_RE = re.compile(TRACEABILITY_PATTERN)
_VIDEO_META_RE = re.compile(VIDEO_META_PATTERN)
_SCENE_HEADER_RE = re.compile(SCENE_HEADER_PATTERN)
_SCENE_META_RE = re.compile(SCENE_META_PATTERN)


def parse_script(markdown: str) -> ScriptDoc:
    """script.md 텍스트 → ScriptDoc.

    형식 위반 시 ScriptParseError(reason).
    """
    if not markdown.strip():
        raise ScriptParseError("script.md 가 비어 있다")

    lines = markdown.splitlines()

    # 1) 첫 줄 traceability
    trace_m = _TRACE_RE.match(lines[0])
    if not trace_m:
        raise ScriptParseError(
            f"첫 줄이 traceability 주석 형식이 아니다: {lines[0]!r}"
        )
    brief_id = trace_m.group("brief_id")
    yt_scriptwriter_version = trace_m.group("version")

    # 2) H1 한 줄 (빈 줄 건너뛰며 첫 # 라인 찾기)
    title_line: str | None = None
    h1_idx: int | None = None
    for i, ln in enumerate(lines[1:], start=1):
        if not ln.strip():
            continue
        if ln.startswith("# ") and not ln.startswith("## "):
            title_line = ln[2:].strip()
            h1_idx = i
            break
        # 첫 비어있지 않은 줄이 H1 이 아니면 위반
        raise ScriptParseError(f"H1 헤더가 없다 (첫 비어있지 않은 줄: {ln!r})")
    if title_line is None or h1_idx is None:
        raise ScriptParseError("H1 헤더가 없다")

    # 3) 영상 메타 주석 (H1 다음 빈 줄 후 첫 비어있지 않은 줄)
    target_length_s: int | None = None
    target_type: str | None = None
    style_tone: str | None = None
    video_meta_idx: int | None = None
    for i in range(h1_idx + 1, len(lines)):
        ln = lines[i]
        if not ln.strip():
            continue
        m = _VIDEO_META_RE.match(ln)
        if not m:
            raise ScriptParseError(
                f"영상 메타 주석이 H1 다음에 와야 한다 (실제: {ln!r})"
            )
        target_length_s = int(m.group("target_length_s"))
        target_type = m.group("target_type")
        style_tone = m.group("style_tone").strip()
        video_meta_idx = i
        break
    if video_meta_idx is None:
        raise ScriptParseError("영상 메타 주석이 없다")

    # 4) 씬 추출
    scenes = _extract_scenes(lines, video_meta_idx + 1)
    if not scenes:
        raise ScriptParseError("씬이 0개다")

    # 5) scene_idx 가 1, 2, 3, ... 으로 연속인지 검증
    expected = list(range(1, len(scenes) + 1))
    actual = [s.scene_idx for s in scenes]
    if actual != expected:
        raise ScriptParseError(
            f"scene_idx 가 1부터 연속이 아니다 (expected={expected}, actual={actual})"
        )

    return ScriptDoc(
        brief_id=brief_id,
        yt_scriptwriter_version=yt_scriptwriter_version,
        target_length_s=target_length_s,
        target_type=target_type,
        style_tone=style_tone,
        title_line=title_line,
        scenes=scenes,
    )


def _extract_scenes(lines: list[str], start: int) -> list[SceneEntry]:
    scenes: list[SceneEntry] = []
    i = start
    while i < len(lines):
        line = lines[i]
        header_m = _SCENE_HEADER_RE.match(line)
        if not header_m:
            i += 1
            continue
        scene_idx = int(header_m.group("scene_idx"))
        label = header_m.group("label").strip()

        # 다음 비어있지 않은 라인이 씬 메타여야 함
        meta_idx = i + 1
        while meta_idx < len(lines) and not lines[meta_idx].strip():
            meta_idx += 1
        if meta_idx >= len(lines):
            raise ScriptParseError(
                f"Scene {scene_idx} 헤더 다음에 메타 주석이 없다"
            )
        meta_m = _SCENE_META_RE.match(lines[meta_idx])
        if not meta_m:
            raise ScriptParseError(
                f"Scene {scene_idx} 의 씬 메타 주석이 잘못됐다: {lines[meta_idx]!r}"
            )
        duration_s = int(meta_m.group("duration_s"))
        visual_hint_ko = meta_m.group("visual_hint").strip()

        # 본문은 메타 다음 라인부터 다음 ## Scene 직전까지
        body_start = meta_idx + 1
        body_end = body_start
        while body_end < len(lines) and not _SCENE_HEADER_RE.match(lines[body_end]):
            body_end += 1
        body = "\n".join(lines[body_start:body_end]).strip()

        scenes.append(
            SceneEntry(
                scene_idx=scene_idx,
                label=label,
                duration_s=duration_s,
                visual_hint_ko=visual_hint_ko,
                body=body,
            )
        )
        i = body_end

    return scenes
```

- [ ] **Step 5: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_extract.py -v
```

Expected: 10 PASS.

- [ ] **Step 6: Commit**

```bash
git add src/yt_storyboarder/extract.py \
        tests/test_storyboarder/fixtures/script_sample.md \
        tests/test_storyboarder/test_extract.py
git commit -m "feat(stage4): script.md → ScriptDoc 파싱 (extract.py)"
```

---

## Task 3: validate — storyboard JSON 형식 검증

**Files:**
- Create: `src/yt_storyboarder/validate.py`
- Create: `tests/test_storyboarder/test_validate.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_storyboarder/test_validate.py`**

```python
"""validate_storyboard 단위 테스트."""

import pytest

from yt_storyboarder.validate import StoryboardFormatError, validate_storyboard


def _ok_storyboard() -> dict:
    return {
        "schema_version": "1.0",
        "brief_id": "x",
        "aspect_ratio": "9:16",
        "global_style": "Cinematic dark navy palette, no text",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "오프닝 인서트",
                "image_prompt": "A cinematic establishing shot, dark navy palette, 9:16 vertical",
            },
            {
                "scene_idx": 2,
                "label": "본문",
                "duration_s": 10,
                "visual_hint_ko": "데이터 그래프",
                "image_prompt": "A close-up of a financial data chart, dramatic red lighting",
            },
        ],
    }


def test_ok_storyboard_passes():
    validate_storyboard(_ok_storyboard(), expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_missing_top_level_key_raises():
    data = _ok_storyboard()
    del data["global_style"]
    with pytest.raises(StoryboardFormatError, match="global_style"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_missing_schema_version_raises():
    data = _ok_storyboard()
    del data["schema_version"]
    with pytest.raises(StoryboardFormatError, match="schema_version"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_aspect_ratio_mismatch_raises():
    data = _ok_storyboard()
    data["aspect_ratio"] = "16:9"
    with pytest.raises(StoryboardFormatError, match="aspect_ratio"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_empty_global_style_raises():
    data = _ok_storyboard()
    data["global_style"] = "   "
    with pytest.raises(StoryboardFormatError, match="global_style"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_count_mismatch_raises():
    data = _ok_storyboard()
    data["scenes"].pop()
    with pytest.raises(StoryboardFormatError, match="씬 개수"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_missing_required_key_raises():
    data = _ok_storyboard()
    del data["scenes"][0]["image_prompt"]
    with pytest.raises(StoryboardFormatError, match="image_prompt"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_idx_mismatch_raises():
    data = _ok_storyboard()
    data["scenes"][1]["scene_idx"] = 5
    with pytest.raises(StoryboardFormatError, match="scene_idx"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_empty_image_prompt_raises():
    data = _ok_storyboard()
    data["scenes"][0]["image_prompt"] = "   "
    with pytest.raises(StoryboardFormatError, match="image_prompt"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scenes_not_list_raises():
    data = _ok_storyboard()
    data["scenes"] = "not a list"
    with pytest.raises(StoryboardFormatError, match="scenes"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_validate.py -v
```

Expected: ImportError on `yt_storyboarder.validate`.

- [ ] **Step 3: 구현 — `src/yt_storyboarder/validate.py`**

```python
"""storyboard JSON 형식 검증 (순수 함수)."""

from __future__ import annotations

from typing import Any


class StoryboardFormatError(ValueError):
    """storyboard.json 형식 위반."""


_TOP_LEVEL_REQUIRED = (
    "schema_version",
    "brief_id",
    "aspect_ratio",
    "global_style",
    "scenes",
)

_SCENE_REQUIRED = (
    "scene_idx",
    "label",
    "duration_s",
    "visual_hint_ko",
    "image_prompt",
)


def validate_storyboard(
    data: Any,
    *,
    expected_scene_idxs: list[int],
    expected_aspect_ratio: str,
) -> None:
    """위반 시 StoryboardFormatError. 통과 시 반환값 없음."""
    if not isinstance(data, dict):
        raise StoryboardFormatError(f"top-level 이 dict 가 아니다: {type(data).__name__}")

    for key in _TOP_LEVEL_REQUIRED:
        if key not in data:
            raise StoryboardFormatError(f"top-level 필수 키 누락: {key!r}")

    if data["aspect_ratio"] != expected_aspect_ratio:
        raise StoryboardFormatError(
            f"aspect_ratio mismatch: expected={expected_aspect_ratio!r}, "
            f"actual={data['aspect_ratio']!r}"
        )

    global_style = data["global_style"]
    if not isinstance(global_style, str) or not global_style.strip():
        raise StoryboardFormatError("global_style 이 비어있거나 str 이 아니다")

    scenes = data["scenes"]
    if not isinstance(scenes, list):
        raise StoryboardFormatError(f"scenes 가 list 가 아니다: {type(scenes).__name__}")

    if len(scenes) != len(expected_scene_idxs):
        raise StoryboardFormatError(
            f"씬 개수 mismatch: expected={len(expected_scene_idxs)}, actual={len(scenes)}"
        )

    for i, (scene, expected_idx) in enumerate(zip(scenes, expected_scene_idxs)):
        if not isinstance(scene, dict):
            raise StoryboardFormatError(f"scenes[{i}] 가 dict 가 아니다")
        for key in _SCENE_REQUIRED:
            if key not in scene:
                raise StoryboardFormatError(
                    f"scenes[{i}] 필수 키 누락: {key!r}"
                )
        if scene["scene_idx"] != expected_idx:
            raise StoryboardFormatError(
                f"scenes[{i}].scene_idx mismatch: expected={expected_idx}, "
                f"actual={scene['scene_idx']}"
            )
        prompt = scene["image_prompt"]
        if not isinstance(prompt, str) or not prompt.strip():
            raise StoryboardFormatError(
                f"scenes[{i}].image_prompt 가 비어있거나 str 이 아니다"
            )
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_validate.py -v
```

Expected: 10 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yt_storyboarder/validate.py \
        tests/test_storyboarder/test_validate.py
git commit -m "feat(stage4): storyboard JSON 형식 검증 (validate.py)"
```

---

## Task 4: prompts (system.md + user.md.tmpl)

**Files:**
- Create: `src/yt_storyboarder/prompts/system.md`
- Create: `src/yt_storyboarder/prompts/user.md.tmpl`
- Modify: `pyproject.toml` (패키지 데이터 포함 — 이미 `tool.setuptools.packages.find` 가 src/ 를 찾으므로 prompts 디렉토리도 자동 포함되지만, `*.md`/`*.tmpl` 이 wheel 에 들어가도록 명시)

- [ ] **Step 1: `src/yt_storyboarder/prompts/system.md` 작성**

```markdown
You are a senior storyboard artist for short-form YouTube videos. You receive a Korean script and produce one English image-generation prompt per scene that an image model (Flux/Midjourney/SDXL) can render directly.

## Inputs you will receive

- `brief_id`, `target_length_s`, `target_type` ("short" or "long"), `style_tone` (Korean)
- A list of scenes; each scene has `scene_idx`, `label`, `duration_s`, `visual_hint_ko` (Korean visual instruction from the script writer), `body` (Korean spoken text in that scene)

## What you produce

A single JSON object that follows this exact schema:

```
{
  "schema_version": "1.0",
  "brief_id": "<copied from input>",
  "aspect_ratio": "9:16" | "16:9",
  "global_style": "<one-paragraph English style anchor used by every scene>",
  "scenes": [
    {
      "scene_idx": <int>,
      "label": "<copied from input>",
      "duration_s": <int copied from input>,
      "visual_hint_ko": "<copied verbatim from input>",
      "image_prompt": "<English production-ready image prompt>"
    }
  ]
}
```

## Rules

1. **Image prompts must be in English.** Korean named entities (e.g., KOSPI, FOMC, brand/person names) may stay in their original spelling — do not invent translations for them. Do not include any other Korean text inside `image_prompt`.

2. **Translate `visual_hint_ko` faithfully, then enrich.** Preserve the visual intent of the Korean hint (subject, framing, on-screen cue), then add production keywords: lighting, lens, color palette, mood, composition. Do not invent new subjects that are not in the hint or the spoken body.

3. **No on-image text.** End every `image_prompt` with `, no text or captions in image`. Korean captions/labels are added later by the editor; the model must not bake text into pixels.

4. **`global_style` is one short paragraph (≤ 60 words)** that anchors the whole video's look — derived from `style_tone`. It declares palette, mood, photographic style, and aspect ratio. Every scene's `image_prompt` should be visually consistent with it (you may freely repeat key tokens from it).

5. **`aspect_ratio`** is `"9:16"` if `target_type == "short"`, otherwise `"16:9"`. Mention the aspect ratio inside both `global_style` and each `image_prompt`.

6. **One scene = one image prompt.** Do not split or merge scenes. Output exactly one entry per input scene, in the same order.

7. **Copy fields verbatim** for `scene_idx`, `label`, `duration_s`, `visual_hint_ko`, `brief_id`. Do not reformat numbers or strip whitespace.

## Output contract

Wrap the entire JSON object — and only the JSON object — in `<output>` and `</output>` markers. No prose, no markdown fences, no explanations outside the markers.

```
<output>
{ ... }
</output>
```
```

- [ ] **Step 2: `src/yt_storyboarder/prompts/user.md.tmpl` 작성** (Python `str.format` 호환 템플릿. JSON 안의 중괄호는 `{{` `}}` 로 escape)

```text
다음 영상에 대한 storyboard JSON 을 위 시스템 규약에 맞춰 생성해줘.

## 영상 메타

- brief_id: {brief_id}
- target_length_s: {target_length_s}
- target_type: {target_type}
- style_tone (Korean): {style_tone}
- aspect_ratio (derived): {aspect_ratio}
- title (Korean): {title_line}

## 씬 목록 (총 {scene_count}개)

{scenes_block}

## 출력

- 위에 설명한 JSON 한 객체를 `<output>` ... `</output>` 마커로 감싸라.
- 다른 텍스트는 절대 포함하지 마라.
```

- [ ] **Step 3: pyproject.toml 에 패키지 데이터 명시 추가**

`[tool.setuptools.packages.find]` 블록 아래 (또는 그 근처) 다음 블록을 추가:

```toml
[tool.setuptools.package-data]
yt_storyboarder = ["prompts/*.md", "prompts/*.tmpl"]
```

- [ ] **Step 4: 임포트 sanity 확인 (importlib.resources 로 prompts 가 패키지 데이터로 잡히는지)**

```bash
.venv/bin/python -c "from importlib.resources import files; print(files('yt_storyboarder.prompts').joinpath('system.md').read_text(encoding='utf-8')[:60])"
```

Expected: `You are a senior storyboard artist for short-form YouTube videos.` 로 시작하는 첫 줄이 출력됨. 만약 `FileNotFoundError` 가 나면 `pip install -e .` 를 다시 한 번 실행:

```bash
.venv/bin/pip install -e .
```

- [ ] **Step 5: Commit**

```bash
git add src/yt_storyboarder/prompts/system.md \
        src/yt_storyboarder/prompts/user.md.tmpl \
        pyproject.toml
git commit -m "feat(stage4): Claude system + user prompt 템플릿"
```

---

## Task 5: generate — Claude CLI 호출 + 마커 추출 + 캐시 + retry

**Files:**
- Create: `src/yt_storyboarder/generate.py`
- Create: `tests/test_storyboarder/fixtures/claude_response_ok.txt`
- Create: `tests/test_storyboarder/fixtures/claude_response_no_marker.txt`
- Create: `tests/test_storyboarder/fixtures/claude_response_invalid_json.txt`
- Create: `tests/test_storyboarder/test_generate.py`

- [ ] **Step 1: fixture 작성 — `claude_response_ok.txt`**

```text
Some leading prose that the model can produce — we strip it.

<output>
{
  "schema_version": "1.0",
  "brief_id": "sample-brief-x",
  "aspect_ratio": "9:16",
  "global_style": "Cinematic dark navy and crimson palette, high-contrast volumetric lighting, hyper-realistic financial news graphic insert, 9:16 vertical, no text or captions in image",
  "scenes": [
    {
      "scene_idx": 1,
      "label": "Hook",
      "duration_s": 5,
      "visual_hint_ko": "차분한 풍경 인서트 + 단호한 클로즈업",
      "image_prompt": "A cinematic still landscape inserts cutting to a dramatic closeup, dark navy palette with red rim lighting, 9:16 vertical composition, no text or captions in image"
    },
    {
      "scene_idx": 2,
      "label": "본문",
      "duration_s": 15,
      "visual_hint_ko": "도시 야경과 데이터 그래프 분할",
      "image_prompt": "A split-frame composition of a moody city night skyline beside a glowing financial data chart, dark navy with crimson accents, hyper-realistic graphic insert style, 9:16 vertical composition, no text or captions in image"
    },
    {
      "scene_idx": 3,
      "label": "CTA",
      "duration_s": 10,
      "visual_hint_ko": "댓글창 클로즈업 + 좋아요 강조",
      "image_prompt": "A closeup of a glowing comment field with a like button highlighted, deep navy background and red volumetric glow, hyper-realistic graphic insert, 9:16 vertical composition, no text or captions in image"
    }
  ]
}
</output>
```

- [ ] **Step 2: fixture 작성 — `claude_response_no_marker.txt`**

```text
The model forgot the marker tags entirely.
{"schema_version": "1.0"}
```

- [ ] **Step 3: fixture 작성 — `claude_response_invalid_json.txt`**

```text
<output>
{ "broken": "no closing brace"
</output>
```

- [ ] **Step 4: 실패 테스트 작성 — `tests/test_storyboarder/test_generate.py`**

```python
"""generate_storyboard 단위 테스트 (Claude CLI subprocess mock)."""

from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest

from yt_scraper.cache import Cache
from yt_storyboarder.extract import parse_script
from yt_storyboarder.generate import (
    OutputMarkerError,
    generate_storyboard,
)
from yt_storyboarder.validate import StoryboardFormatError

FIXTURES = Path(__file__).parent / "fixtures"


def _load_script_doc():
    md = (FIXTURES / "script_sample.md").read_text(encoding="utf-8")
    return parse_script(md)


def _load_response(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _make_cache(tmp_path: Path) -> Cache:
    return Cache(tmp_path / "stage4_cache.db")


def test_happy_path_returns_storyboard_and_meta(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 1
    assert storyboard["brief_id"] == "sample-brief-x"
    assert storyboard["aspect_ratio"] == "9:16"
    assert len(storyboard["scenes"]) == 3
    assert extras == {"cache_hit": False, "retry_count": 0}


def test_cache_hit_skips_claude_call(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        generate_storyboard(doc, cache=cache)
        # 두 번째 호출 — 같은 doc → cache hit
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 1, "두 번째 호출은 cache hit 으로 claude 호출 안 함"
    assert extras["cache_hit"] is True
    assert extras["retry_count"] == 0
    assert len(storyboard["scenes"]) == 3


def test_skip_cache_forces_call_and_does_not_write(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        generate_storyboard(doc, cache=cache, skip_cache=True)
        generate_storyboard(doc, cache=cache, skip_cache=True)

    assert m.call_count == 2, "skip_cache 면 매번 호출"
    # 그리고 캐시에 쓰지도 않았어야 함
    from yt_storyboarder.config import CACHE_NAMESPACE

    assert cache.get(CACHE_NAMESPACE, _any_key_for(doc)) is None


def _any_key_for(doc):
    """test helper — script_hash 키를 동일 방식으로 재구성."""
    from hashlib import sha256

    raw = (FIXTURES / "script_sample.md").read_bytes()
    return sha256(raw).hexdigest()


def test_marker_missing_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    responses = [
        _load_response("claude_response_no_marker.txt"),
        _load_response("claude_response_ok.txt"),
    ]
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=responses,
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1
    assert extras["cache_hit"] is False
    assert len(storyboard["scenes"]) == 3


def test_marker_missing_twice_raises_output_marker_error(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    bad = _load_response("claude_response_no_marker.txt")
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad, bad],
    ) as m:
        with pytest.raises(OutputMarkerError):
            generate_storyboard(doc, cache=cache)

    assert m.call_count == 2


def test_invalid_json_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    responses = [
        _load_response("claude_response_invalid_json.txt"),
        _load_response("claude_response_ok.txt"),
    ]
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=responses,
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1


def test_validation_error_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    # 첫 응답: ok 응답에서 한 씬을 제거 → 씬 개수 mismatch
    bad_response = _load_response("claude_response_ok.txt").replace(
        '    {\n      "scene_idx": 3',
        '    {\n      "scene_idx": 99',  # idx mismatch
        1,
    )

    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad_response, _load_response("claude_response_ok.txt")],
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1
    assert storyboard["scenes"][2]["scene_idx"] == 3


def test_validation_error_twice_raises_storyboard_format_error(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    bad_response = _load_response("claude_response_ok.txt").replace(
        '"scene_idx": 3', '"scene_idx": 99', 1
    )

    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad_response, bad_response],
    ) as m:
        with pytest.raises(StoryboardFormatError):
            generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
```

- [ ] **Step 5: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_generate.py -v
```

Expected: ImportError on `yt_storyboarder.generate`.

- [ ] **Step 6: 구현 — `src/yt_storyboarder/generate.py`**

```python
"""Claude CLI oneshot 호출 + 마커 추출 + 캐시 + 통합 retry 1회."""

from __future__ import annotations

import json
import re
from hashlib import sha256
from importlib.resources import files

from yt_benchmarker.claude_runner import call_claude
from yt_scraper.cache import Cache
from yt_storyboarder.config import (
    ASPECT_BY_TARGET_TYPE,
    ASPECT_DEFAULT,
    CACHE_NAMESPACE,
    CACHE_TTL,
    CLAUDE_RETRIES,
    CLAUDE_TIMEOUT_S,
    PROMPTS_PACKAGE,
    SYSTEM_PROMPT_FILE,
    USER_PROMPT_TEMPLATE_FILE,
)
from yt_storyboarder.extract import ScriptDoc
from yt_storyboarder.validate import StoryboardFormatError, validate_storyboard


class OutputMarkerError(RuntimeError):
    """Claude 응답에서 <output>...</output> 마커를 찾지 못함."""


_OUTPUT_RE = re.compile(r"<output>\s*(.+?)\s*</output>", re.DOTALL)


def aspect_for(target_type: str) -> str:
    return ASPECT_BY_TARGET_TYPE.get(target_type, ASPECT_DEFAULT)


def script_hash(script_text: str) -> str:
    return sha256(script_text.encode("utf-8")).hexdigest()


def _load_prompt(filename: str) -> str:
    return files(PROMPTS_PACKAGE).joinpath(filename).read_text(encoding="utf-8")


def build_prompt(doc: ScriptDoc) -> str:
    """system + user 프롬프트 합본. Claude CLI 단일 prompt 인자로 넘긴다."""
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
    return f"{system_md}\n\n---\n\n{user_msg}"


def _indent(text: str, prefix: str = "    ") -> str:
    return "\n".join(f"{prefix}{line}" for line in text.splitlines())


def _extract_output(response: str) -> dict:
    m = _OUTPUT_RE.search(response)
    if not m:
        raise OutputMarkerError(
            f"응답에서 <output>...</output> 마커를 찾지 못함. "
            f"excerpt: {response[:300]!r}"
        )
    return json.loads(m.group(1))


def generate_storyboard(
    doc: ScriptDoc,
    *,
    cache: Cache,
    skip_cache: bool = False,
    timeout_s: int = CLAUDE_TIMEOUT_S,
) -> tuple[dict, dict]:
    """ScriptDoc → (storyboard_dict, extras).

    extras keys: cache_hit (bool), retry_count (0 or 1).
    """
    expected_idxs = [s.scene_idx for s in doc.scenes]
    expected_aspect = aspect_for(doc.target_type)

    # 1) cache lookup — script_hash 단일 키
    raw_for_hash = _hashable_repr(doc)
    cache_key = sha256(raw_for_hash.encode("utf-8")).hexdigest()

    if not skip_cache:
        cached = cache.get(CACHE_NAMESPACE, cache_key)
        if cached is not None:
            return cached["storyboard"], {"cache_hit": True, "retry_count": 0}

    # 2) Claude 호출 + 통합 retry 1회
    prompt = build_prompt(doc)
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

    # 3) cache write (skip_cache 면 안 씀)
    if not skip_cache:
        cache.set(
            CACHE_NAMESPACE,
            cache_key,
            {"storyboard": storyboard, "scene_count": len(storyboard["scenes"])},
            CACHE_TTL,
        )

    return storyboard, {"cache_hit": False, "retry_count": retry_count}


def _hashable_repr(doc: ScriptDoc) -> str:
    """ScriptDoc 의 핵심 필드를 deterministic 문자열로 직렬화 — 캐시 키 안정성."""
    parts = [
        f"brief_id={doc.brief_id}",
        f"target_length_s={doc.target_length_s}",
        f"target_type={doc.target_type}",
        f"style_tone={doc.style_tone}",
        f"title={doc.title_line}",
    ]
    for s in doc.scenes:
        parts.append(
            f"scene[{s.scene_idx}]:label={s.label}|dur={s.duration_s}"
            f"|hint={s.visual_hint_ko}|body={s.body}"
        )
    return "\n".join(parts)
```

- [ ] **Step 7: 위 테스트의 `_any_key_for` helper 가 `_hashable_repr` 와 같은 키를 만들도록 보정**

`tests/test_storyboarder/test_generate.py` 의 `_any_key_for` 와 `test_skip_cache_forces_call_and_does_not_write` 의 마지막 검증 부분을 다음으로 교체:

```python
def _key_for(doc) -> str:
    from hashlib import sha256

    from yt_storyboarder.generate import _hashable_repr

    return sha256(_hashable_repr(doc).encode("utf-8")).hexdigest()
```

그리고 `test_skip_cache_forces_call_and_does_not_write` 마지막 단언을 다음으로 교체:

```python
    from yt_storyboarder.config import CACHE_NAMESPACE

    assert cache.get(CACHE_NAMESPACE, _key_for(doc)) is None
```

기존의 `_any_key_for` 함수는 삭제.

- [ ] **Step 8: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_generate.py -v
```

Expected: 8 PASS.

- [ ] **Step 9: Commit**

```bash
git add src/yt_storyboarder/generate.py \
        tests/test_storyboarder/fixtures/claude_response_ok.txt \
        tests/test_storyboarder/fixtures/claude_response_no_marker.txt \
        tests/test_storyboarder/fixtures/claude_response_invalid_json.txt \
        tests/test_storyboarder/test_generate.py
git commit -m "feat(stage4): Claude CLI 호출 + 마커 추출 + 캐시 + 통합 retry"
```

---

## Task 6: output — 디렉토리 + 파일 저장

**Files:**
- Create: `src/yt_storyboarder/output.py`
- Create: `tests/test_storyboarder/test_output.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_storyboarder/test_output.py`**

```python
"""save_result 단위 테스트."""

import json
from pathlib import Path

from yt_storyboarder.output import save_result


def _payload():
    storyboard = {
        "schema_version": "1.0",
        "brief_id": "abc",
        "aspect_ratio": "9:16",
        "global_style": "test style",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "x",
                "image_prompt": "a prompt",
            }
        ],
    }
    meta = {
        "brief_id": "abc",
        "scene_count": 1,
        "cache_hit": False,
        "retry_count": 0,
    }
    return storyboard, meta


def test_save_writes_three_files(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path,
        brief_id="abc",
        storyboard=storyboard,
        meta=meta,
        script_md_text="<!-- some traceability -->\n\n# title\n",
    )
    assert out == tmp_path / "abc"
    assert (out / "storyboard.json").is_file()
    assert (out / "meta.json").is_file()
    assert (out / "inputs" / "script_snapshot.md").is_file()


def test_save_storyboard_json_round_trips(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="x",
    )
    data = json.loads((out / "storyboard.json").read_text(encoding="utf-8"))
    assert data["scenes"][0]["image_prompt"] == "a prompt"


def test_save_sanitizes_brief_id_for_directory(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path,
        brief_id="my brief / slash",
        storyboard=storyboard,
        meta=meta,
        script_md_text="x",
    )
    assert out.name == "my_brief___slash"
    assert out.is_dir()


def test_save_overwrites_existing_directory(tmp_path):
    storyboard, meta = _payload()
    save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="first",
    )
    storyboard["scenes"][0]["image_prompt"] = "second prompt"
    save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="second",
    )
    data = json.loads((tmp_path / "abc" / "storyboard.json").read_text())
    assert data["scenes"][0]["image_prompt"] == "second prompt"
    assert (tmp_path / "abc" / "inputs" / "script_snapshot.md").read_text(
        encoding="utf-8"
    ) == "second"


def test_save_creates_parent_dirs(tmp_path):
    storyboard, meta = _payload()
    deep = tmp_path / "a" / "b" / "c"
    out = save_result(
        output_dir=deep, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="x",
    )
    assert out == deep / "abc"
    assert out.is_dir()
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_output.py -v
```

Expected: ImportError on `yt_storyboarder.output`.

- [ ] **Step 3: 구현 — `src/yt_storyboarder/output.py`**

```python
"""storyboard.json + meta.json + inputs/script_snapshot.md 저장."""

from __future__ import annotations

import json
import re
from pathlib import Path

from yt_storyboarder.config import BRIEF_ID_SAFE_REPLACE


def _safe_brief_id(brief_id: str) -> str:
    return re.sub(BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def save_result(
    *,
    output_dir: Path,
    brief_id: str,
    storyboard: dict,
    meta: dict,
    script_md_text: str,
) -> Path:
    """output_dir/<safe_brief_id>/ 에 결과 저장. 디렉토리 경로 반환."""
    output_dir = Path(output_dir)
    target = output_dir / _safe_brief_id(brief_id)
    inputs = target / "inputs"
    inputs.mkdir(parents=True, exist_ok=True)

    (target / "storyboard.json").write_text(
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

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_output.py -v
```

Expected: 5 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yt_storyboarder/output.py \
        tests/test_storyboarder/test_output.py
git commit -m "feat(stage4): output 디렉토리 + 파일 저장"
```

---

## Task 7: cli — argparse + 오케스트레이션

**Files:**
- Create: `src/yt_storyboarder/cli.py`
- Create: `tests/test_storyboarder/test_cli.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_storyboarder/test_cli.py`**

```python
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
    captured = capsys.readouterr().out
    assert "Saved" in captured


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
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_cli.py -v
```

Expected: ImportError on `yt_storyboarder.cli`.

- [ ] **Step 3: 구현 — `src/yt_storyboarder/cli.py`**

```python
"""yt-storyboarder CLI entry point."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from hashlib import sha256
from pathlib import Path

from yt_benchmarker.claude_runner import ClaudeCliError
from yt_scraper.cache import Cache
from yt_storyboarder import __version__
from yt_storyboarder.config import (
    CACHE_DB_PATH,
    DEFAULT_OUTPUT_DIR,
)
from yt_storyboarder.extract import ScriptParseError, parse_script
from yt_storyboarder.generate import (
    OutputMarkerError,
    aspect_for,
    generate_storyboard,
)
from yt_storyboarder.output import save_result
from yt_storyboarder.validate import StoryboardFormatError


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-storyboarder",
        description=(
            "Stage 4: script.md → 씬별 영어 이미지 프롬프트 storyboard.json"
        ),
    )
    p.add_argument("script_path", type=Path, help="Stage 2 script.md 경로")
    p.add_argument(
        "--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
        help="결과 저장 위치 (default: output/stage4)",
    )
    p.add_argument(
        "--no-cache", action="store_true",
        help="캐시 무시 (Claude CLI 재호출 강제, 캐시에 쓰지도 않음)",
    )
    p.add_argument(
        "--cache-db", type=Path, default=CACHE_DB_PATH,
        help="캐시 DB 경로 (default: data/stage4_cache.db)",
    )
    return p


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)

    # 1) script.md 로드
    if not args.script_path.is_file():
        print(f"❌ script.md 가 존재하지 않음: {args.script_path}", file=sys.stderr)
        return 1
    script_text = args.script_path.read_text(encoding="utf-8")

    try:
        doc = parse_script(script_text)
    except ScriptParseError as e:
        print(f"❌ script.md 파싱 실패: {e}", file=sys.stderr)
        return 1

    aspect = aspect_for(doc.target_type)
    print(f"🎨 Stage 4 시작 — input: {args.script_path}")
    print(f"   brief_id: {doc.brief_id}")
    print(
        f"   씬 수:   {len(doc.scenes)} · target_type: {doc.target_type}"
        f" · aspect_ratio: {aspect}"
    )

    # 2) Claude 호출
    cache = Cache(args.cache_db)
    print("🤖 Claude CLI 호출 중...", end=" ", flush=True)
    try:
        storyboard, extras = generate_storyboard(
            doc, cache=cache, skip_cache=args.no_cache
        )
    except ClaudeCliError as e:
        print()
        print(f"❌ Claude CLI 실행 실패: {e}", file=sys.stderr)
        return 1
    except (OutputMarkerError, json.JSONDecodeError, StoryboardFormatError) as e:
        print()
        print(
            f"❌ Claude 응답 처리 실패 (retry 후에도 실패): {type(e).__name__}: {e}",
            file=sys.stderr,
        )
        return 2

    print(
        f"✓ (cache_hit={extras['cache_hit']}, retry={extras['retry_count']})"
    )
    print("✅ JSON 검증 통과 — global_style + "
          f"{len(storyboard['scenes'])} scenes")

    # 3) meta + 저장
    meta = {
        "brief_id": doc.brief_id,
        "yt_storyboarder_version": __version__,
        "generated_at": dt.datetime.now(tz=dt.timezone.utc).isoformat(),
        "script_hash": "sha256:" + sha256(script_text.encode("utf-8")).hexdigest(),
        "scene_count": len(doc.scenes),
        "target_length_s": doc.target_length_s,
        "target_type": doc.target_type,
        "aspect_ratio": aspect,
        "cache_hit": extras["cache_hit"],
        "retry_count": extras["retry_count"],
    }

    try:
        out = save_result(
            output_dir=args.output_dir,
            brief_id=doc.brief_id,
            storyboard=storyboard,
            meta=meta,
            script_md_text=script_text,
        )
    except OSError as e:
        print(f"❌ 결과 저장 실패: {e}", file=sys.stderr)
        return 1

    # 4) stdout 요약
    style_excerpt = storyboard["global_style"]
    if len(style_excerpt) > 80:
        style_excerpt = style_excerpt[:77] + "..."
    print()
    print("📋 결과 요약:")
    print(f"   global_style:  {style_excerpt}")
    print(
        f"   scenes:        {len(storyboard['scenes'])} (모두 image_prompt 포함)"
    )
    print()
    print(f"💾 Saved: {out}/")
    print( "   ├── storyboard.json    ← 열어보고 OK 면 Stage 5 로")
    print( "   ├── meta.json")
    print( "   └── inputs/script_snapshot.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_cli.py -v
```

Expected: 8 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yt_storyboarder/cli.py \
        tests/test_storyboarder/test_cli.py
git commit -m "feat(stage4): yt-storyboarder CLI + 오케스트레이션"
```

---

## Task 8: e2e 통합 테스트

**Files:**
- Create: `tests/test_storyboarder/test_e2e.py`

- [ ] **Step 1: e2e 테스트 작성 — `tests/test_storyboarder/test_e2e.py`**

```python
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
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/test_e2e.py -v
```

Expected: 6 PASS.

- [ ] **Step 3: 전체 테스트 일괄 실행 — regression 없음 확인**

```bash
.venv/bin/pytest tests/test_storyboarder/ -v
```

Expected: 모두 통과 (test_config 9 + test_extract 10 + test_validate 10 + test_generate 8 + test_output 5 + test_cli 8 + test_e2e 6 = 56 PASS).

- [ ] **Step 4: 다른 stage 테스트 회귀 없음 확인**

```bash
.venv/bin/pytest tests/ -q
```

Expected: 기존 stage 0~3 테스트 + stage 4 테스트 모두 통과.

- [ ] **Step 5: Commit**

```bash
git add tests/test_storyboarder/test_e2e.py
git commit -m "test(stage4): 전체 파이프라인 e2e 통합"
```

---

## Task 9: README.md (CLAUDE.md 룰 — 각 stage 폴더는 README.md를 가진다)

**Files:**
- Create: `src/yt_storyboarder/README.md`

- [ ] **Step 1: `src/yt_storyboarder/README.md` 작성**

```markdown
# yt_storyboarder — Stage 4: script.md → 씬별 영어 이미지 프롬프트

Stage 2 의 `script.md` 를 입력으로 받아, Claude CLI 한 번 호출로 **씬별 영어 이미지 프롬프트가 담긴 `storyboard.json`** 을 만든다. Stage 5 (이미지/영상 생성) 가 이 JSON 을 받아 Flux/Midjourney 같은 이미지 모델을 호출한다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `script.md` 경로 (Stage 2 출력) |
| **출력 디렉토리** | `output/stage4/<safe_brief_id>/` |
| **출력 파일** | `storyboard.json`, `meta.json`, `inputs/script_snapshot.md` |
| **stdout** | 씬 수 / target_type / aspect_ratio / cache·retry 상태 / global_style 발췌 / 저장 경로 |
| **외부 의존** | `claude` CLI (PATH 에 있어야 함) — `yt_benchmarker.claude_runner` 재사용 |
| **캐시** | `data/stage4_cache.db` — `storyboard_oneshot` 네임스페이스, 7일 TTL |

`storyboard.json` 형식 규약 (`validate.py` 의 `StoryboardFormatError` 가 강제):
- top-level: `schema_version`, `brief_id`, `aspect_ratio`, `global_style`, `scenes`
- 각 scene: `scene_idx`, `label`, `duration_s`, `visual_hint_ko`, `image_prompt`
- `scenes[].scene_idx` 는 script.md 의 `## Scene N` 과 1:1 일치
- `image_prompt` 는 영어, 빈 문자열 금지
- `aspect_ratio` 는 `target_type` 으로부터 자동 결정 (`short` → `9:16`, 그 외 → `16:9`)

## 모듈 구조

```
yt_storyboarder/
├── cli.py        # entry point: yt-storyboarder. 오케스트레이션, exit code 분기
├── config.py     # VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 정규식, aspect 매핑
├── extract.py    # script.md → ScriptDoc/SceneEntry 파싱 (ScriptParseError)
├── generate.py   # Claude CLI 호출 + 마커 추출 + 캐시 + 통합 retry 1회 (OutputMarkerError)
├── validate.py   # storyboard JSON 형식 검증 (StoryboardFormatError)
├── output.py     # storyboard.json / meta.json / inputs/script_snapshot.md 저장
└── prompts/
    ├── system.md     # Claude system prompt (한 → 영 production prompt 변환 규약)
    └── user.md.tmpl  # ScriptDoc 을 채워 넣는 템플릿
```

## 실행 방법

```bash
# 기본
yt-storyboarder output/stage2/<run_dir>/script.md

# 캐시 무시
yt-storyboarder output/stage2/<run_dir>/script.md --no-cache

# 출력 위치 / 캐시 DB override
yt-storyboarder output/stage2/<run_dir>/script.md --output-dir ./tmp/sb --cache-db ./tmp/c.db
```

CLI 주요 옵션:
- `script_path` (positional, 필수) — Stage 2 `script.md` 경로
- `--output-dir DIR` (기본 `output/stage4`)
- `--no-cache` — 캐시 read·write 모두 skip (강제 재호출)
- `--cache-db PATH` — 캐시 DB 경로 override

## 현재 상태 / 제약

- **POC 완료** — 3씬 mini fixture 와 6씬 실제 stage 2 산출물(`주식-투자--20260508-083540`) 둘 다로 통합 검증.
- **이미지 프롬프트만** — 비디오 클립 / 차트 데이터 / 인물 모션 별도 자산 타입은 모두 향후 확장. Stage 6 Remotion 이 Ken Burns + 한글 텍스트 오버레이 + 차트 합성을 담당.
- **씬당 이미지 1장 고정** — duration_s 와 무관하게 한 마스터샷.
- **영어 프롬프트** — 한글 텍스트는 이미지에 굽지 않음 (`no text or captions in image`). 한글 자막은 Stage 6 Remotion 별도 레이어로.
- **통합 retry 1회** — 마커 추출 → JSON 파싱 → 형식 검증 중 어디서든 실패하면 같은 호출을 한 번 더. 두 번째도 실패 시 exit 2.
- **brief_id → 디렉토리명** — `output.save_result` 가 `[^\w._-]` → `_` 치환. 같은 brief_id 로 다시 돌리면 덮어쓴다.
- **다음 stage** — Stage 5 (이미지 생성) 가 `storyboard.json` 을 입력으로 받는다. 위 형식 규약을 변경할 땐 반드시 README + spec + Stage 5 호환성 같이 점검.
```

- [ ] **Step 2: Commit**

```bash
git add src/yt_storyboarder/README.md
git commit -m "docs(stage4): README — 사용 설명 + 입출력 계약"
```

---

## Task 10: 수동 통합 테스트 (실 Claude CLI) + ARCHITECTURE 갱신

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- (Optional) Create: `output/stage4/주식-투자--20260508-083540/` (실 통합 결과, gitignore 됨)

- [ ] **Step 1: 사전 점검 — Claude CLI 가 PATH 에 있는지**

```bash
which claude && claude --version
```

Expected: `claude` 의 절대 경로 + 버전 출력. 없으면 사용자에게 [Claude Code CLI 설치](https://docs.anthropic.com/claude/docs/claude-code) 안내하고 이 task 는 보류.

- [ ] **Step 2: 실제 stage 2 산출물로 한 번 실행**

```bash
.venv/bin/yt-storyboarder output/stage2/주식-투자--20260508-083540/script.md
```

Expected stdout:
```
🎨 Stage 4 시작 — input: output/stage2/주식-투자--20260508-083540/script.md
   brief_id: 주식-투자--20260508-083540
   씬 수:   6 · target_type: short · aspect_ratio: 9:16
🤖 Claude CLI 호출 중... ✓ (cache_hit=False, retry=0)
✅ JSON 검증 통과 — global_style + 6 scenes
...
💾 Saved: output/stage4/주식-투자--20260508-083540/
```

성공 조건:
- exit 0
- `output/stage4/주식-투자--20260508-083540/storyboard.json` 생성
- 6씬 모두 `image_prompt` 채워짐
- `aspect_ratio == "9:16"`
- `global_style` 이 brief 의 톤(긴장감 있는 경고형, 다크 네이비/크림슨)을 반영

- [ ] **Step 3: 결과를 사람이 직접 검수**

```bash
cat output/stage4/주식-투자--20260508-083540/storyboard.json | head -80
```

체크리스트:
- 모든 `image_prompt` 가 영어 (한국어 단어 다수 섞이면 prompts/system.md 보강 검토)
- `image_prompt` 마지막에 `, no text or captions in image` 가 들어 있음
- `global_style` 이 한 문단 (≤ 60 단어)
- 같은 영상 안에서 일관된 색채/조명 키워드가 반복됨 (예: "dark navy", "crimson", "9:16 vertical")
- `visual_hint_ko` 가 원본 한국어 그대로 보존

만약 결과 품질이 낮으면 — `prompts/system.md` 의 규약을 보강하고 Task 4 의 commit 를 보강 (별도 commit `fix(stage4): system prompt 보강`).

- [ ] **Step 4: 두 번째 실행으로 캐시 hit 확인**

```bash
.venv/bin/yt-storyboarder output/stage2/주식-투자--20260508-083540/script.md
```

Expected: `cache_hit=True`, retry=0. Claude CLI 가 호출되지 않으므로 즉시 종료.

- [ ] **Step 5: docs/ARCHITECTURE.md 갱신**

`docs/ARCHITECTURE.md` 의 Stage 4 상태를 `📋 계획` → `✅ 완료` 로 변경. 구체적으로:

1. `subgraph DONE["✅ 완료"]` 안에 Stage 4 노드 추가 — 위치는 S2 다음:
```mermaid
S4["<b>Stage 4: 스토리보드</b><br/>yt-storyboarder<br/>script → 씬별 image_prompt JSON"]
```
2. `subgraph PLANNED` 에서 Stage 4 노드 제거.
3. classDef 재할당: `class S0,S1,S2,S3,S4 doneStyle` (S4 추가).
4. 단계별 상세 표에서 Stage 4 행을 `✅ 완료` 로, 기술 셀을 `Claude CLI` 로, 입력 셀을 `Stage 2 script.md` 로 갱신.
5. "현재 상황 — 어디까지 와 있나" 섹션에 새 절 추가:

```markdown
### ✅ Stage 4 완료 (2026-05-08)

`yt_storyboarder` 패키지:
- Stage 2 `script.md` → 씬별 영어 `image_prompt` 가 담긴 `storyboard.json` 생성
- Claude CLI oneshot, 마커 추출 + JSON parse + 형식 검증 통합 retry 1회
- `script_hash` 단일 키 SQLite 캐시 (7일 TTL)
- 자동 테스트 56 PASS + 실제 통합 검증 (주식-투자 brief 6씬, 모두 영어 prompt + 9:16 일관)
```

6. "🔜 다음" 섹션을 Stage 5 로 이동 — Stage 5 (이미지 + 영상 생성) 를 다음 후보로 표기.

- [ ] **Step 6: Commit**

```bash
git add docs/ARCHITECTURE.md
git commit -m "docs(arch): Stage 4 yt-storyboarder 완료 반영"
```

- [ ] **Step 7: 최종 sanity — 전체 테스트 + smoke**

```bash
.venv/bin/pytest tests/ -q && \
.venv/bin/yt-storyboarder --help > /dev/null && \
echo "ALL GREEN"
```

Expected: 모든 테스트 통과 + `ALL GREEN` 출력.

---

## 완료 기준

- [ ] Task 1–9 commit 완료 (각 atomic commit)
- [ ] Task 10 의 수동 통합 + ARCHITECTURE 갱신 commit 완료
- [ ] `tests/` 전체 통과 (stage 0~4)
- [ ] `output/stage4/주식-투자--20260508-083540/storyboard.json` 가 사람 검수 통과
- [ ] `src/yt_storyboarder/README.md` 가 코드 동작과 일치
