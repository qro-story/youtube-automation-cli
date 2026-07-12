# Stage 2: 대본 작성기 (`yt-scriptwriter`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 1이 생성한 brief.json을 입력으로 받아, Claude CLI로 한 번에 (oneshot) 씬 단위 마크다운 대본 (`script.md`)을 생성하는 Python CLI 도구를 만든다. 출력은 사람이 검수 가능한 self-contained 마크다운 + 머신 친화 메타 (`meta.json`).

**Architecture:** 단방향 파이프라인 — `brief 로드/검증 → 캐시 확인 → Claude CLI oneshot 호출 → 마커 추출 → 형식 검증 → traceability 헤더 부착 → 결과 저장`. 각 모듈은 의존성 주입을 받는 순수 함수. `yt_benchmarker.claude_runner`와 `yt_scraper.cache.Cache`를 재사용. `--strategy` 플래그로 향후 `per_scene` / `hybrid` 추가 가능 (지금은 `oneshot` 만 구현).

**Tech Stack:** Python 3.10+, Claude CLI (subprocess), pytest, SQLite (Stage 0 Cache 재사용).

**Spec:** [docs/specs/2026-05-07-stage2-scriptwriter-design.md](../specs/2026-05-07-stage2-scriptwriter-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | yt-scriptwriter entry point 추가 (수정) | +1 |
| `src/yt_scriptwriter/__init__.py` | 버전 export | ~3 |
| `src/yt_scriptwriter/config.py` | TTL, 경로, version, 길이 가이드 상수 | ~40 |
| `src/yt_scriptwriter/prompts/system.md` | system prompt | ~30 |
| `src/yt_scriptwriter/prompts/user.md.tmpl` | user prompt 템플릿 | ~25 |
| `src/yt_scriptwriter/render.py` | traceability 헤더 + 형식 검증 + scene meta 추출 | ~120 |
| `src/yt_scriptwriter/generate.py` | input hash + prompt 렌더 + claude 호출 + 캐싱 + strategy dispatch | ~150 |
| `src/yt_scriptwriter/output.py` | 디렉토리 생성 + script.md/meta.json/brief snapshot 저장 | ~70 |
| `src/yt_scriptwriter/cli.py` | argparse + brief 로드/검증 + 오케스트레이션 + stdout 요약 | ~150 |
| `tests/test_scriptwriter/test_render.py` | render 모듈 단위 테스트 | ~140 |
| `tests/test_scriptwriter/test_generate.py` | generate 모듈 단위 테스트 (claude/cache mock) | ~180 |
| `tests/test_scriptwriter/test_output.py` | output 모듈 단위 테스트 (tmp_path) | ~70 |
| `tests/test_scriptwriter/test_cli.py` | CLI 인자 파싱 + brief 로드 검증 | ~100 |
| `tests/test_scriptwriter/test_e2e.py` | 전체 파이프라인 통합 테스트 (claude mock) | ~150 |
| `tests/test_scriptwriter/fixtures/brief_sample.json` | Stage 1 brief.json 형식 fixture | ~80 |
| `tests/test_scriptwriter/fixtures/claude_response_sample.md` | Claude 응답 fixture (`<output>...</output>`) | ~50 |

**참고**: `yt_scriptwriter`는 `yt_benchmarker.claude_runner` (subprocess wrapper)와 `yt_scraper.cache.Cache` (SQLite TTL)를 import 해서 재사용. 같은 monorepo 내 import는 OK.

---

## Task 1: 패키지 스캐폴드 + config

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_scriptwriter/__init__.py`
- Create: `src/yt_scriptwriter/config.py`
- Create: `src/yt_scriptwriter/prompts/__init__.py`
- Create: `tests/test_scriptwriter/__init__.py`
- Create: `tests/test_scriptwriter/fixtures/__init__.py`
- Create: `tests/test_scriptwriter/test_config.py`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_scriptwriter/prompts \
         tests/test_scriptwriter/fixtures
```

- [ ] **Step 2: `src/yt_scriptwriter/__init__.py` 작성**

```python
"""yt-scriptwriter — Stage 2: brief.json → script.md."""

__version__ = "0.1.0"
```

- [ ] **Step 3: `src/yt_scriptwriter/config.py` 작성**

```python
"""yt-scriptwriter 상수: TTL, 경로, version, 길이 가이드."""

from datetime import timedelta
from pathlib import Path

from yt_scriptwriter import __version__

VERSION = __version__

# 캐시
CACHE_DB_PATH = Path("data/stage2_cache.db")

CACHE_TTL = {
    "script_oneshot": timedelta(days=7),
}

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage2")

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 300
CLAUDE_RETRIES = 1

# 길이 가이드 (한국어 발화 속도)
KOREAN_CHARS_PER_SECOND_LOW = 4
KOREAN_CHARS_PER_SECOND_HIGH = 5

# 트레이서빌리티 헤더 패턴 (regex)
TRACEABILITY_PATTERN = (
    r"^<!--\s*yt-scriptwriter@(?P<version>[\w\d.-]+)\s*/\s*"
    r"brief:\s*(?P<brief_id>[\w\d._-]+)\s*/\s*"
    r"generated:\s*(?P<generated_at>[\d\-T:Z+.]+)\s*-->$"
)

# 씬 메타 주석 패턴 (regex)
SCENE_META_PATTERN = (
    r"^<!--\s*duration_s:\s*(?P<duration_s>\d+)"
    r"(?:,\s*visual_hint:\s*(?P<visual_hint>[^>]+?))?\s*-->$"
)
```

- [ ] **Step 4: 빈 `__init__.py` 들 작성**

```bash
touch src/yt_scriptwriter/prompts/__init__.py
touch tests/test_scriptwriter/__init__.py
touch tests/test_scriptwriter/fixtures/__init__.py
```

- [ ] **Step 5: `tests/test_scriptwriter/test_config.py` 작성 (failing)**

```python
"""yt_scriptwriter.config 상수 sanity 테스트."""

from datetime import timedelta

from yt_scriptwriter import config


def test_version_is_string() -> None:
    assert isinstance(config.VERSION, str)
    assert len(config.VERSION) > 0


def test_cache_ttl_has_oneshot() -> None:
    assert "script_oneshot" in config.CACHE_TTL
    assert isinstance(config.CACHE_TTL["script_oneshot"], timedelta)


def test_default_output_dir_is_path() -> None:
    assert config.DEFAULT_OUTPUT_DIR.parts[-1] == "stage2"


def test_traceability_pattern_matches_sample() -> None:
    import re
    sample = "<!-- yt-scriptwriter@0.1.0 / brief: ai-news-20260507-103000 / generated: 2026-05-07T11:00:00Z -->"
    m = re.match(config.TRACEABILITY_PATTERN, sample)
    assert m is not None
    assert m.group("version") == "0.1.0"
    assert m.group("brief_id") == "ai-news-20260507-103000"


def test_scene_meta_pattern_matches_sample() -> None:
    import re
    sample = "<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 -->"
    m = re.match(config.SCENE_META_PATTERN, sample)
    assert m is not None
    assert m.group("duration_s") == "8"
    assert "GPT-5" in m.group("visual_hint")
```

- [ ] **Step 6: pyproject.toml 수정**

기존 `[project.scripts]` 블록은 그대로 두고, 마지막에 한 줄만 추가:

```toml
[project.scripts]
yt-scraper = "yt_scraper.cli:main"
yt-benchmarker = "yt_benchmarker.cli:main"
yt-scriptwriter = "yt_scriptwriter.cli:main"
```

- [ ] **Step 7: 패키지 재설치**

```bash
pip install -e ".[dev]" --quiet
```

Expected: 재설치 성공 (yt-scriptwriter 진입점은 cli.py 가 아직 없으니 호출 시 ImportError — 이건 다음 task에서 해결)

- [ ] **Step 8: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_config.py -v
```

Expected: 5 PASS

- [ ] **Step 9: 커밋**

```bash
git add pyproject.toml src/yt_scriptwriter tests/test_scriptwriter
git commit -m "$(cat <<'EOF'
chore(scriptwriter): yt_scriptwriter 패키지 스캐폴드 + config

- src/yt_scriptwriter/{__init__,config,prompts/}.py 추가
- TTL, 경로, version 상수 + 형식 검증용 regex 패턴 정의
- pyproject.toml [project.scripts] 에 yt-scriptwriter entry point 추가
- tests/test_scriptwriter 골격 + config sanity 테스트 5개

cli.py 등 후속 모듈은 다음 task에서 구현.
EOF
)"
```

---

## Task 2: prompts 템플릿

**Files:**
- Create: `src/yt_scriptwriter/prompts/system.md`
- Create: `src/yt_scriptwriter/prompts/user.md.tmpl`
- Create: `tests/test_scriptwriter/test_prompts.py`

- [ ] **Step 1: `src/yt_scriptwriter/prompts/system.md` 작성**

```markdown
당신은 YouTube 영상 대본 작가다. Stage 1이 생성한 다음 영상 brief를 받아, 사람이 검수하고 Stage 3(TTS)·4(스토리보드)·7(썸네일)이 그대로 받아 쓸 수 있는 씬 단위 마크다운 대본을 작성한다.

## 입력 (brief.json)

- `video_proposal.title_primary`: 영상 제목
- `video_proposal.hook_first_5s`: 첫 5초 후킹 멘트 (Scene 1 본문에 가깝게 반영)
- `video_proposal.topic_angle`: 영상의 각도/관점
- `video_proposal.target_length_seconds`: 목표 길이 (초)
- `video_proposal.target_type`: long / short
- `video_proposal.style_tone`: 영상 톤
- `structure[]`: 씬 구성 — 각 항목은 {section, duration_s, content}
- `key_talking_points[]`: 주요 메시지

## 출력 형식 (엄수)

- `# H1` 한 줄: brief.video_proposal.title_primary 그대로
- 그 다음 빈 줄
- 영상 단위 메타 주석: `<!-- target_length_s: ..., target_type: ..., style_tone: ... -->`
- structure[] 의 각 항목마다:
  - `## Scene N — <section_name>` 헤더 (N은 1부터)
  - 바로 다음 라인 (빈 줄 X) 에 씬 메타 주석: `<!-- duration_s: ..., visual_hint: ... -->`
  - 빈 줄 후 자연스러운 한국어 본문 (호흡 단위 줄바꿈)
- 마지막에 응답 전체를 `<output>` ~ `</output>` 마커로 감쌀 것. 마커 밖에는 어떤 텍스트도 출력하지 말 것.

## 길이 가이드

한국어 발화 속도는 1초 ≈ 4~5자. target X초면 4X~5X자가 적절. 정확하지 않아도 좋으나 ±20% 이내를 목표로.

## 톤

style_tone 을 본문 어휘/문장 길이/마무리에 반영. 차분한 톤이면 단정하게, 음모론 톤이면 호기심을 자극하는 단어 선택.
```

- [ ] **Step 2: `src/yt_scriptwriter/prompts/user.md.tmpl` 작성**

```markdown
다음 brief를 바탕으로 씬 단위 마크다운 대본을 작성하시오.

## brief.json

```json
{brief_json}
```

## 출력 예시 (구조 참고용)

```markdown
# {sample_title}

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 + 자막 임팩트 -->

(첫 5초 후킹 멘트 본문)

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

(인트로 본문)

...
```

응답은 `<output>` ~ `</output>` 마커로 감쌀 것.
```

- [ ] **Step 3: `tests/test_scriptwriter/test_prompts.py` 작성 (failing)**

```python
"""prompts/ 디렉토리의 system.md / user.md.tmpl 존재 + 형식 sanity 테스트."""

from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parents[2] / "src" / "yt_scriptwriter" / "prompts"


def test_system_prompt_exists() -> None:
    p = PROMPTS_DIR / "system.md"
    assert p.exists()
    text = p.read_text(encoding="utf-8")
    assert "<output>" in text
    assert "씬 단위 마크다운" in text


def test_user_prompt_template_exists() -> None:
    p = PROMPTS_DIR / "user.md.tmpl"
    assert p.exists()
    text = p.read_text(encoding="utf-8")
    assert "{brief_json}" in text
    assert "{sample_title}" in text
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_prompts.py -v
```

Expected: 2 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/yt_scriptwriter/prompts tests/test_scriptwriter/test_prompts.py
git commit -m "feat(scriptwriter): system/user 프롬프트 템플릿 추가"
```

---

## Task 3: render 모듈 (헤더 + 형식 검증 + scene 메타 추출)

**Files:**
- Create: `src/yt_scriptwriter/render.py`
- Create: `tests/test_scriptwriter/test_render.py`

- [ ] **Step 1: `tests/test_scriptwriter/test_render.py` 작성 (모두 failing)**

```python
"""yt_scriptwriter.render 단위 테스트."""

import pytest

from yt_scriptwriter import render
from yt_scriptwriter.render import ScriptFormatError


SAMPLE_MARKDOWN_BODY = """# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 -->

지금부터 5분 안에...

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

OpenAI 가...
"""

SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "video_proposal": {
        "title_primary": "GPT-5 출시 시점 분석",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한 정보 전달",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Intro", "duration_s": 30, "content": "..."},
    ],
}


def test_add_traceability_header_prepends_comment() -> None:
    out = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="ai-news-20260507-103000",
        generated_at="2026-05-07T11:00:00Z",
    )
    first_line, _, rest = out.partition("\n")
    assert first_line.startswith("<!-- yt-scriptwriter@0.1.0")
    assert "brief: ai-news-20260507-103000" in first_line
    assert "generated: 2026-05-07T11:00:00Z" in first_line
    # 두 번째 라인은 빈 줄
    assert rest.startswith("\n")
    assert SAMPLE_MARKDOWN_BODY.strip() in out


def test_validate_normal_script_passes() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="ai-news-20260507-103000",
        generated_at="2026-05-07T11:00:00Z",
    )
    # raises 면 fail
    render.validate_script_format(full, SAMPLE_BRIEF)


def test_validate_missing_traceability_raises() -> None:
    with pytest.raises(ScriptFormatError, match="traceability"):
        render.validate_script_format(SAMPLE_MARKDOWN_BODY, SAMPLE_BRIEF)


def test_validate_missing_h1_raises() -> None:
    body_no_h1 = SAMPLE_MARKDOWN_BODY.replace("# GPT-5 출시 시점 분석\n", "")
    full = render.add_traceability_header(
        body_no_h1, version="0.1.0",
        brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    with pytest.raises(ScriptFormatError, match="H1"):
        render.validate_script_format(full, SAMPLE_BRIEF)


def test_validate_scene_count_mismatch_raises() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0",
        brief_id="x",
        generated_at="2026-05-07T11:00:00Z",
    )
    brief_3_scenes = {
        **SAMPLE_BRIEF,
        "structure": [
            {"section": "A", "duration_s": 1, "content": ""},
            {"section": "B", "duration_s": 1, "content": ""},
            {"section": "C", "duration_s": 1, "content": ""},
        ],
    }
    with pytest.raises(ScriptFormatError, match="Scene 헤더 개수"):
        render.validate_script_format(full, brief_3_scenes)


def test_validate_missing_scene_meta_raises() -> None:
    body_no_meta = SAMPLE_MARKDOWN_BODY.replace(
        "## Scene 1 — Hook\n<!-- duration_s: 8, visual_hint: 클로즈업 -->\n",
        "## Scene 1 — Hook\n",
    )
    full = render.add_traceability_header(
        body_no_meta, version="0.1.0",
        brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    with pytest.raises(ScriptFormatError, match="씬 메타 주석"):
        render.validate_script_format(full, SAMPLE_BRIEF)


def test_parse_scene_durations_returns_ints() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0", brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    durations = render.parse_scene_durations(full)
    assert durations == [8, 30]


def test_count_chars_excludes_markdown_meta() -> None:
    full = render.add_traceability_header(
        SAMPLE_MARKDOWN_BODY,
        version="0.1.0", brief_id="x", generated_at="2026-05-07T11:00:00Z"
    )
    n = render.count_body_chars(full)
    # 본문만: "지금부터 5분 안에..." + "OpenAI 가..." → 헤더/주석 제외
    assert 5 < n < 50  # 본문은 짧지만 0보다 크고 헤더 노이즈 X
```

- [ ] **Step 2: 테스트 실행 (실패 확인)**

```bash
pytest tests/test_scriptwriter/test_render.py -v
```

Expected: ImportError 또는 8 FAIL

- [ ] **Step 3: `src/yt_scriptwriter/render.py` 구현**

```python
"""script.md 렌더 + 형식 검증 + 씬 메타 추출."""

import re

from yt_scriptwriter.config import (
    SCENE_META_PATTERN,
    TRACEABILITY_PATTERN,
)


class ScriptFormatError(ValueError):
    """script.md 형식 규약 위반."""


def add_traceability_header(
    body: str,
    version: str,
    brief_id: str,
    generated_at: str,
) -> str:
    """첫 줄에 yt-scriptwriter trace 주석 + 빈 줄 + 본문."""
    header = (
        f"<!-- yt-scriptwriter@{version} / "
        f"brief: {brief_id} / "
        f"generated: {generated_at} -->"
    )
    return f"{header}\n\n{body.lstrip()}"


def validate_script_format(markdown: str, brief: dict) -> None:
    """script.md 의 형식 규약을 검증. 위반 시 ScriptFormatError."""
    lines = markdown.splitlines()
    if not lines:
        raise ScriptFormatError("script.md 가 비어 있다")

    # 1. 첫 줄 traceability
    if not re.match(TRACEABILITY_PATTERN, lines[0]):
        raise ScriptFormatError(
            f"첫 줄이 traceability 주석 형식이 아니다: {lines[0]!r}"
        )

    # 2. H1 정확히 1개
    h1_lines = [ln for ln in lines if ln.startswith("# ") and not ln.startswith("## ")]
    if len(h1_lines) != 1:
        raise ScriptFormatError(f"H1 헤더는 정확히 1개여야 하는데 {len(h1_lines)}개 발견")

    # 3. Scene 헤더 개수 = brief.structure 길이
    expected_count = len(brief.get("structure", []))
    scene_lines = [
        i for i, ln in enumerate(lines) if ln.startswith("## Scene ")
    ]
    if len(scene_lines) != expected_count:
        raise ScriptFormatError(
            f"Scene 헤더 개수 mismatch: 마크다운 {len(scene_lines)}개 vs "
            f"brief {expected_count}개"
        )

    # 4. 각 Scene 헤더의 다음 라인이 메타 주석
    for idx in scene_lines:
        if idx + 1 >= len(lines):
            raise ScriptFormatError(f"Scene 헤더({lines[idx]!r}) 다음 라인 없음")
        next_line = lines[idx + 1]
        if not re.match(SCENE_META_PATTERN, next_line):
            raise ScriptFormatError(
                f"씬 메타 주석이 헤더 다음 라인에 없다: {next_line!r}"
            )


def parse_scene_durations(markdown: str) -> list[int]:
    """각 Scene 메타 주석에서 duration_s 추출."""
    out: list[int] = []
    for line in markdown.splitlines():
        m = re.match(SCENE_META_PATTERN, line)
        if m:
            out.append(int(m.group("duration_s")))
    return out


def count_body_chars(markdown: str) -> int:
    """본문 (헤더/메타 주석 제외) 글자 수 카운트.

    공백·줄바꿈은 제외해 의미 있는 글자 수만 센다.
    """
    n = 0
    for line in markdown.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            continue
        if stripped.startswith("<!--") and stripped.endswith("-->"):
            continue
        # 공백/탭 제외 글자 수
        n += sum(1 for ch in stripped if not ch.isspace())
    return n
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_render.py -v
```

Expected: 8 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/yt_scriptwriter/render.py tests/test_scriptwriter/test_render.py
git commit -m "feat(scriptwriter): render 모듈 (헤더 부착 + 형식 검증)"
```

---

## Task 4: generate 모듈 (oneshot strategy + 캐싱 + 재시도)

**Files:**
- Create: `src/yt_scriptwriter/generate.py`
- Create: `tests/test_scriptwriter/test_generate.py`

- [ ] **Step 1: `tests/test_scriptwriter/test_generate.py` 작성 (모두 failing)**

```python
"""yt_scriptwriter.generate 단위 테스트 — claude/cache mock."""

from unittest.mock import patch

import pytest

from yt_scriptwriter import generate


SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {
        "title_primary": "GPT-5 출시 시점 분석",
        "hook_first_5s": "지금부터 5분 안에...",
        "topic_angle": "출시 지연 이유",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한 정보 전달",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Intro", "duration_s": 30, "content": "..."},
    ],
    "key_talking_points": ["내부 leak 정황"],
}


SAMPLE_CLAUDE_RESPONSE = """OK, 작성합니다.

<output>
# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유.
</output>"""


class FakeCache:
    """Cache 인터페이스 호환 in-memory mock."""

    def __init__(self) -> None:
        self.store: dict[tuple[str, str], dict] = {}

    def get(self, namespace: str, key: str) -> dict | None:
        return self.store.get((namespace, key))

    def set(self, namespace: str, key: str, value: dict, ttl) -> None:
        self.store[(namespace, key)] = value


def test_input_hash_deterministic() -> None:
    h1 = generate.input_hash(SAMPLE_BRIEF)
    h2 = generate.input_hash(SAMPLE_BRIEF)
    assert h1 == h2
    assert len(h1) == 64  # sha256 hex


def test_input_hash_changes_on_brief_change() -> None:
    h1 = generate.input_hash(SAMPLE_BRIEF)
    brief2 = {**SAMPLE_BRIEF, "source_query": "다른 검색어"}
    h2 = generate.input_hash(brief2)
    assert h1 != h2


def test_extract_output_marker_normal() -> None:
    md = generate.extract_output_marker(SAMPLE_CLAUDE_RESPONSE)
    assert md.startswith("# GPT-5 출시 시점 분석")
    assert "## Scene 2" in md


def test_extract_output_marker_missing_raises() -> None:
    with pytest.raises(generate.OutputMarkerError):
        generate.extract_output_marker("응답에 마커 없음")


def test_render_user_prompt_includes_brief() -> None:
    rendered = generate.render_user_prompt(SAMPLE_BRIEF)
    assert "GPT-5 출시 시점 분석" in rendered
    assert "ai-news-20260507-103000" in rendered or "AI 뉴스" in rendered


def test_generate_oneshot_calls_claude_and_returns(monkeypatch) -> None:
    cache = FakeCache()
    captured: dict = {}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        captured["prompt"] = prompt
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert md.startswith("<!-- yt-scriptwriter@")
    assert "## Scene 1" in md
    assert meta["scene_count"] == 2
    assert meta["duration_seconds_sum"] == 38
    assert meta["cache_hit"] is False
    assert "GPT-5 출시 시점 분석" in captured["prompt"]


def test_generate_oneshot_caches_result(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    # 1차 호출
    generate.generate_script(SAMPLE_BRIEF, cache=cache)
    # 2차 호출 (cache hit)
    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert call_count["n"] == 1, "2차 호출은 캐시 hit 여야 한다"
    assert meta["cache_hit"] is True


def test_generate_oneshot_skip_cache_bypasses(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    generate.generate_script(SAMPLE_BRIEF, cache=cache)
    generate.generate_script(SAMPLE_BRIEF, cache=cache, skip_cache=True)

    assert call_count["n"] == 2


def test_generate_strategy_per_scene_raises() -> None:
    with pytest.raises(NotImplementedError, match="per_scene"):
        generate.generate_script(SAMPLE_BRIEF, cache=FakeCache(), strategy="per_scene")


def test_generate_strategy_hybrid_raises() -> None:
    with pytest.raises(NotImplementedError, match="hybrid"):
        generate.generate_script(SAMPLE_BRIEF, cache=FakeCache(), strategy="hybrid")


def test_generate_oneshot_retries_on_marker_missing(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        if call_count["n"] == 1:
            return "응답에 마커 없음"
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert call_count["n"] == 2
    assert "## Scene 1" in md


def test_generate_oneshot_fails_after_retry(monkeypatch) -> None:
    cache = FakeCache()

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        return "응답에 마커 없음"

    monkeypatch.setattr(generate, "call_claude", fake_call)

    with pytest.raises(generate.OutputMarkerError):
        generate.generate_script(SAMPLE_BRIEF, cache=cache)
```

- [ ] **Step 2: 테스트 실행 (실패 확인)**

```bash
pytest tests/test_scriptwriter/test_generate.py -v
```

Expected: ImportError 또는 12 FAIL

- [ ] **Step 3: `src/yt_scriptwriter/generate.py` 구현**

```python
"""script.md 생성 — Claude CLI oneshot 호출 + 캐싱 + strategy dispatch."""

import hashlib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from yt_benchmarker.claude_runner import call_claude
from yt_scriptwriter import config, render

Strategy = Literal["oneshot", "per_scene", "hybrid"]

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"


class OutputMarkerError(RuntimeError):
    """Claude 응답에 <output>...</output> 마커가 없다."""


def input_hash(brief: dict) -> str:
    """brief 의 정렬된 JSON 직렬화 SHA256 hex digest."""
    canonical = json.dumps(brief, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def extract_output_marker(response: str) -> str:
    """<output>...</output> 사이 마크다운 추출."""
    m = re.search(r"<output>\s*(.+?)\s*</output>", response, re.DOTALL)
    if not m:
        raise OutputMarkerError("응답에 <output>...</output> 마커가 없다")
    return m.group(1).strip()


def _load_prompts() -> tuple[str, str]:
    system = (PROMPTS_DIR / "system.md").read_text(encoding="utf-8")
    user_tmpl = (PROMPTS_DIR / "user.md.tmpl").read_text(encoding="utf-8")
    return system, user_tmpl


def render_user_prompt(brief: dict) -> str:
    """user.md.tmpl 렌더 — brief_json + sample_title 치환."""
    _, user_tmpl = _load_prompts()
    return user_tmpl.format(
        brief_json=json.dumps(brief, ensure_ascii=False, indent=2),
        sample_title=brief.get("video_proposal", {}).get(
            "title_primary", "<제목>"
        ),
    )


def _build_prompt(brief: dict, strengthen: bool = False) -> str:
    """system + user prompt 결합. strengthen=True 면 마커 강조 안내 추가."""
    system, _ = _load_prompts()
    user = render_user_prompt(brief)
    parts = [system, "", user]
    if strengthen:
        parts.append(
            "\n\n[중요] 이전 응답이 <output> 마커 없이 왔다. 반드시 응답 전체를 "
            "<output> 와 </output> 마커로 감싸라."
        )
    return "\n\n".join(parts)


def _compute_meta(
    brief: dict,
    markdown: str,
    *,
    cache_hit: bool,
    input_hash_value: str,
) -> dict:
    durations = render.parse_scene_durations(markdown)
    duration_sum = sum(durations)
    target_length = brief.get("video_proposal", {}).get("target_length_seconds", 0)
    delta_pct = (
        round((duration_sum - target_length) / target_length * 100, 1)
        if target_length
        else None
    )
    return {
        "brief_id": brief.get("brief_id"),
        "generated_at": datetime.now(timezone.utc).isoformat().replace(
            "+00:00", "Z"
        ),
        "yt_scriptwriter_version": config.VERSION,
        "strategy": "oneshot",
        "scene_count": len(durations),
        "duration_seconds_sum": duration_sum,
        "char_count": render.count_body_chars(markdown),
        "target_length_s": target_length,
        "length_delta_pct": delta_pct,
        "cache_hit": cache_hit,
        "input_hash": input_hash_value,
    }


def _generate_oneshot(
    brief: dict,
    cache,
    skip_cache: bool,
) -> tuple[str, dict]:
    h = input_hash(brief)
    cache_ns = "script_oneshot"

    if not skip_cache:
        cached = cache.get(cache_ns, h)
        if cached is not None:
            md = cached["markdown"]
            meta = {**cached["meta"], "cache_hit": True}
            return md, meta

    # Claude 호출 (1회 + 마커 누락 시 재시도 1회)
    last_err: Exception | None = None
    response = ""
    for attempt in range(config.CLAUDE_RETRIES + 1):
        prompt = _build_prompt(brief, strengthen=(attempt > 0))
        response = call_claude(prompt, timeout_s=config.CLAUDE_TIMEOUT_S)
        try:
            body = extract_output_marker(response)
            break
        except OutputMarkerError as e:
            last_err = e
            continue
    else:
        raise OutputMarkerError(
            f"마커 누락 재시도 후에도 실패: 마지막 응답={response[:500]!r}"
        ) from last_err

    # traceability 헤더 부착 + 형식 검증
    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    full_md = render.add_traceability_header(
        body,
        version=config.VERSION,
        brief_id=brief.get("brief_id", "unknown"),
        generated_at=generated_at,
    )
    render.validate_script_format(full_md, brief)

    meta = _compute_meta(
        brief, full_md, cache_hit=False, input_hash_value=h
    )

    if not skip_cache:
        cache.set(
            cache_ns, h,
            {"markdown": full_md, "meta": meta},
            config.CACHE_TTL["script_oneshot"],
        )

    return full_md, meta


def generate_script(
    brief: dict,
    cache,
    strategy: Strategy = "oneshot",
    skip_cache: bool = False,
) -> tuple[str, dict]:
    """brief → (script_markdown, meta_dict).

    strategy:
      - oneshot: 1회 LLM 호출로 전체 대본 생성 (POC)
      - per_scene / hybrid: 향후 추가, 지금은 NotImplementedError
    """
    if strategy == "oneshot":
        return _generate_oneshot(brief, cache, skip_cache)
    raise NotImplementedError(f"strategy={strategy} 아직 미구현")
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_generate.py -v
```

Expected: 12 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/yt_scriptwriter/generate.py tests/test_scriptwriter/test_generate.py
git commit -m "$(cat <<'EOF'
feat(scriptwriter): generate 모듈 (oneshot strategy)

- input_hash + extract_output_marker + render_user_prompt
- _generate_oneshot: claude_runner 호출 + 마커 추출 + 헤더 부착 + 형식 검증
- 캐싱 (script_oneshot:<input_hash>, TTL 7일)
- 마커 누락 시 1회 재시도 (강화 prompt)
- strategy dispatch (per_scene/hybrid 는 NotImplementedError)
EOF
)"
```

---

## Task 5: output 모듈 (결과 저장)

**Files:**
- Create: `src/yt_scriptwriter/output.py`
- Create: `tests/test_scriptwriter/test_output.py`

- [ ] **Step 1: `tests/test_scriptwriter/test_output.py` 작성**

```python
"""yt_scriptwriter.output 단위 테스트 (tmp_path)."""

import json
from pathlib import Path

from yt_scriptwriter import output


SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {"title_primary": "X"},
}

SAMPLE_MARKDOWN = "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-07T11:00:00Z -->\n\n# X\n"

SAMPLE_META = {
    "brief_id": "ai-news-20260507-103000",
    "scene_count": 2,
    "duration_seconds_sum": 38,
}


def test_save_result_creates_dir(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    assert out_dir == tmp_path / "ai-news-20260507-103000"
    assert out_dir.is_dir()
    assert (out_dir / "inputs").is_dir()


def test_save_result_writes_script_md(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    script = (out_dir / "script.md").read_text(encoding="utf-8")
    assert script == SAMPLE_MARKDOWN


def test_save_result_writes_meta_json(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["brief_id"] == "ai-news-20260507-103000"
    assert meta["scene_count"] == 2


def test_save_result_writes_brief_snapshot(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief=SAMPLE_BRIEF,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    snap = json.loads(
        (out_dir / "inputs" / "brief_snapshot.json").read_text(encoding="utf-8")
    )
    assert snap == SAMPLE_BRIEF


def test_save_result_handles_brief_id_with_special_chars(tmp_path: Path) -> None:
    """brief_id 에 / 가 들어와도 디렉토리 분리되지 않게 sanitize."""
    brief = {**SAMPLE_BRIEF, "brief_id": "weird/id with spaces"}
    out_dir = output.save_result(
        output_root=tmp_path, brief=brief,
        markdown=SAMPLE_MARKDOWN, meta=SAMPLE_META,
    )
    assert "/" not in out_dir.name
    assert out_dir.is_dir()
```

- [ ] **Step 2: 테스트 실행 (실패 확인)**

```bash
pytest tests/test_scriptwriter/test_output.py -v
```

Expected: ImportError 또는 5 FAIL

- [ ] **Step 3: `src/yt_scriptwriter/output.py` 구현**

```python
"""script.md / meta.json / brief_snapshot.json 디스크 저장."""

import json
import re
from pathlib import Path


_SAFE_DIR_RE = re.compile(r"[^\w\d._-]+")


def _safe_dirname(brief_id: str) -> str:
    """brief_id 를 디렉토리명으로 안전하게."""
    return _SAFE_DIR_RE.sub("_", brief_id) or "unknown"


def save_result(
    output_root: Path,
    brief: dict,
    markdown: str,
    meta: dict,
) -> Path:
    """결과를 output_root/<safe_brief_id>/ 에 저장.

    구조:
      <out_dir>/
        ├── script.md
        ├── meta.json
        └── inputs/
            └── brief_snapshot.json

    Returns out_dir Path.
    """
    brief_id = str(brief.get("brief_id", "unknown"))
    out_dir = output_root / _safe_dirname(brief_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "inputs").mkdir(exist_ok=True)

    (out_dir / "script.md").write_text(markdown, encoding="utf-8")
    (out_dir / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "inputs" / "brief_snapshot.json").write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return out_dir
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_output.py -v
```

Expected: 5 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/yt_scriptwriter/output.py tests/test_scriptwriter/test_output.py
git commit -m "feat(scriptwriter): output 모듈 (script.md + meta.json + brief snapshot 저장)"
```

---

## Task 6: cli 모듈 (argparse + 오케스트레이션)

**Files:**
- Create: `src/yt_scriptwriter/cli.py`
- Create: `tests/test_scriptwriter/test_cli.py`

- [ ] **Step 1: `tests/test_scriptwriter/test_cli.py` 작성**

```python
"""yt_scriptwriter.cli 단위 테스트 — 인자 파싱 + brief 로드."""

import json
from pathlib import Path

import pytest

from yt_scriptwriter import cli


VALID_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {
        "title_primary": "X",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
    ],
}


def test_parse_args_positional_only() -> None:
    args = cli.parse_args(["path/to/brief.json"])
    assert args.brief_path == Path("path/to/brief.json")
    assert args.strategy == "oneshot"
    assert args.no_cache is False


def test_parse_args_with_options() -> None:
    args = cli.parse_args([
        "brief.json",
        "--output-dir", "out",
        "--strategy", "oneshot",
        "--no-cache",
        "--cache-db", "/tmp/x.db",
    ])
    assert args.brief_path == Path("brief.json")
    assert args.output_dir == Path("out")
    assert args.no_cache is True
    assert args.cache_db == Path("/tmp/x.db")


def test_load_brief_normal(tmp_path: Path) -> None:
    p = tmp_path / "brief.json"
    p.write_text(json.dumps(VALID_BRIEF, ensure_ascii=False), encoding="utf-8")
    loaded = cli.load_brief(p)
    assert loaded["brief_id"] == "ai-news-20260507-103000"


def test_load_brief_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(cli.BriefLoadError, match="파일이 없"):
        cli.load_brief(tmp_path / "nope.json")


def test_load_brief_invalid_json_raises(tmp_path: Path) -> None:
    p = tmp_path / "bad.json"
    p.write_text("{not json", encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="JSON"):
        cli.load_brief(p)


def test_load_brief_missing_required_field_raises(tmp_path: Path) -> None:
    bad = dict(VALID_BRIEF)
    del bad["video_proposal"]
    p = tmp_path / "b.json"
    p.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="video_proposal"):
        cli.load_brief(p)


def test_load_brief_missing_structure_raises(tmp_path: Path) -> None:
    bad = dict(VALID_BRIEF)
    bad["structure"] = []
    p = tmp_path / "b.json"
    p.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="structure"):
        cli.load_brief(p)
```

- [ ] **Step 2: 테스트 실행 (실패 확인)**

```bash
pytest tests/test_scriptwriter/test_cli.py -v
```

Expected: ImportError 또는 7 FAIL

- [ ] **Step 3: `src/yt_scriptwriter/cli.py` 구현**

```python
"""yt-scriptwriter CLI — argparse + 오케스트레이션."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from yt_scraper.cache import Cache
from yt_scriptwriter import config, generate, output


REQUIRED_BRIEF_KEYS = ("brief_id", "video_proposal", "structure")


class BriefLoadError(RuntimeError):
    """brief.json 로드/검증 실패."""


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        prog="yt-scriptwriter",
        description="Stage 2: brief.json → script.md (씬 단위 마크다운 대본)",
    )
    p.add_argument("brief_path", type=Path, help="Stage 1 brief.json 경로")
    p.add_argument(
        "--output-dir", type=Path, default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (기본 {config.DEFAULT_OUTPUT_DIR})",
    )
    p.add_argument(
        "--strategy", choices=["oneshot", "per_scene", "hybrid"],
        default="oneshot",
        help="생성 전략 (POC는 oneshot 만 구현)",
    )
    p.add_argument("--no-cache", action="store_true", help="캐시 무시")
    p.add_argument(
        "--cache-db", type=Path, default=config.CACHE_DB_PATH,
        help=f"캐시 DB 경로 (기본 {config.CACHE_DB_PATH})",
    )
    return p.parse_args(argv)


def load_brief(path: Path) -> dict:
    if not path.exists():
        raise BriefLoadError(f"brief.json 파일이 없다: {path}")
    try:
        text = path.read_text(encoding="utf-8")
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise BriefLoadError(f"brief.json JSON 파싱 실패: {e}") from e

    for key in REQUIRED_BRIEF_KEYS:
        if key not in data:
            raise BriefLoadError(f"brief.json 필수 필드 누락: {key}")

    if not data.get("structure"):
        raise BriefLoadError("brief.json structure 배열이 비어 있다")

    return data


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    try:
        brief = load_brief(args.brief_path)
    except BriefLoadError as e:
        print(f"❌ {e}", file=sys.stderr)
        return 1

    proposal = brief.get("video_proposal", {})
    print(
        f"🎬 Stage 2 시작 — input: {args.brief_path}\n"
        f"   제목:  {proposal.get('title_primary')}\n"
        f"   목표:  {proposal.get('target_type')} form, "
        f"{proposal.get('target_length_seconds')}s, "
        f"{proposal.get('style_tone')} 톤"
    )

    args.cache_db.parent.mkdir(parents=True, exist_ok=True)
    cache = Cache(args.cache_db)

    print(f"\n🤖 대본 생성 중 ({args.strategy})... ", end="", flush=True)
    try:
        markdown, meta = generate.generate_script(
            brief, cache=cache,
            strategy=args.strategy, skip_cache=args.no_cache,
        )
    except generate.OutputMarkerError as e:
        print("실패")
        print(f"❌ Claude 응답에서 마커 추출 실패: {e}", file=sys.stderr)
        return 2
    except NotImplementedError as e:
        print("실패")
        print(f"❌ {e}", file=sys.stderr)
        return 2

    print(
        f"✓ ({meta['scene_count']}개 씬, "
        f"{meta['char_count']}자, "
        f"cache_hit={meta['cache_hit']})"
    )

    out_dir = output.save_result(
        output_root=args.output_dir, brief=brief,
        markdown=markdown, meta=meta,
    )

    delta = meta.get("length_delta_pct")
    delta_str = f"{delta:+.1f}%" if delta is not None else "n/a"
    print(
        f"\n📋 Script 요약:\n"
        f"   씬 수: {meta['scene_count']}개\n"
        f"   길이:  {meta['duration_seconds_sum']}s "
        f"(target {meta['target_length_s']}s, {delta_str})\n"
        f"   글자:  {meta['char_count']}자\n"
        f"\n💾 Saved: {out_dir}/\n"
        f"   ├── script.md      ← 검수하고 다듬은 뒤 Stage 3로 넘기세요\n"
        f"   ├── meta.json\n"
        f"   └── inputs/brief_snapshot.json"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_cli.py -v
```

Expected: 7 PASS

- [ ] **Step 5: 전체 테스트 sweep (regression 확인)**

```bash
pytest tests/test_scriptwriter -v
```

Expected: 모든 test_scriptwriter 테스트 PASS, 기존 yt_scraper / yt_benchmarker 테스트도 영향 없음.

- [ ] **Step 6: 커밋**

```bash
git add src/yt_scriptwriter/cli.py tests/test_scriptwriter/test_cli.py
git commit -m "feat(scriptwriter): CLI 진입점 + brief 로드/검증 + 오케스트레이션"
```

---

## Task 7: e2e 통합 테스트 + fixtures

**Files:**
- Create: `tests/test_scriptwriter/fixtures/brief_sample.json`
- Create: `tests/test_scriptwriter/fixtures/claude_response_sample.md`
- Create: `tests/test_scriptwriter/test_e2e.py`

- [ ] **Step 1: `tests/test_scriptwriter/fixtures/brief_sample.json` 작성**

```json
{
  "brief_id": "ai-news-20260507-103000",
  "generated_at": "2026-05-07T10:30:00Z",
  "source_query": "AI 뉴스",
  "source_candidates": 30,
  "video_proposal": {
    "title_primary": "GPT-5는 정말 출시될까? 5가지 핵심 정황",
    "title_alternatives": [
      "OpenAI가 숨기는 GPT-5 출시일의 비밀"
    ],
    "hook_first_5s": "지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.",
    "topic_angle": "출시 지연의 진짜 이유",
    "target_length_seconds": 480,
    "target_type": "long",
    "style_tone": "차분한 정보 전달 + 약간의 음모론",
    "thumbnail_concept": "GPT-5 로고 + 빨간 X자",
    "cta": "댓글로 본인의 GPT-5 출시일 예측"
  },
  "structure": [
    {"section": "Hook", "duration_s": 8, "content": "5초 후킹"},
    {"section": "Intro", "duration_s": 30, "content": "주제 소개"},
    {"section": "Body 1: 정황 1~2", "duration_s": 120, "content": "정황 1, 2"},
    {"section": "Body 2: 정황 3~4", "duration_s": 120, "content": "정황 3, 4"},
    {"section": "Body 3: 정황 5", "duration_s": 90, "content": "정황 5"},
    {"section": "Conclusion + CTA", "duration_s": 60, "content": "마무리"}
  ],
  "key_talking_points": [
    "OpenAI 내부 leak"
  ],
  "analysis": {
    "patterns_observed": ["8분, 훅 7초"]
  },
  "metadata": {
    "captions_available": 25,
    "comments_analyzed": 0,
    "analyzed_videos": 30
  }
}
```

- [ ] **Step 2: `tests/test_scriptwriter/fixtures/claude_response_sample.md` 작성**

```markdown
좋습니다, 작성합니다.

<output>
# GPT-5는 정말 출시될까? 5가지 핵심 정황

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 + 약간의 음모론 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 + 빨간 X자 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: AI 뉴스 콜라주 -->

OpenAI가 GPT-5 출시를 의도적으로 미루는 진짜 이유 — 오늘 그 다섯 가지 정황을 정리합니다.

## Scene 3 — Body 1: 정황 1~2
<!-- duration_s: 120, visual_hint: 내부 leak 캡처, Sam Altman 인터뷰 클립 -->

첫번째 정황은 OpenAI 내부에서 흘러나오는 leak 입니다.

## Scene 4 — Body 2: 정황 3~4
<!-- duration_s: 120, visual_hint: 경쟁사 모델 출시 타임라인 그래프 -->

세번째 정황은 경쟁사 동향입니다.

## Scene 5 — Body 3: 정황 5
<!-- duration_s: 90, visual_hint: 컴퓨팅 자원 차트 -->

마지막 다섯번째 정황은 컴퓨팅 자원 부족입니다.

## Scene 6 — Conclusion + CTA
<!-- duration_s: 60, visual_hint: 화면 분할 — 본인 얼굴 + 댓글 창 -->

여기까지 들으셨다면 댓글로 본인의 GPT-5 출시일 예측을 남겨주세요.
</output>
```

- [ ] **Step 3: `tests/test_scriptwriter/test_e2e.py` 작성**

```python
"""yt_scriptwriter 전체 파이프라인 E2E (claude mock + tmp_path)."""

import json
from pathlib import Path

import pytest

from yt_scriptwriter import cli, generate
from yt_scraper.cache import Cache


FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def brief_sample() -> dict:
    return json.loads(
        (FIXTURES / "brief_sample.json").read_text(encoding="utf-8")
    )


@pytest.fixture
def claude_response_sample() -> str:
    return (FIXTURES / "claude_response_sample.md").read_text(encoding="utf-8")


@pytest.fixture
def fake_call_factory(monkeypatch, claude_response_sample):
    """call_claude 를 mock 으로 교체. 호출 횟수도 추적."""
    counter = {"n": 0}

    def install(response_func=None) -> dict:
        def fake_call(prompt: str, timeout_s: int = 300) -> str:
            counter["n"] += 1
            if response_func is not None:
                return response_func(counter["n"], prompt)
            return claude_response_sample

        monkeypatch.setattr(generate, "call_claude", fake_call)
        return counter

    return install


def _write_brief(tmp_path: Path, brief: dict) -> Path:
    p = tmp_path / "brief.json"
    p.write_text(json.dumps(brief, ensure_ascii=False), encoding="utf-8")
    return p


def test_e2e_full_pipeline(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([
        str(brief_path),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 0

    out_dir = tmp_path / "out" / "ai-news-20260507-103000"
    assert (out_dir / "script.md").exists()
    assert (out_dir / "meta.json").exists()
    assert (out_dir / "inputs" / "brief_snapshot.json").exists()

    script = (out_dir / "script.md").read_text(encoding="utf-8")
    assert script.startswith("<!-- yt-scriptwriter@")
    assert "## Scene 1" in script
    assert "## Scene 6" in script

    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["scene_count"] == 6
    assert meta["duration_seconds_sum"] == 8 + 30 + 120 + 120 + 90 + 60


def test_e2e_cache_hit_skips_claude(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    counter = fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)
    cache_db = tmp_path / "cache.db"

    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out1"),
              "--cache-db", str(cache_db)])
    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out2"),
              "--cache-db", str(cache_db)])

    assert counter["n"] == 1, "두 번째 실행은 cache hit 여야 함"

    meta2 = json.loads(
        (tmp_path / "out2" / "ai-news-20260507-103000" / "meta.json")
        .read_text(encoding="utf-8")
    )
    assert meta2["cache_hit"] is True


def test_e2e_no_cache_flag_bypasses(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    counter = fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)
    cache_db = tmp_path / "cache.db"

    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out1"),
              "--cache-db", str(cache_db)])
    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out2"),
              "--cache-db", str(cache_db), "--no-cache"])

    assert counter["n"] == 2


def test_e2e_marker_missing_then_succeed(
    tmp_path: Path, brief_sample, fake_call_factory, claude_response_sample
) -> None:
    def response_func(n: int, prompt: str) -> str:
        if n == 1:
            return "마커 없는 응답"
        return claude_response_sample

    counter = fake_call_factory(response_func=response_func)
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([str(brief_path),
                   "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 0
    assert counter["n"] == 2


def test_e2e_marker_missing_after_retry_fails(
    tmp_path: Path, brief_sample, fake_call_factory
) -> None:
    fake_call_factory(response_func=lambda n, p: "마커 없는 응답")
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([str(brief_path),
                   "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 2


def test_e2e_brief_missing_field_fails(tmp_path: Path) -> None:
    bad = {"brief_id": "x"}  # video_proposal/structure 누락
    p = tmp_path / "bad.json"
    p.write_text(json.dumps(bad), encoding="utf-8")

    rc = cli.main([str(p), "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 1
```

- [ ] **Step 4: 테스트 실행**

```bash
pytest tests/test_scriptwriter/test_e2e.py -v
```

Expected: 6 PASS

- [ ] **Step 5: 전체 테스트 sweep**

```bash
pytest -v
```

Expected: 모든 테스트 PASS (yt_scraper + yt_benchmarker + yt_scriptwriter 전체)

- [ ] **Step 6: 커밋**

```bash
git add tests/test_scriptwriter/fixtures tests/test_scriptwriter/test_e2e.py
git commit -m "test(scriptwriter): 전체 파이프라인 E2E 통합 테스트 추가

- 정상 흐름, cache hit, --no-cache, 마커 누락 후 재시도, 재시도 실패,
  brief 필수 필드 누락 등 6 케이스
- fixtures/{brief_sample.json, claude_response_sample.md} 추가"
```

---

## Task 8: 수동 통합 테스트 (실 Claude CLI)

**Files:**
- 변경 없음 (실 환경 검증)

이 task는 코드 변경 없이 실제 운영 환경에서 동작 검증한다. 자동 테스트로 잡히지 않는 prompt 품질, claude CLI 응답 모양, 한국어 발화 길이 정확도 등을 사람이 확인.

- [ ] **Step 1: 실 brief.json 준비**

`output/stage1/<some_run>/brief.json` 이 있어야 한다. 없으면 먼저 Stage 0 → Stage 1 을 1회 돌려 생성:

```bash
yt-scraper "to be rich man" --top 5
yt-benchmarker output/to_be_rich_man__<ts>.json
ls output/stage1/
```

- [ ] **Step 2: yt-scriptwriter 실행**

```bash
yt-scriptwriter output/stage1/<brief_dir>/brief.json
```

Expected stdout 형태:
```
🎬 Stage 2 시작 — input: ...
   제목:  ...
   목표:  long form, 480s, ... 톤

🤖 대본 생성 중 (oneshot)... ✓ (...개 씬, ...자, cache_hit=False)

📋 Script 요약:
   씬 수: ...
   길이:  ...s (target ...s, ...%)
   글자:  ...자

💾 Saved: output/stage2/<brief_id>/
   ├── script.md      ← 검수하고 다듬은 뒤 Stage 3로 넘기세요
   ├── meta.json
   └── inputs/brief_snapshot.json
```

- [ ] **Step 3: 검증 체크리스트**

직접 `output/stage2/<brief_id>/script.md` 를 열어 다음을 확인:

- [ ] 첫 줄이 `<!-- yt-scriptwriter@0.1.0 / brief: ... / generated: ... -->` 형식
- [ ] H1 제목이 `brief.video_proposal.title_primary` 와 일치
- [ ] 영상 메타 주석 (`target_length_s`, `target_type`, `style_tone`)
- [ ] Scene 헤더 개수가 `brief.structure[]` 길이와 일치
- [ ] 각 Scene 헤더 다음 라인에 메타 주석
- [ ] 본문이 한국어로 자연스럽게 작성됨
- [ ] 길이 (`meta.duration_seconds_sum`) 가 target ±20% 이내
- [ ] `meta.json` 의 `cache_hit=False`, `scene_count`, `duration_seconds_sum`, `length_delta_pct` 모두 합리적 값

- [ ] **Step 4: 두 번째 실행 (cache hit 확인)**

```bash
yt-scriptwriter output/stage1/<brief_dir>/brief.json
```

Expected: stdout 의 `cache_hit=True`, `meta.json` 의 `cache_hit: true`. Claude CLI 호출 안 일어남 (즉시 종료).

- [ ] **Step 5: `--no-cache` 검증**

```bash
yt-scriptwriter output/stage1/<brief_dir>/brief.json --no-cache --output-dir output/stage2_v2
```

Expected: 다시 Claude CLI 호출 발생, 새 결과 생성.

- [ ] **Step 6: 결과 정리**

수동 검증 통과 시 별도 commit 없이 종료. prompt 품질이 부족하면 `prompts/system.md` / `user.md.tmpl` 튜닝 후 별도 commit.

---

## 완료 후

모든 task 통과 시:

1. `pytest -v` 가 모두 PASS (yt_scraper + yt_benchmarker + yt_scriptwriter 전체)
2. `yt-scriptwriter --help` 가 정상 출력
3. 실 brief.json 으로 1회 동작 확인 + 한국어 대본 품질 사람 검수 OK
4. `output/stage2/<brief_id>/` 디렉토리에 script.md + meta.json + inputs/brief_snapshot.json 모두 생성

다음은 ARCHITECTURE.md 업데이트 (Stage 1 / 2 완료 반영) 또는 Stage 3 (TTS) brainstorming 으로 진행.
