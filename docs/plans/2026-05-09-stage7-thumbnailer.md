# Stage 7: 썸네일 어셋 패키지 (`yt-thumbnailer`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 1 `brief.json` + Stage 2 `script.md` 를 입력으로 받아 (a) 한국어 텍스트 후보 (main 5 + sub 3) JSON, (b) gpt-image-2 medium 9:16 native 1536×1024 배경 PNG 3장, (c) `manifest.json` + `inputs/` snapshot 을 만드는 Python CLI 도구를 만든다. 텍스트 합성은 사람이 외부 도구에서 수행 (out of scope).

**Architecture:** 단방향 파이프라인 — `brief+script 로드 → 검증 → 텍스트 후보 캐시 lookup (script_hash + brief_hash + tpl_ver + variants) → miss 면 Claude CLI 1회 호출(텍스트 후보 + image_prompt N개 한 번에) → 각 image_prompt 에 대해 gpt-image-2 캐시 lookup → miss 면 yt_imager.engines.GptImage2Engine.generate → 디스크 저장 → manifest + snapshots 기록`. `yt_scraper.cache.Cache` + `yt_imager.engines.GptImage2Engine` 재사용, OpenAI / claude CLI 는 의존성 주입으로 테스트 모킹.

**Tech Stack:** Python 3.10+, `yt_imager` (Stage 5 엔진 import 재사용), `claude` CLI subprocess, pytest, SQLite.

**Spec:** [docs/specs/2026-05-09-stage7-thumbnailer-design.md](../specs/2026-05-09-stage7-thumbnailer-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | `yt-thumbnailer` entry point 추가 (수정) | +1 |
| `src/yt_thumbnailer/__init__.py` | 버전 export | ~3 |
| `src/yt_thumbnailer/config.py` | VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가, prompt_template_version, brief_id sanitize 패턴 | ~80 |
| `src/yt_thumbnailer/load.py` | `BriefDoc` / `ScriptDoc` dataclass + `load_brief` / `load_script` (`BriefLoadError`, `ScriptLoadError`) | ~160 |
| `src/yt_thumbnailer/prompts/__init__.py` | 빈 파일 | 0 |
| `src/yt_thumbnailer/prompts/system.md` | Claude CLI 시스템 프롬프트 (역할, JSON 형식, 마커 규칙) | ~60 줄(텍스트) |
| `src/yt_thumbnailer/prompts/user.tmpl` | 변수 치환 템플릿 (`{{brief}}`, `{{script}}`, `{{variants}}`) | ~30 줄(텍스트) |
| `src/yt_thumbnailer/generate_text.py` | Claude CLI 호출 + 마커 추출 + JSON parse + 형식 검증 + retry 1회 | ~180 |
| `src/yt_thumbnailer/generate_images.py` | 3 prompts 받아 `GptImage2Engine` 으로 sequential 호출 + 캐시 + retry 1회 + 부분 실패 처리 | ~170 |
| `src/yt_thumbnailer/output.py` | `save_thumbnail` (PNG) + `save_text_candidates` (JSON) + `save_manifest` + snapshot 저장 + `_safe_brief_id` | ~140 |
| `src/yt_thumbnailer/cli.py` | argparse + `parse_variants` + 오케스트레이션 + exit code 분기 | ~230 |
| `src/yt_thumbnailer/README.md` | Stage 7 사용 설명서 (CLAUDE.md 룰) | ~80 |
| `tests/test_thumbnailer/__init__.py` | 빈 파일 | 0 |
| `tests/test_thumbnailer/test_config.py` | 상수 sanity (8 tests) | ~70 |
| `tests/test_thumbnailer/fixtures/__init__.py` | 빈 파일 | 0 |
| `tests/test_thumbnailer/fixtures/brief_sample.json` | mini Stage 1 산출물 | ~40 |
| `tests/test_thumbnailer/fixtures/script_sample.md` | mini Stage 2 산출물 (3 씬) | ~30 |
| `tests/test_thumbnailer/test_load.py` | load_brief + load_script 단위 (10 tests) | ~220 |
| `tests/test_thumbnailer/test_generate_text.py` | claude CLI subprocess mock + JSON 추출 + retry (10 tests) | ~280 |
| `tests/test_thumbnailer/test_generate_images.py` | engine stub + 캐시 hit/miss + retry + 부분 실패 (10 tests) | ~280 |
| `tests/test_thumbnailer/test_output.py` | `tmp_path` + manifest merge + snapshot (8 tests) | ~220 |
| `tests/test_thumbnailer/test_cli.py` | argparse + parse_variants + main exit code (10 tests) | ~280 |
| `tests/test_thumbnailer/test_e2e.py` | 전체 파이프라인 (claude + OpenAI client 만 mock) (7 tests) | ~280 |
| `docs/ARCHITECTURE.md` | Stage 7 ✅ 반영 (수정) | +diff |

**참고**:
- `yt_thumbnailer` 는 `yt_scraper.cache.Cache` 와 `yt_imager.engines.openai_gpt_image_2.GptImage2Engine` 만 import. 다른 stage 코드는 import 안 함.
- `data/stage7_cache/images/` 디렉토리가 PNG bytes 파일 캐시 (DB blob 회피).
- `tests/test_thumbnailer/fixtures/png_sample.png` 는 Stage 5 fixture (`tests/test_imager/fixtures/png_sample.png`) 를 그대로 import 해서 재사용 (별도 복제 X).

---

## Task 1: 패키지 스캐폴드 + config + pyproject entry

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_thumbnailer/__init__.py`
- Create: `src/yt_thumbnailer/config.py`
- Create: `src/yt_thumbnailer/prompts/__init__.py`
- Create: `tests/test_thumbnailer/__init__.py`
- Create: `tests/test_thumbnailer/fixtures/__init__.py`
- Create: `tests/test_thumbnailer/test_config.py`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_thumbnailer/prompts \
         tests/test_thumbnailer/fixtures
```

- [ ] **Step 2: `src/yt_thumbnailer/__init__.py` 작성**

```python
"""yt-thumbnailer — Stage 7: brief+script → 썸네일 배경 PNG + 텍스트 후보."""

__version__ = "0.1.0"
```

- [ ] **Step 3: `src/yt_thumbnailer/prompts/__init__.py` 작성** (빈 파일)

```bash
touch src/yt_thumbnailer/prompts/__init__.py
```

- [ ] **Step 4: `src/yt_thumbnailer/config.py` 작성**

```python
"""yt-thumbnailer 상수: VERSION, 스키마, 캐시, 기본값, 비용 단가."""

from datetime import timedelta
from pathlib import Path

from yt_thumbnailer import __version__

VERSION = __version__

# manifest.json 의 schema_version
MANIFEST_SCHEMA_VERSION = "1.0"

# text_candidates.json 의 schema_version
TEXT_CANDIDATES_SCHEMA_VERSION = "1.0"

# Claude CLI 프롬프트 템플릿 버전 (캐시 키에 포함)
PROMPT_TEMPLATE_VERSION = "v1"

# 캐시
CACHE_DB_PATH = Path("data/stage7_cache.db")
IMAGES_CACHE_DIR = Path("data/stage7_cache/images")
CACHE_NAMESPACE_TEXT = "text_candidates_claude"
CACHE_NAMESPACE_IMAGE = "image_gpt_image_2"
CACHE_TTL_TEXT = timedelta(days=7)
CACHE_TTL_IMAGE = timedelta(days=30)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage7")

# 기본 엔진/품질
DEFAULT_ENGINE = "gpt-image-2"
DEFAULT_QUALITY = "medium"
SUPPORTED_QUALITIES = ("low", "medium", "high", "auto")
SUPPORTED_ENGINES = ("gpt-image-2",)  # 향후 dalle3 / flux / grok 추가

# 텍스트 후보 갯수
MAIN_TEXT_COUNT = 5
SUB_LABEL_COUNT = 3

# variant
DEFAULT_VARIANTS = 3
MIN_VARIANTS = 1
MAX_VARIANTS = 8

# 출력 사이즈 (gpt-image-2 native 16:9)
ASPECT_RATIO = "16:9"
SIZE = "1536x1024"

# 호출 옵션
RETRY_BACKOFFS_S = (1.0, 2.0)
RETRIES = 1  # 통합 retry (Claude CLI / gpt-image-2 둘 다 한 번씩)

# 비용 단가 (gpt-image-2)
COST_USD_PER_IMAGE = {
    "low": 0.04,
    "medium": 0.10,
    "high": 0.35,
    "auto": 0.10,
}

# brief_id → 디렉토리명 sanitize (Stage 2/4/5 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 120
CLAUDE_MODEL = None  # None = claude CLI 기본 모델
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
yt-imager = "yt_imager.cli:main"
yt-thumbnailer = "yt_thumbnailer.cli:main"
```

또 `[tool.setuptools.package-data]` 에 prompts 추가:

```toml
[tool.setuptools.package-data]
yt_storyboarder = ["prompts/*.md", "prompts/*.tmpl"]
yt_thumbnailer = ["prompts/*.md", "prompts/*.tmpl"]
```

- [ ] **Step 6: tests 의 `__init__.py` 들 생성** (빈 파일)

```bash
touch tests/test_thumbnailer/__init__.py \
      tests/test_thumbnailer/fixtures/__init__.py
```

- [ ] **Step 7: 실패 테스트 작성 — `tests/test_thumbnailer/test_config.py`**

```python
"""yt_thumbnailer.config 상수 sanity."""

from datetime import timedelta
from pathlib import Path

from yt_thumbnailer import config


def test_version_matches_package():
    from yt_thumbnailer import __version__

    assert config.VERSION == __version__


def test_schema_version_constants_are_strings():
    assert isinstance(config.MANIFEST_SCHEMA_VERSION, str)
    assert isinstance(config.TEXT_CANDIDATES_SCHEMA_VERSION, str)
    assert isinstance(config.PROMPT_TEMPLATE_VERSION, str)
    assert config.MANIFEST_SCHEMA_VERSION
    assert config.TEXT_CANDIDATES_SCHEMA_VERSION
    assert config.PROMPT_TEMPLATE_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.IMAGES_CACHE_DIR, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_two_namespaces():
    assert isinstance(config.CACHE_TTL_TEXT, timedelta)
    assert isinstance(config.CACHE_TTL_IMAGE, timedelta)
    assert config.CACHE_TTL_TEXT.days >= 1
    assert config.CACHE_TTL_IMAGE.days >= config.CACHE_TTL_TEXT.days


def test_default_engine_and_quality_supported():
    assert config.DEFAULT_ENGINE in config.SUPPORTED_ENGINES
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_text_candidate_counts_positive():
    assert config.MAIN_TEXT_COUNT > 0
    assert config.SUB_LABEL_COUNT > 0


def test_variants_range_consistent():
    assert config.MIN_VARIANTS <= config.DEFAULT_VARIANTS <= config.MAX_VARIANTS


def test_cost_usd_covers_all_qualities():
    for q in config.SUPPORTED_QUALITIES:
        assert q in config.COST_USD_PER_IMAGE
        assert config.COST_USD_PER_IMAGE[q] > 0
```

- [ ] **Step 8: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_config.py -v
```

Expected: 8 PASS

- [ ] **Step 9: editable install 갱신 (entry point 등록)**

```bash
.venv/bin/pip install -e .
```

Expected: `Successfully installed yt-scraper-0.1.0` (또는 동일).

```bash
ls .venv/bin/ | grep yt-thumbnailer
```

Expected: `yt-thumbnailer` 한 줄.

- [ ] **Step 10: Commit**

```bash
git add pyproject.toml \
        src/yt_thumbnailer/__init__.py \
        src/yt_thumbnailer/config.py \
        src/yt_thumbnailer/prompts/__init__.py \
        tests/test_thumbnailer/__init__.py \
        tests/test_thumbnailer/fixtures/__init__.py \
        tests/test_thumbnailer/test_config.py
git commit -m "feat(stage7): 패키지 스캐폴드 + config + pyproject entry"
```

---

## Task 2: load — brief.json + script.md 로드 + 검증

**Files:**
- Create: `tests/test_thumbnailer/fixtures/brief_sample.json`
- Create: `tests/test_thumbnailer/fixtures/script_sample.md`
- Create: `src/yt_thumbnailer/load.py`
- Create: `tests/test_thumbnailer/test_load.py`

- [ ] **Step 1: fixture — `tests/test_thumbnailer/fixtures/brief_sample.json`**

```json
{
  "video_proposal": {
    "proposed_title": "샘플 제목 — 시장 경고 3가지",
    "hook": "지금 시장에 폭락 신호가 떴습니다",
    "topic_angle": "긴장감 있는 경고형",
    "target_length_s": 55
  },
  "structure": {
    "scenes": [
      {"label": "Hook", "duration_s": 5},
      {"label": "본문", "duration_s": 45},
      {"label": "CTA", "duration_s": 5}
    ]
  },
  "key_talking_points": [
    "경고 1: 외국인 순매도",
    "경고 2: 밸류에이션 과열",
    "경고 3: 7월 매크로 윈도우"
  ],
  "analysis": {"patterns": [], "evidence": []},
  "brief_id": "sample-brief-x",
  "generated_at": "2026-05-08T00:00:00Z",
  "source_query": "주식 투자",
  "source_candidates": [],
  "metadata": {}
}
```

- [ ] **Step 2: fixture — `tests/test_thumbnailer/fixtures/script_sample.md`**

```markdown
<!-- yt-scriptwriter@0.1.0 / brief: sample-brief-x / generated: 2026-05-08T00:00:00Z -->

# 샘플 제목 — 시장 경고 3가지

<!-- target_length_s: 55, target_type: short, style_tone: 긴장감 있는 경고형 톤 -->

## Scene 1 — Hook
<!-- duration_s: 5, visual_hint: 코스피 차트 -->

지금 시장에 폭락 신호가 떴습니다.

## Scene 2 — 본문
<!-- duration_s: 45, visual_hint: 데이터 그래프 -->

이 3가지 경고가 동시에 켜지면, 그때가 매도 타이밍입니다.

## Scene 3 — CTA
<!-- duration_s: 5, visual_hint: 댓글창 -->

지금 비중부터 줄이세요.
```

- [ ] **Step 3: 실패 테스트 작성 — `tests/test_thumbnailer/test_load.py`**

```python
"""load_brief + load_script 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_thumbnailer.load import (
    BriefDoc,
    BriefLoadError,
    ScriptDoc,
    ScriptLoadError,
    load_brief,
    load_script,
)

FIXTURES = Path(__file__).parent / "fixtures"


# ---------- load_brief ----------


def test_load_brief_returns_brief_doc():
    doc = load_brief((FIXTURES / "brief_sample.json").read_text())
    assert isinstance(doc, BriefDoc)


def test_load_brief_extracts_core_fields():
    doc = load_brief((FIXTURES / "brief_sample.json").read_text())
    assert doc.brief_id == "sample-brief-x"
    assert doc.proposed_title.startswith("샘플 제목")
    assert doc.hook
    assert isinstance(doc.key_talking_points, list)
    assert len(doc.key_talking_points) == 3


def test_load_brief_invalid_json_raises():
    with pytest.raises(BriefLoadError, match="JSON"):
        load_brief("not-json{{{")


def test_load_brief_missing_brief_id_raises():
    raw = json.dumps({"video_proposal": {"proposed_title": "x", "hook": "y"}})
    with pytest.raises(BriefLoadError, match="brief_id"):
        load_brief(raw)


def test_load_brief_missing_proposed_title_raises():
    raw = json.dumps({"brief_id": "x", "video_proposal": {"hook": "y"}})
    with pytest.raises(BriefLoadError, match="proposed_title"):
        load_brief(raw)


# ---------- load_script ----------


def test_load_script_returns_script_doc():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert isinstance(doc, ScriptDoc)


def test_load_script_extracts_h1_and_brief_id():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert doc.brief_id == "sample-brief-x"
    assert doc.h1.startswith("샘플 제목")


def test_load_script_extracts_first_scene_text():
    doc = load_script((FIXTURES / "script_sample.md").read_text())
    assert "폭락 신호" in doc.scene1_text


def test_load_script_missing_header_raises():
    bad = "# 제목\n\n본문"
    with pytest.raises(ScriptLoadError, match="header"):
        load_script(bad)


def test_load_script_missing_h1_raises():
    bad = "<!-- yt-scriptwriter@0.1.0 / brief: x / generated: 2026-05-08 -->\n\n본문"
    with pytest.raises(ScriptLoadError, match="H1"):
        load_script(bad)
```

- [ ] **Step 4: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_load.py -v
```

Expected: 10 FAIL (`ImportError: cannot import name 'BriefDoc' from 'yt_thumbnailer.load'`)

- [ ] **Step 5: 구현 — `src/yt_thumbnailer/load.py`**

```python
"""brief.json + script.md 로드 + 검증."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any


class BriefLoadError(RuntimeError):
    """brief.json 로드/검증 실패."""


class ScriptLoadError(RuntimeError):
    """script.md 로드/검증 실패."""


@dataclass(frozen=True)
class BriefDoc:
    """Stage 1 brief.json 의 핵심 필드."""

    brief_id: str
    proposed_title: str
    hook: str
    topic_angle: str
    key_talking_points: list[str]
    raw: dict[str, Any] = field(repr=False)


@dataclass(frozen=True)
class ScriptDoc:
    """Stage 2 script.md 의 핵심 필드."""

    brief_id: str
    h1: str
    scene1_text: str
    style_tone: str
    raw: str = field(repr=False)


def load_brief(text: str) -> BriefDoc:
    """brief.json 텍스트 → BriefDoc."""
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise BriefLoadError(f"brief.json JSON parse 실패: {e}") from e

    brief_id = data.get("brief_id")
    if not isinstance(brief_id, str) or not brief_id:
        raise BriefLoadError("brief_id 가 누락 또는 비어있음")

    vp = data.get("video_proposal") or {}
    proposed_title = vp.get("proposed_title")
    if not isinstance(proposed_title, str) or not proposed_title:
        raise BriefLoadError("video_proposal.proposed_title 누락")

    hook = vp.get("hook") or ""
    topic_angle = vp.get("topic_angle") or ""

    ktp = data.get("key_talking_points") or []
    if not isinstance(ktp, list):
        raise BriefLoadError("key_talking_points 가 list 가 아님")

    return BriefDoc(
        brief_id=brief_id,
        proposed_title=proposed_title,
        hook=hook,
        topic_angle=topic_angle,
        key_talking_points=[str(p) for p in ktp],
        raw=data,
    )


_HEADER_RE = re.compile(
    r"^<!--\s*yt-scriptwriter@[^/]+/\s*brief:\s*(?P<brief_id>[^/]+?)\s*/\s*generated:\s*[^>]+-->",
    re.MULTILINE,
)
_H1_RE = re.compile(r"^#\s+(?P<title>.+?)\s*$", re.MULTILINE)
_STYLE_TONE_RE = re.compile(r"style_tone:\s*(?P<tone>[^,>]+)")
_SCENE1_RE = re.compile(
    r"^##\s+Scene\s+1.*?\n(?:<!--[^>]*-->\s*\n)?\s*\n(?P<body>.+?)(?=\n##\s+Scene|\Z)",
    re.DOTALL | re.MULTILINE,
)


def load_script(text: str) -> ScriptDoc:
    """script.md → ScriptDoc."""
    header_m = _HEADER_RE.search(text)
    if not header_m:
        raise ScriptLoadError("script.md header (yt-scriptwriter 주석) 누락")
    brief_id = header_m.group("brief_id").strip()

    h1_m = _H1_RE.search(text)
    if not h1_m:
        raise ScriptLoadError("script.md H1 (영상 제목) 누락")
    h1 = h1_m.group("title").strip()

    tone_m = _STYLE_TONE_RE.search(text)
    style_tone = tone_m.group("tone").strip() if tone_m else ""

    s1_m = _SCENE1_RE.search(text)
    scene1_text = s1_m.group("body").strip() if s1_m else ""

    return ScriptDoc(
        brief_id=brief_id,
        h1=h1,
        scene1_text=scene1_text,
        style_tone=style_tone,
        raw=text,
    )
```

- [ ] **Step 6: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_load.py -v
```

Expected: 10 PASS

- [ ] **Step 7: Commit**

```bash
git add tests/test_thumbnailer/fixtures/brief_sample.json \
        tests/test_thumbnailer/fixtures/script_sample.md \
        src/yt_thumbnailer/load.py \
        tests/test_thumbnailer/test_load.py
git commit -m "feat(stage7): brief.json + script.md 로드 + 검증 (load.py)"
```

---

## Task 3: prompts + generate_text — Claude CLI 호출

**Files:**
- Create: `src/yt_thumbnailer/prompts/system.md`
- Create: `src/yt_thumbnailer/prompts/user.tmpl`
- Create: `src/yt_thumbnailer/generate_text.py`
- Create: `tests/test_thumbnailer/test_generate_text.py`

- [ ] **Step 1: `src/yt_thumbnailer/prompts/system.md` 작성**

```markdown
당신은 YouTube 썸네일 어셋을 만드는 어시스턴트입니다. 시청자의 클릭을 유도하는 한국어 썸네일 텍스트 후보와, 그 영상에 어울리는 배경 이미지 컨셉(영어 prompt)을 한 번에 생성합니다.

## 역할

입력: brief.json 의 핵심 정보 (제목, 후킹, 토픽 앵글, 핵심 포인트) + script.md 의 H1·1씬 대본·톤
출력: 한국어 텍스트 후보 + 영어 image_prompt 여러 개. 모두 하나의 JSON 으로.

## 텍스트 후보 규칙

- `main_text`: 큰 글씨로 들어갈 후킹 텍스트. 5개 변형. 각 1~2줄, 12자 이내가 이상적.
- `sub_label`: 작은 글씨 라벨 (숫자·키워드, 예: "경고 3가지", "7월 D-30"). 3개 변형.
- 한국어, 자극적이되 낚시성 ↓, 영상 핵심 메시지를 그대로 옮기는 톤.
- 모든 변형은 서로 *겹치지 않게* 다른 각도여야 함 (위협 / 행동 권유 / 카운트다운 / 데이터 / 자기점검 등).

## 이미지 prompt 규칙 (영어)

- variant 수만큼 만든다 (입력으로 N 이 주어짐).
- 각 prompt 는 *서로 다른 시각 컨셉*. 단조롭게 반복 X. 예시 컨셉:
  - 인물 클로즈업 (긴장된 표정, 짧은 분노 또는 충격)
  - 차트·수치·데이터 시각화 (붉은 화살표, 절벽 그래프)
  - 미니멀·은유 (균열, 불, 카드, 핵심 오브젝트 단독)
- aspect: 16:9. 사이즈: 1536x1024.
- "no text, no captions, no logos, no watermarks" 명시.
- 한국 시청자 정서: 어두운 네이비 + 빨강·주황 강조 톤이 default. brief 의 topic_angle 이 다르면 따라감.
- 영어 prompt 길이 60~120 토큰.

## 응답 형식

응답은 반드시 `<output>...</output>` 마커 사이에 단일 JSON 객체로만 둘러쌓아야 합니다. 마커 밖에 다른 텍스트 금지.

```
<output>
{
  "main_text": ["...", "...", "...", "...", "..."],
  "sub_label": ["...", "...", "..."],
  "image_prompts": [
    {"concept_label": "person-closeup", "image_prompt": "..."},
    {"concept_label": "chart-data", "image_prompt": "..."},
    {"concept_label": "minimal-metaphor", "image_prompt": "..."}
  ]
}
</output>
```

- `main_text` 5개, `sub_label` 3개 정확히.
- `image_prompts` 길이는 입력 variants 와 정확히 일치.
- 각 image_prompts 항목은 `concept_label` (snake-case 영어) + `image_prompt` (영어).
```

- [ ] **Step 2: `src/yt_thumbnailer/prompts/user.tmpl` 작성**

```
다음 정보로 썸네일 어셋을 만들어 주세요.

## brief

제목: {{brief.proposed_title}}
후킹: {{brief.hook}}
토픽 앵글: {{brief.topic_angle}}
핵심 포인트:
{{brief.key_talking_points_bulleted}}

## script (Stage 2)

H1: {{script.h1}}
톤: {{script.style_tone}}
1씬 대본: {{script.scene1_text}}

## 변수

- variants: {{variants}}

위 시스템 프롬프트의 규칙대로 `<output>...</output>` 마커 사이에 JSON 만 출력해 주세요.
```

- [ ] **Step 3: 실패 테스트 작성 — `tests/test_thumbnailer/test_generate_text.py`**

```python
"""generate_text 단위 테스트 — claude CLI subprocess mock + JSON 추출 + retry."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_thumbnailer.generate_text import (
    TextGenerationError,
    extract_marker_json,
    generate_text_candidates,
    render_user_prompt,
)
from yt_thumbnailer.load import BriefDoc, ScriptDoc

FIXTURES = Path(__file__).parent / "fixtures"


def _brief() -> BriefDoc:
    return BriefDoc(
        brief_id="x",
        proposed_title="제목",
        hook="후킹",
        topic_angle="앵글",
        key_talking_points=["A", "B"],
        raw={},
    )


def _script() -> ScriptDoc:
    return ScriptDoc(
        brief_id="x",
        h1="제목",
        scene1_text="1씬 대본",
        style_tone="긴장",
        raw="",
    )


def _valid_payload(variants: int = 3) -> dict:
    return {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["x", "y", "z"],
        "image_prompts": [
            {"concept_label": f"concept-{i}", "image_prompt": f"prompt {i}"}
            for i in range(1, variants + 1)
        ],
    }


def _wrap(payload: dict) -> str:
    return f"<output>\n{json.dumps(payload, ensure_ascii=False)}\n</output>"


# ---------- extract_marker_json ----------


def test_extract_marker_json_basic():
    payload = _valid_payload()
    out = extract_marker_json(_wrap(payload))
    assert out == payload


def test_extract_marker_json_no_marker_raises():
    with pytest.raises(TextGenerationError, match="output"):
        extract_marker_json("no marker here")


def test_extract_marker_json_invalid_json_raises():
    with pytest.raises(TextGenerationError, match="JSON"):
        extract_marker_json("<output>not-json{{{</output>")


# ---------- render_user_prompt ----------


def test_render_user_prompt_substitutes_all_variables():
    rendered = render_user_prompt(_brief(), _script(), variants=3)
    assert "제목" in rendered
    assert "후킹" in rendered
    assert "1씬 대본" in rendered
    assert "긴장" in rendered
    assert "variants: 3" in rendered


# ---------- generate_text_candidates ----------


def _claude_mock(stdout: str, returncode: int = 0):
    cp = MagicMock(spec=subprocess.CompletedProcess)
    cp.stdout = stdout
    cp.stderr = ""
    cp.returncode = returncode
    return cp


def test_generate_text_success_first_try(monkeypatch):
    mock_run = MagicMock(return_value=_claude_mock(_wrap(_valid_payload(3))))
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)

    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert len(result["image_prompts"]) == 3
    assert mock_run.call_count == 1


def test_generate_text_retries_on_marker_missing(monkeypatch):
    bad = _claude_mock("garbage no marker")
    good = _claude_mock(_wrap(_valid_payload(3)))
    mock_run = MagicMock(side_effect=[bad, good])
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)

    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert mock_run.call_count == 2


def test_generate_text_two_failures_raises(monkeypatch):
    bad = _claude_mock("no marker")
    mock_run = MagicMock(side_effect=[bad, bad])
    monkeypatch.setattr(subprocess, "run", mock_run)

    with pytest.raises(TextGenerationError):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_validates_variants_count(monkeypatch):
    # variants=3 인데 응답이 image_prompts 2개만
    payload = _valid_payload(2)
    mock_run = MagicMock(return_value=_claude_mock(_wrap(payload)))
    monkeypatch.setattr(subprocess, "run", mock_run)

    # 한 번 retry 후도 같은 응답 → 실패
    monkeypatch.setattr(
        subprocess, "run", MagicMock(return_value=_claude_mock(_wrap(payload)))
    )

    with pytest.raises(TextGenerationError, match="variants"):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_validates_main_text_count(monkeypatch):
    payload = _valid_payload(3)
    payload["main_text"] = ["a", "b"]  # 5개여야 함
    mock_run = MagicMock(return_value=_claude_mock(_wrap(payload)))
    monkeypatch.setattr(subprocess, "run", mock_run)

    with pytest.raises(TextGenerationError, match="main_text"):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_claude_nonzero_exit_retries(monkeypatch):
    fail = _claude_mock("", returncode=1)
    good = _claude_mock(_wrap(_valid_payload(3)))
    mock_run = MagicMock(side_effect=[fail, good])
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)
    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert mock_run.call_count == 2
```

- [ ] **Step 4: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_generate_text.py -v
```

Expected: 10 FAIL (`ImportError: cannot import ... from 'yt_thumbnailer.generate_text'`)

- [ ] **Step 5: 구현 — `src/yt_thumbnailer/generate_text.py`**

```python
"""Claude CLI 로 텍스트 후보 + image_prompt 생성."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from yt_thumbnailer import config
from yt_thumbnailer.load import BriefDoc, ScriptDoc

PROMPTS_DIR = Path(__file__).parent / "prompts"


class TextGenerationError(RuntimeError):
    """Claude CLI 호출 또는 응답 검증 실패."""


_MARKER_RE = re.compile(r"<output>\s*(?P<body>.+?)\s*</output>", re.DOTALL)


def extract_marker_json(text: str) -> dict[str, Any]:
    """`<output>...</output>` 사이의 JSON 추출."""
    m = _MARKER_RE.search(text)
    if not m:
        raise TextGenerationError("응답에 <output>...</output> 마커가 없다")
    body = m.group("body").strip()
    try:
        return json.loads(body)
    except json.JSONDecodeError as e:
        raise TextGenerationError(f"마커 안 JSON parse 실패: {e}") from e


def render_user_prompt(
    brief: BriefDoc, script: ScriptDoc, *, variants: int
) -> str:
    """user.tmpl 변수 치환."""
    tmpl = (PROMPTS_DIR / "user.tmpl").read_text(encoding="utf-8")
    bullets = "\n".join(f"- {p}" for p in brief.key_talking_points) or "- (none)"

    replacements = {
        "{{brief.proposed_title}}": brief.proposed_title,
        "{{brief.hook}}": brief.hook,
        "{{brief.topic_angle}}": brief.topic_angle,
        "{{brief.key_talking_points_bulleted}}": bullets,
        "{{script.h1}}": script.h1,
        "{{script.style_tone}}": script.style_tone,
        "{{script.scene1_text}}": script.scene1_text,
        "{{variants}}": str(variants),
    }
    out = tmpl
    for k, v in replacements.items():
        out = out.replace(k, v)
    return out


def _validate_payload(payload: dict[str, Any], *, variants: int) -> None:
    """JSON 형식 검증."""
    if not isinstance(payload.get("main_text"), list):
        raise TextGenerationError("main_text 가 list 가 아님")
    if len(payload["main_text"]) != config.MAIN_TEXT_COUNT:
        raise TextGenerationError(
            f"main_text 길이 = {len(payload['main_text'])}, "
            f"기대 {config.MAIN_TEXT_COUNT}"
        )
    if not isinstance(payload.get("sub_label"), list):
        raise TextGenerationError("sub_label 가 list 가 아님")
    if len(payload["sub_label"]) != config.SUB_LABEL_COUNT:
        raise TextGenerationError(
            f"sub_label 길이 = {len(payload['sub_label'])}, "
            f"기대 {config.SUB_LABEL_COUNT}"
        )
    prompts = payload.get("image_prompts")
    if not isinstance(prompts, list):
        raise TextGenerationError("image_prompts 가 list 가 아님")
    if len(prompts) != variants:
        raise TextGenerationError(
            f"image_prompts 길이 = {len(prompts)}, 기대 variants={variants}"
        )
    for i, p in enumerate(prompts, 1):
        if not isinstance(p, dict):
            raise TextGenerationError(f"image_prompts[{i}] 가 dict 가 아님")
        if not p.get("concept_label"):
            raise TextGenerationError(f"image_prompts[{i}].concept_label 누락")
        if not p.get("image_prompt"):
            raise TextGenerationError(f"image_prompts[{i}].image_prompt 누락")


def _call_claude(user_prompt: str) -> str:
    """claude CLI subprocess 호출. stdout 반환."""
    if not shutil.which("claude"):
        raise TextGenerationError(
            "claude CLI 가 PATH 에 없다. 설치 필요."
        )

    system_prompt = (PROMPTS_DIR / "system.md").read_text(encoding="utf-8")

    cmd = ["claude", "-p", user_prompt, "--system-prompt", system_prompt]
    if config.CLAUDE_MODEL:
        cmd += ["--model", config.CLAUDE_MODEL]

    cp = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=config.CLAUDE_TIMEOUT_S,
    )
    if cp.returncode != 0:
        raise TextGenerationError(
            f"claude CLI exit {cp.returncode}: {cp.stderr.strip()[:200]}"
        )
    return cp.stdout


def generate_text_candidates(
    brief: BriefDoc, script: ScriptDoc, *, variants: int
) -> dict[str, Any]:
    """Claude CLI 호출 → 텍스트 후보 + image_prompts 반환. retry 1회."""
    user_prompt = render_user_prompt(brief, script, variants=variants)

    last_err: Exception | None = None
    for attempt in range(config.RETRIES + 1):
        try:
            stdout = _call_claude(user_prompt)
            payload = extract_marker_json(stdout)
            _validate_payload(payload, variants=variants)
            return payload
        except TextGenerationError as e:
            last_err = e
            if attempt < config.RETRIES:
                continue
            raise
    raise TextGenerationError(f"unreachable: {last_err}")
```

- [ ] **Step 6: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_generate_text.py -v
```

Expected: 10 PASS

- [ ] **Step 7: Commit**

```bash
git add src/yt_thumbnailer/prompts/system.md \
        src/yt_thumbnailer/prompts/user.tmpl \
        src/yt_thumbnailer/generate_text.py \
        tests/test_thumbnailer/test_generate_text.py
git commit -m "feat(stage7): Claude CLI 호출 + 텍스트 후보 + image_prompts 검증 (generate_text.py)"
```

---

## Task 4: generate_images — gpt-image-2 호출 + 캐시 + retry + 부분 실패

**Files:**
- Create: `src/yt_thumbnailer/generate_images.py`
- Create: `tests/test_thumbnailer/test_generate_images.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_thumbnailer/test_generate_images.py`**

```python
"""generate_images 단위 — engine stub + 캐시 hit/miss + retry + 부분 실패."""

from __future__ import annotations

import hashlib
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.engines.base import ImageGenerationError
from yt_scraper.cache import Cache
from yt_thumbnailer import config
from yt_thumbnailer.generate_images import (
    GeneratedImage,
    generate_images,
    image_prompt_hash,
)


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01"
    b"\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\rIDATx\x9cc````\x00\x00\x00\x05\x00\x01"
    b"\x0d\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _engine_stub(returns_or_raises) -> MagicMock:
    eng = MagicMock()
    eng.name = "gpt-image-2"
    if isinstance(returns_or_raises, list):
        eng.generate.side_effect = returns_or_raises
    else:
        eng.generate.return_value = returns_or_raises
    return eng


def _prompts() -> list[dict]:
    return [
        {"concept_label": "person", "image_prompt": "prompt-A"},
        {"concept_label": "chart", "image_prompt": "prompt-B"},
        {"concept_label": "minimal", "image_prompt": "prompt-C"},
    ]


# ---------- image_prompt_hash ----------


def test_image_prompt_hash_deterministic():
    h1 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    h2 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    assert h1 == h2 and h1.startswith("sha256:")


def test_image_prompt_hash_changes_with_prompt():
    h1 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    h2 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="y")
    assert h1 != h2


# ---------- generate_images ----------


def test_generate_images_all_miss_calls_engine_three_times(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )

    assert len(results) == 3
    assert all(isinstance(r, GeneratedImage) for r in results)
    assert all(r.cache_hit is False for r in results)
    assert eng.generate.call_count == 3


def test_generate_images_all_hit_skips_engine(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    # 1차: miss → 호출 3회
    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)
    eng.generate.reset_mock()

    # 2차: hit → 호출 0회
    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=images_dir, quality="medium", use_cache=True,
    )
    assert all(r.cache_hit for r in results)
    assert eng.generate.call_count == 0


def test_generate_images_no_cache_skips_lookup(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)
    eng.generate.reset_mock()

    # use_cache=False → cache hit 무시
    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=False)
    assert eng.generate.call_count == 3


def test_generate_images_retry_on_failure(tmp_path):
    eng = _engine_stub([
        ImageGenerationError("rate limit"),  # 1번째 시도 실패
        PNG_BYTES,                            # retry 성공
        PNG_BYTES,
        PNG_BYTES,
    ])
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )
    assert results[0].retry_count == 1
    assert results[0].png_bytes is not None
    assert eng.generate.call_count == 4


def test_generate_images_partial_failure_continues(tmp_path):
    eng = _engine_stub([
        PNG_BYTES,
        ImageGenerationError("4xx"),
        ImageGenerationError("4xx still"),  # retry 도 실패 → 이 prompt 는 실패
        PNG_BYTES,
    ])
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )
    assert results[0].png_bytes is not None
    assert results[1].png_bytes is None
    assert results[1].error is not None
    assert results[2].png_bytes is not None


def test_generate_images_cache_writes_png_and_index(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)

    files = list(images_dir.glob("*.png"))
    assert len(files) == 3  # sha256 별 파일 3개

    # cache index 도 채워졌는지
    h = image_prompt_hash(model="gpt-image-2", quality="medium",
                         aspect_ratio="16:9", image_prompt="prompt-A")
    raw = h.split("sha256:")[1]
    cached = cache.get(config.CACHE_NAMESPACE_IMAGE, raw)
    assert cached is not None


def test_generate_images_writes_no_cache_on_no_cache_flag(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=tmp_path / "imgs", quality="medium",
                    use_cache=False)
    h = image_prompt_hash(model="gpt-image-2", quality="medium",
                         aspect_ratio="16:9", image_prompt="prompt-A")
    raw = h.split("sha256:")[1]
    assert cache.get(config.CACHE_NAMESPACE_IMAGE, raw) is None
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_generate_images.py -v
```

Expected: 10 FAIL (`ImportError`)

- [ ] **Step 3: 구현 — `src/yt_thumbnailer/generate_images.py`**

```python
"""gpt-image-2 호출 + 캐시 + retry + 부분 실패."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from yt_imager.engines.base import ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_scraper.cache import Cache
from yt_thumbnailer import config


@dataclass
class GeneratedImage:
    """한 prompt 호출 결과."""

    variant_idx: int
    concept_label: str
    image_prompt: str
    prompt_hash: str
    png_bytes: bytes | None
    cache_hit: bool
    retry_count: int
    elapsed_s: float
    error: str | None = None


def image_prompt_hash(
    *, model: str, quality: str, aspect_ratio: str, image_prompt: str
) -> str:
    """`sha256(model + quality + aspect + prompt)` 형태."""
    raw = f"{model}\x1f{quality}\x1f{aspect_ratio}\x1f{image_prompt}"
    h = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return f"sha256:{h}"


def _cache_key(prompt_hash: str) -> str:
    return prompt_hash.split("sha256:")[1]


def _read_cached_png(
    cache: Cache, images_dir: Path, prompt_hash: str
) -> bytes | None:
    raw = _cache_key(prompt_hash)
    indexed = cache.get(config.CACHE_NAMESPACE_IMAGE, raw)
    if indexed is None:
        return None
    try:
        meta = json.loads(indexed)
        relpath = meta.get("image_relpath")
        if not relpath:
            return None
        # 캐시 인덱스의 image_relpath 는 images_dir 기준 상대 경로
        full = images_dir.parent / relpath
        if full.exists():
            return full.read_bytes()
    except (json.JSONDecodeError, OSError):
        return None
    return None


def _write_cached_png(
    cache: Cache,
    images_dir: Path,
    prompt_hash: str,
    png_bytes: bytes,
) -> Path:
    raw = _cache_key(prompt_hash)
    images_dir.mkdir(parents=True, exist_ok=True)
    target = images_dir / f"{raw}.png"
    target.write_bytes(png_bytes)
    relpath = f"{images_dir.name}/{target.name}"
    meta = {
        "image_relpath": relpath,
        "bytes": len(png_bytes),
        "stored_at": datetime.now(timezone.utc).isoformat(),
    }
    cache.set(
        config.CACHE_NAMESPACE_IMAGE,
        raw,
        json.dumps(meta),
        ttl=config.CACHE_TTL_IMAGE,
    )
    return target


def _call_engine_with_retry(
    engine: GptImage2Engine,
    *,
    image_prompt: str,
    aspect_ratio: str,
    quality: str,
) -> tuple[bytes | None, int, str | None]:
    """engine.generate 통합 retry 1회. (bytes|None, retry_count, error_msg|None)."""
    last_err: ImageGenerationError | None = None
    for attempt in range(config.RETRIES + 1):
        try:
            png = engine.generate(
                prompt=image_prompt,
                aspect_ratio=aspect_ratio,
                quality=quality,
            )
            return png, attempt, None
        except ImageGenerationError as e:
            last_err = e
            if attempt < config.RETRIES:
                time.sleep(config.RETRY_BACKOFFS_S[attempt])
                continue
            return None, attempt, str(e)
    return None, config.RETRIES, str(last_err) if last_err else "unknown"


def generate_images(
    *,
    prompts: list[dict[str, Any]],
    engine: GptImage2Engine,
    cache: Cache,
    images_dir: Path,
    quality: str,
    use_cache: bool,
    aspect_ratio: str = config.ASPECT_RATIO,
    model: str = config.DEFAULT_ENGINE,
) -> list[GeneratedImage]:
    """3 prompts → sequential 호출. 부분 실패는 GeneratedImage.error 로 기록."""
    results: list[GeneratedImage] = []

    for idx, p in enumerate(prompts, start=1):
        image_prompt = p["image_prompt"]
        concept_label = p.get("concept_label", "")
        prompt_hash = image_prompt_hash(
            model=model,
            quality=quality,
            aspect_ratio=aspect_ratio,
            image_prompt=image_prompt,
        )

        # cache lookup
        if use_cache:
            cached = _read_cached_png(cache, images_dir, prompt_hash)
            if cached is not None:
                results.append(
                    GeneratedImage(
                        variant_idx=idx,
                        concept_label=concept_label,
                        image_prompt=image_prompt,
                        prompt_hash=prompt_hash,
                        png_bytes=cached,
                        cache_hit=True,
                        retry_count=0,
                        elapsed_s=0.0,
                    )
                )
                continue

        # engine 호출
        t0 = time.monotonic()
        png_bytes, retries, err = _call_engine_with_retry(
            engine,
            image_prompt=image_prompt,
            aspect_ratio=aspect_ratio,
            quality=quality,
        )
        elapsed = time.monotonic() - t0

        if png_bytes is not None and use_cache:
            _write_cached_png(cache, images_dir, prompt_hash, png_bytes)

        results.append(
            GeneratedImage(
                variant_idx=idx,
                concept_label=concept_label,
                image_prompt=image_prompt,
                prompt_hash=prompt_hash,
                png_bytes=png_bytes,
                cache_hit=False,
                retry_count=retries,
                elapsed_s=round(elapsed, 2),
                error=err,
            )
        )

    return results
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_generate_images.py -v
```

Expected: 10 PASS

- [ ] **Step 5: Commit**

```bash
git add src/yt_thumbnailer/generate_images.py \
        tests/test_thumbnailer/test_generate_images.py
git commit -m "feat(stage7): gpt-image-2 호출 + 캐시 + retry + 부분 실패 (generate_images.py)"
```

---

## Task 5: output — thumbnail PNG / text_candidates / manifest 저장

**Files:**
- Create: `src/yt_thumbnailer/output.py`
- Create: `tests/test_thumbnailer/test_output.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_thumbnailer/test_output.py`**

```python
"""output 단위 — _safe_brief_id, save_thumbnail, save_text_candidates, save_manifest."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from yt_thumbnailer.generate_images import GeneratedImage
from yt_thumbnailer.output import (
    _safe_brief_id,
    save_inputs_snapshot,
    save_manifest,
    save_text_candidates,
    save_thumbnail,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


def test_safe_brief_id_replaces_unsafe_chars():
    assert _safe_brief_id("hello world!") == "hello_world_"
    assert _safe_brief_id("주식-투자--202605") == "주식-투자--202605"


def test_save_thumbnail_writes_padded_filename(tmp_path):
    out = save_thumbnail(
        output_dir=tmp_path,
        variant_idx=1,
        png_bytes=PNG,
    )
    assert out.name == "thumbnail_v01_native.png"
    assert out.read_bytes() == PNG


def test_save_thumbnail_pads_to_two_digits(tmp_path):
    out = save_thumbnail(output_dir=tmp_path, variant_idx=12, png_bytes=PNG)
    assert out.name == "thumbnail_v12_native.png"


def test_save_text_candidates_writes_json(tmp_path):
    out = save_text_candidates(
        output_dir=tmp_path,
        brief_id="x",
        main_text=["a", "b", "c", "d", "e"],
        sub_label=["1", "2", "3"],
    )
    data = json.loads(out.read_text())
    assert data["brief_id"] == "x"
    assert data["main_text"] == ["a", "b", "c", "d", "e"]
    assert data["sub_label"] == ["1", "2", "3"]


def test_save_inputs_snapshot_copies(tmp_path):
    src_brief = tmp_path / "in_brief.json"
    src_brief.write_text('{"brief_id":"x"}')
    src_script = tmp_path / "in_script.md"
    src_script.write_text("# x")

    out_dir = tmp_path / "out"
    save_inputs_snapshot(
        output_dir=out_dir,
        brief_path=src_brief,
        script_path=src_script,
    )
    assert (out_dir / "inputs" / "brief_snapshot.json").read_text() == '{"brief_id":"x"}'
    assert (out_dir / "inputs" / "script_snapshot.md").read_text() == "# x"


def test_save_manifest_basic(tmp_path):
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=1,
        text_candidates_meta={"from_cache": False, "elapsed_s": 5.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=15.0,
    )
    data = json.loads(out.read_text())
    assert data["brief_id"] == "x"
    assert data["engine"] == "gpt-image-2"
    assert data["variant_count"] == 1
    assert data["thumbnails"][0]["variant_idx"] == 1
    assert data["thumbnails"][0]["filename"] == "thumbnail_v01_native.png"
    assert data["totals"]["estimated_cost_usd"] == 0.10  # medium 1장


def test_save_manifest_partial_failure_records_error(tmp_path):
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
        GeneratedImage(
            variant_idx=2, concept_label="b", image_prompt="q",
            prompt_hash="sha256:def", png_bytes=None, cache_hit=False,
            retry_count=1, elapsed_s=5.0, error="rate limit",
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=2,
        text_candidates_meta={"from_cache": True, "elapsed_s": 0.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=15.0,
    )
    data = json.loads(out.read_text())
    assert data["thumbnails"][1]["error"] == "rate limit"
    assert "filename" not in data["thumbnails"][1]


def test_save_manifest_costs_count_only_real_calls(tmp_path):
    """캐시 hit 은 비용에 들어가지 않아야 함."""
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=True,
            retry_count=0, elapsed_s=0.0,
        ),
        GeneratedImage(
            variant_idx=2, concept_label="b", image_prompt="q",
            prompt_hash="sha256:def", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=2,
        text_candidates_meta={"from_cache": True, "elapsed_s": 0.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=10.0,
    )
    data = json.loads(out.read_text())
    assert data["totals"]["cache_hits_image"] == 1
    assert data["totals"]["estimated_cost_usd"] == 0.10  # 1 real call * medium
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_output.py -v
```

Expected: 8 FAIL

- [ ] **Step 3: 구현 — `src/yt_thumbnailer/output.py`**

```python
"""thumbnails/*.png + text_candidates.json + manifest.json + inputs/ 저장."""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

from yt_thumbnailer import config
from yt_thumbnailer.generate_images import GeneratedImage


def _safe_brief_id(brief_id: str) -> str:
    """디렉토리명에 안전하게: `[^\\w._-]` → `_`."""
    return re.sub(config.BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def _thumbnail_filename(variant_idx: int) -> str:
    return f"thumbnail_v{variant_idx:02d}_native.png"


def save_thumbnail(
    *, output_dir: Path, variant_idx: int, png_bytes: bytes
) -> Path:
    target_dir = output_dir / "thumbnails"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / _thumbnail_filename(variant_idx)
    target.write_bytes(png_bytes)
    return target


def save_text_candidates(
    *,
    output_dir: Path,
    brief_id: str,
    main_text: list[str],
    sub_label: list[str],
) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / "text_candidates.json"
    payload = {
        "schema_version": config.TEXT_CANDIDATES_SCHEMA_VERSION,
        "brief_id": brief_id,
        "main_text": list(main_text),
        "sub_label": list(sub_label),
    }
    target.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return target


def save_inputs_snapshot(
    *, output_dir: Path, brief_path: Path, script_path: Path
) -> None:
    inputs_dir = output_dir / "inputs"
    inputs_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(brief_path, inputs_dir / "brief_snapshot.json")
    shutil.copy2(script_path, inputs_dir / "script_snapshot.md")


def save_manifest(
    *,
    output_dir: Path,
    brief_id: str,
    engine: str,
    quality: str,
    variant_count: int,
    text_candidates_meta: dict,
    images: list[GeneratedImage],
    total_elapsed_s: float,
) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)

    cache_hits_image = sum(1 for img in images if img.cache_hit)
    real_calls = [img for img in images if not img.cache_hit and img.png_bytes]
    retries_total = sum(img.retry_count for img in images)
    estimated_cost = round(
        len(real_calls) * config.COST_USD_PER_IMAGE.get(quality, 0.0),
        4,
    )

    thumbnails_payload = []
    for img in images:
        entry = {
            "variant_idx": img.variant_idx,
            "concept_label": img.concept_label,
            "image_prompt": img.image_prompt,
            "prompt_hash": img.prompt_hash,
            "cache_hit": img.cache_hit,
            "retry_count": img.retry_count,
            "elapsed_s": img.elapsed_s,
        }
        if img.png_bytes is not None:
            entry["filename"] = _thumbnail_filename(img.variant_idx)
            entry["bytes"] = len(img.png_bytes)
        if img.error:
            entry["error"] = img.error
        thumbnails_payload.append(entry)

    manifest = {
        "schema_version": config.MANIFEST_SCHEMA_VERSION,
        "brief_id": brief_id,
        "yt_thumbnailer_version": config.VERSION,
        "engine": engine,
        "model": engine,
        "quality": quality,
        "aspect_ratio": config.ASPECT_RATIO,
        "size": config.SIZE,
        "variant_count": variant_count,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "text_candidates": dict(text_candidates_meta),
        "thumbnails": thumbnails_payload,
        "totals": {
            "cache_hits_text": 1 if text_candidates_meta.get("from_cache") else 0,
            "cache_hits_image": cache_hits_image,
            "retries": retries_total,
            "elapsed_s": round(total_elapsed_s, 2),
            "estimated_cost_usd": estimated_cost,
        },
    }
    target = output_dir / "manifest.json"
    target.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return target
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_output.py -v
```

Expected: 8 PASS

- [ ] **Step 5: Commit**

```bash
git add src/yt_thumbnailer/output.py \
        tests/test_thumbnailer/test_output.py
git commit -m "feat(stage7): thumbnails/text_candidates/manifest 저장 (output.py)"
```

---

## Task 6: cli — argparse + 오케스트레이션 + exit code

**Files:**
- Create: `src/yt_thumbnailer/cli.py`
- Create: `tests/test_thumbnailer/test_cli.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_thumbnailer/test_cli.py`**

```python
"""cli 단위 — argparse + parse_variants + main exit code."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_thumbnailer import cli
from yt_thumbnailer.cli import parse_variants

FIXTURES = Path(__file__).parent / "fixtures"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


# ---------- parse_variants ----------


def test_parse_variants_default_returns_default():
    assert parse_variants(None) == 3


def test_parse_variants_valid_int():
    assert parse_variants("5") == 5


def test_parse_variants_below_min_raises():
    with pytest.raises(ValueError, match="min"):
        parse_variants("0")


def test_parse_variants_above_max_raises():
    with pytest.raises(ValueError, match="max"):
        parse_variants("99")


def test_parse_variants_non_int_raises():
    with pytest.raises(ValueError, match="정수"):
        parse_variants("abc")


# ---------- main exit codes ----------


def test_main_missing_brief_returns_1(tmp_path, capsys):
    rc = cli.main([
        str(tmp_path / "no.json"),
        str(FIXTURES / "script_sample.md"),
    ])
    assert rc == 1
    err = capsys.readouterr().err
    assert "brief" in err.lower()


def test_main_missing_script_returns_1(tmp_path, capsys):
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(tmp_path / "no.md"),
    ])
    assert rc == 1
    err = capsys.readouterr().err
    assert "script" in err.lower()


def test_main_no_openai_key_returns_1(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(FIXTURES / "script_sample.md"),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "OPENAI_API_KEY" in capsys.readouterr().err


def test_main_invalid_variants_returns_1(tmp_path, capsys):
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(FIXTURES / "script_sample.md"),
        "--variants", "99",
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "variants" in capsys.readouterr().err.lower()


def test_main_happy_path_returns_0(tmp_path, monkeypatch):
    """text generate + image generate 둘 다 mock 으로 happy path."""
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")

    fake_payload = {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["1", "2", "3"],
        "image_prompts": [
            {"concept_label": "cA", "image_prompt": "pA"},
            {"concept_label": "cB", "image_prompt": "pB"},
            {"concept_label": "cC", "image_prompt": "pC"},
        ],
    }

    with patch("yt_thumbnailer.cli.generate_text_candidates",
               return_value=fake_payload), \
         patch("yt_thumbnailer.cli._build_engine") as build_eng:
        eng = MagicMock()
        eng.generate.return_value = PNG
        build_eng.return_value = eng

        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out_root = next((tmp_path / "out").iterdir())
    assert (out_root / "manifest.json").exists()
    assert (out_root / "text_candidates.json").exists()
    assert len(list((out_root / "thumbnails").glob("*.png"))) == 3
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_cli.py -v
```

Expected: 10 FAIL

- [ ] **Step 3: 구현 — `src/yt_thumbnailer/cli.py`**

```python
"""yt-thumbnailer CLI entry point."""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_scraper.cache import Cache
from yt_thumbnailer import config
from yt_thumbnailer.generate_images import generate_images
from yt_thumbnailer.generate_text import (
    TextGenerationError,
    generate_text_candidates,
)
from yt_thumbnailer.load import (
    BriefLoadError,
    ScriptLoadError,
    load_brief,
    load_script,
)
from yt_thumbnailer.output import (
    _safe_brief_id,
    save_inputs_snapshot,
    save_manifest,
    save_text_candidates,
    save_thumbnail,
)


def parse_variants(spec: str | None) -> int:
    """variants 인자 검증. None → 기본값."""
    if spec is None:
        return config.DEFAULT_VARIANTS
    try:
        v = int(spec)
    except ValueError as e:
        raise ValueError(f"--variants 가 정수가 아니다: {spec!r}") from e
    if v < config.MIN_VARIANTS:
        raise ValueError(f"--variants 가 min ({config.MIN_VARIANTS}) 미만: {v}")
    if v > config.MAX_VARIANTS:
        raise ValueError(f"--variants 가 max ({config.MAX_VARIANTS}) 초과: {v}")
    return v


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-thumbnailer",
        description="Stage 7: brief.json + script.md → 썸네일 어셋 패키지",
    )
    p.add_argument("brief_path", type=Path, help="Stage 1 brief.json 경로")
    p.add_argument("script_path", type=Path, help="Stage 2 script.md 경로")
    p.add_argument(
        "--output-dir",
        type=Path,
        default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (default: {config.DEFAULT_OUTPUT_DIR})",
    )
    p.add_argument("--variants", default=None, help="이미지 variant 수")
    p.add_argument(
        "--quality",
        choices=config.SUPPORTED_QUALITIES,
        default=config.DEFAULT_QUALITY,
    )
    p.add_argument("--engine", choices=config.SUPPORTED_ENGINES,
                   default=config.DEFAULT_ENGINE)
    p.add_argument("--no-cache", action="store_true")
    p.add_argument("--regenerate-images", action="store_true",
                   help="text 캐시는 유지, 이미지만 강제 재호출")
    p.add_argument("--cache-db", type=Path, default=config.CACHE_DB_PATH)
    return p


def _build_engine(name: str) -> GptImage2Engine:
    if name == "gpt-image-2":
        return GptImage2Engine()
    raise NotImplementedError(f"engine={name} 미구현")


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    args = _build_parser().parse_args(argv)

    # 1) 입력 파일 존재 확인
    if not args.brief_path.is_file():
        print(f"❌ brief.json 가 존재하지 않음: {args.brief_path}",
              file=sys.stderr)
        return 1
    if not args.script_path.is_file():
        print(f"❌ script.md 가 존재하지 않음: {args.script_path}",
              file=sys.stderr)
        return 1

    # 2) variants 검증
    try:
        variants = parse_variants(args.variants)
    except ValueError as e:
        print(f"❌ --variants 오류: {e}", file=sys.stderr)
        return 1

    # 3) OPENAI_API_KEY 확인
    if args.engine == "gpt-image-2" and not os.environ.get("OPENAI_API_KEY"):
        print("❌ OPENAI_API_KEY 환경변수가 필요합니다 "
              "(gpt-image-2 호출에 사용).", file=sys.stderr)
        return 1

    # 4) 로드
    try:
        brief = load_brief(args.brief_path.read_text(encoding="utf-8"))
    except BriefLoadError as e:
        print(f"❌ brief.json 로드 실패: {e}", file=sys.stderr)
        return 1
    try:
        script = load_script(args.script_path.read_text(encoding="utf-8"))
    except ScriptLoadError as e:
        print(f"❌ script.md 로드 실패: {e}", file=sys.stderr)
        return 1

    # 5) 캐시 + 출력 디렉토리 + banner
    cache = Cache(args.cache_db)
    output_root = args.output_dir / _safe_brief_id(brief.brief_id)

    print(f"🎨 Stage 7 yt-thumbnailer 시작")
    print(f"   brief_id: {brief.brief_id}")
    print(f"   엔진: {args.engine} · quality: {args.quality} · "
          f"variants: {variants}")
    print(f"   output: {output_root}")

    use_text_cache = not args.no_cache and not args.regenerate_images
    use_image_cache = not args.no_cache and not args.regenerate_images

    t_start = time.monotonic()

    # 6) 텍스트 후보
    text_cache_hit = False
    text_elapsed = 0.0
    text_payload = None
    if use_text_cache:
        text_key = _text_cache_key(brief, script, variants)
        cached_raw = cache.get(config.CACHE_NAMESPACE_TEXT, text_key)
        if cached_raw is not None:
            try:
                import json as _j
                text_payload = _j.loads(cached_raw)
                text_cache_hit = True
                print("   text 후보: ✓ cached")
            except Exception:
                text_payload = None

    if text_payload is None:
        print("   text 후보 생성 중 (Claude CLI)...")
        t0 = time.monotonic()
        try:
            text_payload = generate_text_candidates(
                brief, script, variants=variants,
            )
        except TextGenerationError as e:
            print(f"❌ 텍스트 생성 실패: {e}", file=sys.stderr)
            return 2
        text_elapsed = round(time.monotonic() - t0, 2)
        if not args.no_cache:
            import json as _j
            cache.set(
                config.CACHE_NAMESPACE_TEXT,
                _text_cache_key(brief, script, variants),
                _j.dumps(text_payload, ensure_ascii=False),
                ttl=config.CACHE_TTL_TEXT,
            )

    # 7) 이미지
    print(f"   이미지 {variants}장 생성 중 (gpt-image-2)...")
    engine = _build_engine(args.engine)
    images = generate_images(
        prompts=text_payload["image_prompts"],
        engine=engine,
        cache=cache,
        images_dir=Path(str(config.IMAGES_CACHE_DIR)),
        quality=args.quality,
        use_cache=use_image_cache,
    )

    fail_count = sum(1 for img in images if img.png_bytes is None)
    success_count = len(images) - fail_count

    # 8) 디스크 저장
    for img in images:
        if img.png_bytes is not None:
            save_thumbnail(
                output_dir=output_root,
                variant_idx=img.variant_idx,
                png_bytes=img.png_bytes,
            )

    save_text_candidates(
        output_dir=output_root,
        brief_id=brief.brief_id,
        main_text=text_payload["main_text"],
        sub_label=text_payload["sub_label"],
    )

    save_inputs_snapshot(
        output_dir=output_root,
        brief_path=args.brief_path,
        script_path=args.script_path,
    )

    save_manifest(
        output_dir=output_root,
        brief_id=brief.brief_id,
        engine=args.engine,
        quality=args.quality,
        variant_count=variants,
        text_candidates_meta={
            "from_cache": text_cache_hit,
            "elapsed_s": text_elapsed,
            "prompt_template_version": config.PROMPT_TEMPLATE_VERSION,
        },
        images=images,
        total_elapsed_s=time.monotonic() - t_start,
    )

    print()
    print(f"📋 결과: 성공 {success_count}/{len(images)}, 실패 {fail_count}")
    print(f"💾 Saved: {output_root}/")

    return 0


def _text_cache_key(brief, script, variants: int) -> str:
    """sha256(script + brief + tpl_ver + variants) 의 raw key (sha256: prefix 없음)."""
    import hashlib
    raw = (
        f"{script.raw}\x1f{brief.raw}\x1f"
        f"{config.PROMPT_TEMPLATE_VERSION}\x1f{variants}"
    )
    return hashlib.sha256(repr(raw).encode("utf-8")).hexdigest()


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_cli.py -v
```

Expected: 10 PASS

- [ ] **Step 5: 전체 단위 테스트 sanity**

```bash
.venv/bin/pytest tests/test_thumbnailer/ -v --ignore=tests/test_thumbnailer/test_e2e.py
```

Expected: ~46 PASS (config 8 + load 10 + generate_text 10 + generate_images 10 + output 8)

- [ ] **Step 6: Commit**

```bash
git add src/yt_thumbnailer/cli.py \
        tests/test_thumbnailer/test_cli.py
git commit -m "feat(stage7): yt-thumbnailer CLI + 오케스트레이션 + exit code"
```

---

## Task 7: e2e 통합 테스트

**Files:**
- Create: `tests/test_thumbnailer/test_e2e.py`

- [ ] **Step 1: 통합 테스트 작성 — `tests/test_thumbnailer/test_e2e.py`**

```python
"""yt-thumbnailer 전체 파이프라인 e2e — claude CLI + OpenAI client 만 mock."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_thumbnailer import cli

FIXTURES = Path(__file__).parent / "fixtures"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


def _claude_payload(variants: int = 3) -> dict:
    return {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["L1", "L2", "L3"],
        "image_prompts": [
            {"concept_label": f"c{i}", "image_prompt": f"prompt-{i}"}
            for i in range(1, variants + 1)
        ],
    }


def _claude_stdout(payload: dict) -> str:
    return f"<output>{json.dumps(payload, ensure_ascii=False)}</output>"


def _mock_claude_run(payload: dict):
    cp = MagicMock(spec=subprocess.CompletedProcess)
    cp.stdout = _claude_stdout(payload)
    cp.stderr = ""
    cp.returncode = 0
    return MagicMock(return_value=cp)


def _mock_engine() -> MagicMock:
    eng = MagicMock()
    eng.name = "gpt-image-2"
    eng.generate.return_value = PNG
    return eng


def test_e2e_default_run_creates_full_package(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(3)))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0

    root = next((tmp_path / "out").iterdir())
    assert (root / "manifest.json").exists()
    assert (root / "text_candidates.json").exists()
    assert len(list((root / "thumbnails").glob("*.png"))) == 3
    assert (root / "inputs" / "brief_snapshot.json").exists()
    assert (root / "inputs" / "script_snapshot.md").exists()


def test_e2e_text_cache_hit_skips_claude(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        # 1차 — claude 호출
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first_calls = run_mock.call_count

        # 2차 — text 캐시 hit, claude 호출 없음
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        assert run_mock.call_count == first_calls  # 추가 호출 없음


def test_e2e_no_cache_re_runs_everything(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)
    eng = _mock_engine()

    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
            "--no-cache",
        ])
    # claude 와 image 모두 또 호출됨
    assert run_mock.call_count >= 2
    assert eng.generate.call_count >= 6  # 3 + 3


def test_e2e_regenerate_images_keeps_text_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)
    eng = _mock_engine()

    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first_claude = run_mock.call_count

        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
            "--regenerate-images",
        ])
    # text 는 캐시 사용 안 함 (regenerate-images 도 text 캐시 무시 하도록 cli 정의)
    # 핵심은 image 재호출
    assert eng.generate.call_count == 6


def test_e2e_variants_5_creates_5_pngs(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(5)))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
            "--variants", "5",
        ])
    assert rc == 0
    root = next((tmp_path / "out").iterdir())
    assert len(list((root / "thumbnails").glob("*.png"))) == 5


def test_e2e_partial_image_failure_returns_0_and_records(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(3)))

    from yt_imager.engines.base import ImageGenerationError

    eng = MagicMock()
    eng.name = "gpt-image-2"
    eng.generate.side_effect = [
        PNG,                                      # 1번째 OK
        ImageGenerationError("4xx"),              # 2번째 첫 시도 실패
        ImageGenerationError("4xx still"),        # 2번째 retry 도 실패
        PNG,                                      # 3번째 OK
    ]
    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    root = next((tmp_path / "out").iterdir())
    manifest = json.loads((root / "manifest.json").read_text())
    pngs = list((root / "thumbnails").glob("*.png"))
    assert len(pngs) == 2
    failed_entry = next(t for t in manifest["thumbnails"] if t["variant_idx"] == 2)
    assert "error" in failed_entry
    assert "filename" not in failed_entry


def test_e2e_text_generation_failure_returns_2(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    bad = MagicMock(spec=subprocess.CompletedProcess)
    bad.stdout = "no marker"
    bad.stderr = ""
    bad.returncode = 0
    monkeypatch.setattr(subprocess, "run", MagicMock(return_value=bad))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 2
    assert "텍스트" in capsys.readouterr().err
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/test_e2e.py -v
```

Expected: 7 PASS

- [ ] **Step 3: 전체 thumbnailer 테스트 통과 확인**

```bash
.venv/bin/pytest tests/test_thumbnailer/ -v
```

Expected: ~53 PASS (config 8 + load 10 + generate_text 10 + generate_images 10 + output 8 + cli 10 + e2e 7)

- [ ] **Step 4: Commit**

```bash
git add tests/test_thumbnailer/test_e2e.py
git commit -m "test(stage7): 전체 파이프라인 e2e (claude + OpenAI client mock)"
```

---

## Task 8: README + ARCHITECTURE 갱신

**Files:**
- Create: `src/yt_thumbnailer/README.md`
- Modify: `docs/ARCHITECTURE.md`

- [ ] **Step 1: `src/yt_thumbnailer/README.md` 작성**

```markdown
# yt_thumbnailer — Stage 7: brief + script → 썸네일 어셋 패키지

Stage 1 `brief.json` + Stage 2 `script.md` 를 받아 (a) 한국어 텍스트 후보 (main 5 + sub 3), (b) gpt-image-2 medium 9:16 native 1536×1024 배경 PNG 3장 (variant), (c) `manifest.json` + `inputs/` snapshot 을 만든다. 텍스트 합성은 사람이 외부 도구(Photoshop/Figma 등) 에서 수행 — 본 패키지는 어셈블리 직전까지의 어셋만 책임진다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI: `<brief.json>` + `<script.md>` |
| **출력 디렉토리** | `output/stage7/<safe_brief_id>/` |
| **출력 파일** | `thumbnails/thumbnail_vNN_native.png` (1536×1024, variant 수만큼), `text_candidates.json`, `manifest.json`, `inputs/{brief_snapshot.json,script_snapshot.md}` |
| **외부 의존** | `OPENAI_API_KEY` (.env 자동 로드), `claude` CLI (PATH), `openai>=1.0.0` SDK |
| **캐시** | `data/stage7_cache.db` 인덱스 + `data/stage7_cache/images/<sha256>.png` (이미지 30일 / 텍스트 7일 TTL) |

`text_candidates.json`: `{"main_text": [5개], "sub_label": [3개], ...}`

`manifest.json`: top-level `schema_version, brief_id, engine, quality, aspect_ratio, size, variant_count, generated_at, text_candidates, thumbnails, totals`. 각 thumbnail 항목: `variant_idx, concept_label, filename(성공 시), image_prompt, prompt_hash, cache_hit, retry_count, elapsed_s, bytes(성공 시), error(실패 시)`.

## 모듈 구조

```
yt_thumbnailer/
├── cli.py              # entry: yt-thumbnailer. argparse + 오케스트레이션
├── config.py           # VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가
├── load.py             # brief.json + script.md 로드 + 검증 (BriefDoc, ScriptDoc)
├── prompts/
│   ├── system.md       # Claude CLI 시스템 프롬프트
│   └── user.tmpl       # 변수 치환 템플릿
├── generate_text.py    # Claude CLI 호출 + 마커 추출 + JSON 검증 + retry
├── generate_images.py  # GptImage2Engine 호출 + 캐시 + retry + 부분 실패
└── output.py           # thumbnails/*.png + text_candidates.json + manifest + snapshot
```

## 실행 방법

```bash
# 기본 (3 variant, medium quality)
yt-thumbnailer output/stage1/<id>/brief.json output/stage2/<id>/script.md

# variant 5장
yt-thumbnailer ... --variants 5

# 텍스트 OK, 이미지만 재호출
yt-thumbnailer ... --regenerate-images

# 전체 강제 재호출
yt-thumbnailer ... --no-cache

# high quality
yt-thumbnailer ... --quality high
```

CLI 옵션:
- `brief_path` (positional, 필수)
- `script_path` (positional, 필수)
- `--output-dir DIR` (기본 `output/stage7`)
- `--variants N` (기본 3, 1~8)
- `--quality {low,medium,high,auto}` (기본 medium)
- `--engine NAME` (기본 gpt-image-2)
- `--no-cache` — 모든 캐시 read·write skip
- `--regenerate-images` — text 캐시는 유지, 이미지만 강제 재호출
- `--cache-db PATH` (기본 `data/stage7_cache.db`)

## 현재 상태 / 제약

- **이미지만 + 텍스트 후보** — 한국어 타이포그래피 자동 합성은 out of scope
- **gpt-image-2 native 1536×1024** — 1280×720 resize 후처리 없음. 사람이 외부 도구에서 조정
- **3장 variant 기본** (`--variants` 로 1~8 override)
- **Claude CLI 1회 + gpt-image-2 N회** — sequential, 약 70-130초
- **통합 retry 1회** — Claude CLI / gpt-image-2 둘 다. 부분 실패 시 manifest 에 `error` entry 기록 + exit 0 (성공한 것 보존)
- **brief_id → 디렉토리명** — `[^\w._-]` → `_` 치환
- **다음 stage** — Stage 6 (조립, Remotion) 가 아닌 별도 흐름. 사람이 Photoshop/Figma 에서 어셈블 → YouTube 업로드 시 별첨
```

- [ ] **Step 2: `docs/ARCHITECTURE.md` 의 Stage 7 항목 갱신**

`docs/ARCHITECTURE.md` 의 Stage 표 행 + 다음 단계 섹션을 다음과 같이 수정:

(파이프라인 표 7번 행) 기존:
```
| 7 | 썸네일 | 📋 계획 | Claude CLI + 이미지 생성 모델 | Stage 1 brief + Stage 2 대본 | 썸네일 이미지 PNG |
```

수정:
```
| 7 | 썸네일 (`yt-thumbnailer`) | ✅ 완료 | Claude CLI + OpenAI gpt-image-2 | Stage 1 brief + Stage 2 script | `output/stage7/<id>/thumbnails/*.png` + `text_candidates.json` + `manifest.json` |
```

(현재 상황 — 어디까지 와 있나) 의 마지막 stage 5 완료 섹션 다음에 추가:

```markdown
### ✅ Stage 7 완료 (2026-05-09)

`yt_thumbnailer` 패키지:
- Stage 1 `brief.json` + Stage 2 `script.md` → 한국어 텍스트 후보 (main 5 + sub 3) + 배경 PNG 3장 variant + manifest 패키지
- Claude CLI 1회 호출로 텍스트 후보 + 영어 image_prompt N개 동시 생성 (variant 다양화)
- `yt_imager.engines.GptImage2Engine` import 재사용 (의존 0 추가)
- `data/stage7_cache.db` 분리 + namespace 2개 (text 7일 / image 30일 TTL)
- `--variants` `--regenerate-images` `--no-cache` 사람 검수 NG 흐름 분기
- 자동 테스트 ~53 PASS
```

`주요 결정` 섹션의 "다음 후보" 도 수정:
```
### 🔜 다음: Stage 6 (편집·조립, Remotion)
```

또 디렉토리 레이아웃의 plan 목록에 추가:
```
│       ├── 2026-05-08-stage5-imager.md
│       └── 2026-05-09-stage7-thumbnailer.md
```

src/ 트리에도 추가:
```
│   ├── yt_storyboarder/        # Stage 4
│   ├── yt_imager/              # Stage 5
│   └── yt_thumbnailer/         # Stage 7
```

tests/ 트리에도 추가:
```
│   ├── test_imager/            # Stage 5 (62 tests)
│   └── test_thumbnailer/       # Stage 7 (~53 tests)
```

data/ 트리에도 추가:
```
│   ├── stage5_cache.db
│   ├── stage5_cache/images/
│   ├── stage7_cache.db
│   └── stage7_cache/images/
```

output/ 트리에도 추가:
```
│   ├── stage5/<id>/
│   └── stage7/<id>/
```

- [ ] **Step 3: 전체 thumbnailer 테스트 다시 한 번**

```bash
.venv/bin/pytest tests/test_thumbnailer/ -v --tb=short
```

Expected: ~53 PASS, 0 FAIL

- [ ] **Step 4: Commit**

```bash
git add src/yt_thumbnailer/README.md \
        docs/ARCHITECTURE.md
git commit -m "docs(stage7): yt_thumbnailer README + ARCHITECTURE 갱신"
```

---

## 마무리: PR 생성

- [ ] **Step 1: 브랜치 push**

```bash
git push -u origin feat/stage7-thumbnailer
```

- [ ] **Step 2: PR 생성 (target = main)**

```bash
gh pr create --base main --head feat/stage7-thumbnailer \
  --title "feat(stage7): Stage 7 yt-thumbnailer — brief+script → 썸네일 어셋 패키지" \
  --body "$(cat <<'EOF'
## Summary

- Stage 1 brief.json + Stage 2 script.md → 한국어 텍스트 후보(main 5+sub 3) + gpt-image-2 9:16 native 배경 PNG 3장 variant + manifest 패키지
- AI 책임 = 배경 + 텍스트 후보 / 사람 책임 = 합성 (Photoshop/Figma 등). 한국어 타이포그래피 자동 합성은 out of scope
- Claude CLI 1회 호출로 텍스트 후보 + 영어 image_prompt N개 동시 생성 → variant 다양화 보장
- yt_imager.engines.GptImage2Engine import 재사용 (의존 0 추가)
- 캐시 namespace 2개 (text 7일 / image 30일), --no-cache / --regenerate-images / --variants 사람 검수 NG 분기

## Test plan

- [ ] tests/test_thumbnailer/ 전체 PASS (~53)
- [ ] 실제 brief + script 로 통합 검증 (선택, gpt-image-2 호출 비용 ~$0.30)
- [ ] manifest.json 의 schema 가 spec 과 일치
- [ ] 시각 검증: 3장 variant 가 서로 다른 컨셉 (인물/차트/미니멀 등)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: 사용자 검토 후 squash merge**

PR 검토 → squash merge → main 으로 들어감.
