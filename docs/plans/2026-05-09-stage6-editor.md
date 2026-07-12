# Stage 6: 편집/조립 (`yt-editor`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 3 의 `audio.mp3` + `subtitles.srt` 와 Stage 5 의 `manifest.json` + `scenes/*.png` 를 입력으로 받아, Python `yt-editor` CLI 가 입력을 검증·정규화해 props.json 을 만든 뒤 Node Remotion 프로젝트(`remotion/`)에 `npx remotion render` 로 위임해 `final.mp4` 1개를 만든다. Ken Burns(다중 phase) + crossfade + 자막 burn-in 애니, 9:16 기본 + 16:9(blur-fill) 옵션, 씬 timing 은 audio 실측 × `scene_durations` 비율 분배.

**Architecture:** 두 트랙. **Python yt_editor**: `inputs → consistency check → timing(audio 실측 × ratio) → srt parse → props.json build → render.run(npx remotion render subprocess) → output(meta + snapshots)`. **Node remotion/**: `<Composition id="MainVideo">` 등록, props 로 `scenes[].motionPhases[]` + `subtitles[]` + `audioPath` + `aspect` 받아 `<KenBurnsImage>` + `<BlurFillBackground>`(16:9) + `<AnimatedSubtitle>` + `<Audio>` 합성. 캐시·재시도 없음(MVP 한정).

**Tech Stack:** Python 3.10+, pytest, pytest-mock, ffprobe(`ffmpeg` CLI), Node 20+, npm, Remotion 4.x (`@remotion/cli`, `remotion`, `react`, `react-dom`, `typescript`), Chrome headless(Remotion 자동 다운로드).

**Spec:** [docs/specs/2026-05-09-stage6-editor-design.md](../specs/2026-05-09-stage6-editor-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | `yt-editor` entry point 추가 (수정) | +1 |
| `src/yt_editor/__init__.py` | 버전 export | ~3 |
| `src/yt_editor/config.py` | VERSION, SCHEMA_VERSION, 기본 fps/quality/aspect, 출력/Remotion 경로, `_safe_brief_id` 패턴 | ~70 |
| `src/yt_editor/inputs.py` | `Stage5Inputs`/`Stage3Inputs` dataclass + 로더 + 일관성 검증 (`Stage6InputError`) | ~200 |
| `src/yt_editor/timing.py` | audio 실측 길이 + `scene_durations` → 씬별 `(start_frame, duration_frames)` (rounding 누적 보정) | ~90 |
| `src/yt_editor/srt.py` | SRT 텍스트 → segment list `(from_frame, duration_frames, text)` | ~120 |
| `src/yt_editor/props.py` | inputs + timing + srt → Remotion props dict | ~140 |
| `src/yt_editor/render.py` | subprocess wrapper for `npx remotion render`, env/binary 검증, `RemotionEnvironmentError`/`RemotionRenderError` | ~180 |
| `src/yt_editor/output.py` | final.mp4 이동 + subtitles.srt 복사 + meta.json + snapshots 저장 + `_safe_brief_id` | ~120 |
| `src/yt_editor/cli.py` | argparse + 오케스트레이션 + exit code 분기 + `.env` 로드 | ~200 |
| `src/yt_editor/README.md` | Stage 6 사용 설명서 (CLAUDE.md 룰) | ~90 |
| `remotion/package.json` | Remotion + React + TypeScript 의존성 | ~30 |
| `remotion/tsconfig.json` | TypeScript 설정 (Remotion 표준) | ~20 |
| `remotion/remotion.config.ts` | Remotion entry/codec/concurrency 설정 | ~20 |
| `remotion/src/index.ts` | `registerRoot(Root)` | ~3 |
| `remotion/src/types.ts` | `MainVideoProps`, `SceneProps`, `MotionPhase`, `SubtitleSegment` | ~50 |
| `remotion/src/Root.tsx` | `<Composition id="MainVideo" .../>` 등록 (calculateMetadata 로 width/height/fps/duration 결정) | ~70 |
| `remotion/src/MainVideo.tsx` | scenes/subtitles/audio 합성 — 씬 시퀀스 + 자막 시퀀스 + audio 트랙 | ~80 |
| `remotion/src/components/KenBurnsImage.tsx` | `motionPhases[]` 받아 frame 별 scale/translateX/translateY 보간 → `<Img>` transform | ~90 |
| `remotion/src/components/BlurFillBackground.tsx` | 16:9 모드에서 같은 PNG 를 풀스크린 + blur 로 배경 채움 | ~40 |
| `remotion/src/components/AnimatedSubtitle.tsx` | SRT segment 단위 fade/slide-in (한국어 폰트, 외곽선 stroke) | ~90 |
| `remotion/src/components/HighlightOverlay.tsx` | 강조 박스/하이라이트 placeholder (MVP 는 scaffolding 만, 후속 확장 hook) | ~50 |
| `remotion/src/components/SceneSequence.tsx` | 씬 1개 = `<Sequence>` + `<KenBurnsImage>` + (옵션)`<HighlightOverlay>` + crossfade `opacity` interpolate | ~80 |
| `tests/test_editor/__init__.py` | 빈 파일 | 0 |
| `tests/test_editor/fixtures/__init__.py` | 빈 파일 | 0 |
| `tests/test_editor/fixtures/manifest_sample.json` | 3 씬짜리 mini Stage 5 manifest | ~50 |
| `tests/test_editor/fixtures/stage3_meta_sample.json` | 일관된 3 씬 meta + scene_durations [3,4,3] | ~15 |
| `tests/test_editor/fixtures/sample.srt` | 4 segment SRT (10초 audio 가정) | ~15 |
| `tests/test_editor/fixtures/audio_10s.mp3` | 10초 invalid-payload mp3 (ffprobe 가 duration 추출만 가능한 stub) — 실제는 `ffmpeg -f lavfi -i sine=frequency=440:duration=10 -c:a libmp3lame -b:a 32k` 으로 생성 | binary |
| `tests/test_editor/fixtures/scene_01.png` | 1024×1536 단색 빨강 PNG | binary |
| `tests/test_editor/fixtures/scene_02.png` | 1024×1536 단색 초록 PNG | binary |
| `tests/test_editor/fixtures/scene_03.png` | 1024×1536 단색 파랑 PNG | binary |
| `tests/test_editor/test_config.py` | 상수 sanity (8 tests) | ~70 |
| `tests/test_editor/test_inputs.py` | 로드 + 일관성 검증 (10 tests) | ~280 |
| `tests/test_editor/test_timing.py` | 비율 분배 + rounding 누적 보정 (8 tests) | ~150 |
| `tests/test_editor/test_srt.py` | SRT 파싱 (8 tests, 빈 SRT/멀티라인/한국어) | ~180 |
| `tests/test_editor/test_props.py` | props 빌더 shape (6 tests, snapshot) | ~200 |
| `tests/test_editor/test_render.py` | subprocess wrapper (5 tests, subprocess mock) | ~180 |
| `tests/test_editor/test_output.py` | save 결과 디렉토리 구조 (5 tests, tmp_path) | ~150 |
| `tests/test_editor/test_cli.py` | argparse + main exit code (8 tests, 모든 외부 호출 mock) | ~250 |
| `tests/test_editor/test_e2e.py` | 통합 — mini fixture → 실 `npx remotion render` → ffprobe 로 mp4 검증 (3 tests, `@pytest.mark.integration`) | ~220 |
| `docs/ARCHITECTURE.md` | Stage 6 ✅ 완료 + 다음 후보 갱신 (수정) | +diff |
| `docs/architecture.html` | 동일 갱신 (수정) | +diff |
| `.gitignore` | `remotion/node_modules/`, `remotion/out/`, `output/stage6/` 추가 | +3 |

**참고**: Node 측 단위 테스트(vitest)는 본 MVP 에서 생략. 컴포넌트의 시각적 정합성은 Python 의 `test_e2e.py` 가 실 `npx remotion render` 호출 후 ffprobe 로 결과 mp4 의 duration·해상도·fps 를 검증한다. 후속 사이클에 vitest 도입 가능.

---

## Task 1: 패키지 스캐폴드 + config + pyproject entry + .gitignore

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_editor/__init__.py`
- Create: `src/yt_editor/config.py`
- Create: `tests/test_editor/__init__.py`
- Create: `tests/test_editor/fixtures/__init__.py`
- Create: `tests/test_editor/test_config.py`
- Modify: `.gitignore`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_editor tests/test_editor/fixtures
```

- [ ] **Step 2: `src/yt_editor/__init__.py` 작성**

```python
"""yt-editor — Stage 6: Stage 3 audio/SRT + Stage 5 PNG manifest → Remotion 합성 → final.mp4."""

__version__ = "0.1.0"
```

- [ ] **Step 3: `src/yt_editor/config.py` 작성**

```python
"""yt-editor 상수: VERSION, 기본 fps/quality/aspect, 출력/Remotion 경로."""

from pathlib import Path

from yt_editor import __version__

VERSION = __version__
META_SCHEMA_VERSION = "1.0"

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage6")
DEFAULT_STAGE3_OUTPUT_ROOT = Path("output/stage3")

# Remotion 프로젝트
DEFAULT_REMOTION_DIR = Path("remotion")
REMOTION_COMPOSITION_ID = "MainVideo"

# 출력 포맷
DEFAULT_FPS = 30
DEFAULT_ASPECT = "9:16"
SUPPORTED_ASPECTS = ("9:16", "16:9")

# 해상도 (aspect 별)
RESOLUTIONS_FINAL = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
}
RESOLUTIONS_DRAFT = {
    "9:16": (720, 1280),
    "16:9": (1280, 720),
}

# 품질
DEFAULT_QUALITY = "final"
SUPPORTED_QUALITIES = ("draft", "final")
CRF_FINAL = 18  # h264 권장 시각 무손실
CRF_DRAFT = 28  # 빠른 미리보기

# 외부 바이너리 후보 이름 (PATH 검색)
REQUIRED_BINARIES = ("node", "npx", "ffprobe")

# brief_id → 디렉토리명 sanitize (다른 stage 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"
```

- [ ] **Step 4: pyproject.toml 의 `[project.scripts]` 에 entry point 추가**

`pyproject.toml` 의 `[project.scripts]` 섹션 마지막 줄에 한 줄 추가:

```toml
[project.scripts]
yt-scraper = "yt_scraper.cli:main"
yt-benchmarker = "yt_benchmarker.cli:main"
yt-scriptwriter = "yt_scriptwriter.cli:main"
yt-tts = "yt_tts.cli:main"
yt-storyboarder = "yt_storyboarder.cli:main"
yt-imager = "yt_imager.cli:main"
yt-editor = "yt_editor.cli:main"
```

- [ ] **Step 5: `.gitignore` 에 Stage 6 관련 항목 추가**

`.gitignore` 끝에 추가:

```
# Stage 6 (Remotion + 산출물)
remotion/node_modules/
remotion/out/
output/stage6/
```

- [ ] **Step 6: 테스트용 `__init__.py` 들 생성** (빈 파일)

```bash
touch tests/test_editor/__init__.py tests/test_editor/fixtures/__init__.py
```

- [ ] **Step 7: 실패 테스트 작성 — `tests/test_editor/test_config.py`**

```python
"""yt_editor.config 상수 sanity."""

from pathlib import Path

from yt_editor import config


def test_version_matches_package():
    from yt_editor import __version__

    assert config.VERSION == __version__


def test_meta_schema_version_is_string():
    assert isinstance(config.META_SCHEMA_VERSION, str)
    assert config.META_SCHEMA_VERSION


def test_paths_are_path_objects():
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)
    assert isinstance(config.DEFAULT_STAGE3_OUTPUT_ROOT, Path)
    assert isinstance(config.DEFAULT_REMOTION_DIR, Path)


def test_default_aspect_and_quality_are_supported():
    assert config.DEFAULT_ASPECT in config.SUPPORTED_ASPECTS
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_resolutions_cover_all_aspects():
    for aspect in config.SUPPORTED_ASPECTS:
        assert aspect in config.RESOLUTIONS_FINAL
        assert aspect in config.RESOLUTIONS_DRAFT
        w, h = config.RESOLUTIONS_FINAL[aspect]
        assert w > 0 and h > 0


def test_default_fps_is_positive_integer():
    assert isinstance(config.DEFAULT_FPS, int)
    assert config.DEFAULT_FPS > 0


def test_required_binaries_listed():
    assert "node" in config.REQUIRED_BINARIES
    assert "npx" in config.REQUIRED_BINARIES
    assert "ffprobe" in config.REQUIRED_BINARIES


def test_crf_values_are_sane():
    assert 0 <= config.CRF_FINAL <= 51
    assert 0 <= config.CRF_DRAFT <= 51
    assert config.CRF_FINAL < config.CRF_DRAFT  # final 이 더 고화질
```

- [ ] **Step 8: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_config.py -v
```

Expected: `ModuleNotFoundError: No module named 'yt_editor'` (Step 9에서 설치).

- [ ] **Step 9: editable install 로 패키지 등록 및 재실행**

```bash
pip install -e .[dev]
pytest tests/test_editor/test_config.py -v
```

Expected: 8 PASS.

- [ ] **Step 10: commit**

```bash
git add pyproject.toml .gitignore src/yt_editor/__init__.py src/yt_editor/config.py \
        tests/test_editor/__init__.py tests/test_editor/fixtures/__init__.py \
        tests/test_editor/test_config.py
git commit -m "feat(stage6): yt_editor 패키지 스캐폴드 + config 상수"
```

---

## Task 2: 입력 fixture 3종 (manifest, stage3 meta, srt)

**Files:**
- Create: `tests/test_editor/fixtures/manifest_sample.json`
- Create: `tests/test_editor/fixtures/stage3_meta_sample.json`
- Create: `tests/test_editor/fixtures/sample.srt`

(이 task 는 fixture 만 만든다. 코드/테스트는 Task 3 부터.)

- [ ] **Step 1: `tests/test_editor/fixtures/manifest_sample.json` 작성**

```json
{
  "schema_version": "1.0",
  "brief_id": "test-brief-2026-05-09",
  "yt_imager_version": "0.1.0",
  "generated_at": "2026-05-09T00:00:00Z",
  "engine": "gpt-image-2",
  "model": "gpt-image-2",
  "quality": "medium",
  "aspect_ratio": "9:16",
  "scene_count": 3,
  "scenes": [
    {
      "scene_idx": 1,
      "label": "씬 1: 인트로",
      "filename": "scene_01.png",
      "prompt_hash": "sha256:aaaa",
      "cache_hit": false,
      "retry_count": 0,
      "elapsed_s": 12.3,
      "bytes": 12345
    },
    {
      "scene_idx": 2,
      "label": "씬 2: 본론",
      "filename": "scene_02.png",
      "prompt_hash": "sha256:bbbb",
      "cache_hit": false,
      "retry_count": 0,
      "elapsed_s": 11.5,
      "bytes": 12345
    },
    {
      "scene_idx": 3,
      "label": "씬 3: 결론",
      "filename": "scene_03.png",
      "prompt_hash": "sha256:cccc",
      "cache_hit": true,
      "retry_count": 0,
      "elapsed_s": 0.1,
      "bytes": 12345
    }
  ],
  "totals": {
    "cache_hits": 1,
    "retries": 0,
    "elapsed_s": 23.9,
    "estimated_cost_usd": 0.20
  }
}
```

- [ ] **Step 2: `tests/test_editor/fixtures/stage3_meta_sample.json` 작성**

```json
{
  "brief_id": "test-brief-2026-05-09",
  "target_length_s": 10,
  "target_type": "midform",
  "style_tone": "calm explanation",
  "scene_count": 3,
  "scene_durations": [3, 4, 3],
  "char_count": 120
}
```

- [ ] **Step 3: `tests/test_editor/fixtures/sample.srt` 작성**

```
1
00:00:00,000 --> 00:00:02,500
첫 번째 자막입니다.

2
00:00:02,500 --> 00:00:05,000
두 번째는 조금 더 길게,
두 줄로 표시.

3
00:00:05,000 --> 00:00:07,500
세 번째 자막.

4
00:00:07,500 --> 00:00:10,000
마지막 자막입니다.
```

- [ ] **Step 4: commit**

```bash
git add tests/test_editor/fixtures/manifest_sample.json \
        tests/test_editor/fixtures/stage3_meta_sample.json \
        tests/test_editor/fixtures/sample.srt
git commit -m "test(stage6): manifest/meta/SRT fixture 추가"
```

---

## Task 3: PNG/audio fixture 생성 스크립트

**Files:**
- Create: `tests/test_editor/fixtures/scene_01.png` (binary)
- Create: `tests/test_editor/fixtures/scene_02.png` (binary)
- Create: `tests/test_editor/fixtures/scene_03.png` (binary)
- Create: `tests/test_editor/fixtures/audio_10s.mp3` (binary)

PNG 와 audio 는 binary 라 git 에 커밋. 한 번 생성하면 바뀌지 않음.

- [ ] **Step 1: PIL 로 단색 PNG 3개 생성** (Python REPL 또는 임시 스크립트)

```bash
python -c "
from PIL import Image
Image.new('RGB', (1024, 1536), (220, 60, 60)).save('tests/test_editor/fixtures/scene_01.png')
Image.new('RGB', (1024, 1536), (60, 180, 80)).save('tests/test_editor/fixtures/scene_02.png')
Image.new('RGB', (1024, 1536), (60, 100, 200)).save('tests/test_editor/fixtures/scene_03.png')
print('OK')
"
```

PIL 이 없으면 `pip install Pillow` 로 설치 후 재실행. (Pillow 는 dev 의존성 — Task 19 에서 pyproject 에 추가.)

- [ ] **Step 2: ffmpeg 로 10초 사인파 mp3 생성** (PATH 에 ffmpeg 필요)

```bash
ffmpeg -f lavfi -i sine=frequency=440:duration=10 \
       -c:a libmp3lame -b:a 32k -y \
       tests/test_editor/fixtures/audio_10s.mp3
```

ffprobe 로 길이 확인:

```bash
ffprobe -v error -show_entries format=duration -of csv=p=0 tests/test_editor/fixtures/audio_10s.mp3
```

Expected: `10.0` 근처 (±0.1).

- [ ] **Step 3: commit**

```bash
git add tests/test_editor/fixtures/scene_*.png tests/test_editor/fixtures/audio_10s.mp3
git commit -m "test(stage6): PNG/audio binary fixture 추가"
```

---

## Task 4: inputs.py — Stage 5 manifest + Stage 3 meta/audio/SRT 로드 + 일관성 검증

**Files:**
- Create: `src/yt_editor/inputs.py`
- Create: `tests/test_editor/test_inputs.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_inputs.py`**

```python
"""yt_editor.inputs 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_editor.inputs import (
    Stage3Inputs,
    Stage5Inputs,
    Stage6InputError,
    load_stage3,
    load_stage5,
    validate_consistency,
)


FIX = Path(__file__).parent / "fixtures"


def _copy_stage5_fixture(tmp_path: Path) -> Path:
    """fixtures/manifest_sample.json + scene_*.png → tmp_path/stage5/."""
    out = tmp_path / "stage5"
    out.mkdir()
    (out / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (out / "scenes").mkdir()
    for i in (1, 2, 3):
        (out / "scenes" / f"scene_{i:02d}.png").write_bytes(
            (FIX / f"scene_{i:02d}.png").read_bytes()
        )
    return out


def _copy_stage3_fixture(tmp_path: Path) -> Path:
    """fixtures/stage3_meta_sample.json + sample.srt + audio_10s.mp3 → tmp_path/stage3/."""
    out = tmp_path / "stage3"
    out.mkdir()
    (out / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (out / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (out / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return out


def test_load_stage5_returns_dataclass(tmp_path):
    s5_dir = _copy_stage5_fixture(tmp_path)
    s5 = load_stage5(s5_dir)
    assert isinstance(s5, Stage5Inputs)
    assert s5.brief_id == "test-brief-2026-05-09"
    assert s5.scene_count == 3
    assert len(s5.scene_image_paths) == 3
    assert s5.scene_image_paths[0].name == "scene_01.png"


def test_load_stage5_missing_manifest_raises(tmp_path):
    (tmp_path / "scenes").mkdir()
    with pytest.raises(Stage6InputError, match="manifest.json"):
        load_stage5(tmp_path)


def test_load_stage5_missing_scene_png_raises(tmp_path):
    s5_dir = _copy_stage5_fixture(tmp_path)
    (s5_dir / "scenes" / "scene_02.png").unlink()
    with pytest.raises(Stage6InputError, match="scene_02.png"):
        load_stage5(s5_dir)


def test_load_stage3_returns_dataclass(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    s3 = load_stage3(s3_dir)
    assert isinstance(s3, Stage3Inputs)
    assert s3.brief_id == "test-brief-2026-05-09"
    assert s3.scene_count == 3
    assert s3.scene_durations == [3, 4, 3]
    assert s3.audio_path.name == "audio.mp3"
    assert s3.srt_path.name == "subtitles.srt"
    assert "첫 번째 자막" in s3.srt_text


def test_load_stage3_missing_audio_raises(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    (s3_dir / "audio.mp3").unlink()
    with pytest.raises(Stage6InputError, match="audio.mp3"):
        load_stage3(s3_dir)


def test_load_stage3_missing_srt_raises(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    (s3_dir / "subtitles.srt").unlink()
    with pytest.raises(Stage6InputError, match="subtitles.srt"):
        load_stage3(s3_dir)


def test_validate_consistency_pass(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3 = load_stage3(_copy_stage3_fixture(tmp_path))
    validate_consistency(s5, s3)  # 예외 없음


def test_validate_consistency_scene_count_mismatch(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3_dir = _copy_stage3_fixture(tmp_path)
    meta = json.loads((s3_dir / "meta.json").read_text())
    meta["scene_count"] = 5
    meta["scene_durations"] = [2, 2, 2, 2, 2]
    (s3_dir / "meta.json").write_text(json.dumps(meta))
    s3 = load_stage3(s3_dir)
    with pytest.raises(Stage6InputError, match="scene_count"):
        validate_consistency(s5, s3)


def test_validate_consistency_brief_id_mismatch_warns(tmp_path, capsys):
    """brief_id 불일치는 경고만 (exit 0). 예외 없음."""
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3_dir = _copy_stage3_fixture(tmp_path)
    meta = json.loads((s3_dir / "meta.json").read_text())
    meta["brief_id"] = "different-brief"
    (s3_dir / "meta.json").write_text(json.dumps(meta))
    s3 = load_stage3(s3_dir)
    validate_consistency(s5, s3)  # 예외 없음
    captured = capsys.readouterr()
    assert "brief_id" in captured.err.lower() and "warn" in captured.err.lower()


def test_load_stage5_scene_paths_sorted(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    names = [p.name for p in s5.scene_image_paths]
    assert names == ["scene_01.png", "scene_02.png", "scene_03.png"]
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_inputs.py -v
```

Expected: `ImportError` (모듈 없음).

- [ ] **Step 3: 구현 — `src/yt_editor/inputs.py`**

```python
"""Stage 5 manifest + Stage 3 meta/audio/SRT 로드 + 일관성 검증."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path


class Stage6InputError(Exception):
    """입력 디렉토리/파일 문제 또는 일관성 검증 실패."""


@dataclass(frozen=True)
class Stage5Inputs:
    """Stage 5 출력 디렉토리에서 로드한 데이터."""

    manifest: dict
    brief_id: str
    scene_count: int
    scene_image_paths: list[Path]  # scene_idx 오름차순


@dataclass(frozen=True)
class Stage3Inputs:
    """Stage 3 출력 디렉토리에서 로드한 데이터."""

    meta: dict
    brief_id: str
    scene_count: int
    scene_durations: list[int]
    audio_path: Path
    srt_path: Path
    srt_text: str


def load_stage5(stage5_dir: Path) -> Stage5Inputs:
    manifest_path = stage5_dir / "manifest.json"
    if not manifest_path.exists():
        raise Stage6InputError(f"manifest.json 이 없습니다: {manifest_path}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Stage6InputError(f"manifest.json 파싱 실패: {e}") from e

    brief_id = manifest.get("brief_id")
    scene_count = manifest.get("scene_count")
    scenes = manifest.get("scenes", [])
    if not brief_id or not isinstance(scene_count, int) or len(scenes) != scene_count:
        raise Stage6InputError(
            f"manifest.json 형식 오류: brief_id={brief_id}, scene_count={scene_count}, "
            f"scenes_len={len(scenes)}"
        )

    image_paths: list[Path] = []
    for scene in sorted(scenes, key=lambda s: s["scene_idx"]):
        png_path = stage5_dir / "scenes" / scene["filename"]
        if not png_path.exists():
            raise Stage6InputError(f"씬 PNG 가 없습니다: {png_path}")
        image_paths.append(png_path)

    return Stage5Inputs(
        manifest=manifest,
        brief_id=brief_id,
        scene_count=scene_count,
        scene_image_paths=image_paths,
    )


def load_stage3(stage3_dir: Path) -> Stage3Inputs:
    meta_path = stage3_dir / "meta.json"
    audio_path = stage3_dir / "audio.mp3"
    srt_path = stage3_dir / "subtitles.srt"
    for label, p in [("meta.json", meta_path), ("audio.mp3", audio_path), ("subtitles.srt", srt_path)]:
        if not p.exists():
            raise Stage6InputError(f"Stage 3 출력에 {label} 이 없습니다: {p}")

    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Stage6InputError(f"Stage 3 meta.json 파싱 실패: {e}") from e

    brief_id = meta.get("brief_id")
    scene_count = meta.get("scene_count")
    scene_durations = meta.get("scene_durations")
    if (
        not brief_id
        or not isinstance(scene_count, int)
        or not isinstance(scene_durations, list)
        or len(scene_durations) != scene_count
        or not all(isinstance(d, (int, float)) and d > 0 for d in scene_durations)
    ):
        raise Stage6InputError(
            f"Stage 3 meta.json 형식 오류: brief_id={brief_id}, "
            f"scene_count={scene_count}, scene_durations={scene_durations}"
        )

    return Stage3Inputs(
        meta=meta,
        brief_id=brief_id,
        scene_count=scene_count,
        scene_durations=[int(d) if float(d).is_integer() else float(d) for d in scene_durations],
        audio_path=audio_path,
        srt_path=srt_path,
        srt_text=srt_path.read_text(encoding="utf-8"),
    )


def validate_consistency(stage5: Stage5Inputs, stage3: Stage3Inputs) -> None:
    """scene_count 불일치 → 예외, brief_id 불일치 → stderr 경고만."""
    if stage5.scene_count != stage3.scene_count:
        raise Stage6InputError(
            f"Stage 5 manifest scene_count({stage5.scene_count}) ≠ "
            f"Stage 3 meta scene_count({stage3.scene_count})"
        )
    if stage5.brief_id != stage3.brief_id:
        print(
            f"[warn] brief_id 불일치 — stage5={stage5.brief_id!r} "
            f"vs stage3={stage3.brief_id!r}",
            file=sys.stderr,
        )
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_inputs.py -v
```

Expected: 10 PASS.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/inputs.py tests/test_editor/test_inputs.py
git commit -m "feat(stage6): inputs 모듈 — Stage 5/3 로드 + 일관성 검증"
```

---

## Task 5: timing.py — audio 실측 × scene_durations 비율 분배

**Files:**
- Create: `src/yt_editor/timing.py`
- Create: `tests/test_editor/test_timing.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_timing.py`**

```python
"""yt_editor.timing 단위 테스트."""

from pathlib import Path

import pytest

from yt_editor.timing import (
    SceneFrames,
    compute_scene_frames,
    probe_audio_duration_s,
)


FIX = Path(__file__).parent / "fixtures"


def test_probe_audio_duration_returns_seconds():
    d = probe_audio_duration_s(FIX / "audio_10s.mp3")
    assert 9.5 <= d <= 10.5


def test_probe_audio_duration_missing_file_raises():
    with pytest.raises(FileNotFoundError):
        probe_audio_duration_s(Path("/nonexistent/audio.mp3"))


def test_compute_scene_frames_simple_ratio():
    # 10s audio, scene_durations=[3,4,3], fps=30
    #  → 비율 [0.3, 0.4, 0.3] → 초 [3.0, 4.0, 3.0] → frame 누적 [90, 210, 300]
    frames = compute_scene_frames(audio_duration_s=10.0, scene_durations=[3, 4, 3], fps=30)
    assert len(frames) == 3
    assert frames[0] == SceneFrames(idx=0, start_frame=0, duration_frames=90)
    assert frames[1] == SceneFrames(idx=1, start_frame=90, duration_frames=120)
    assert frames[2] == SceneFrames(idx=2, start_frame=210, duration_frames=90)


def test_compute_scene_frames_total_equals_audio_duration_in_frames():
    """누적 rounding 보정 — 마지막 씬 끝 frame 이 audio 길이 frame 과 정확히 일치."""
    frames = compute_scene_frames(audio_duration_s=7.123, scene_durations=[1, 2, 3], fps=30)
    total_frames = round(7.123 * 30)
    last = frames[-1]
    assert last.start_frame + last.duration_frames == total_frames


def test_compute_scene_frames_handles_uneven_ratio():
    """소수점 비율도 frame 단위로 안전하게 누적."""
    frames = compute_scene_frames(audio_duration_s=11.7, scene_durations=[5, 3, 7], fps=30)
    total_frames = round(11.7 * 30)
    assert frames[0].start_frame == 0
    assert frames[-1].start_frame + frames[-1].duration_frames == total_frames
    # 누적 단조 증가
    for prev, cur in zip(frames, frames[1:]):
        assert cur.start_frame == prev.start_frame + prev.duration_frames


def test_compute_scene_frames_empty_durations_raises():
    with pytest.raises(ValueError, match="scene_durations"):
        compute_scene_frames(audio_duration_s=10.0, scene_durations=[], fps=30)


def test_compute_scene_frames_zero_audio_raises():
    with pytest.raises(ValueError, match="audio_duration"):
        compute_scene_frames(audio_duration_s=0.0, scene_durations=[1, 2], fps=30)


def test_compute_scene_frames_zero_duration_raises():
    with pytest.raises(ValueError, match="scene_durations"):
        compute_scene_frames(audio_duration_s=10.0, scene_durations=[3, 0, 4], fps=30)
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_timing.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/timing.py`**

```python
"""씬별 timing 계산: audio 실측 길이 × scene_durations 비율 분배."""

from __future__ import annotations

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SceneFrames:
    idx: int
    start_frame: int
    duration_frames: int


def probe_audio_duration_s(audio_path: Path) -> float:
    """ffprobe 로 audio 파일의 duration(초) 추출."""
    if not audio_path.exists():
        raise FileNotFoundError(f"audio 파일이 없습니다: {audio_path}")
    if shutil.which("ffprobe") is None:
        raise RuntimeError("ffprobe 가 PATH 에 없습니다. ffmpeg 를 설치하세요.")
    result = subprocess.run(
        [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "csv=p=0",
            str(audio_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(result.stdout.strip())


def compute_scene_frames(
    audio_duration_s: float,
    scene_durations: list[int | float],
    fps: int,
) -> list[SceneFrames]:
    """audio 실측 × scene_durations 비율로 씬별 (start_frame, duration_frames) 계산.

    누적 rounding 보정으로 마지막 씬 end_frame 이 audio 끝과 정확히 일치하게 한다.
    """
    if not scene_durations:
        raise ValueError("scene_durations 가 비어 있습니다.")
    if any(d <= 0 for d in scene_durations):
        raise ValueError("scene_durations 의 모든 원소는 양수여야 합니다.")
    if audio_duration_s <= 0:
        raise ValueError("audio_duration 은 양수여야 합니다.")

    total_predicted = sum(scene_durations)
    total_frames = round(audio_duration_s * fps)

    # 누적 초를 누적 frame 으로 변환해 rounding 누적 오차를 마지막에서 흡수
    cum_seconds = 0.0
    end_frames: list[int] = []
    for i, dur in enumerate(scene_durations):
        cum_seconds += audio_duration_s * (dur / total_predicted)
        if i == len(scene_durations) - 1:
            end_frames.append(total_frames)  # 마지막 씬은 강제로 끝에 붙임
        else:
            end_frames.append(round(cum_seconds * fps))

    frames: list[SceneFrames] = []
    prev_end = 0
    for idx, end in enumerate(end_frames):
        frames.append(SceneFrames(idx=idx, start_frame=prev_end, duration_frames=end - prev_end))
        prev_end = end
    return frames
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_timing.py -v
```

Expected: 8 PASS.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/timing.py tests/test_editor/test_timing.py
git commit -m "feat(stage6): timing 모듈 — audio 실측 × ratio 비율 분배"
```

---

## Task 6: srt.py — SRT 파싱 → segment list

**Files:**
- Create: `src/yt_editor/srt.py`
- Create: `tests/test_editor/test_srt.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_srt.py`**

```python
"""yt_editor.srt 단위 테스트."""

import pytest

from yt_editor.srt import SubtitleSegment, parse_srt


SAMPLE = """1
00:00:00,000 --> 00:00:02,500
첫 번째 자막입니다.

2
00:00:02,500 --> 00:00:05,000
두 번째는 조금 더 길게,
두 줄로 표시.

3
00:00:05,000 --> 00:00:07,500
세 번째 자막.

4
00:00:07,500 --> 00:00:10,000
마지막 자막입니다.
"""


def test_parse_srt_returns_segments():
    segs = parse_srt(SAMPLE, fps=30)
    assert len(segs) == 4
    assert isinstance(segs[0], SubtitleSegment)


def test_parse_srt_first_segment_text_and_timing():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[0].text == "첫 번째 자막입니다."
    assert segs[0].from_frame == 0
    assert segs[0].duration_frames == round(2.5 * 30)  # 75


def test_parse_srt_multiline_segment_joined_with_newline():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[1].text == "두 번째는 조금 더 길게,\n두 줄로 표시."


def test_parse_srt_third_segment_timing():
    segs = parse_srt(SAMPLE, fps=30)
    assert segs[2].from_frame == round(5.0 * 30)
    assert segs[2].duration_frames == round(2.5 * 30)


def test_parse_srt_empty_string_returns_empty_list():
    assert parse_srt("", fps=30) == []
    assert parse_srt("   \n\n  ", fps=30) == []


def test_parse_srt_handles_crlf_line_endings():
    crlf = SAMPLE.replace("\n", "\r\n")
    segs = parse_srt(crlf, fps=30)
    assert len(segs) == 4
    assert segs[0].text == "첫 번째 자막입니다."


def test_parse_srt_invalid_timecode_raises():
    bad = "1\nbroken --> bad\nhello\n"
    with pytest.raises(ValueError, match="timecode"):
        parse_srt(bad, fps=30)


def test_parse_srt_segment_has_positive_duration():
    segs = parse_srt(SAMPLE, fps=30)
    for seg in segs:
        assert seg.duration_frames > 0
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_srt.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/srt.py`**

```python
"""SRT 파싱 → SubtitleSegment 리스트 (frame 단위 timing)."""

from __future__ import annotations

import re
from dataclasses import dataclass


_TIMECODE_RE = re.compile(
    r"^(?P<h>\d{1,2}):(?P<m>\d{2}):(?P<s>\d{2})[,.](?P<ms>\d{3})\s*-->\s*"
    r"(?P<h2>\d{1,2}):(?P<m2>\d{2}):(?P<s2>\d{2})[,.](?P<ms2>\d{3})$"
)


@dataclass(frozen=True)
class SubtitleSegment:
    from_frame: int
    duration_frames: int
    text: str


def _timecode_to_seconds(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def parse_srt(srt_text: str, fps: int) -> list[SubtitleSegment]:
    """SRT 텍스트 → SubtitleSegment 리스트.

    빈 입력은 빈 리스트. 타임코드 형식 오류는 ValueError.
    """
    if not srt_text.strip():
        return []

    # CRLF / CR 정규화
    text = srt_text.replace("\r\n", "\n").replace("\r", "\n")

    # 빈 줄(연속 \n\n) 기준으로 블록 분리
    blocks = re.split(r"\n\s*\n", text.strip())

    segments: list[SubtitleSegment] = []
    for block in blocks:
        lines = [ln for ln in block.split("\n") if ln.strip() != ""]
        if not lines:
            continue
        # 첫 줄이 sequence number 면 스킵
        if lines[0].strip().isdigit():
            lines = lines[1:]
        if not lines:
            continue
        m = _TIMECODE_RE.match(lines[0].strip())
        if not m:
            raise ValueError(f"잘못된 timecode 라인: {lines[0]!r}")
        start_s = _timecode_to_seconds(m["h"], m["m"], m["s"], m["ms"])
        end_s = _timecode_to_seconds(m["h2"], m["m2"], m["s2"], m["ms2"])
        text_body = "\n".join(lines[1:]).strip()
        segments.append(
            SubtitleSegment(
                from_frame=round(start_s * fps),
                duration_frames=max(1, round((end_s - start_s) * fps)),
                text=text_body,
            )
        )
    return segments
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_srt.py -v
```

Expected: 8 PASS.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/srt.py tests/test_editor/test_srt.py
git commit -m "feat(stage6): srt 모듈 — SRT 파싱 → frame 단위 segment"
```

---

## Task 7: props.py — Remotion props dict 빌더

**Files:**
- Create: `src/yt_editor/props.py`
- Create: `tests/test_editor/test_props.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_props.py`**

```python
"""yt_editor.props 단위 테스트."""

from pathlib import Path

import pytest

from yt_editor.inputs import Stage3Inputs, Stage5Inputs
from yt_editor.props import build_props
from yt_editor.srt import SubtitleSegment
from yt_editor.timing import SceneFrames


def _stage5(tmp_path) -> Stage5Inputs:
    paths = []
    for i in (1, 2, 3):
        p = tmp_path / f"scene_{i:02d}.png"
        p.write_bytes(b"\x89PNG\r\n\x1a\n")  # 더미
        paths.append(p)
    return Stage5Inputs(
        manifest={"brief_id": "x", "scene_count": 3, "scenes": []},
        brief_id="x",
        scene_count=3,
        scene_image_paths=paths,
    )


def _stage3(tmp_path) -> Stage3Inputs:
    return Stage3Inputs(
        meta={},
        brief_id="x",
        scene_count=3,
        scene_durations=[3, 4, 3],
        audio_path=tmp_path / "audio.mp3",
        srt_path=tmp_path / "subtitles.srt",
        srt_text="",
    )


def test_build_props_returns_top_level_keys(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [
        SceneFrames(idx=0, start_frame=0, duration_frames=90),
        SceneFrames(idx=1, start_frame=90, duration_frames=120),
        SceneFrames(idx=2, start_frame=210, duration_frames=90),
    ]
    subs = [SubtitleSegment(from_frame=0, duration_frames=75, text="hi")]
    props = build_props(
        stage5=s5,
        stage3=s3,
        scene_frames=frames,
        subtitles=subs,
        aspect="9:16",
        fps=30,
    )
    assert set(props.keys()) >= {
        "scenes", "subtitles", "audioPath", "aspect", "fps",
        "totalDurationFrames", "width", "height",
    }


def test_build_props_scenes_have_motion_phases(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(idx=i, start_frame=i * 90, duration_frames=90) for i in range(3)]
    props = build_props(
        stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30,
    )
    assert len(props["scenes"]) == 3
    for scene in props["scenes"]:
        assert "imagePath" in scene
        assert "startFrame" in scene
        assert "durationFrames" in scene
        assert "motionPhases" in scene
        assert isinstance(scene["motionPhases"], list)
        assert len(scene["motionPhases"]) >= 1
        ph = scene["motionPhases"][0]
        for k in ("startFrame", "durationFrames", "fromScale", "toScale", "fromX", "toX", "fromY", "toY"):
            assert k in ph


def test_build_props_aspect_resolves_resolution(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(0, 0, 90)]
    p_v = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    p_h = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="16:9", fps=30)
    assert (p_v["width"], p_v["height"]) == (1080, 1920)
    assert (p_h["width"], p_h["height"]) == (1920, 1080)


def test_build_props_total_duration_matches_last_scene_end(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [
        SceneFrames(idx=0, start_frame=0, duration_frames=90),
        SceneFrames(idx=1, start_frame=90, duration_frames=120),
        SceneFrames(idx=2, start_frame=210, duration_frames=90),
    ]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    assert props["totalDurationFrames"] == 300


def test_build_props_subtitles_serialized(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(0, 0, 90)]
    subs = [
        SubtitleSegment(from_frame=0, duration_frames=75, text="가"),
        SubtitleSegment(from_frame=75, duration_frames=75, text="나"),
    ]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=subs, aspect="9:16", fps=30)
    assert props["subtitles"] == [
        {"fromFrame": 0, "durationFrames": 75, "text": "가"},
        {"fromFrame": 75, "durationFrames": 75, "text": "나"},
    ]


def test_build_props_image_paths_are_absolute_strings(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(idx=i, start_frame=i * 90, duration_frames=90) for i in range(3)]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    for scene in props["scenes"]:
        p = Path(scene["imagePath"])
        assert p.is_absolute()
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_props.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/props.py`**

```python
"""inputs + timing + srt → Remotion props dict 빌더."""

from __future__ import annotations

from yt_editor.config import RESOLUTIONS_FINAL
from yt_editor.inputs import Stage3Inputs, Stage5Inputs
from yt_editor.srt import SubtitleSegment
from yt_editor.timing import SceneFrames


def _default_motion_phases(duration_frames: int) -> list[dict]:
    """씬 1개에 대한 기본 다중 phase Ken Burns.

    MVP: 한 씬을 두 phase 로 분할 — 전체샷 zoom-in 후 우상단 pan.
    후속 사이클에 LLM 또는 휴리스틱으로 phase 다양화 가능.
    """
    half = max(1, duration_frames // 2)
    rest = duration_frames - half
    return [
        {
            "startFrame": 0,
            "durationFrames": half,
            "fromScale": 1.00, "toScale": 1.06,
            "fromX": 0.0, "toX": 0.0,
            "fromY": 0.0, "toY": 0.0,
        },
        {
            "startFrame": half,
            "durationFrames": rest,
            "fromScale": 1.06, "toScale": 1.12,
            "fromX": 0.0, "toX": -40.0,    # 좌측으로 살짝
            "fromY": 0.0, "toY": -30.0,    # 위쪽으로 살짝
        },
    ]


def build_props(
    *,
    stage5: Stage5Inputs,
    stage3: Stage3Inputs,
    scene_frames: list[SceneFrames],
    subtitles: list[SubtitleSegment],
    aspect: str,
    fps: int,
) -> dict:
    """Stage6 입력 + 계산 결과 → Remotion 에 그대로 넘길 props dict."""
    if aspect not in RESOLUTIONS_FINAL:
        raise ValueError(f"unsupported aspect: {aspect!r}")
    width, height = RESOLUTIONS_FINAL[aspect]

    if len(scene_frames) != stage5.scene_count:
        raise ValueError(
            f"scene_frames 개수({len(scene_frames)}) ≠ scene_count({stage5.scene_count})"
        )

    scenes = []
    for sf, img_path in zip(scene_frames, stage5.scene_image_paths):
        scenes.append({
            "imagePath": str(img_path.resolve()),
            "startFrame": sf.start_frame,
            "durationFrames": sf.duration_frames,
            "motionPhases": _default_motion_phases(sf.duration_frames),
        })

    last = scene_frames[-1]
    total_frames = last.start_frame + last.duration_frames

    return {
        "scenes": scenes,
        "subtitles": [
            {"fromFrame": s.from_frame, "durationFrames": s.duration_frames, "text": s.text}
            for s in subtitles
        ],
        "audioPath": str(stage3.audio_path.resolve()),
        "aspect": aspect,
        "fps": fps,
        "totalDurationFrames": total_frames,
        "width": width,
        "height": height,
    }
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_props.py -v
```

Expected: 6 PASS.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/props.py tests/test_editor/test_props.py
git commit -m "feat(stage6): props 빌더 — Remotion props dict 생성 (다중 phase Ken Burns 기본값)"
```

---

## Task 8: render.py — `npx remotion render` subprocess wrapper

**Files:**
- Create: `src/yt_editor/render.py`
- Create: `tests/test_editor/test_render.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_render.py`**

```python
"""yt_editor.render 단위 테스트 (subprocess mock)."""

import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_editor.render import (
    RemotionEnvironmentError,
    RemotionRenderError,
    check_environment,
    run_remotion_render,
)


def test_check_environment_pass(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda b: f"/usr/bin/{b}")
    check_environment()  # 예외 없음


def test_check_environment_missing_binary_raises(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda b: None if b == "node" else f"/usr/bin/{b}")
    with pytest.raises(RemotionEnvironmentError, match="node"):
        check_environment()


def test_run_remotion_render_invokes_npx(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    (remotion_dir / "node_modules").mkdir()  # install 스킵 트리거
    props_path = tmp_path / "props.json"
    props_path.write_text(json.dumps({"width": 1080, "height": 1920, "fps": 30, "totalDurationFrames": 300}))
    out_path = tmp_path / "out.mp4"

    calls: list[list[str]] = []

    def fake_run(cmd, **kwargs):
        calls.append(cmd)
        out_path.write_bytes(b"\x00" * 16)  # 가짜 mp4
        return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")

    monkeypatch.setattr("subprocess.run", fake_run)

    run_remotion_render(
        remotion_dir=remotion_dir,
        props_path=props_path,
        output_path=out_path,
        composition_id="MainVideo",
        crf=18,
    )
    assert any("npx" in c[0] for c in calls)
    assert any("render" in " ".join(c) for c in calls)


def test_run_remotion_render_runs_npm_install_if_no_node_modules(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    # node_modules 없음
    props_path = tmp_path / "props.json"
    props_path.write_text("{}")
    out_path = tmp_path / "out.mp4"

    calls: list[list[str]] = []

    def fake_run(cmd, **kwargs):
        calls.append(cmd)
        if "render" in " ".join(cmd):
            out_path.write_bytes(b"\x00" * 16)
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr("subprocess.run", fake_run)

    run_remotion_render(
        remotion_dir=remotion_dir,
        props_path=props_path,
        output_path=out_path,
        composition_id="MainVideo",
        crf=18,
    )
    assert any("install" in " ".join(c) for c in calls)


def test_run_remotion_render_nonzero_raises(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    (remotion_dir / "node_modules").mkdir()
    props_path = tmp_path / "props.json"
    props_path.write_text("{}")

    def fake_run(cmd, **kwargs):
        return subprocess.CompletedProcess(cmd, 1, stdout="x", stderr="boom")

    monkeypatch.setattr("subprocess.run", fake_run)

    with pytest.raises(RemotionRenderError, match="boom"):
        run_remotion_render(
            remotion_dir=remotion_dir,
            props_path=props_path,
            output_path=tmp_path / "out.mp4",
            composition_id="MainVideo",
            crf=18,
        )
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_render.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/render.py`**

```python
"""npx remotion render subprocess wrapper + 환경 검사."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from yt_editor.config import REQUIRED_BINARIES


class RemotionEnvironmentError(RuntimeError):
    """node/npx/ffprobe 등 외부 바이너리 누락."""


class RemotionRenderError(RuntimeError):
    """`npx remotion render` 가 비제로 종료."""


def check_environment() -> None:
    missing = [b for b in REQUIRED_BINARIES if shutil.which(b) is None]
    if missing:
        raise RemotionEnvironmentError(
            f"필수 바이너리가 PATH 에 없습니다: {missing}. "
            "Node 20+ + npm + ffmpeg 를 설치하세요."
        )


def _ensure_node_modules(remotion_dir: Path) -> None:
    if (remotion_dir / "node_modules").is_dir():
        return
    print(f"[render] {remotion_dir}/node_modules 없음 — npm install 실행 (5-10분 소요 가능)")
    res = subprocess.run(
        ["npm", "install"], cwd=str(remotion_dir), capture_output=True, text=True
    )
    if res.returncode != 0:
        raise RemotionRenderError(
            f"npm install 실패 (exit {res.returncode}):\n{res.stderr[-2000:]}"
        )


def run_remotion_render(
    *,
    remotion_dir: Path,
    props_path: Path,
    output_path: Path,
    composition_id: str,
    crf: int,
) -> None:
    """`npx remotion render` 호출 → output_path 에 mp4 생성.

    실패(비제로 종료)는 RemotionRenderError. 환경 누락은 RemotionEnvironmentError.
    """
    _ensure_node_modules(remotion_dir)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "npx", "remotion", "render",
        "src/index.ts",
        composition_id,
        str(output_path.resolve()),
        f"--props={props_path.resolve()}",
        f"--crf={crf}",
        "--codec=h264",
    ]
    print(f"[render] CWD={remotion_dir} CMD={' '.join(cmd)}")
    res = subprocess.run(cmd, cwd=str(remotion_dir), capture_output=True, text=True)
    if res.returncode != 0:
        raise RemotionRenderError(
            f"remotion render 실패 (exit {res.returncode}):\n"
            f"--- stdout (last 50 lines) ---\n{_tail(res.stdout, 50)}\n"
            f"--- stderr (last 50 lines) ---\n{_tail(res.stderr, 50)}"
        )


def _tail(s: str, n: int) -> str:
    return "\n".join(s.splitlines()[-n:])
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_render.py -v
```

Expected: 5 PASS.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/render.py tests/test_editor/test_render.py
git commit -m "feat(stage6): render 모듈 — npx remotion render subprocess wrapper"
```

---

## Task 9: output.py — final.mp4 + SRT 복사 + meta.json + snapshots

**Files:**
- Create: `src/yt_editor/output.py`
- Create: `tests/test_editor/test_output.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_output.py`**

```python
"""yt_editor.output 단위 테스트."""

import json
from pathlib import Path

from yt_editor.output import safe_brief_id, save_outputs


def test_safe_brief_id_replaces_unsafe_chars():
    assert safe_brief_id("hello world!") == "hello_world_"
    assert safe_brief_id("brief/slash:colon") == "brief_slash_colon"
    assert safe_brief_id("ok-id_v1.0") == "ok-id_v1.0"


def test_safe_brief_id_empty_fallback():
    assert safe_brief_id("") == "unknown"
    assert safe_brief_id("@@@") != ""


def test_save_outputs_creates_directory_structure(tmp_path):
    rendered_mp4 = tmp_path / "rendered.mp4"
    rendered_mp4.write_bytes(b"\x00" * 32)
    src_srt = tmp_path / "src.srt"
    src_srt.write_text("1\n00:00:00,000 --> 00:00:01,000\nhi\n", encoding="utf-8")

    out_dir = save_outputs(
        output_root=tmp_path / "stage6",
        brief_id="test brief",
        rendered_mp4=rendered_mp4,
        srt_source=src_srt,
        manifest_snapshot={"brief_id": "x"},
        stage3_meta_snapshot={"brief_id": "x"},
        props_snapshot={"width": 1080},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 10.0, "render_elapsed_s": 12.3},
    )
    assert out_dir == tmp_path / "stage6" / "test_brief"
    assert (out_dir / "final.mp4").exists()
    assert (out_dir / "subtitles.srt").read_text(encoding="utf-8").startswith("1\n")
    assert (out_dir / "meta.json").exists()
    assert (out_dir / "inputs" / "manifest_snapshot.json").exists()
    assert (out_dir / "inputs" / "stage3_meta_snapshot.json").exists()
    assert (out_dir / "inputs" / "props_snapshot.json").exists()


def test_save_outputs_meta_contains_required_fields(tmp_path):
    rendered = tmp_path / "r.mp4"
    rendered.write_bytes(b"\x00")
    srt = tmp_path / "s.srt"
    srt.write_text("", encoding="utf-8")

    out_dir = save_outputs(
        output_root=tmp_path / "stage6",
        brief_id="b",
        rendered_mp4=rendered,
        srt_source=srt,
        manifest_snapshot={},
        stage3_meta_snapshot={},
        props_snapshot={},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 5.0, "render_elapsed_s": 1.2},
    )
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    for k in ("schema_version", "brief_id", "yt_editor_version", "generated_at",
              "fps", "aspect", "duration_s", "render_elapsed_s"):
        assert k in meta


def test_save_outputs_idempotent_overwrite(tmp_path):
    rendered = tmp_path / "r.mp4"
    rendered.write_bytes(b"AAA")
    srt = tmp_path / "s.srt"
    srt.write_text("", encoding="utf-8")
    common = dict(
        output_root=tmp_path / "stage6",
        brief_id="b",
        srt_source=srt,
        manifest_snapshot={},
        stage3_meta_snapshot={},
        props_snapshot={},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 1.0, "render_elapsed_s": 0.1},
    )
    save_outputs(rendered_mp4=rendered, **common)
    rendered.write_bytes(b"BBB")
    out_dir = save_outputs(rendered_mp4=rendered, **common)
    assert (out_dir / "final.mp4").read_bytes() == b"BBB"
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_output.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/output.py`**

```python
"""final.mp4 + subtitles.srt 복사 + meta.json + snapshots 저장."""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

from yt_editor.config import BRIEF_ID_SAFE_REPLACE, META_SCHEMA_VERSION, VERSION


_SAFE_RE = re.compile(BRIEF_ID_SAFE_REPLACE)


def safe_brief_id(brief_id: str) -> str:
    cleaned = _SAFE_RE.sub("_", brief_id) if brief_id else ""
    return cleaned or "unknown"


def save_outputs(
    *,
    output_root: Path,
    brief_id: str,
    rendered_mp4: Path,
    srt_source: Path,
    manifest_snapshot: dict,
    stage3_meta_snapshot: dict,
    props_snapshot: dict,
    meta: dict,
) -> Path:
    """rendered mp4 + SRT 복사 + meta.json + snapshots 저장.

    같은 brief_id 가 이미 있으면 덮어쓴다 (idempotent).
    Returns: 출력 디렉토리 Path.
    """
    out_dir = output_root / safe_brief_id(brief_id)
    inputs_dir = out_dir / "inputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    inputs_dir.mkdir(exist_ok=True)

    shutil.copyfile(rendered_mp4, out_dir / "final.mp4")
    shutil.copyfile(srt_source, out_dir / "subtitles.srt")

    full_meta = {
        "schema_version": META_SCHEMA_VERSION,
        "brief_id": brief_id,
        "yt_editor_version": VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        **meta,
    }
    (out_dir / "meta.json").write_text(
        json.dumps(full_meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "manifest_snapshot.json").write_text(
        json.dumps(manifest_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "stage3_meta_snapshot.json").write_text(
        json.dumps(stage3_meta_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "props_snapshot.json").write_text(
        json.dumps(props_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return out_dir
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_output.py -v
```

Expected: 4 PASS (5번째는 별도). 위 테스트 4개가 모두 통과하면 OK — `test_safe_brief_id_*` 2개 + `test_save_outputs_*` 3개 = 5개. 모두 PASS 확인.

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/output.py tests/test_editor/test_output.py
git commit -m "feat(stage6): output 모듈 — final.mp4/SRT 복사 + meta + snapshots"
```

---

## Task 10: cli.py — argparse + 오케스트레이션

**Files:**
- Create: `src/yt_editor/cli.py`
- Create: `tests/test_editor/test_cli.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_cli.py`**

```python
"""yt_editor.cli 단위 테스트 — 모든 외부 호출 mock."""

import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_editor.cli import build_parser, main


FIX = Path(__file__).parent / "fixtures"


def _setup_dirs(tmp_path: Path) -> tuple[Path, Path]:
    s5 = tmp_path / "stage5"
    s5.mkdir()
    (s5 / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (s5 / "scenes").mkdir()
    for i in (1, 2, 3):
        (s5 / "scenes" / f"scene_{i:02d}.png").write_bytes((FIX / f"scene_{i:02d}.png").read_bytes())

    s3 = tmp_path / "stage3"
    s3.mkdir()
    (s3 / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (s3 / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (s3 / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return s5, s3


def test_build_parser_minimum_args():
    p = build_parser()
    ns = p.parse_args(["output/stage5/x"])
    assert ns.stage5_dir == "output/stage5/x"
    assert ns.aspect == "9:16"
    assert ns.fps == 30
    assert ns.quality == "final"
    assert ns.no_burn_in is False


def test_build_parser_all_overrides():
    p = build_parser()
    ns = p.parse_args([
        "s5", "--stage3-dir", "s3", "--output-dir", "out",
        "--aspect", "16:9", "--fps", "24", "--quality", "draft",
        "--no-burn-in", "--remotion-dir", "rdir",
    ])
    assert ns.aspect == "16:9"
    assert ns.fps == 24
    assert ns.quality == "draft"
    assert ns.no_burn_in is True
    assert ns.remotion_dir == "rdir"


def test_main_success_path(tmp_path, monkeypatch, capsys):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()

    # render 를 mock — 실제 호출 안 함, mp4 만 만들어두기
    def fake_render(**kwargs):
        kwargs["output_path"].parent.mkdir(parents=True, exist_ok=True)
        kwargs["output_path"].write_bytes(b"\x00" * 256)

    monkeypatch.setattr("yt_editor.cli.run_remotion_render", fake_render)
    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    # ffprobe 모킹 — 10s
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)

    rc = main([str(s5), "--stage3-dir", str(s3), "--output-dir", str(out),
               "--remotion-dir", str(rdir)])
    assert rc == 0
    final = out / "test-brief-2026-05-09".replace("-", "-").replace(":", "_") / "final.mp4"
    # safe_brief_id 가 . , - , _ 만 그대로 두므로 변환 후
    from yt_editor.output import safe_brief_id
    final = out / safe_brief_id("test-brief-2026-05-09") / "final.mp4"
    assert final.exists()


def test_main_input_error_exits_2(tmp_path, monkeypatch):
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()
    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    rc = main([str(tmp_path / "missing"), "--remotion-dir", str(rdir)])
    assert rc == 2


def test_main_environment_error_exits_2(tmp_path, monkeypatch):
    s5, _ = _setup_dirs(tmp_path)

    def boom():
        from yt_editor.render import RemotionEnvironmentError
        raise RemotionEnvironmentError("node missing")

    monkeypatch.setattr("yt_editor.cli.check_environment", boom)
    rc = main([str(s5)])
    assert rc == 2


def test_main_render_error_exits_2(tmp_path, monkeypatch):
    s5, s3 = _setup_dirs(tmp_path)
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()

    def boom(**kwargs):
        from yt_editor.render import RemotionRenderError
        raise RemotionRenderError("render boom")

    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)
    monkeypatch.setattr("yt_editor.cli.run_remotion_render", boom)

    rc = main([str(s5), "--stage3-dir", str(s3),
               "--remotion-dir", str(rdir),
               "--output-dir", str(tmp_path / "out")])
    assert rc == 2


def test_main_no_burn_in_sets_props_flag(tmp_path, monkeypatch):
    s5, s3 = _setup_dirs(tmp_path)
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()
    captured: dict = {}

    def fake_render(**kwargs):
        captured["props_path"] = kwargs["props_path"]
        kwargs["output_path"].parent.mkdir(parents=True, exist_ok=True)
        kwargs["output_path"].write_bytes(b"\x00")

    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)
    monkeypatch.setattr("yt_editor.cli.run_remotion_render", fake_render)

    rc = main([str(s5), "--stage3-dir", str(s3),
               "--output-dir", str(tmp_path / "out"),
               "--remotion-dir", str(rdir),
               "--no-burn-in"])
    assert rc == 0
    props = json.loads(captured["props_path"].read_text())
    assert props.get("burnInSubtitles") is False
```

- [ ] **Step 2: 테스트 실행 → fail 확인**

```bash
pytest tests/test_editor/test_cli.py -v
```

Expected: ImportError.

- [ ] **Step 3: 구현 — `src/yt_editor/cli.py`**

```python
"""yt-editor CLI: argparse + 오케스트레이션."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

from yt_editor.config import (
    DEFAULT_ASPECT,
    DEFAULT_FPS,
    DEFAULT_OUTPUT_DIR,
    DEFAULT_QUALITY,
    DEFAULT_REMOTION_DIR,
    DEFAULT_STAGE3_OUTPUT_ROOT,
    REMOTION_COMPOSITION_ID,
    SUPPORTED_ASPECTS,
    SUPPORTED_QUALITIES,
    CRF_DRAFT,
    CRF_FINAL,
)
from yt_editor.inputs import (
    Stage6InputError,
    load_stage3,
    load_stage5,
    validate_consistency,
)
from yt_editor.output import safe_brief_id, save_outputs
from yt_editor.props import build_props
from yt_editor.render import (
    RemotionEnvironmentError,
    RemotionRenderError,
    check_environment,
    run_remotion_render,
)
from yt_editor.srt import parse_srt
from yt_editor.timing import compute_scene_frames, probe_audio_duration_s


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-editor",
        description="Stage 6: Stage 3 audio/SRT + Stage 5 PNG manifest → Remotion → final.mp4",
    )
    p.add_argument("stage5_dir", help="Stage 5 출력 디렉토리 (manifest.json + scenes/*.png)")
    p.add_argument("--stage3-dir", default=None,
                   help=f"Stage 3 출력 디렉토리. 기본은 {DEFAULT_STAGE3_OUTPUT_ROOT}/<safe_brief_id>")
    p.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR), help="결과 저장 위치")
    p.add_argument("--aspect", choices=SUPPORTED_ASPECTS, default=DEFAULT_ASPECT)
    p.add_argument("--fps", type=int, default=DEFAULT_FPS)
    p.add_argument("--quality", choices=SUPPORTED_QUALITIES, default=DEFAULT_QUALITY)
    p.add_argument("--no-burn-in", action="store_true", help="자막 burn-in 끔. SRT 동봉만.")
    p.add_argument("--remotion-dir", default=str(DEFAULT_REMOTION_DIR),
                   help="Remotion 프로젝트 루트")
    return p


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    ns = build_parser().parse_args(argv)

    try:
        check_environment()
    except RemotionEnvironmentError as e:
        print(f"[error] {e}", file=sys.stderr)
        return 2

    stage5_dir = Path(ns.stage5_dir)
    try:
        stage5 = load_stage5(stage5_dir)
    except Stage6InputError as e:
        print(f"[error] Stage 5 입력: {e}", file=sys.stderr)
        return 2

    stage3_dir = Path(ns.stage3_dir) if ns.stage3_dir else (
        DEFAULT_STAGE3_OUTPUT_ROOT / safe_brief_id(stage5.brief_id)
    )
    try:
        stage3 = load_stage3(stage3_dir)
        validate_consistency(stage5, stage3)
    except Stage6InputError as e:
        print(f"[error] Stage 3 입력 / 일관성: {e}", file=sys.stderr)
        return 2

    audio_duration = probe_audio_duration_s(stage3.audio_path)
    print(f"[input] audio_duration={audio_duration:.2f}s scene_count={stage5.scene_count}")

    scene_frames = compute_scene_frames(audio_duration, stage3.scene_durations, ns.fps)
    subtitles = parse_srt(stage3.srt_text, ns.fps)
    print(f"[timing] scenes={len(scene_frames)} subtitles={len(subtitles)}")

    props = build_props(
        stage5=stage5,
        stage3=stage3,
        scene_frames=scene_frames,
        subtitles=subtitles,
        aspect=ns.aspect,
        fps=ns.fps,
    )
    props["burnInSubtitles"] = not ns.no_burn_in

    # tmp props 파일 + 렌더 산출물
    out_root = Path(ns.output_dir)
    work_dir = out_root / ".work" / safe_brief_id(stage5.brief_id)
    work_dir.mkdir(parents=True, exist_ok=True)
    props_path = work_dir / "props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding="utf-8")
    rendered_path = work_dir / "rendered.mp4"

    crf = CRF_FINAL if ns.quality == "final" else CRF_DRAFT
    t0 = time.time()
    try:
        run_remotion_render(
            remotion_dir=Path(ns.remotion_dir),
            props_path=props_path,
            output_path=rendered_path,
            composition_id=REMOTION_COMPOSITION_ID,
            crf=crf,
        )
    except RemotionRenderError as e:
        print(f"[error] {e}", file=sys.stderr)
        return 2
    render_elapsed = time.time() - t0

    out_dir = save_outputs(
        output_root=out_root,
        brief_id=stage5.brief_id,
        rendered_mp4=rendered_path,
        srt_source=stage3.srt_path,
        manifest_snapshot=stage5.manifest,
        stage3_meta_snapshot=stage3.meta,
        props_snapshot=props,
        meta={
            "fps": ns.fps,
            "aspect": ns.aspect,
            "quality": ns.quality,
            "duration_s": audio_duration,
            "render_elapsed_s": round(render_elapsed, 2),
            "burn_in": not ns.no_burn_in,
        },
    )
    print(f"[done] {out_dir}/final.mp4 ({render_elapsed:.1f}s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 재실행**

```bash
pytest tests/test_editor/test_cli.py -v
```

Expected: 7 PASS. (`test_main_success_path` 의 `final` 변수 중복 할당은 두 번째가 유효 — 둘 다 같은 결과라 OK.)

- [ ] **Step 5: commit**

```bash
git add src/yt_editor/cli.py tests/test_editor/test_cli.py
git commit -m "feat(stage6): cli — argparse + 오케스트레이션 (input → timing → props → render → save)"
```

---

## Task 11: Remotion Node 프로젝트 setup (package.json + tsconfig + remotion.config + index.ts)

**Files:**
- Create: `remotion/package.json`
- Create: `remotion/tsconfig.json`
- Create: `remotion/remotion.config.ts`
- Create: `remotion/src/index.ts`

(이 task 부터는 Node 트랙. TDD 가 아닌 *설치 후 sanity check* 방식 — 컴포넌트 시각 정합성은 마지막 e2e 가 검증.)

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p remotion/src/components
```

- [ ] **Step 2: `remotion/package.json` 작성**

```json
{
  "name": "youtube-automation-remotion",
  "version": "0.1.0",
  "private": true,
  "description": "Stage 6 — Remotion compositions for yt-editor",
  "scripts": {
    "build": "remotion bundle src/index.ts",
    "preview": "remotion studio src/index.ts"
  },
  "dependencies": {
    "@remotion/cli": "^4.0.0",
    "remotion": "^4.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "typescript": "^5.4.0"
  }
}
```

- [ ] **Step 3: `remotion/tsconfig.json` 작성**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "allowSyntheticDefaultImports": true,
    "isolatedModules": true,
    "noEmit": true
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 4: `remotion/remotion.config.ts` 작성**

```ts
import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setConcurrency(1);
Config.setOverwriteOutput(true);
```

- [ ] **Step 5: `remotion/src/index.ts` 작성**

```ts
import { registerRoot } from "remotion";
import { Root } from "./Root";

registerRoot(Root);
```

- [ ] **Step 6: npm install (시간 소요)**

```bash
cd remotion && npm install && cd ..
```

`node_modules/` 와 `package-lock.json` 생성 확인.

- [ ] **Step 7: commit (package-lock.json 포함, node_modules 는 .gitignore)**

```bash
git add remotion/package.json remotion/package-lock.json \
        remotion/tsconfig.json remotion/remotion.config.ts \
        remotion/src/index.ts
git commit -m "feat(stage6): Remotion 프로젝트 스캐폴드 (package.json + tsconfig + index)"
```

---

## Task 12: Remotion types + Root composition

**Files:**
- Create: `remotion/src/types.ts`
- Create: `remotion/src/Root.tsx`
- Create: `remotion/src/MainVideo.tsx` (placeholder — Task 16 에서 본격 구현)

- [ ] **Step 1: `remotion/src/types.ts` 작성**

```ts
export type MotionPhase = {
  startFrame: number;
  durationFrames: number;
  fromScale: number;
  toScale: number;
  fromX: number;
  toX: number;
  fromY: number;
  toY: number;
};

export type SceneProps = {
  imagePath: string;
  startFrame: number;
  durationFrames: number;
  motionPhases: MotionPhase[];
};

export type SubtitleSegment = {
  fromFrame: number;
  durationFrames: number;
  text: string;
};

export type Aspect = "9:16" | "16:9";

export type MainVideoProps = {
  scenes: SceneProps[];
  subtitles: SubtitleSegment[];
  audioPath: string;
  aspect: Aspect;
  fps: number;
  totalDurationFrames: number;
  width: number;
  height: number;
  burnInSubtitles?: boolean;
};
```

- [ ] **Step 2: `remotion/src/MainVideo.tsx` placeholder 작성**

```tsx
import { AbsoluteFill } from "remotion";
import type { MainVideoProps } from "./types";

export const MainVideo: React.FC<MainVideoProps> = (props) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {/* Task 16 에서 본격 구현 */}
    </AbsoluteFill>
  );
};
```

- [ ] **Step 3: `remotion/src/Root.tsx` 작성**

```tsx
import { Composition } from "remotion";
import { MainVideo } from "./MainVideo";
import type { MainVideoProps } from "./types";

const DEFAULT_PROPS: MainVideoProps = {
  scenes: [],
  subtitles: [],
  audioPath: "",
  aspect: "9:16",
  fps: 30,
  totalDurationFrames: 30,
  width: 1080,
  height: 1920,
  burnInSubtitles: true,
};

export const Root: React.FC = () => {
  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={async ({ defaultProps, props }) => {
          const merged = { ...defaultProps, ...props };
          return {
            durationInFrames: Math.max(1, merged.totalDurationFrames),
            fps: merged.fps,
            width: merged.width,
            height: merged.height,
          };
        }}
      />
    </>
  );
};
```

- [ ] **Step 4: TypeScript 컴파일 sanity check**

```bash
cd remotion && npx tsc --noEmit && cd ..
```

Expected: 에러 없음.

- [ ] **Step 5: commit**

```bash
git add remotion/src/types.ts remotion/src/Root.tsx remotion/src/MainVideo.tsx
git commit -m "feat(stage6): Remotion types + Root composition (calculateMetadata 로 동적 dimension)"
```

---

## Task 13: KenBurnsImage — 다중 phase Ken Burns

**Files:**
- Create: `remotion/src/components/KenBurnsImage.tsx`

- [ ] **Step 1: `remotion/src/components/KenBurnsImage.tsx` 작성**

```tsx
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import type { MotionPhase } from "../types";

type Props = {
  imagePath: string;
  motionPhases: MotionPhase[];
  fit?: "cover" | "contain";
};

function findActivePhase(frame: number, phases: MotionPhase[]): MotionPhase {
  for (const p of phases) {
    if (frame >= p.startFrame && frame < p.startFrame + p.durationFrames) {
      return p;
    }
  }
  return phases[phases.length - 1] ?? phases[0];
}

export const KenBurnsImage: React.FC<Props> = ({ imagePath, motionPhases, fit = "cover" }) => {
  const frame = useCurrentFrame();
  const phase = findActivePhase(frame, motionPhases);
  const local = frame - phase.startFrame;
  const last = phase.startFrame + phase.durationFrames;

  const scale = interpolate(frame, [phase.startFrame, last], [phase.fromScale, phase.toScale], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const tx = interpolate(frame, [phase.startFrame, last], [phase.fromX, phase.toX], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const ty = interpolate(frame, [phase.startFrame, last], [phase.fromY, phase.toY], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={`file://${imagePath}`}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit,
          transform: `scale(${scale}) translate(${tx}px, ${ty}px)`,
          transformOrigin: "center center",
        }}
      />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2: TypeScript sanity**

```bash
cd remotion && npx tsc --noEmit && cd ..
```

- [ ] **Step 3: commit**

```bash
git add remotion/src/components/KenBurnsImage.tsx
git commit -m "feat(stage6): KenBurnsImage — 다중 phase scale/translate interpolate"
```

---

## Task 14: BlurFillBackground — 16:9 모드 좌우 채움

**Files:**
- Create: `remotion/src/components/BlurFillBackground.tsx`

- [ ] **Step 1: `remotion/src/components/BlurFillBackground.tsx` 작성**

```tsx
import { AbsoluteFill, Img } from "remotion";

type Props = { imagePath: string };

export const BlurFillBackground: React.FC<Props> = ({ imagePath }) => {
  return (
    <AbsoluteFill style={{ overflow: "hidden", filter: "blur(40px) brightness(0.5)" }}>
      <Img
        src={`file://${imagePath}`}
        style={{
          width: "120%",
          height: "120%",
          objectFit: "cover",
          marginLeft: "-10%",
          marginTop: "-10%",
        }}
      />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2: TypeScript sanity**

```bash
cd remotion && npx tsc --noEmit && cd ..
```

- [ ] **Step 3: commit**

```bash
git add remotion/src/components/BlurFillBackground.tsx
git commit -m "feat(stage6): BlurFillBackground — 16:9 좌우 blur 채움"
```

---

## Task 15: AnimatedSubtitle + HighlightOverlay placeholder

**Files:**
- Create: `remotion/src/components/AnimatedSubtitle.tsx`
- Create: `remotion/src/components/HighlightOverlay.tsx`

- [ ] **Step 1: `remotion/src/components/AnimatedSubtitle.tsx` 작성**

```tsx
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

type Props = { text: string; durationFrames: number };

export const AnimatedSubtitle: React.FC<Props> = ({ text, durationFrames }) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(
    frame,
    [Math.max(0, durationFrames - 8), durationFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const slideY = interpolate(frame, [0, 8], [12, 0], { extrapolateRight: "clamp" });
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: "8%",
      }}
    >
      <div
        style={{
          maxWidth: "85%",
          color: "white",
          fontSize: 64,
          fontWeight: 700,
          lineHeight: 1.25,
          textAlign: "center",
          fontFamily: "system-ui, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
          textShadow:
            "0 0 6px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.85), 0 4px 12px rgba(0,0,0,0.75)",
          opacity,
          transform: `translateY(${slideY}px)`,
          whiteSpace: "pre-wrap",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2: `remotion/src/components/HighlightOverlay.tsx` placeholder 작성** (MVP 는 빈 구현)

```tsx
import { AbsoluteFill } from "remotion";

type Props = {
  // 후속 사이클에서 위치/타이밍/스타일 props 추가
};

/**
 * 강조 오버레이 placeholder. MVP 에서는 사용 안 함.
 * 후속 사이클에서 박스/화살표/하이라이트 모션그래픽 추가 예정.
 */
export const HighlightOverlay: React.FC<Props> = () => {
  return <AbsoluteFill />;
};
```

- [ ] **Step 3: TypeScript sanity**

```bash
cd remotion && npx tsc --noEmit && cd ..
```

- [ ] **Step 4: commit**

```bash
git add remotion/src/components/AnimatedSubtitle.tsx \
        remotion/src/components/HighlightOverlay.tsx
git commit -m "feat(stage6): AnimatedSubtitle (fade/slide-in) + HighlightOverlay placeholder"
```

---

## Task 16: SceneSequence + MainVideo 본구현 (crossfade + 자막 합성)

**Files:**
- Modify: `remotion/src/MainVideo.tsx`
- Create: `remotion/src/components/SceneSequence.tsx`

- [ ] **Step 1: `remotion/src/components/SceneSequence.tsx` 작성**

```tsx
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { BlurFillBackground } from "./BlurFillBackground";
import { KenBurnsImage } from "./KenBurnsImage";
import type { Aspect, SceneProps } from "../types";

const CROSSFADE_FRAMES = 12;

type Props = {
  scene: SceneProps;
  aspect: Aspect;
  isFirst: boolean;
  isLast: boolean;
};

export const SceneSequence: React.FC<Props> = ({ scene, aspect, isFirst, isLast }) => {
  const frame = useCurrentFrame();
  const local = frame; // Sequence 내부에서 0 부터 시작
  const fadeIn = isFirst
    ? 1
    : interpolate(local, [0, CROSSFADE_FRAMES], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = isLast
    ? 1
    : interpolate(
        local,
        [scene.durationFrames - CROSSFADE_FRAMES, scene.durationFrames],
        [1, 0],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
      );
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill style={{ opacity }}>
      {aspect === "16:9" && <BlurFillBackground imagePath={scene.imagePath} />}
      <KenBurnsImage
        imagePath={scene.imagePath}
        motionPhases={scene.motionPhases}
        fit={aspect === "9:16" ? "cover" : "contain"}
      />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2: `remotion/src/MainVideo.tsx` 본구현**

```tsx
import { AbsoluteFill, Audio, Sequence } from "remotion";
import { AnimatedSubtitle } from "./components/AnimatedSubtitle";
import { SceneSequence } from "./components/SceneSequence";
import type { MainVideoProps } from "./types";

export const MainVideo: React.FC<MainVideoProps> = ({
  scenes,
  subtitles,
  audioPath,
  aspect,
  burnInSubtitles = true,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {scenes.map((scene, i) => (
        <Sequence
          key={`scene-${i}`}
          from={scene.startFrame}
          durationInFrames={scene.durationFrames}
        >
          <SceneSequence
            scene={scene}
            aspect={aspect}
            isFirst={i === 0}
            isLast={i === scenes.length - 1}
          />
        </Sequence>
      ))}

      {burnInSubtitles &&
        subtitles.map((seg, i) => (
          <Sequence
            key={`sub-${i}`}
            from={seg.fromFrame}
            durationInFrames={seg.durationFrames}
          >
            <AnimatedSubtitle text={seg.text} durationFrames={seg.durationFrames} />
          </Sequence>
        ))}

      {audioPath ? <Audio src={`file://${audioPath}`} /> : null}
    </AbsoluteFill>
  );
};
```

- [ ] **Step 3: TypeScript sanity**

```bash
cd remotion && npx tsc --noEmit && cd ..
```

- [ ] **Step 4: commit**

```bash
git add remotion/src/MainVideo.tsx remotion/src/components/SceneSequence.tsx
git commit -m "feat(stage6): MainVideo + SceneSequence — crossfade + 자막 합성 본구현"
```

---

## Task 17: 통합 테스트 e2e — mini fixture → 실 npx remotion render → ffprobe 검증

**Files:**
- Create: `tests/test_editor/test_e2e.py`

- [ ] **Step 1: 실패 테스트 작성 — `tests/test_editor/test_e2e.py`**

```python
"""yt-editor e2e 통합 — 실 npx remotion render 호출. integration 마커."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from yt_editor.cli import main


FIX = Path(__file__).parent / "fixtures"
REPO_REMOTION = Path(__file__).resolve().parents[2] / "remotion"


def _have(*bins: str) -> bool:
    return all(shutil.which(b) for b in bins)


def _ffprobe_duration(p: Path) -> float:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(p)],
        capture_output=True, text=True, check=True,
    )
    return float(res.stdout.strip())


def _ffprobe_dim(p: Path) -> tuple[int, int]:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(p)],
        capture_output=True, text=True, check=True,
    )
    w, h = res.stdout.strip().split("x")
    return int(w), int(h)


def _setup_dirs(tmp_path: Path) -> tuple[Path, Path]:
    s5 = tmp_path / "stage5"
    s5.mkdir()
    (s5 / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (s5 / "scenes").mkdir()
    for i in (1, 2, 3):
        (s5 / "scenes" / f"scene_{i:02d}.png").write_bytes(
            (FIX / f"scene_{i:02d}.png").read_bytes()
        )

    s3 = tmp_path / "stage3"
    s3.mkdir()
    (s3 / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (s3 / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (s3 / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return s5, s3


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음 — `cd remotion && npm install` 먼저",
)
def test_e2e_renders_vertical_mp4(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rc = main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--aspect", "9:16", "--fps", "30",
        "--quality", "draft",  # 빠른 테스트용
    ])
    assert rc == 0
    final = out / "test-brief-2026-05-09" / "final.mp4"
    assert final.exists()
    assert (out / "test-brief-2026-05-09" / "subtitles.srt").exists()
    assert (out / "test-brief-2026-05-09" / "meta.json").exists()
    assert _ffprobe_dim(final) == (720, 1280)  # draft 9:16
    dur = _ffprobe_duration(final)
    assert 9.5 <= dur <= 10.5


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음",
)
def test_e2e_renders_horizontal_blur_fill(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rc = main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--aspect", "16:9", "--fps", "30",
        "--quality", "draft",
    ])
    assert rc == 0
    final = out / "test-brief-2026-05-09" / "final.mp4"
    assert _ffprobe_dim(final) == (1280, 720)


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음",
)
def test_e2e_meta_records_render_elapsed(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--quality", "draft",
    ])
    meta = json.loads((out / "test-brief-2026-05-09" / "meta.json").read_text(encoding="utf-8"))
    assert meta["fps"] == 30
    assert meta["aspect"] == "9:16"
    assert meta["render_elapsed_s"] > 0
    assert meta["burn_in"] is True
```

- [ ] **Step 2: 실행 (실 렌더 — 5-15분 소요)**

```bash
pytest tests/test_editor/test_e2e.py -v -m integration
```

Expected: 3 PASS. (`node_modules` 가 없으면 모두 SKIP — Task 11 의 `npm install` 이 선행조건.)

- [ ] **Step 3: 시각 검수 — 산출물 mp4 직접 열어보기**

```bash
ls -lh tests/.pytest_cache/  # tmp_path 위치는 환경마다 다름
# 또는 수동으로 한 번 실행해 손쉽게 확인:
yt-editor tests/test_editor/fixtures/.. \
  --stage3-dir <임시 디렉토리에 fixture 복사 후> \
  --output-dir ./tmp/stage6_demo --quality draft
open ./tmp/stage6_demo/test-brief-2026-05-09/final.mp4
```

확인 포인트:
- 자막이 한국어로 또렷하게 burn-in 됨
- 씬 전환에서 crossfade 가 보임
- Ken Burns 가 PNG 위에 적용됨
- audio 가 영상 끝과 맞음 (±0.5s)
- 16:9 모드에서는 좌우에 blur 가 보임

- [ ] **Step 4: commit**

```bash
git add tests/test_editor/test_e2e.py
git commit -m "test(stage6): e2e 통합 — mini fixture → 실 npx remotion render → ffprobe 검증"
```

---

## Task 18: README + ARCHITECTURE 갱신

**Files:**
- Create: `src/yt_editor/README.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/architecture.html`
- Modify: `src/yt_imager/README.md` (Stage 6 입력 호환성 한 줄 보강)

- [ ] **Step 1: `src/yt_editor/README.md` 작성**

````markdown
# yt_editor — Stage 6: 편집/조립

Stage 3 의 `audio.mp3` + `subtitles.srt` 와 Stage 5 의 `manifest.json` + `scenes/*.png` 를 입력으로, **Remotion (React 기반 영상 합성)** 으로 합쳐서 `final.mp4` 1개를 만든다. AI 가 프레임 단위로 영상을 만드는 게 아니라 **이미 만들어진 정지 PNG 에 코드로 움직임을 부여하는** 자동화 채널 표준 패턴.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | Stage 5 디렉토리 (`manifest.json` + `scenes/*.png`), Stage 3 디렉토리 (`audio.mp3` + `subtitles.srt` + `meta.json`) |
| **출력 디렉토리** | `output/stage6/<safe_brief_id>/` |
| **출력 파일** | `final.mp4`, `subtitles.srt` (Stage 3 그대로 복사), `meta.json`, `inputs/{manifest,stage3_meta,props}_snapshot.json` |
| **stdout** | 입력 검증, 씬 timing, render 진행, 저장 경로 |
| **외부 의존** | **Node 20+**, **npm**, **ffmpeg** (PATH). Remotion 은 첫 실행 시 자동 `npm install` (5-10분) + Chrome headless 자동 다운로드 |

## 모듈 구조

**Python (`src/yt_editor/`)**

```
yt_editor/
├── cli.py        # entry point: yt-editor. argparse + 오케스트레이션
├── config.py     # VERSION, fps/quality/aspect 기본값, Remotion 경로
├── inputs.py     # Stage 5/3 로드 + 일관성 검증 (Stage6InputError)
├── timing.py     # ffprobe(audio) × scene_durations → 씬별 frame
├── srt.py        # SRT → SubtitleSegment[] (frame 단위)
├── props.py      # 입력 + timing → Remotion props dict (다중 phase Ken Burns 기본값)
├── render.py     # `npx remotion render` subprocess + 환경 검사
└── output.py     # final.mp4 / SRT 복사 / meta / snapshots
```

**Node (`remotion/`)**

```
remotion/
├── package.json + tsconfig.json + remotion.config.ts
└── src/
    ├── index.ts            # registerRoot
    ├── Root.tsx            # <Composition id="MainVideo"> + calculateMetadata
    ├── MainVideo.tsx       # 씬 시퀀스 + 자막 시퀀스 + audio 트랙
    ├── types.ts
    └── components/
        ├── KenBurnsImage.tsx       # 다중 phase scale/translate
        ├── BlurFillBackground.tsx  # 16:9 좌우 blur 채움
        ├── HighlightOverlay.tsx    # 강조 오버레이 placeholder (후속)
        ├── AnimatedSubtitle.tsx    # fade/slide-in 한국어 자막
        └── SceneSequence.tsx       # 씬 1개 = 배경 + Ken Burns + crossfade
```

## 실행 방법

```bash
# 기본 (9:16, 30fps, final 화질, burn-in)
yt-editor output/stage5/<safe_brief_id>/

# 16:9 가로
yt-editor output/stage5/<safe_brief_id>/ --aspect 16:9

# 빠른 미리보기 (720p, low CRF)
yt-editor output/stage5/<safe_brief_id>/ --quality draft

# 자막 burn-in 끄기 (SRT 동봉만)
yt-editor output/stage5/<safe_brief_id>/ --no-burn-in

# Stage 3 디렉토리 명시
yt-editor output/stage5/<id>/ --stage3-dir output/stage3/<id>/

# 출력 위치 / Remotion 위치 override
yt-editor output/stage5/<id>/ --output-dir ./tmp/v1 --remotion-dir ./remotion
```

CLI 주요 옵션:

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `stage5_dir` | (필수) | Stage 5 출력 디렉토리 |
| `--stage3-dir DIR` | `output/stage3/<safe_brief_id>` | Stage 3 출력 디렉토리 |
| `--output-dir DIR` | `output/stage6` | 결과 저장 위치 |
| `--aspect {9:16,16:9}` | `9:16` | 출력 종횡비 (16:9 자동 blur-fill) |
| `--fps N` | `30` | 프레임레이트 |
| `--quality {draft,final}` | `final` | draft=720p+빠름, final=1080p+권장 |
| `--no-burn-in` | (off) | 자막 burn-in 끔 |
| `--remotion-dir DIR` | `remotion/` | Remotion 프로젝트 루트 |

## 현재 상태 / 제약

- **씬당 PNG 1장 fixed** — 시각 다양성은 차원 1(다중 phase Ken Burns + 강조 오버레이)로 확보. 씬당 PNG N장 입력은 후속 (Stage 4/5 manifest 동시 확장 필요).
- **다중 phase Ken Burns 기본값 1세트** — props builder 가 모든 씬에 동일한 2-phase 모션을 박아넣음. 후속에 LLM/휴리스틱으로 phase 다양화.
- **자막** — burn-in (한국어 폰트, fade/slide-in) + Stage 3 SRT 그대로 동봉.
- **씬 timing** — audio 실측 × `scene_durations` 비율 분배 (Stage 3 의 SRT 자체 timing 은 자막에만 사용).
- **재시도 / 캐시 없음** — 영상 렌더 실패 시 즉시 exit 2. 같은 brief_id 결과는 덮어쓴다.
- **BGM 없음** — voice + 자막만. 후속 사이클에 `--bgm` 옵션.
- **Node 20+ + npm + ffmpeg 필수** — 첫 실행 시 npm install 5-10분.

## 다음 단계와의 관계

- Stage 7 (썸네일) → Stage 8 (업로드) 가 `final.mp4` + `subtitles.srt` + (썸네일 PNG) 를 한 폴더에서 가져갈 수 있게 디렉토리 구조 설계.
- Stage 5b (image-to-video) 가 추가되면 props builder 의 `motionPhases` 대신 `<OffthreadVideo>` mp4 클립을 한 트랙으로 끼워 넣는 식으로 확장 — 본 spec 의 `SceneProps` 타입에 옵셔널 `videoClipPath` 추가만 하면 됨.
````

- [ ] **Step 2: `docs/ARCHITECTURE.md` Stage 6 항목 ✅ 완료로 갱신**

ARCHITECTURE.md 의 mermaid `subgraph EXCL` 안의 Stage 6 항목과 본문 표·`### 상태 범례` 아래 단계별 상세 영역에서 Stage 6 를 "✅ 완료" 로 갱신.

mermaid 변경 요지:
```mermaid
    subgraph DONE["✅ 완료"]
        S0...
        S5
        S6["<b>Stage 6: 편집</b><br/>yt-editor (Remotion)<br/>PNG + audio + SRT → final.mp4"]
    end
```

본문 표:
```
| 6 | 편집 (`yt-editor`) | ✅ 완료 | Remotion | Stages 3·5 산출물 | `output/stage6/<id>/final.mp4` + subtitles.srt + meta.json |
```

새 섹션 추가 (Stage 5 완료 섹션 다음에):

```
### ✅ Stage 6 완료 (2026-05-09)

`yt_editor` 패키지 + `remotion/` Node 프로젝트:
- Stage 3 audio/SRT + Stage 5 PNG manifest → Remotion 합성 → final.mp4
- Ken Burns(다중 phase) + crossfade + 자막 burn-in 애니
- 9:16 기본 + 16:9(blur-fill) 옵션
- 씬 timing: audio 실측 × scene_durations 비율 분배
- e2e 통합 테스트 — 실 npx remotion render → ffprobe 검증
```

- [ ] **Step 3: `docs/architecture.html` 동일 갱신**

ARCHITECTURE.md 변경에 대응되는 HTML 섹션도 같이 손본다 (제목/표/단계 카드).

- [ ] **Step 4: `src/yt_imager/README.md` 의 "다음 stage" 단락 한 줄 보강**

`yt_imager/README.md` 의 마지막 "다음 stage" 항목을 다음과 같이 갱신:

> **다음 stage** — Stage 6 (편집/조립, `yt-editor`, Remotion) 가 본 `manifest.json` + `scenes/scene_NN.png` + Stage 3 `audio.mp3`/`subtitles.srt` 를 받아 `final.mp4` 합성. **manifest schema 변경 시 `src/yt_editor/inputs.py::load_stage5` 와 `tests/test_editor/fixtures/manifest_sample.json` 같이 점검**.

- [ ] **Step 5: 전체 테스트 한 번 더 (회귀 확인)**

```bash
pytest tests/test_editor -v
```

Expected: 단위 테스트 모두 PASS (e2e 는 `-m integration` 플래그 없으면 SKIP).

- [ ] **Step 6: commit**

```bash
git add src/yt_editor/README.md docs/ARCHITECTURE.md docs/architecture.html \
        src/yt_imager/README.md
git commit -m "docs(stage6): README + ARCHITECTURE Stage 6 ✅ 완료 갱신"
```

---

## Task 19: pyproject 의 dev 의존성 + Pillow 추가, 마지막 전체 테스트

**Files:**
- Modify: `pyproject.toml`

- [ ] **Step 1: `pyproject.toml` 의 `[project.optional-dependencies].dev` 에 Pillow 추가**

```toml
[project.optional-dependencies]
dev = [
    "pytest>=7.4.0",
    "pytest-mock>=3.12.0",
    "ruff>=0.1.0",
    "Pillow>=10.0.0",
]
```

`pip install -e .[dev]` 로 Pillow 재설치.

- [ ] **Step 2: 전체 회귀 테스트**

```bash
pytest -v --ignore=tests/test_editor/test_e2e.py
```

Expected: 모든 stage (0-6) 단위 테스트 PASS. 다른 stage 는 변경 없으니 그대로 PASS 해야 함.

- [ ] **Step 3: e2e 통합 테스트 (옵션 — 시간 5-15분)**

```bash
pytest tests/test_editor/test_e2e.py -v -m integration
```

- [ ] **Step 4: commit**

```bash
git add pyproject.toml
git commit -m "chore(stage6): dev 의존성에 Pillow 추가 (테스트 fixture 생성용)"
```

---

## Self-Review 체크리스트 (구현자용)

작성된 plan 을 spec 기준으로 다시 한 번 점검:

- [ ] **Spec 의 모든 결정 반영?**
  - Remotion 합성기 ✓ (Task 11-16)
  - PNG + Ken Burns + crossfade + 자막 burn-in 애니 ✓ (Task 13/15/16)
  - 9:16 기본 + 16:9 옵션 (blur-fill) ✓ (Task 14, props 의 RESOLUTIONS_FINAL)
  - 자막 burn-in + SRT 동봉 ✓ (Task 9, 15, 16)
  - 씬 timing: audio 실측 × ratio 비율 분배 ✓ (Task 5)
  - BGM 제외 ✓ (옵션 추가 안 함)
  - 입출력 파일 경로 ✓ (Task 4, 9)
  - Python CLI → Node subprocess ✓ (Task 8)
  - Stage6InputError / RemotionEnvironmentError / RemotionRenderError 분리 + exit 2 ✓ (Task 4, 8, 10)
  - 캐시·재시도 없음 ✓
  - Pillow / ffmpeg / node 의존성 ✓ (Task 1, 3, 19)

- [ ] **placeholder 잔존?** 모든 task 가 실제 코드를 포함. "TBD" 없음.

- [ ] **type/identifier 일관?** `MainVideoProps`, `SceneProps`, `MotionPhase`, `SubtitleSegment`, `Stage5Inputs`, `Stage3Inputs`, `SceneFrames`, `RemotionEnvironmentError`, `RemotionRenderError`, `Stage6InputError`, `safe_brief_id`, `build_props`, `run_remotion_render`, `compute_scene_frames`, `probe_audio_duration_s`, `parse_srt`, `load_stage5`, `load_stage3`, `validate_consistency`, `save_outputs`, `check_environment` — Python 측은 snake_case, Node 측은 camelCase. props dict 키 → TS 타입의 키는 `imagePath`/`startFrame`/`durationFrames`/`motionPhases`/`fromFrame`/`audioPath`/`totalDurationFrames`/`burnInSubtitles` 로 일관.
