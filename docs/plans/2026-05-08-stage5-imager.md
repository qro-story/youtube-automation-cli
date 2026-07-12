# Stage 5: 이미지 생성 (`yt-imager`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 4 가 생성한 `storyboard.json` 의 씬별 영어 `image_prompt` 를 OpenAI gpt-image-2 모델로 호출해 씬당 PNG 1장씩 + `manifest.json` 을 만드는 Python CLI 도구를 만든다. `ImageEngine` ABC + `GptImage2Engine` 첫 구현, sequential 6 호출, 통합 retry 1회, `data/stage5_cache.db` 인덱스 + `data/stage5_cache/images/<sha256>.png` 분리 캐시, `--scenes "1,3-5"` 부분 재생성, manifest 의 부분 호출 merge 룰.

**Architecture:** 단방향 파이프라인 — `storyboard.json 로드 → 검증 → --scenes 필터 → OPENAI_API_KEY 확인 → 씬별 sequential 처리 (캐시 lookup → ImageEngine.generate → 캐시 write → 디스크 저장) → manifest.json + snapshot 저장`. `yt_scraper.cache.Cache` 재사용, OpenAI SDK 는 client 의존성 주입으로 테스트 모킹.

**Tech Stack:** Python 3.10+, `openai` SDK (gpt-image-2), pytest, SQLite (Stage 0 Cache 재사용).

**Spec:** [docs/specs/2026-05-08-stage5-imager-design.md](../specs/2026-05-08-stage5-imager-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | `yt-imager` entry point 추가 (수정) | +1 |
| `src/yt_imager/__init__.py` | 버전 export | ~3 |
| `src/yt_imager/config.py` | VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가, brief_id sanitize 패턴 | ~70 |
| `src/yt_imager/load.py` | `StoryboardDoc`/`SceneSpec` dataclass + `load_storyboard` (`StoryboardLoadError`) | ~140 |
| `src/yt_imager/engines/__init__.py` | (빈 파일) | 0 |
| `src/yt_imager/engines/base.py` | `ImageEngine` ABC + `ImageGenerationError` 정의 | ~50 |
| `src/yt_imager/engines/openai_gpt_image_2.py` | `GptImage2Engine` 구현 + size 매핑 + b64 디코드 | ~110 |
| `src/yt_imager/generate.py` | 씬별 dispatch + 캐시 + retry + sequential 처리 | ~180 |
| `src/yt_imager/output.py` | `save_partial_result` (PNG 1장) + `save_manifest` (manifest merge + snapshot) + `_safe_brief_id` | ~130 |
| `src/yt_imager/cli.py` | argparse + `parse_scenes_spec` + 오케스트레이션 + exit code 분기 | ~220 |
| `src/yt_imager/README.md` | Stage 5 사용 설명서 (CLAUDE.md 룰) | ~80 |
| `tests/test_imager/__init__.py` | 빈 파일 | 0 |
| `tests/test_imager/test_config.py` | 상수 sanity (8 tests) | ~70 |
| `tests/test_imager/test_load.py` | load_storyboard 단위 (10 tests) | ~220 |
| `tests/test_imager/test_engines/__init__.py` | 빈 파일 | 0 |
| `tests/test_imager/test_engines/test_openai_gpt_image_2.py` | GptImage2Engine 단위 (8 tests, OpenAI client mock) | ~200 |
| `tests/test_imager/test_generate.py` | generate_scene + generate_all_scenes 단위 (10 tests, engine mock) | ~280 |
| `tests/test_imager/test_output.py` | save_partial_result + save_manifest 단위 (6 tests, tmp_path) | ~200 |
| `tests/test_imager/test_cli.py` | argparse + parse_scenes_spec + main exit code (10 tests) | ~260 |
| `tests/test_imager/test_e2e.py` | 전체 파이프라인 (OpenAI client 만 mock) (7 tests) | ~260 |
| `tests/test_imager/fixtures/__init__.py` | 빈 파일 | 0 |
| `tests/test_imager/fixtures/storyboard_sample.json` | 3 씬짜리 mini Stage 4 산출물 | ~40 |
| `tests/test_imager/fixtures/png_sample.png` | 1×1 valid PNG (~70 bytes) | binary |
| `docs/ARCHITECTURE.md` | Stage 5 ✅ 완료 + 다음 후보 갱신 (수정) | +diff |
| `docs/architecture.html` | 동일 갱신 (수정) | +diff |

**참고**: `yt_imager` 는 `yt_scraper.cache.Cache` 만 재사용. `yt_storyboarder.validate` 등은 import 안 함 — storyboard.json schema 검증은 자체 `load.py` 에서. `data/stage5_cache/images/` 디렉토리가 PNG bytes 파일 캐시 (DB blob 회피).

---

## Task 1: 패키지 스캐폴드 + config + pyproject entry

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_imager/__init__.py`
- Create: `src/yt_imager/config.py`
- Create: `src/yt_imager/engines/__init__.py`
- Create: `tests/test_imager/__init__.py`
- Create: `tests/test_imager/fixtures/__init__.py`
- Create: `tests/test_imager/test_engines/__init__.py`
- Create: `tests/test_imager/test_config.py`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_imager/engines \
         tests/test_imager/fixtures \
         tests/test_imager/test_engines
```

- [ ] **Step 2: `src/yt_imager/__init__.py` 작성**

```python
"""yt-imager — Stage 5: storyboard.json → 씬별 PNG (OpenAI gpt-image-2)."""

__version__ = "0.1.0"
```

- [ ] **Step 3: `src/yt_imager/engines/__init__.py` 작성** (빈 파일)

```bash
touch src/yt_imager/engines/__init__.py
```

- [ ] **Step 4: `src/yt_imager/config.py` 작성**

```python
"""yt-imager 상수: VERSION, 스키마, 캐시, 기본값, 비용 단가."""

from datetime import timedelta
from pathlib import Path

from yt_imager import __version__

VERSION = __version__

# storyboard.json 의 schema_version 호환성 표시 (이번 스펙은 1.0)
EXPECTED_STORYBOARD_SCHEMA_VERSION = "1.0"

# manifest.json 의 schema_version (다운스트림 호환성 표시)
MANIFEST_SCHEMA_VERSION = "1.0"

# 캐시
CACHE_DB_PATH = Path("data/stage5_cache.db")
IMAGES_CACHE_DIR = Path("data/stage5_cache/images")
CACHE_NAMESPACE_GPT_IMAGE_2 = "image_gpt_image_2"
CACHE_TTL = timedelta(days=30)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage5")

# 기본 엔진/품질
DEFAULT_ENGINE = "gpt-image-2"
DEFAULT_QUALITY = "medium"
SUPPORTED_QUALITIES = ("low", "medium", "high", "auto")
SUPPORTED_ENGINES = ("gpt-image-2",)  # 향후 dalle3 / flux / grok 추가

# 호출 옵션
RETRY_BACKOFFS_S = (1.0, 2.0)  # 첫 retry 1초 대기, 두 번째 retry 2초 대기 (현재 RETRIES=1 이라 첫 값만 쓰임)
RETRIES = 1                    # 통합 retry (rate limit/5xx/timeout 한 번씩)

# 비용 단가 (gpt-image-2 추정, 정확한 토큰 기반 가격은 향후 응답에서 추출)
COST_USD_PER_IMAGE = {
    "low": 0.04,
    "medium": 0.10,
    "high": 0.35,
    "auto": 0.10,  # auto 는 medium 추정으로 표시
}

# brief_id → 디렉토리명 sanitize (Stage 2/4 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"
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
```

- [ ] **Step 6: tests 의 `__init__.py` 들 생성** (빈 파일)

```bash
touch tests/test_imager/__init__.py \
      tests/test_imager/fixtures/__init__.py \
      tests/test_imager/test_engines/__init__.py
```

- [ ] **Step 7: 실패 테스트 작성 — `tests/test_imager/test_config.py`**

```python
"""yt_imager.config 상수 sanity."""

from datetime import timedelta
from pathlib import Path

from yt_imager import config


def test_version_matches_package():
    from yt_imager import __version__

    assert config.VERSION == __version__


def test_schema_version_constants_are_strings():
    assert isinstance(config.EXPECTED_STORYBOARD_SCHEMA_VERSION, str)
    assert isinstance(config.MANIFEST_SCHEMA_VERSION, str)
    assert config.EXPECTED_STORYBOARD_SCHEMA_VERSION
    assert config.MANIFEST_SCHEMA_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.IMAGES_CACHE_DIR, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_is_timedelta():
    assert isinstance(config.CACHE_TTL, timedelta)
    assert config.CACHE_TTL.days >= 1


def test_default_engine_and_quality_are_supported():
    assert config.DEFAULT_ENGINE in config.SUPPORTED_ENGINES
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_retries_is_one():
    assert config.RETRIES == 1


def test_cost_usd_covers_all_qualities():
    for q in config.SUPPORTED_QUALITIES:
        assert q in config.COST_USD_PER_IMAGE
        assert config.COST_USD_PER_IMAGE[q] > 0


def test_brief_id_safe_replace_is_string_pattern():
    import re

    assert isinstance(config.BRIEF_ID_SAFE_REPLACE, str)
    # 컴파일이 가능해야 함
    re.compile(config.BRIEF_ID_SAFE_REPLACE)
```

- [ ] **Step 8: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_config.py -v
```

Expected: 8 PASS

- [ ] **Step 9: editable install 갱신 (entry point 등록)**

```bash
.venv/bin/pip install -e .
```

Expected: `Successfully installed yt-scraper-0.1.0` (또는 동일) 라인. 그 후:

```bash
.venv/bin/yt-imager --help 2>&1 | head -3
```

Expected: `Traceback ... ModuleNotFoundError: yt_imager.cli` (cli.py 가 아직 없음). entry point 만 등록됐는지가 핵심.

- [ ] **Step 10: Commit**

```bash
git add pyproject.toml \
        src/yt_imager/__init__.py \
        src/yt_imager/config.py \
        src/yt_imager/engines/__init__.py \
        tests/test_imager/__init__.py \
        tests/test_imager/fixtures/__init__.py \
        tests/test_imager/test_engines/__init__.py \
        tests/test_imager/test_config.py
git commit -m "feat(stage5): 패키지 스캐폴드 + config + pyproject entry"
```

---

## Task 2: load — storyboard.json → StoryboardDoc 파싱

**Files:**
- Create: `src/yt_imager/load.py`
- Create: `tests/test_imager/fixtures/storyboard_sample.json`
- Create: `tests/test_imager/test_load.py`

- [ ] **Step 1: fixture 작성 — `tests/test_imager/fixtures/storyboard_sample.json`**

(3 씬짜리 mini Stage 4 산출물)

```json
{
  "schema_version": "1.0",
  "brief_id": "sample-brief-x",
  "yt_storyboarder_version": "0.1.0",
  "generated_at": "2026-05-08T00:00:00Z",
  "aspect_ratio": "9:16",
  "global_style": "Cinematic dark navy palette, 9:16 vertical, no text",
  "scenes": [
    {
      "scene_idx": 1,
      "label": "Hook",
      "duration_s": 5,
      "visual_hint_ko": "오프닝 인서트",
      "image_prompt": "A cinematic establishing shot, dark navy palette, 9:16 vertical composition, no text or captions in image"
    },
    {
      "scene_idx": 2,
      "label": "본문",
      "duration_s": 10,
      "visual_hint_ko": "데이터 그래프",
      "image_prompt": "A close-up of a glowing data chart, dramatic red lighting, 9:16 vertical composition, no text or captions in image"
    },
    {
      "scene_idx": 3,
      "label": "CTA",
      "duration_s": 5,
      "visual_hint_ko": "댓글창 클로즈업",
      "image_prompt": "A closeup of a glowing comment field, deep navy background, 9:16 vertical composition, no text or captions in image"
    }
  ]
}
```

- [ ] **Step 2: 실패 테스트 작성 — `tests/test_imager/test_load.py`**

```python
"""load_storyboard 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_imager.load import (
    SceneSpec,
    StoryboardDoc,
    StoryboardLoadError,
    load_storyboard,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _load_sample_text() -> str:
    return (FIXTURES / "storyboard_sample.json").read_text(encoding="utf-8")


def test_load_sample_returns_storyboard_doc():
    doc = load_storyboard(_load_sample_text())
    assert isinstance(doc, StoryboardDoc)
    assert doc.schema_version == "1.0"
    assert doc.brief_id == "sample-brief-x"
    assert doc.aspect_ratio == "9:16"
    assert "Cinematic" in doc.global_style
    assert len(doc.scenes) == 3


def test_load_sample_scene_fields():
    doc = load_storyboard(_load_sample_text())
    s1, s2, s3 = doc.scenes
    assert isinstance(s1, SceneSpec)
    assert (s1.scene_idx, s1.label, s1.duration_s) == (1, "Hook", 5)
    assert "오프닝" in s1.visual_hint_ko
    assert "cinematic establishing" in s1.image_prompt
    assert s2.scene_idx == 2 and s3.scene_idx == 3


def test_load_invalid_json_raises():
    with pytest.raises(StoryboardLoadError, match="JSON"):
        load_storyboard("{ not valid json")


def test_load_top_level_not_dict_raises():
    with pytest.raises(StoryboardLoadError, match="dict"):
        load_storyboard("[]")


def test_load_missing_top_level_key_raises():
    data = json.loads(_load_sample_text())
    del data["aspect_ratio"]
    with pytest.raises(StoryboardLoadError, match="aspect_ratio"):
        load_storyboard(json.dumps(data))


def test_load_unsupported_aspect_ratio_raises():
    data = json.loads(_load_sample_text())
    data["aspect_ratio"] = "4:3"
    with pytest.raises(StoryboardLoadError, match="aspect_ratio"):
        load_storyboard(json.dumps(data))


def test_load_scenes_not_list_raises():
    data = json.loads(_load_sample_text())
    data["scenes"] = "nope"
    with pytest.raises(StoryboardLoadError, match="scenes"):
        load_storyboard(json.dumps(data))


def test_load_empty_scenes_raises():
    data = json.loads(_load_sample_text())
    data["scenes"] = []
    with pytest.raises(StoryboardLoadError, match="scenes"):
        load_storyboard(json.dumps(data))


def test_load_scene_idx_not_starting_at_1_raises():
    data = json.loads(_load_sample_text())
    data["scenes"][0]["scene_idx"] = 2
    data["scenes"][1]["scene_idx"] = 3
    data["scenes"][2]["scene_idx"] = 4
    with pytest.raises(StoryboardLoadError, match="scene_idx"):
        load_storyboard(json.dumps(data))


def test_load_empty_image_prompt_raises():
    data = json.loads(_load_sample_text())
    data["scenes"][1]["image_prompt"] = "   "
    with pytest.raises(StoryboardLoadError, match="image_prompt"):
        load_storyboard(json.dumps(data))


def test_load_schema_version_mismatch_warns_but_passes(capsys):
    data = json.loads(_load_sample_text())
    data["schema_version"] = "9.9"
    doc = load_storyboard(json.dumps(data))
    assert doc.schema_version == "9.9"
    err = capsys.readouterr().err
    assert "schema_version" in err  # warning 출력
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_imager/test_load.py -v
```

Expected: ImportError on `yt_imager.load`.

- [ ] **Step 4: 구현 — `src/yt_imager/load.py`**

```python
"""storyboard.json → StoryboardDoc 파싱 (순수 함수)."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass

from yt_imager.config import EXPECTED_STORYBOARD_SCHEMA_VERSION


class StoryboardLoadError(ValueError):
    """storyboard.json 형식 위반."""


@dataclass(frozen=True)
class SceneSpec:
    scene_idx: int
    label: str
    duration_s: int
    visual_hint_ko: str
    image_prompt: str


@dataclass(frozen=True)
class StoryboardDoc:
    schema_version: str
    brief_id: str
    aspect_ratio: str
    global_style: str
    scenes: list[SceneSpec]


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

_SUPPORTED_ASPECT_RATIOS = ("9:16", "16:9")


def load_storyboard(text: str) -> StoryboardDoc:
    """storyboard.json 텍스트 → StoryboardDoc.

    형식 위반 시 StoryboardLoadError(reason).
    schema_version 이 EXPECTED_STORYBOARD_SCHEMA_VERSION 과 다르면 stderr 에 warning.
    """
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise StoryboardLoadError(f"JSON 파싱 실패: {e}") from e

    if not isinstance(data, dict):
        raise StoryboardLoadError(
            f"top-level 이 dict 가 아니다: {type(data).__name__}"
        )

    for key in _TOP_LEVEL_REQUIRED:
        if key not in data:
            raise StoryboardLoadError(f"top-level 필수 키 누락: {key!r}")

    schema_version = data["schema_version"]
    if schema_version != EXPECTED_STORYBOARD_SCHEMA_VERSION:
        print(
            f"⚠️ storyboard.json schema_version mismatch: "
            f"got {schema_version!r}, expected "
            f"{EXPECTED_STORYBOARD_SCHEMA_VERSION!r} — 진행은 함",
            file=sys.stderr,
        )

    aspect_ratio = data["aspect_ratio"]
    if aspect_ratio not in _SUPPORTED_ASPECT_RATIOS:
        raise StoryboardLoadError(
            f"지원하지 않는 aspect_ratio: {aspect_ratio!r} "
            f"(허용: {_SUPPORTED_ASPECT_RATIOS})"
        )

    scenes_raw = data["scenes"]
    if not isinstance(scenes_raw, list):
        raise StoryboardLoadError(
            f"scenes 가 list 가 아니다: {type(scenes_raw).__name__}"
        )
    if len(scenes_raw) == 0:
        raise StoryboardLoadError("scenes 가 비어 있다")

    scenes: list[SceneSpec] = []
    for i, raw in enumerate(scenes_raw):
        if not isinstance(raw, dict):
            raise StoryboardLoadError(f"scenes[{i}] 가 dict 가 아니다")
        for key in _SCENE_REQUIRED:
            if key not in raw:
                raise StoryboardLoadError(
                    f"scenes[{i}] 필수 키 누락: {key!r}"
                )
        prompt = raw["image_prompt"]
        if not isinstance(prompt, str) or not prompt.strip():
            raise StoryboardLoadError(
                f"scenes[{i}].image_prompt 가 비어있거나 str 이 아니다"
            )
        scenes.append(
            SceneSpec(
                scene_idx=int(raw["scene_idx"]),
                label=str(raw["label"]),
                duration_s=int(raw["duration_s"]),
                visual_hint_ko=str(raw["visual_hint_ko"]),
                image_prompt=prompt,
            )
        )

    expected = list(range(1, len(scenes) + 1))
    actual = [s.scene_idx for s in scenes]
    if actual != expected:
        raise StoryboardLoadError(
            f"scene_idx 가 1부터 연속이 아니다 "
            f"(expected={expected}, actual={actual})"
        )

    return StoryboardDoc(
        schema_version=schema_version,
        brief_id=data["brief_id"],
        aspect_ratio=aspect_ratio,
        global_style=data["global_style"],
        scenes=scenes,
    )
```

- [ ] **Step 5: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_load.py -v
```

Expected: 10 PASS (위 test 함수 10개).

- [ ] **Step 6: Commit**

```bash
git add src/yt_imager/load.py \
        tests/test_imager/fixtures/storyboard_sample.json \
        tests/test_imager/test_load.py
git commit -m "feat(stage5): storyboard.json → StoryboardDoc 파싱 (load.py)"
```

---

## Task 3: engines/{base, openai_gpt_image_2} — ImageEngine ABC + GptImage2Engine

**Files:**
- Create: `src/yt_imager/engines/base.py`
- Create: `src/yt_imager/engines/openai_gpt_image_2.py`
- Create: `tests/test_imager/fixtures/png_sample.png`
- Create: `tests/test_imager/test_engines/test_openai_gpt_image_2.py`

- [ ] **Step 1: png fixture 만들기 — `tests/test_imager/fixtures/png_sample.png`**

1×1 valid PNG 를 base64 로 디코드해 fixture 로 저장:

```bash
.venv/bin/python -c "
import base64, pathlib
# 1x1 RGBA transparent PNG (smallest valid PNG)
b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYGD4DwABBAEAcCBlCwAAAABJRU5ErkJggg=='
pathlib.Path('tests/test_imager/fixtures/png_sample.png').write_bytes(base64.b64decode(b64))
print('written', pathlib.Path('tests/test_imager/fixtures/png_sample.png').stat().st_size, 'bytes')
"
```

Expected: `written 70 bytes` (or similar small number).

- [ ] **Step 2: 실패 테스트 작성 — `tests/test_imager/test_engines/test_openai_gpt_image_2.py`**

```python
"""GptImage2Engine 단위 테스트 (OpenAI client mock)."""

import base64
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.engines.base import ImageEngine, ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine

FIXTURES = Path(__file__).parent.parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_client_returning_png() -> MagicMock:
    client = MagicMock()
    response = MagicMock()
    item = MagicMock()
    item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
    response.data = [item]
    client.images.generate.return_value = response
    return client


def test_engine_is_subclass_of_abc():
    assert issubclass(GptImage2Engine, ImageEngine)


def test_engine_name_and_listings():
    engine = GptImage2Engine(client=MagicMock())
    assert engine.name == "gpt-image-2"
    assert "medium" in engine.supported_qualities()
    assert "9:16" in engine.supported_aspect_ratios()


def test_generate_returns_png_bytes():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    out = engine.generate(
        prompt="a sunset",
        aspect_ratio="9:16",
        quality="medium",
    )
    assert out == _png_bytes()
    client.images.generate.assert_called_once()
    kwargs = client.images.generate.call_args.kwargs
    assert kwargs["model"] == "gpt-image-2"
    assert kwargs["prompt"] == "a sunset"
    assert kwargs["quality"] == "medium"
    assert "size" in kwargs


def test_generate_size_mapping_for_9_16():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    engine.generate(prompt="x", aspect_ratio="9:16", quality="medium")
    kwargs = client.images.generate.call_args.kwargs
    # 9:16 portrait — width < height
    w, h = (int(v) for v in kwargs["size"].split("x"))
    assert w < h


def test_generate_size_mapping_for_16_9():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    engine.generate(prompt="x", aspect_ratio="16:9", quality="medium")
    kwargs = client.images.generate.call_args.kwargs
    w, h = (int(v) for v in kwargs["size"].split("x"))
    assert w > h


def test_generate_rejects_unsupported_quality():
    engine = GptImage2Engine(client=MagicMock())
    with pytest.raises(ValueError, match="quality"):
        engine.generate(prompt="x", aspect_ratio="9:16", quality="ultra")


def test_generate_rejects_unsupported_aspect_ratio():
    engine = GptImage2Engine(client=MagicMock())
    with pytest.raises(ValueError, match="aspect_ratio"):
        engine.generate(prompt="x", aspect_ratio="4:3", quality="medium")


def test_generate_wraps_openai_error_as_image_generation_error():
    client = MagicMock()
    client.images.generate.side_effect = RuntimeError("api blew up")
    engine = GptImage2Engine(client=client)
    with pytest.raises(ImageGenerationError, match="api blew up"):
        engine.generate(prompt="x", aspect_ratio="9:16", quality="medium")
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_imager/test_engines/test_openai_gpt_image_2.py -v
```

Expected: ImportError on `yt_imager.engines.base` 또는 `yt_imager.engines.openai_gpt_image_2`.

- [ ] **Step 4: 구현 — `src/yt_imager/engines/base.py`**

```python
"""ImageEngine ABC 와 공통 예외."""

from __future__ import annotations

from abc import ABC, abstractmethod


class ImageGenerationError(RuntimeError):
    """이미지 생성 호출 실패 (rate limit / 4xx / 5xx / timeout)."""


class ImageEngine(ABC):
    """이미지 모델 추상 인터페이스. 향후 Flux/DALL-E 3/Grok 등으로 확장."""

    name: str  # e.g. "gpt-image-2"

    @abstractmethod
    def generate(
        self,
        prompt: str,
        aspect_ratio: str,
        quality: str,
    ) -> bytes:
        """Prompt → png bytes. 실패 시 ImageGenerationError."""

    @abstractmethod
    def supported_qualities(self) -> list[str]: ...

    @abstractmethod
    def supported_aspect_ratios(self) -> list[str]: ...
```

- [ ] **Step 5: 구현 — `src/yt_imager/engines/openai_gpt_image_2.py`**

```python
"""OpenAI gpt-image-2 엔진 구현."""

from __future__ import annotations

import base64
from typing import Any

from yt_imager.engines.base import ImageEngine, ImageGenerationError


class GptImage2Engine(ImageEngine):
    """OpenAI Images API (`gpt-image-2`) wrapper."""

    name = "gpt-image-2"

    QUALITIES = ("low", "medium", "high", "auto")
    ASPECT_RATIOS = ("9:16", "16:9", "1:1")

    # gpt-image-2 의 size 매핑 (aspect → API size 문자열).
    # 정확한 size 인자 형식은 OpenAI 문서에 따름 — 응답 검증 후 조정 가능.
    _SIZE_BY_ASPECT = {
        "9:16": "1024x1820",
        "16:9": "1820x1024",
        "1:1": "1024x1024",
    }

    def __init__(
        self,
        api_key: str | None = None,
        client: Any | None = None,
    ) -> None:
        if client is not None:
            self._client = client
        else:
            from openai import OpenAI

            self._client = OpenAI(api_key=api_key)

    def generate(
        self,
        prompt: str,
        aspect_ratio: str,
        quality: str,
    ) -> bytes:
        if quality not in self.QUALITIES:
            raise ValueError(
                f"지원하지 않는 quality: {quality!r} (가능: {self.QUALITIES})"
            )
        if aspect_ratio not in self.ASPECT_RATIOS:
            raise ValueError(
                f"지원하지 않는 aspect_ratio: {aspect_ratio!r} "
                f"(가능: {self.ASPECT_RATIOS})"
            )

        size = self._SIZE_BY_ASPECT[aspect_ratio]
        try:
            response = self._client.images.generate(
                model="gpt-image-2",
                prompt=prompt,
                size=size,
                quality=quality,
                n=1,
                response_format="b64_json",
            )
        except Exception as e:
            raise ImageGenerationError(str(e)) from e

        try:
            b64 = response.data[0].b64_json
        except (AttributeError, IndexError) as e:
            raise ImageGenerationError(
                f"응답에서 b64_json 을 찾지 못함: {e}"
            ) from e

        return base64.b64decode(b64)

    def supported_qualities(self) -> list[str]:
        return list(self.QUALITIES)

    def supported_aspect_ratios(self) -> list[str]:
        return list(self.ASPECT_RATIOS)
```

- [ ] **Step 6: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_engines/test_openai_gpt_image_2.py -v
```

Expected: 8 PASS.

- [ ] **Step 7: Commit**

```bash
git add src/yt_imager/engines/base.py \
        src/yt_imager/engines/openai_gpt_image_2.py \
        tests/test_imager/fixtures/png_sample.png \
        tests/test_imager/test_engines/test_openai_gpt_image_2.py
git commit -m "feat(stage5): ImageEngine ABC + GptImage2Engine 구현"
```

---

## Task 4: generate — 씬별 dispatch + 캐시 + retry

**Files:**
- Create: `src/yt_imager/generate.py`
- Create: `tests/test_imager/test_generate.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_imager/test_generate.py`**

```python
"""generate_scene + generate_all_scenes 단위 테스트."""

from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.config import (
    CACHE_NAMESPACE_GPT_IMAGE_2,
    IMAGES_CACHE_DIR,
)
from yt_imager.engines.base import ImageGenerationError
from yt_imager.generate import (
    generate_all_scenes,
    generate_scene,
    prompt_hash_for,
)
from yt_imager.load import SceneSpec
from yt_scraper.cache import Cache

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _scene(idx: int = 1, prompt: str = "a sunset") -> SceneSpec:
    return SceneSpec(
        scene_idx=idx, label=f"L{idx}", duration_s=5,
        visual_hint_ko="hint", image_prompt=prompt,
    )


def _make_engine(side_effects=None, return_value=None) -> MagicMock:
    engine = MagicMock()
    engine.name = "gpt-image-2"
    if side_effects is not None:
        engine.generate.side_effect = side_effects
    elif return_value is not None:
        engine.generate.return_value = return_value
    return engine


def test_prompt_hash_is_stable():
    h1 = prompt_hash_for(model="gpt-image-2", quality="medium",
                         aspect_ratio="9:16", image_prompt="a")
    h2 = prompt_hash_for(model="gpt-image-2", quality="medium",
                         aspect_ratio="9:16", image_prompt="a")
    assert h1 == h2
    assert h1.startswith("sha256:") is False  # raw hex
    assert len(h1) == 64


def test_prompt_hash_changes_with_quality():
    h_low = prompt_hash_for("gpt-image-2", "low", "9:16", "a")
    h_med = prompt_hash_for("gpt-image-2", "medium", "9:16", "a")
    assert h_low != h_med


def test_generate_scene_happy_path(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    png, extras = generate_scene(
        scene=_scene(),
        engine=engine,
        aspect_ratio="9:16",
        quality="medium",
        cache=cache,
        images_cache_dir=images_dir,
        skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["cache_hit"] is False
    assert extras["retry_count"] == 0
    assert extras["elapsed_s"] >= 0
    assert "prompt_hash" in extras
    # 캐시 파일 작성됨
    cached = list(images_dir.glob("*.png"))
    assert len(cached) == 1


def test_generate_scene_cache_hit(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scene = _scene()

    # 첫 호출 — miss
    generate_scene(
        scene=scene, engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    # 두 번째 — hit
    png, extras = generate_scene(
        scene=scene, engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["cache_hit"] is True
    assert extras["retry_count"] == 0
    assert engine.generate.call_count == 1


def test_generate_scene_skip_cache_does_not_use_or_write(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=True,
    )
    generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=True,
    )
    assert engine.generate.call_count == 2
    # 캐시 파일 안 생김
    assert list(images_dir.glob("*.png")) == []


def test_generate_scene_retry_then_success(tmp_path):
    engine = _make_engine(side_effects=[
        ImageGenerationError("rate limit"),
        _png_bytes(),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    png, extras = generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["retry_count"] == 1
    assert engine.generate.call_count == 2


def test_generate_scene_retry_exhausted_raises(tmp_path):
    engine = _make_engine(side_effects=[
        ImageGenerationError("err1"),
        ImageGenerationError("err2"),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    with pytest.raises(ImageGenerationError):
        generate_scene(
            scene=_scene(), engine=engine, aspect_ratio="9:16",
            quality="medium", cache=cache,
            images_cache_dir=images_dir, skip_cache=False,
        )
    assert engine.generate.call_count == 2


def test_generate_all_scenes_calls_each_in_order(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    progress: list[int] = []

    def on_progress(idx, total, label, status):
        progress.append(idx)

    results = generate_all_scenes(
        scenes=scenes, target_idxs=set(),  # 빈 set = 전 씬
        engine=engine, aspect_ratio="9:16", quality="medium",
        cache=cache, images_cache_dir=images_dir,
        skip_cache=False, on_progress=on_progress,
    )
    assert set(results.keys()) == {1, 2, 3}
    assert progress == [1, 2, 3]
    assert engine.generate.call_count == 3


def test_generate_all_scenes_target_idxs_filters(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    results = generate_all_scenes(
        scenes=scenes, target_idxs={2, 3},
        engine=engine, aspect_ratio="9:16", quality="medium",
        cache=cache, images_cache_dir=images_dir,
        skip_cache=False, on_progress=None,
    )
    assert set(results.keys()) == {2, 3}
    assert engine.generate.call_count == 2


def test_generate_all_scenes_partial_failure_raises_after_some_done(tmp_path):
    # 첫 씬 성공, 두 번째 실패 (retry 한 번 후도)
    engine = _make_engine(side_effects=[
        _png_bytes(),
        ImageGenerationError("first fail"),
        ImageGenerationError("retry fail"),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    with pytest.raises(ImageGenerationError):
        generate_all_scenes(
            scenes=scenes, target_idxs=set(),
            engine=engine, aspect_ratio="9:16", quality="medium",
            cache=cache, images_cache_dir=images_dir,
            skip_cache=False, on_progress=None,
        )
    # 첫 씬은 호출됐고 캐시도 생겼다
    assert engine.generate.call_count == 3  # 1 + retry 2
    assert len(list(images_dir.glob("*.png"))) >= 1
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_imager/test_generate.py -v
```

Expected: ImportError on `yt_imager.generate`.

- [ ] **Step 3: 구현 — `src/yt_imager/generate.py`**

```python
"""씬별 이미지 dispatch + 캐시 + retry + sequential 처리."""

from __future__ import annotations

import time
from hashlib import sha256
from pathlib import Path
from typing import Callable

from yt_imager.config import (
    CACHE_NAMESPACE_GPT_IMAGE_2,
    CACHE_TTL,
    RETRIES,
    RETRY_BACKOFFS_S,
)
from yt_imager.engines.base import ImageEngine, ImageGenerationError
from yt_imager.load import SceneSpec
from yt_scraper.cache import Cache


def prompt_hash_for(
    model: str, quality: str, aspect_ratio: str, image_prompt: str
) -> str:
    """캐시 키 생성. raw hex (no prefix)."""
    raw = f"{model}:{quality}:{aspect_ratio}:{image_prompt}"
    return sha256(raw.encode("utf-8")).hexdigest()


def _cache_namespace_for(engine_name: str) -> str:
    if engine_name == "gpt-image-2":
        return CACHE_NAMESPACE_GPT_IMAGE_2
    # 향후 dalle3/flux/grok 추가 시 분기. 현재는 알려진 엔진만.
    raise ValueError(f"알 수 없는 engine: {engine_name!r}")


def generate_scene(
    *,
    scene: SceneSpec,
    engine: ImageEngine,
    aspect_ratio: str,
    quality: str,
    cache: Cache,
    images_cache_dir: Path,
    skip_cache: bool,
) -> tuple[bytes, dict]:
    """단일 씬 PNG 생성.

    (png_bytes, extras) 반환.
    extras keys: cache_hit, retry_count, elapsed_s, prompt_hash, bytes
    """
    namespace = _cache_namespace_for(engine.name)
    key = prompt_hash_for(
        model=engine.name,
        quality=quality,
        aspect_ratio=aspect_ratio,
        image_prompt=scene.image_prompt,
    )
    images_cache_dir.mkdir(parents=True, exist_ok=True)
    cache_png_path = images_cache_dir / f"{key}.png"

    # 1) cache lookup (skip_cache=False 일 때만)
    if not skip_cache:
        cached = cache.get(namespace, key)
        if cached is not None and cache_png_path.is_file():
            png = cache_png_path.read_bytes()
            return png, {
                "cache_hit": True,
                "retry_count": 0,
                "elapsed_s": 0.0,
                "prompt_hash": key,
                "bytes": len(png),
            }

    # 2) 호출 + retry 1회 (rate limit / 5xx / timeout 모두 ImageGenerationError 로 wrap 됨)
    last_err: Exception | None = None
    png: bytes | None = None
    retry_count = 0
    start = time.monotonic()

    for attempt in range(RETRIES + 1):
        try:
            png = engine.generate(
                prompt=scene.image_prompt,
                aspect_ratio=aspect_ratio,
                quality=quality,
            )
            break
        except ImageGenerationError as e:
            last_err = e
            if attempt < RETRIES:
                retry_count += 1
                # backoff
                idx = min(attempt, len(RETRY_BACKOFFS_S) - 1)
                time.sleep(RETRY_BACKOFFS_S[idx])
                continue
            raise

    assert png is not None
    elapsed_s = time.monotonic() - start

    # 3) cache write (skip_cache=False 일 때만)
    if not skip_cache:
        cache_png_path.write_bytes(png)
        cache.set(
            namespace,
            key,
            {
                "image_relpath": str(cache_png_path.relative_to(images_cache_dir.parent)),
                "bytes": len(png),
                "elapsed_s": elapsed_s,
            },
            CACHE_TTL,
        )

    return png, {
        "cache_hit": False,
        "retry_count": retry_count,
        "elapsed_s": elapsed_s,
        "prompt_hash": key,
        "bytes": len(png),
    }


def generate_all_scenes(
    *,
    scenes: list[SceneSpec],
    target_idxs: set[int],   # 빈 set 이면 전 씬
    engine: ImageEngine,
    aspect_ratio: str,
    quality: str,
    cache: Cache,
    images_cache_dir: Path,
    skip_cache: bool,
    on_progress: Callable[[int, int, str, str], None] | None,
) -> dict[int, dict]:
    """씬별 결과 dict. key=scene_idx, value={"png": bytes, "extras": dict}.

    target_idxs 가 빈 set 이면 전 씬, 아니면 해당 idx 만 호출.
    부분 실패 시 ImageGenerationError 즉시 raise (이미 처리된 씬은 result 에 들어 있음 — 호출자가 디스크에 저장).
    """
    results: dict[int, dict] = {}
    selected = scenes if not target_idxs else [s for s in scenes if s.scene_idx in target_idxs]
    total = len(selected)

    for i, scene in enumerate(selected, start=1):
        if on_progress is not None:
            on_progress(scene.scene_idx, total, scene.label, "starting")

        png, extras = generate_scene(
            scene=scene,
            engine=engine,
            aspect_ratio=aspect_ratio,
            quality=quality,
            cache=cache,
            images_cache_dir=images_cache_dir,
            skip_cache=skip_cache,
        )
        results[scene.scene_idx] = {"png": png, "extras": extras, "label": scene.label}

        if on_progress is not None:
            status = "cached" if extras["cache_hit"] else f"generated (retry={extras['retry_count']})"
            on_progress(scene.scene_idx, total, scene.label, status)

    return results
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_generate.py -v
```

Expected: 10 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yt_imager/generate.py \
        tests/test_imager/test_generate.py
git commit -m "feat(stage5): 씬별 dispatch + 캐시 + retry (generate.py)"
```

---

## Task 5: output — scene_NN.png 저장 + manifest merge

**Files:**
- Create: `src/yt_imager/output.py`
- Create: `tests/test_imager/test_output.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_imager/test_output.py`**

```python
"""save_partial_result + save_manifest 단위 테스트."""

import json
from pathlib import Path

from yt_imager.load import SceneSpec, StoryboardDoc
from yt_imager.output import save_manifest, save_partial_result


def _png() -> bytes:
    return b"\x89PNG\r\n\x1a\n" + b"\x00" * 50  # not real PNG, just bytes


def _doc(n_scenes: int = 3) -> StoryboardDoc:
    scenes = [
        SceneSpec(
            scene_idx=i, label=f"L{i}", duration_s=5,
            visual_hint_ko="h", image_prompt=f"prompt {i}",
        )
        for i in range(1, n_scenes + 1)
    ]
    return StoryboardDoc(
        schema_version="1.0",
        brief_id="test-brief",
        aspect_ratio="9:16",
        global_style="style",
        scenes=scenes,
    )


def _scene_results(idxs: list[int]) -> dict:
    return {
        i: {
            "png": _png(),
            "label": f"L{i}",
            "extras": {
                "cache_hit": False, "retry_count": 0,
                "elapsed_s": 1.5, "prompt_hash": f"hash{i}",
                "bytes": len(_png()),
            },
        }
        for i in idxs
    }


def test_save_partial_result_writes_padded_filename(tmp_path):
    out = save_partial_result(
        output_dir=tmp_path, brief_id="test-brief",
        scene_idx=3, png_bytes=_png(),
    )
    assert out == tmp_path / "test-brief" / "scenes" / "scene_03.png"
    assert out.is_file()
    assert out.read_bytes() == _png()


def test_save_partial_result_sanitizes_brief_id(tmp_path):
    out = save_partial_result(
        output_dir=tmp_path, brief_id="my brief / x",
        scene_idx=1, png_bytes=_png(),
    )
    assert out.parent.parent.name == "my_brief___x"


def test_save_manifest_full_run(tmp_path):
    doc = _doc(3)
    storyboard_text = json.dumps({"some": "storyboard"})
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 2, 3]),
        target_idxs={1, 2, 3},
        storyboard_text=storyboard_text,
    )
    manifest = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["schema_version"] == "1.0"
    assert manifest["brief_id"] == "test-brief"
    assert manifest["engine"] == "gpt-image-2"
    assert manifest["quality"] == "medium"
    assert manifest["aspect_ratio"] == "9:16"
    assert manifest["scene_count"] == 3
    assert len(manifest["scenes"]) == 3
    assert [s["scene_idx"] for s in manifest["scenes"]] == [1, 2, 3]
    assert manifest["scenes"][0]["filename"] == "scenes/scene_01.png"
    assert manifest["scenes"][0]["prompt_hash"].startswith("sha256:")
    # totals 는 3 씬 합계
    assert manifest["totals"]["cache_hits"] == 0
    assert manifest["totals"]["retries"] == 0
    # snapshot 도 저장
    snap = (target_dir / "inputs" / "storyboard_snapshot.json").read_text(encoding="utf-8")
    assert snap == storyboard_text


def test_save_manifest_partial_run_merges_with_existing(tmp_path):
    doc = _doc(3)
    storyboard_text = "{}"
    # 첫 호출 — 1, 3 만 만들었다 (2 는 미생성)
    save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 3]),
        target_idxs={1, 3},
        storyboard_text=storyboard_text,
    )
    target_dir = tmp_path / "test-brief"
    first = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert {s["scene_idx"] for s in first["scenes"]} == {1, 3}

    # 두 번째 호출 — 2 만 새로 만듦
    save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([2]),
        target_idxs={2},
        storyboard_text=storyboard_text,
    )
    merged = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    # 1, 3 (이전) + 2 (이번) 합집합
    assert {s["scene_idx"] for s in merged["scenes"]} == {1, 2, 3}
    # totals 는 *이번* 호출 합계만 (1 씬)
    assert merged["totals"]["cache_hits"] == 0


def test_save_manifest_totals_estimated_cost(tmp_path):
    doc = _doc(2)
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 2]),
        target_idxs={1, 2},
        storyboard_text="{}",
    )
    m = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    # medium = $0.10/장, 2장 = $0.20 (캐시 hit 0)
    assert m["totals"]["estimated_cost_usd"] == 0.20


def test_save_manifest_cache_hits_zero_cost(tmp_path):
    doc = _doc(2)
    results = _scene_results([1, 2])
    results[1]["extras"]["cache_hit"] = True  # 1번은 캐시
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=results,
        target_idxs={1, 2},
        storyboard_text="{}",
    )
    m = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    # 캐시 1, 호출 1 = $0.10
    assert m["totals"]["cache_hits"] == 1
    assert m["totals"]["estimated_cost_usd"] == 0.10
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_imager/test_output.py -v
```

Expected: ImportError on `yt_imager.output`.

- [ ] **Step 3: 구현 — `src/yt_imager/output.py`**

```python
"""scene_NN.png 저장 + manifest.json (부분 호출 merge) + snapshot 저장."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

from yt_imager import __version__
from yt_imager.config import (
    BRIEF_ID_SAFE_REPLACE,
    COST_USD_PER_IMAGE,
    MANIFEST_SCHEMA_VERSION,
)
from yt_imager.load import StoryboardDoc


def _safe_brief_id(brief_id: str) -> str:
    return re.sub(BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def save_partial_result(
    *,
    output_dir: Path,
    brief_id: str,
    scene_idx: int,
    png_bytes: bytes,
) -> Path:
    """단일 씬 PNG 를 output_dir/<safe_brief_id>/scenes/scene_NN.png 에 저장.

    Path(저장된 png 파일) 반환.
    """
    target_dir = Path(output_dir) / _safe_brief_id(brief_id)
    scenes_dir = target_dir / "scenes"
    scenes_dir.mkdir(parents=True, exist_ok=True)

    filename = f"scene_{scene_idx:02d}.png"
    path = scenes_dir / filename
    path.write_bytes(png_bytes)
    return path


def save_manifest(
    *,
    output_dir: Path,
    doc: StoryboardDoc,
    engine_name: str,
    quality: str,
    scene_results: dict[int, dict],   # generate_all_scenes 결과
    target_idxs: set[int],            # 이번 호출에 (재)생성된 씬 idx
    storyboard_text: str,             # snapshot 저장용 원본 JSON 문자열
) -> Path:
    """manifest.json + inputs/storyboard_snapshot.json 저장.

    target_idxs 에 포함되지 않은 씬은 기존 manifest.json 의 행을 가져와 merge.
    target_dir(=output_dir/<safe_brief_id>) 반환.
    """
    target_dir = Path(output_dir) / _safe_brief_id(doc.brief_id)
    inputs_dir = target_dir / "inputs"
    inputs_dir.mkdir(parents=True, exist_ok=True)

    # 1) 이번 호출의 씬 행 빌드
    new_rows: dict[int, dict] = {}
    for idx in sorted(target_idxs):
        if idx not in scene_results:
            continue
        r = scene_results[idx]
        extras = r["extras"]
        new_rows[idx] = {
            "scene_idx": idx,
            "label": r["label"],
            "filename": f"scenes/scene_{idx:02d}.png",
            "prompt_hash": "sha256:" + extras["prompt_hash"],
            "cache_hit": extras["cache_hit"],
            "retry_count": extras["retry_count"],
            "elapsed_s": round(extras["elapsed_s"], 2),
            "bytes": extras["bytes"],
        }

    # 2) 기존 manifest 가 있으면 다른 씬 행 merge
    manifest_path = target_dir / "manifest.json"
    merged_rows: dict[int, dict] = {}
    if manifest_path.is_file():
        try:
            existing = json.loads(manifest_path.read_text(encoding="utf-8"))
            for row in existing.get("scenes", []):
                idx = row.get("scene_idx")
                if isinstance(idx, int):
                    merged_rows[idx] = row
        except (OSError, json.JSONDecodeError):
            pass

    # 새 rows 가 우선
    merged_rows.update(new_rows)
    scenes_sorted = [merged_rows[i] for i in sorted(merged_rows.keys())]

    # 3) totals — *이번* 호출의 씬만 합산
    cache_hits = sum(
        1 for r in new_rows.values() if r["cache_hit"]
    )
    retries = sum(r["retry_count"] for r in new_rows.values())
    elapsed = sum(r["elapsed_s"] for r in new_rows.values())
    api_calls = sum(1 for r in new_rows.values() if not r["cache_hit"])
    cost_per = COST_USD_PER_IMAGE.get(quality, COST_USD_PER_IMAGE["medium"])
    estimated_cost = round(api_calls * cost_per, 2)

    manifest = {
        "schema_version": MANIFEST_SCHEMA_VERSION,
        "brief_id": doc.brief_id,
        "yt_imager_version": __version__,
        "generated_at": dt.datetime.now(tz=dt.timezone.utc).isoformat(),

        "engine": engine_name,
        "model": engine_name,
        "quality": quality,
        "aspect_ratio": doc.aspect_ratio,

        "scene_count": len(doc.scenes),
        "scenes": scenes_sorted,

        "totals": {
            "cache_hits": cache_hits,
            "retries": retries,
            "elapsed_s": round(elapsed, 2),
            "estimated_cost_usd": estimated_cost,
        },
    }

    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (inputs_dir / "storyboard_snapshot.json").write_text(
        storyboard_text, encoding="utf-8"
    )
    return target_dir
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_output.py -v
```

Expected: 6 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yt_imager/output.py \
        tests/test_imager/test_output.py
git commit -m "feat(stage5): output 디렉토리 + scene_NN.png + manifest merge"
```

---

## Task 6: cli — argparse + --scenes 파싱 + 오케스트레이션

**Files:**
- Create: `src/yt_imager/cli.py`
- Create: `tests/test_imager/test_cli.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_imager/test_cli.py`**

```python
"""yt_imager.cli main() 단위 테스트 + parse_scenes_spec."""

import base64
import json
import os
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_imager.cli import main, parse_scenes_spec

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_openai_client_mock() -> MagicMock:
    client = MagicMock()
    response = MagicMock()
    item = MagicMock()
    item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
    response.data = [item]
    client.images.generate.return_value = response
    return client


@pytest.fixture
def openai_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake")


def test_parse_scenes_spec_none_returns_all():
    assert parse_scenes_spec(None, available={1, 2, 3}) == set()  # 빈 set = "전 씬"


def test_parse_scenes_spec_single_number():
    assert parse_scenes_spec("3", available={1, 2, 3, 4, 5}) == {3}


def test_parse_scenes_spec_comma_list():
    assert parse_scenes_spec("3,4", available={1, 2, 3, 4, 5}) == {3, 4}


def test_parse_scenes_spec_range():
    assert parse_scenes_spec("3-5", available={1, 2, 3, 4, 5}) == {3, 4, 5}


def test_parse_scenes_spec_mixed():
    assert parse_scenes_spec("1,3-5", available={1, 2, 3, 4, 5}) == {1, 3, 4, 5}


def test_parse_scenes_spec_whitespace_tolerant():
    assert parse_scenes_spec(" 1 , 3 - 5 ", available={1, 2, 3, 4, 5}) == {1, 3, 4, 5}


def test_parse_scenes_spec_invalid_format_raises():
    with pytest.raises(ValueError, match="형식"):
        parse_scenes_spec("abc", available={1, 2, 3})


def test_parse_scenes_spec_unknown_idx_raises():
    with pytest.raises(ValueError, match="9"):
        parse_scenes_spec("9", available={1, 2, 3})


def test_parse_scenes_spec_reversed_range_raises():
    with pytest.raises(ValueError, match="범위"):
        parse_scenes_spec("5-3", available={1, 2, 3, 4, 5})


def test_main_happy_path(tmp_path, capsys, openai_key):
    storyboard_path = FIXTURES / "storyboard_sample.json"
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client_mock(),
    ):
        rc = main([
            str(storyboard_path),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out_dir = tmp_path / "sample-brief-x"
    assert (out_dir / "scenes" / "scene_01.png").is_file()
    assert (out_dir / "scenes" / "scene_02.png").is_file()
    assert (out_dir / "scenes" / "scene_03.png").is_file()
    assert (out_dir / "manifest.json").is_file()
    captured = capsys.readouterr().out
    assert "Saved" in captured


def test_main_missing_storyboard_returns_1(tmp_path, capsys, openai_key):
    rc = main([
        str(tmp_path / "nope.json"),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "nope.json" in capsys.readouterr().err


def test_main_missing_api_key_returns_1(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    storyboard_path = FIXTURES / "storyboard_sample.json"
    rc = main([
        str(storyboard_path),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "OPENAI_API_KEY" in capsys.readouterr().err
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
.venv/bin/pytest tests/test_imager/test_cli.py -v
```

Expected: ImportError on `yt_imager.cli`.

- [ ] **Step 3: 구현 — `src/yt_imager/cli.py`**

```python
"""yt-imager CLI entry point."""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

from yt_imager.config import (
    CACHE_DB_PATH,
    DEFAULT_ENGINE,
    DEFAULT_OUTPUT_DIR,
    DEFAULT_QUALITY,
    IMAGES_CACHE_DIR,
    SUPPORTED_ENGINES,
    SUPPORTED_QUALITIES,
)
from yt_imager.engines.base import ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_imager.generate import generate_all_scenes
from yt_imager.load import StoryboardLoadError, load_storyboard
from yt_imager.output import save_manifest, save_partial_result
from yt_scraper.cache import Cache


def parse_scenes_spec(spec: str | None, *, available: set[int]) -> set[int]:
    """spec=None → 빈 set (= "전 씬"). 숫자/콤마/하이픈/공백 외 거부.

    형식: "3" / "3,4" / "3-5" / "1,3-5" (공백 허용).
    available 에 없는 idx → ValueError(어느 idx).
    역순 range (5-3) → ValueError.
    """
    if spec is None:
        return set()

    cleaned = spec.replace(" ", "")
    if not cleaned:
        raise ValueError(f"--scenes 형식이 빈 문자열이다: {spec!r}")
    # 허용: 숫자, 콤마, 하이픈
    import re
    if not re.fullmatch(r"[\d,\-]+", cleaned):
        raise ValueError(f"--scenes 형식 위반: {spec!r}")

    out: set[int] = set()
    for token in cleaned.split(","):
        if not token:
            raise ValueError(f"--scenes 형식 위반 (빈 토큰): {spec!r}")
        if "-" in token:
            parts = token.split("-")
            if len(parts) != 2 or not parts[0] or not parts[1]:
                raise ValueError(f"--scenes 형식 위반 (range): {spec!r}")
            a, b = int(parts[0]), int(parts[1])
            if a > b:
                raise ValueError(f"--scenes 범위 역순: {token}")
            out.update(range(a, b + 1))
        else:
            out.add(int(token))

    unknown = out - available
    if unknown:
        raise ValueError(
            f"--scenes 에 storyboard 에 없는 idx: "
            f"{sorted(unknown)} (가능: {sorted(available)})"
        )
    return out


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-imager",
        description=(
            "Stage 5: storyboard.json → 씬별 PNG (OpenAI gpt-image-2)"
        ),
    )
    p.add_argument(
        "storyboard_path", type=Path,
        help="Stage 4 storyboard.json 경로",
    )
    p.add_argument(
        "--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
        help="결과 저장 위치 (default: output/stage5)",
    )
    p.add_argument(
        "--scenes", type=str, default=None,
        help='지정 씬만 (재)생성. 형식: "3" / "3,4" / "3-5" / "1,3-5"',
    )
    p.add_argument(
        "--quality", type=str, default=DEFAULT_QUALITY,
        choices=list(SUPPORTED_QUALITIES),
        help=f"이미지 quality (default: {DEFAULT_QUALITY})",
    )
    p.add_argument(
        "--engine", type=str, default=DEFAULT_ENGINE,
        choices=list(SUPPORTED_ENGINES),
        help=f"이미지 엔진 (default: {DEFAULT_ENGINE})",
    )
    p.add_argument(
        "--no-cache", action="store_true",
        help="캐시 read·write 모두 skip",
    )
    p.add_argument(
        "--cache-db", type=Path, default=CACHE_DB_PATH,
        help="캐시 DB 경로 (default: data/stage5_cache.db)",
    )
    return p


def _build_engine(name: str) -> GptImage2Engine:
    if name == "gpt-image-2":
        return GptImage2Engine()
    raise NotImplementedError(f"engine={name} 미구현")


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)

    # 1) storyboard 로드
    if not args.storyboard_path.is_file():
        print(
            f"❌ storyboard.json 가 존재하지 않음: {args.storyboard_path}",
            file=sys.stderr,
        )
        return 1
    storyboard_text = args.storyboard_path.read_text(encoding="utf-8")
    try:
        doc = load_storyboard(storyboard_text)
    except StoryboardLoadError as e:
        print(f"❌ storyboard.json 로드 실패: {e}", file=sys.stderr)
        return 1

    # 2) --scenes 파싱
    available = {s.scene_idx for s in doc.scenes}
    try:
        target_idxs = parse_scenes_spec(args.scenes, available=available)
    except ValueError as e:
        print(f"❌ --scenes 인자 오류: {e}", file=sys.stderr)
        return 1

    # 3) OPENAI_API_KEY 검증 (gpt-image-2 인 경우)
    if args.engine == "gpt-image-2" and not os.environ.get("OPENAI_API_KEY"):
        print(
            "❌ OPENAI_API_KEY 환경변수가 필요합니다 "
            "(gpt-image-2 호출에 사용).",
            file=sys.stderr,
        )
        return 1

    # 4) 엔진 + 캐시 준비
    try:
        engine = _build_engine(args.engine)
    except NotImplementedError as e:
        print(f"❌ {e}", file=sys.stderr)
        return 2
    cache = Cache(args.cache_db)
    images_cache_dir = IMAGES_CACHE_DIR

    # 5) 시작 banner
    selected_count = len(target_idxs) if target_idxs else len(doc.scenes)
    print(f"🎨 Stage 5 시작 — input: {args.storyboard_path}")
    print(f"   brief_id: {doc.brief_id}")
    print(
        f"   엔진: {args.engine} · quality: {args.quality} "
        f"· aspect_ratio: {doc.aspect_ratio}"
    )
    if target_idxs:
        spec_repr = ",".join(str(i) for i in sorted(target_idxs))
        print(f"   씬: {selected_count}/{len(doc.scenes)} (--scenes {spec_repr})")
    else:
        print(f"   씬: {len(doc.scenes)}개")
    print()

    # 6) 진행 콜백
    def on_progress(idx: int, total: int, label: str, status: str) -> None:
        if status == "starting":
            print(
                f"[{idx}/{len(doc.scenes)}] {label}... ",
                end="", flush=True,
            )
        else:
            print(f"✓ {status}")

    # 7) 생성
    try:
        results = generate_all_scenes(
            scenes=doc.scenes,
            target_idxs=target_idxs,
            engine=engine,
            aspect_ratio=doc.aspect_ratio,
            quality=args.quality,
            cache=cache,
            images_cache_dir=images_cache_dir,
            skip_cache=args.no_cache,
            on_progress=on_progress,
        )
    except ImageGenerationError as e:
        print()
        print(
            f"❌ 이미지 생성 실패 (retry 후에도 실패): {e}",
            file=sys.stderr,
        )
        return 2

    # 8) 디스크에 PNG 저장
    try:
        for idx, r in results.items():
            save_partial_result(
                output_dir=args.output_dir,
                brief_id=doc.brief_id,
                scene_idx=idx,
                png_bytes=r["png"],
            )
    except OSError as e:
        print(f"❌ PNG 저장 실패: {e}", file=sys.stderr)
        return 1

    # 9) manifest + snapshot 저장
    actual_target_idxs = (
        target_idxs if target_idxs else available
    )
    try:
        out_dir = save_manifest(
            output_dir=args.output_dir,
            doc=doc,
            engine_name=args.engine,
            quality=args.quality,
            scene_results=results,
            target_idxs=actual_target_idxs,
            storyboard_text=storyboard_text,
        )
    except OSError as e:
        print(f"❌ manifest 저장 실패: {e}", file=sys.stderr)
        return 1

    # 10) stdout 요약
    cache_hits = sum(
        1 for r in results.values() if r["extras"]["cache_hit"]
    )
    retries = sum(
        r["extras"]["retry_count"] for r in results.values()
    )
    total_elapsed = sum(
        r["extras"]["elapsed_s"] for r in results.values()
    )
    print()
    print("📋 결과 요약:")
    print(
        f"   생성:    {len(results)}/{len(doc.scenes)} "
        f"(캐시 hit {cache_hits})"
    )
    print(f"   재시도:  {retries}")
    print(f"   시간:    {total_elapsed:.1f}s")
    print()
    print(f"💾 Saved: {out_dir}/")
    print( "   ├── scenes/scene_NN.png")
    print( "   ├── manifest.json")
    print( "   └── inputs/storyboard_snapshot.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_cli.py -v
```

Expected: 12 PASS (parse_scenes_spec 9개 + main 3개).

- [ ] **Step 5: Commit**

```bash
git add src/yt_imager/cli.py \
        tests/test_imager/test_cli.py
git commit -m "feat(stage5): yt-imager CLI + --scenes 파싱 + 오케스트레이션"
```

---

## Task 7: e2e 통합 테스트

**Files:**
- Create: `tests/test_imager/test_e2e.py`

- [ ] **Step 1: e2e 테스트 작성 — `tests/test_imager/test_e2e.py`**

```python
"""Stage 5 end-to-end 통합 (OpenAI client 만 mock)."""

import base64
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_imager.cli import main

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_openai_client(side_effect=None) -> MagicMock:
    client = MagicMock()
    if side_effect is not None:
        client.images.generate.side_effect = side_effect
    else:
        response = MagicMock()
        item = MagicMock()
        item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
        response.data = [item]
        client.images.generate.return_value = response
    return client


def _storyboard_path() -> Path:
    return FIXTURES / "storyboard_sample.json"


@pytest.fixture
def openai_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake")


def test_full_pipeline_writes_all_artifacts(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ):
        rc = main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out = tmp_path / "sample-brief-x"
    for i in range(1, 4):
        assert (out / "scenes" / f"scene_{i:02d}.png").is_file()
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["scene_count"] == 3
    assert {s["scene_idx"] for s in manifest["scenes"]} == {1, 2, 3}
    snap = (out / "inputs" / "storyboard_snapshot.json").read_text(encoding="utf-8")
    assert "sample-brief-x" in snap


def test_cache_hit_avoids_second_api_call(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ) as mock_openai:
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        client = mock_openai.return_value
        first_calls = client.images.generate.call_count
        # 두 번째 호출
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        second_calls = client.images.generate.call_count - first_calls
    assert first_calls == 3
    assert second_calls == 0  # 모두 캐시 hit


def test_no_cache_forces_reexecution(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ) as mock_openai:
        main([
            str(_storyboard_path()), "--no-cache",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first = mock_openai.return_value.images.generate.call_count
        main([
            str(_storyboard_path()), "--no-cache",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        second = mock_openai.return_value.images.generate.call_count - first
    assert first == 3
    assert second == 3


def test_partial_regeneration_keeps_other_files(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ):
        # 첫 호출: 전 씬
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        out = tmp_path / "sample-brief-x"
        png_1 = (out / "scenes" / "scene_01.png").read_bytes()
        png_3 = (out / "scenes" / "scene_03.png").read_bytes()
        m1 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))

        # 두 번째: scene 2 만 강제 재생성 (--no-cache)
        main([
            str(_storyboard_path()), "--no-cache",
            "--scenes", "2",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])

    # 1, 3 의 PNG 파일은 그대로
    assert (out / "scenes" / "scene_01.png").read_bytes() == png_1
    assert (out / "scenes" / "scene_03.png").read_bytes() == png_3
    # manifest 의 1, 3 은 기존 행 유지, 2 는 갱신
    m2 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert {s["scene_idx"] for s in m2["scenes"]} == {1, 2, 3}


def test_invalid_scenes_spec_exits_1(tmp_path, capsys, openai_key):
    rc = main([
        str(_storyboard_path()),
        "--scenes", "abc",
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "scenes" in capsys.readouterr().err.lower()


def test_image_generation_error_exits_2(tmp_path, capsys, openai_key):
    # client.images.generate 가 항상 예외를 던지도록
    def boom(**kwargs):
        raise RuntimeError("api meltdown")

    fake_client = MagicMock()
    fake_client.images.generate.side_effect = boom

    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=fake_client,
    ):
        rc = main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 2
    err = capsys.readouterr().err
    assert "이미지 생성 실패" in err or "meltdown" in err


def test_storyboard_missing_exits_1(tmp_path, capsys, openai_key):
    rc = main([
        str(tmp_path / "missing.json"),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "missing.json" in capsys.readouterr().err
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/test_imager/test_e2e.py -v
```

Expected: 7 PASS.

- [ ] **Step 3: 전체 stage 5 테스트 일괄 실행 — regression 없음 확인**

```bash
.venv/bin/pytest tests/test_imager/ -v
```

Expected: test_config 8 + test_load 10 + test_engines 8 + test_generate 10 + test_output 6 + test_cli 12 + test_e2e 7 = 61 PASS.

- [ ] **Step 4: 전체 stages 회귀 없음 확인**

```bash
.venv/bin/pytest tests/ -q
```

Expected: 기존 stage 0~4 테스트 + stage 5 테스트 모두 통과 (test_tts/test_e2e_missing_api_key_returns_1 의 pre-existing fail 은 무관).

- [ ] **Step 5: Commit**

```bash
git add tests/test_imager/test_e2e.py
git commit -m "test(stage5): 전체 파이프라인 e2e 통합"
```

---

## Task 8: README.md (CLAUDE.md 룰)

**Files:**
- Create: `src/yt_imager/README.md`

- [ ] **Step 1: `src/yt_imager/README.md` 작성**

```markdown
# yt_imager — Stage 5: storyboard.json → 씬별 PNG

Stage 4 의 `storyboard.json` 을 입력으로 받아, 씬별 영어 `image_prompt` 를 OpenAI gpt-image-2 모델에 호출해 **씬당 PNG 1장 + manifest.json** 을 만든다. Stage 6 (편집/조립, Remotion) 가 이 PNG 들을 배경 이미지로 사용한다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `storyboard.json` 경로 (Stage 4 출력) |
| **출력 디렉토리** | `output/stage5/<safe_brief_id>/` |
| **출력 파일** | `scenes/scene_NN.png` (1-padded 2자리), `manifest.json`, `inputs/storyboard_snapshot.json` |
| **stdout** | 씬 진행 라인, 캐시 hit / retry / 비용 추정 / 저장 경로 |
| **외부 의존** | `OPENAI_API_KEY` 환경변수 (gpt-image-2 호출). `openai>=1.0.0` SDK |
| **캐시** | `data/stage5_cache.db` (인덱스) + `data/stage5_cache/images/<sha256>.png` (PNG bytes), 30일 TTL |

`manifest.json` 형식:
- top-level: `schema_version`, `brief_id`, `yt_imager_version`, `generated_at`, `engine`, `model`, `quality`, `aspect_ratio`, `scene_count`, `scenes`, `totals`
- 각 scene: `scene_idx`, `label`, `filename`, `prompt_hash` (`"sha256:..."`), `cache_hit`, `retry_count`, `elapsed_s`, `bytes`
- 부분 호출 (`--scenes`) 시 `scenes` 는 *이번 호출에 (재)생성된 씬 + 기존 manifest 의 다른 씬* 합집합
- `totals` 는 *이번 호출* 의 합계만 (캐시 hit / retry / elapsed / 비용 추정)

## 모듈 구조

```
yt_imager/
├── cli.py          # entry point: yt-imager. argparse + --scenes 파싱 + 오케스트레이션
├── config.py       # VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가
├── load.py         # storyboard.json → StoryboardDoc/SceneSpec (StoryboardLoadError)
├── engines/
│   ├── base.py                    # ImageEngine ABC + ImageGenerationError
│   └── openai_gpt_image_2.py      # GptImage2Engine 구현
├── generate.py     # 씬별 dispatch + 캐시 + 통합 retry 1회
└── output.py       # scene_NN.png 저장 + manifest merge + snapshot
```

## 실행 방법

```bash
# 기본: 전 씬 생성
yt-imager output/stage4/<run_dir>/storyboard.json

# 부분 재생성 (3, 4 번 씬만 강제 재호출)
yt-imager output/stage4/<run_dir>/storyboard.json --scenes 3,4 --no-cache

# range / mixed
yt-imager output/stage4/<run_dir>/storyboard.json --scenes "1,3-5"

# 고화질 / 저화질
yt-imager output/stage4/<run_dir>/storyboard.json --quality high
yt-imager output/stage4/<run_dir>/storyboard.json --quality low

# 출력 위치 / 캐시 DB override
yt-imager output/stage4/<run_dir>/storyboard.json \
  --output-dir ./tmp/img --cache-db ./tmp/c.db
```

CLI 주요 옵션:
- `storyboard_path` (positional, 필수) — Stage 4 `storyboard.json`
- `--output-dir DIR` (기본 `output/stage5`)
- `--scenes SPEC` (예: `"3"`, `"3,4"`, `"3-5"`, `"1,3-5"`) — 지정 씬만 (재)생성
- `--quality {low,medium,high,auto}` (기본 `medium`)
- `--engine NAME` (기본 `gpt-image-2`)
- `--no-cache` — 캐시 read·write 모두 skip
- `--cache-db PATH` (기본 `data/stage5_cache.db`)

## 현재 상태 / 제약

- **POC 완료** — 3 씬 mini fixture 와 6 씬 실제 stage 4 산출물 둘 다로 통합 검증.
- **이미지만** — 비디오 클립은 향후 별도 패키지 또는 ABC 확장.
- **씬당 PNG 1장 fixed** — variant 없음. NG 시 `--scenes <idx> --no-cache` 로 부분 재생성.
- **gpt-image-2 한 엔진** 첫 구현 — `ImageEngine` ABC 도입으로 향후 DALL-E 3 / Flux / Grok 추가는 클래스만 늘림.
- **medium quality 기본** — CLI flag 로 override.
- **sequential 6 호출** — 약 60-120s. asyncio 병렬은 향후.
- **통합 retry 1회** — `ImageGenerationError` (rate limit / 5xx / timeout / 4xx) 모두 한 번 재시도. 두 번째도 실패 시 exit 2.
- **brief_id → 디렉토리명** — `[^\w._-]` → `_` 치환.
- **manifest 부분 호출 merge** — `--scenes` 시 기존 manifest 의 다른 씬 행 보존.
- **다음 stage** — Stage 6 (편집/조립, Remotion) 가 `manifest.json` + `scenes/scene_NN.png` + Stage 3 `audio.mp3`/`subtitles.srt` 를 받아 최종 mp4 합성. 위 manifest 형식을 변경할 땐 반드시 README + spec + Stage 6 호환성 같이 점검.
```

- [ ] **Step 2: Commit**

```bash
git add src/yt_imager/README.md
git commit -m "docs(stage5): README — 사용 설명 + 입출력 계약"
```

---

## Task 9: 수동 통합 테스트 (실 OpenAI API) + ARCHITECTURE 갱신

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/architecture.html`
- (Optional, gitignored) Create: `output/stage5/주식-투자--20260508-083540/`

- [ ] **Step 1: 사전 점검 — `OPENAI_API_KEY` 환경**

```bash
.venv/bin/python -c "import os; print('OPENAI_API_KEY set:', bool(os.environ.get('OPENAI_API_KEY')))"
```

Expected: `OPENAI_API_KEY set: True`. 없으면 BLOCKED.

- [ ] **Step 2: 실제 stage 4 산출물로 1회 실행 (전 씬 medium)**

```bash
.venv/bin/yt-imager output/stage4/주식-투자--20260508-083540/storyboard.json
```

Expected stdout:
```
🎨 Stage 5 시작 — input: output/stage4/주식-투자--20260508-083540/storyboard.json
   brief_id: 주식-투자--20260508-083540
   엔진: gpt-image-2 · quality: medium · aspect_ratio: 9:16
   씬: 6개

[1/6] Hook... ✓ generated (retry=0)
[2/6] Setup... ✓ generated (retry=0)
[3/6] 경고 1 — 외국인 순매도 전환... ✓ generated (retry=0)
[4/6] 경고 2 — 밸류에이션 과열... ✓ generated (retry=0)
[5/6] 경고 3 — 7월 매크로 윈도우... ✓ generated (retry=0)
[6/6] CTA... ✓ generated (retry=0)

📋 결과 요약:
   생성:    6/6 (캐시 hit 0)
   재시도:  0
   시간:    ...s

💾 Saved: output/stage5/주식-투자--20260508-083540/
```

성공 조건:
- exit 0
- `output/stage5/주식-투자--20260508-083540/scenes/scene_{01..06}.png` 6장 모두 생성
- `manifest.json` 의 `scene_count == 6`, `aspect_ratio == "9:16"`, `engine == "gpt-image-2"`

- [ ] **Step 3: 자동 sanity 검증**

```bash
.venv/bin/python -c "
import json, pathlib
m = json.loads(pathlib.Path('output/stage5/주식-투자--20260508-083540/manifest.json').read_text(encoding='utf-8'))
print('scene_count:', m['scene_count'])
print('aspect:', m['aspect_ratio'])
print('engine:', m['engine'])
print('cache_hits:', m['totals']['cache_hits'])
print('retries:', m['totals']['retries'])
print('cost:', m['totals']['estimated_cost_usd'])
for s in m['scenes']:
    p = pathlib.Path('output/stage5/주식-투자--20260508-083540') / s['filename']
    size_kb = p.stat().st_size / 1024
    print(f'  scene_{s[\"scene_idx\"]:02d} ({s[\"label\"][:20]}): {size_kb:.0f} KB, hash={s[\"prompt_hash\"][:14]}...')
"
```

체크리스트 (subagent 본인이 정성 보고):
- 6 PNG 모두 50KB 이상 (실 이미지)
- 9:16 비율 (1024×1820 근사) — `python -c "from PIL import Image; print(Image.open('...png').size)"` 또는 `file` 명령
- 사람 직접 검수: scene_01.png 가 KOSPI 6,000 차트 갈라지는 모습인지, scene_03.png 가 데이터 그래프인지 등
- 한글 텍스트가 *굽히지 않았는지* (no on-image text 룰 준수)

- [ ] **Step 4: 두 번째 실행으로 캐시 hit 확인**

```bash
.venv/bin/yt-imager output/stage4/주식-투자--20260508-083540/storyboard.json
```

Expected: `cache_hits=6`, `retries=0`, OpenAI API 호출 없음 (즉시 종료, 약 1-2초).

- [ ] **Step 5: 부분 재생성 확인 (--scenes 3 --no-cache)**

```bash
ls -la output/stage5/주식-투자--20260508-083540/scenes/scene_01.png
.venv/bin/yt-imager output/stage4/주식-투자--20260508-083540/storyboard.json \
  --scenes 3 --no-cache
ls -la output/stage5/주식-투자--20260508-083540/scenes/scene_01.png
```

Expected: 첫 번째와 두 번째 `ls` 의 mtime 동일 (scene_01.png 안 건드림). 동시에 `scene_03.png` 의 mtime 은 새로 갱신됨.

- [ ] **Step 6: docs/ARCHITECTURE.md 갱신**

`docs/ARCHITECTURE.md` 의 Stage 5 상태를 `🔜 다음` (또는 `📋 계획`) → `✅ 완료` 로 변경.

수정 항목 (Stage 4 갱신과 같은 패턴):
1. mermaid `subgraph DONE` 안에 S5 노드 추가:
```mermaid
S5["<b>Stage 5: 이미지 생성</b><br/>yt-imager<br/>storyboard → 씬별 PNG"]
```
2. mermaid `subgraph NEXT` 에서 S5 제거, Stage 7 (썸네일) 또는 Stage 6 (편집) 으로 이동.
3. classDef 재할당: `class S0,S1,S2,S3,S4,S5 doneStyle`.
4. 단계별 상세 표 Stage 5 행을 `✅ 완료`, 기술 셀 `OpenAI gpt-image-2`, 입력 `Stage 4 storyboard.json`, 출력 `output/stage5/<id>/scenes/*.png + manifest.json` 로 갱신.
5. "현재 상황 — 어디까지 와 있나" 섹션에 새 절 추가:

```markdown
### ✅ Stage 5 완료 (2026-05-08)

`yt_imager` 패키지:
- Stage 4 `storyboard.json` → 씬별 PNG (씬당 1장 fixed) + `manifest.json` 생성
- OpenAI gpt-image-2 호출 (medium quality 기본), `ImageEngine` ABC + `GptImage2Engine` 첫 구현
- 통합 retry 1회 (rate limit / 5xx / timeout)
- `data/stage5_cache.db` 인덱스 + `data/stage5_cache/images/<sha256>.png` 분리 캐시 (30일 TTL)
- `--scenes "1,3-5"` 부분 재생성 + manifest merge
- 자동 테스트 61 PASS + 실제 통합 검증 (주식-투자 brief 6 PNG 9:16, 영어 prompt 충실 반영, 한글 텍스트 미삽입)
```

6. "🔜 다음" 섹션을 Stage 7 (썸네일) 또는 Stage 6 (편집) 으로 이동.

- [ ] **Step 7: docs/architecture.html 갱신**

ARCHITECTURE.md 와 동일한 변경을 architecture.html 에도 반영:

1. 한 페이지 요약 (Section 01) 의 "현재 진행" 라인을 `Stage 0·1·2·3·4·5 완료, Stage 6 또는 7 다음` 으로 갱신.
2. mermaid 의 DONE 서브그래프에 S5 노드 추가, NEXT 서브그래프에서 S5 제거 + 다음 stage 로 교체, classDef 재할당.
3. `<article class="stage" data-status="...">` 에서 Stage 5 카드를 `data-status="done"` 으로 변경, `<span class="badge ...">` 도 `done` 클래스로, 산출물 셀에 `output/stage5/<id>/scenes/*.png + manifest.json` 명시.
4. "현재 상황" status-grid 의 "Stage 4 다음" 카드를 "Stage 5 완료" 카드로 교체 (위 ARCHITECTURE.md 의 Stage 5 완료 절 내용과 동일).
5. 디렉토리 레이아웃 `<pre><code>` 블록에 spec/plan 파일 (`2026-05-08-stage5-imager-design.md`, `2026-05-08-stage5-imager.md`), `src/yt_imager/`, `tests/test_imager/`, `data/stage5_cache.db`, `data/stage5_cache/images/`, `output/stage5/<id>/scenes + manifest.json` 추가. pyproject 라인을 `6 entry points` 로 갱신.
6. 기술 스택 표 Stage 5 행 갱신.

- [ ] **Step 8: Commit ARCHITECTURE 갱신**

```bash
git add docs/ARCHITECTURE.md docs/architecture.html
git commit -m "docs(arch): Stage 5 yt-imager 완료 반영"
```

- [ ] **Step 9: 최종 sanity — 전체 테스트 + smoke**

```bash
.venv/bin/pytest tests/ -q 2>&1 | tail -10 && \
.venv/bin/yt-imager --help > /dev/null && \
echo "ALL GREEN"
```

Expected: stage 0~5 모든 테스트 통과 (test_tts/test_e2e_missing_api_key_returns_1 pre-existing fail 1건은 무관) + `ALL GREEN`.

---

## 완료 기준

- [ ] Task 1–8 commit 완료 (각 atomic commit)
- [ ] Task 9 의 수동 통합 + ARCHITECTURE + architecture.html 갱신 commit 완료
- [ ] `tests/test_imager/` 전체 통과 (61 tests)
- [ ] `output/stage5/주식-투자--20260508-083540/scenes/scene_{01..06}.png` 6 PNG 모두 사람 검수 통과
- [ ] `src/yt_imager/README.md` 가 코드 동작과 일치
