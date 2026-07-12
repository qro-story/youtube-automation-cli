# Stage 5 설계: 이미지 생성 (`yt-imager`)

**작성일**: 2026-05-08
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 5단계 — Stage 4 의 `storyboard.json` 을 입력으로 받아, 씬별 `image_prompt` 를 OpenAI gpt-image-2 모델로 호출해 PNG 6~N장 + `manifest.json` 생성

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [Stage 1 설계](2026-05-07-stage1-benchmarker-design.md)
- [Stage 2 설계](2026-05-07-stage2-scriptwriter-design.md)
- [Stage 3 설계](2026-05-07-stage3-tts-design.md)
- [Stage 4 설계](2026-05-08-stage4-storyboarder-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

Stage 4 가 생성한 `storyboard.json` 의 씬별 영어 `image_prompt` 를 OpenAI gpt-image-2 API 로 호출해 **씬별 PNG 1장씩 + 메타데이터 `manifest.json`** 을 만든다. 이 산출물은 Stage 6 (편집/조립, Remotion) 가 배경 이미지로 사용한다.

**1차 POC 의 좁힘**:
- **이미지만** 출력 (비디오 클립은 향후 별도 패키지 또는 본 패키지 ABC 확장)
- **씬당 PNG 1장 fixed** (variant 없음, 부분 재생성은 `--scenes` 플래그로)
- **gpt-image-2 한 엔진** 첫 구현 (`ImageEngine` ABC 도입으로 향후 DALL-E 3 / Flux / Grok 추가 자유)
- **medium quality 기본** (CLI flag 로 override)
- **sequential 6회 호출** (asyncio 병렬은 향후 확장)

후속 단계 (이 spec 범위 외):
- Stage 6: 조립 (Remotion 이 PNG + audio + 자막 + 한글 텍스트 오버레이 합성)
- Stage 7: 썸네일 (별도 brainstorm → spec 사이클, 본 ABC 재사용 검토)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 이미지 모델 | **OpenAI gpt-image-2** | Stage 3 의 `openai` SDK + `OPENAI_API_KEY` 그대로 재사용 (의존성 0 추가). 9:16 native 지원. prompt adherence 가 DALL-E 3 보다 향상 (reasoning + web search 통합). 비용 ~$0.10/장 (medium) — 6장 = $0.60/사이클로 부담 없음 |
| 변형 수 | **씬당 1장 fixed** | POC 단순함. JSON 스키마·output 구조·캐시 단일. NG 시 `--scenes <idx>` 플래그로 부분 재생성 |
| 기본 quality | **medium** | 비용 ~$0.10/장 vs low ~$0.04 vs high ~$0.35. iteration 단계에 `low`, 최종 컷에 `high` 가 자연스러움. CLI `--quality` 로 override |
| 호출 패턴 | **sequential 6회** | POC 단순함. 6 호출 sequential 약 60-120s. 향후 asyncio 병렬화로 10-20s 단축 가능 |
| 엔진 추상화 | **`ImageEngine` ABC + `GptImage2Engine` 첫 구현** | Stage 3 (`TTSEngine`) 동일 패턴. CLI `--engine` flag dispatch. 향후 `dalle3`/`flux`/`grok` 추가 자유. Stage 7 (썸네일) 도 이 ABC 재사용 검토 |
| 캐싱 | **`yt_scraper.cache.Cache` + 별도 image bytes 디렉토리** | Stage 3 의 audio bytes 패턴과 동일. DB blob 회피 (이미지 KB~MB) → DB 는 파일 경로 인덱스만, 실제 PNG 는 `data/stage5_cache/images/<sha256>.png` |
| 캐시 키 | **`sha256(model + quality + aspect_ratio + image_prompt)`** | 모델/품질/비율/프롬프트 어느 하나만 바뀌어도 새 hash → 새 호출. 같은 입력은 즉시 재사용 |
| 캐시 TTL | **30일** | 이미지가 음성보다 자주 재사용 가능 + 비용 절감. POC 1차에 prune 도구 미포함 |
| 부분 재생성 | **`--scenes "3"`, `"3,4"`, `"3-5"`, `"1,3-5"`** | NG 씬만 재생성. 나머지 씬은 기존 파일·manifest 유지 |
| 사람 검수 | **단순 파일 검수** (열어 보고 OK/NG, NG 면 `--scenes <idx> --no-cache`) | Stage 1·2·3·4 와 일관 |
| 패키지 위치 | **`src/yt_imager/`** (CLI: `yt-imager`) | 기존 `-er` suffix 컨벤션 일관 (storyboarder, scraper, benchmarker, scriptwriter) |
| 비디오 클립 | **본 spec 범위 외** | 1차 POC 는 이미지. 향후 `yt_videogen` 별도 패키지 또는 본 ABC 에 `VideoEngine` 추가 검토 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-imager <storyboard_json_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<storyboard_json_path>` | (필수) | Stage 4 `storyboard.json` 경로 |
| `--output-dir DIR` | `output/stage5` | 결과 저장 위치 |
| `--scenes SPEC` | (없음=전 씬) | `"3"` / `"3,4"` / `"3-5"` / `"1,3-5"` 형식. 지정 씬만 (재)생성, 나머지는 기존 파일·manifest 유지 |
| `--quality {low,medium,high,auto}` | `medium` | gpt-image-2 quality |
| `--engine NAME` | `gpt-image-2` | 향후 dispatch (현재는 gpt-image-2 만 구현) |
| `--no-cache` | (off) | 캐시 read·write 모두 skip (강제 재생성, 캐시에 쓰지도 않음) |
| `--cache-db PATH` | `data/stage5_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage5/<safe_brief_id>/
├── scenes/
│   ├── scene_01.png
│   ├── scene_02.png
│   ├── ...
│   └── scene_NN.png        # storyboard.json 의 씬 수만큼 (1-padded 2자리)
├── manifest.json
└── inputs/
    └── storyboard_snapshot.json
```

`<safe_brief_id>` 는 storyboard.json 의 `brief_id` 에 `re.sub(r"[^\w._-]", "_", brief_id)` 적용 (Stage 2·4 와 동일 규약). 같은 brief_id 로 재실행 시 *디렉토리는 유지*하고 *파일은 갱신* (전체 덮어쓰기 아님 — 부분 재생성 시 다른 씬 보존).

### 3.3 `manifest.json` 스키마

```json
{
  "schema_version": "1.0",
  "brief_id": "주식-투자--20260508-083540",
  "yt_imager_version": "0.1.0",
  "generated_at": "2026-05-08T11:00:00Z",

  "engine": "gpt-image-2",
  "model": "gpt-image-2",
  "quality": "medium",
  "aspect_ratio": "9:16",

  "scene_count": 6,
  "scenes": [
    {
      "scene_idx": 1,
      "label": "Hook",
      "filename": "scenes/scene_01.png",
      "prompt_hash": "sha256:abc...",
      "cache_hit": false,
      "retry_count": 0,
      "elapsed_s": 12.4,
      "bytes": 412345
    }
  ],

  "totals": {
    "cache_hits": 0,
    "retries": 0,
    "elapsed_s": 78.2,
    "estimated_cost_usd": 0.60
  }
}
```

**규약:**
- top-level: `schema_version`, `brief_id`, `yt_imager_version`, `generated_at`, `engine`, `model`, `quality`, `aspect_ratio`, `scene_count`, `scenes`, `totals`
- `engine` = `ImageEngine.name` (예: `"gpt-image-2"`, 향후 `"dalle3"` / `"flux"`). `model` = 외부 API 의 실제 모델명 (예: 첫 구현은 `"gpt-image-2"`, Flux 라면 `"flux-dev"`). 첫 구현은 둘 다 같은 값이지만 분리해 둠.
- `scenes` 는 `scene_idx` 오름차순. **manifest 의 `scenes` 는 "이번 호출에 (재)생성된 씬 + 기존 manifest.json 에 이미 기록되어 있던 씬"의 합집합.** `--scenes` 로 부분 호출 시 기존 manifest 의 다른 씬 행을 그대로 가져와 합친다. 한 번도 만들지 않은 씬은 manifest 에서 제외 — 이 경우 stdout 끝에 `⚠️ <N>개 씬 미생성: idx [X, Y]. 전체 생성을 권장.` warning 출력. (Stage 6 가 manifest 를 받아 합성할 때 누락 씬을 발견하면 그쪽이 에러 처리.)
- `prompt_hash` = 캐시 키와 동일 (`sha256(model + ":" + quality + ":" + aspect_ratio + ":" + image_prompt)`), `"sha256:"` 접두사
- `bytes` = scene_NN.png 파일 크기
- `totals` 는 *이번 호출에 (재)생성된 씬* 만의 합계 (캐시 hit + retry + elapsed + 비용). 기존 manifest 의 다른 씬은 totals 에 합산하지 않음 (그 호출의 비용은 이미 그 시점에 보고됨).
- `estimated_cost_usd` = quality·해상도별 단가 상수 × 호출 수 (캐시 hit 은 비용 0). gpt-image-2 의 정확한 토큰 기반 가격은 호출 응답에서 토큰 수를 받지 못하면 단가 상수로 근사. 응답에 토큰 수가 포함되면 실측치로 대체.

### 3.4 `inputs/storyboard_snapshot.json`

입력 storyboard.json 의 *원본* 복사본 — 향후 디버깅·재현 위해 보존. yt-imager 가 storyboard 를 수정하지 않으므로 byte-by-byte 동일.

### 3.5 stdout 요약

```
🎨 Stage 5 시작 — input: output/stage4/주식-투자--20260508-083540/storyboard.json
   brief_id: 주식-투자--20260508-083540
   엔진: gpt-image-2 · quality: medium · aspect_ratio: 9:16
   씬: 6개

[1/6] Hook (5s)... ✓ generated (cache_hit=False, 12.4s)
[2/6] Setup (10s)... ✓ generated (cache_hit=False, 11.8s)
[3/6] 경고 1 — 외국인 순매도 전환 (12s)... ✓ generated (cache_hit=False, 13.1s)
[4/6] 경고 2 — 밸류에이션 과열 (12s)... ✓ generated (cache_hit=False, 12.7s)
[5/6] 경고 3 — 7월 매크로 윈도우 (12s)... ✓ generated (cache_hit=False, 13.4s)
[6/6] CTA (4s)... ✓ generated (cache_hit=False, 10.2s)

📋 결과 요약:
   생성:    6/6 (캐시 hit 0)
   재시도:  0
   시간:    78.2s
   비용:    ~$0.60 (gpt-image-2 medium 기준)

💾 Saved: output/stage5/주식-투자--20260508-083540/
   ├── scenes/scene_{01..06}.png    ← 열어보고 OK 면 Stage 6 로
   ├── manifest.json
   └── inputs/storyboard_snapshot.json
```

`--scenes 3,4` 사용 시 stdout 의 도입부에 `씬: 2/6 (--scenes 3,4)` 로 표시, 1·2·5·6 은 출력 라인 생략 (또는 `[1/6] ... (skipped, kept previous)` 로 명시).

캐시 hit 라인:
```
[3/6] 경고 1 — ... ✓ cached (0.0s)
```

retry 후 성공:
```
[3/6] 경고 1 — ... ✓ generated (cache_hit=False, 24.6s, retry=1)
⚠️ 1회차 호출 rate limit (429) — 1초 대기 후 재시도 성공
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] storyboard.json 입력
       ↓
[2] storyboard 로드 + 검증 (load.py)
       schema_version, brief_id, aspect_ratio, scenes[] 필수
       각 scene 의 scene_idx, image_prompt 비어있지 않음
       위반 시 StoryboardLoadError → exit 1
       ↓
[3] --scenes 필터링 (cli.py)
       SPEC 파싱 ("1,3-5" → {1, 3, 4, 5})
       SPEC 안에 storyboard 의 scene_idx 가 없는 번호 → exit 1
       ↓
[4] OPENAI_API_KEY 환경변수 확인
       없음 → exit 1
       ↓
[5] 각 씬 sequential 처리 (generate.py)
       cache_key = sha256(model + ":" + quality + ":" + aspect + ":" + image_prompt)
       --no-cache → cache lookup skip
       hit  → data/stage5_cache/images/<hash>.png 재사용 (cache_hit=True)
       miss → 다음
       ↓
[6] ImageEngine.generate(prompt, aspect_ratio, quality) (engines/openai_gpt_image_2.py)
       OpenAI client.images.generate(model="gpt-image-2", prompt=..., size=..., quality=...)
       → png bytes
       retry 1회 on 429/5xx/timeout (exponential backoff 1·2·4초)
       4xx (prompt rejected 등) 즉시 raise → cli 가 exit 2
       ↓
[7] 캐시 write (skip_cache=False 일 때만)
       data/stage5_cache/images/<hash>.png 저장
       Cache.set(namespace, key, {"image_relpath", "bytes", "elapsed_s"}, ttl=30d)
       ↓
[8] output/stage5/<id>/scenes/scene_NN.png 저장 (output.py)
       NN = scene_idx zero-padded to 2 digits
       ↓
[9] 모든 씬 끝 → manifest.json + inputs/storyboard_snapshot.json 저장
       partial run (--scenes) 이면 기존 manifest 의 다른 씬 행 merge
       ↓
[10] stdout 요약 + exit 0
```

### 4.2 디렉토리 구조

```
src/yt_imager/
├── __init__.py             # __version__ = "0.1.0"
├── cli.py                  # argparse + 오케스트레이션 + exit code 분기 + --scenes 파싱
├── config.py               # VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가 상수
├── load.py                 # storyboard.json → StoryboardDoc dataclass + StoryboardLoadError
├── engines/
│   ├── __init__.py
│   ├── base.py             # ImageEngine ABC + ImageGenerationError
│   └── openai_gpt_image_2.py  # GptImage2Engine 구현
├── generate.py             # 씬별 dispatch + 캐시 + retry + sequential 처리
└── output.py               # 디렉토리 + scene_NN.png + manifest.json + snapshot 저장
                            # + 부분 재생성 시 manifest merge

src/yt_imager/README.md     # CLAUDE.md 룰 — stage README

tests/test_imager/
├── __init__.py
├── test_load.py
├── test_engines/
│   ├── __init__.py
│   └── test_openai_gpt_image_2.py
├── test_generate.py
├── test_output.py
├── test_cli.py
├── test_e2e.py
└── fixtures/
    ├── __init__.py
    ├── storyboard_sample.json   # 3 씬짜리 mini Stage 4 산출물
    └── png_sample.png           # 작은 valid PNG (~5KB)
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 오케스트레이션, `--scenes` 파싱, exit code 결정 | stdout/stderr, 파일 쓰기 |
| `config.py` | 상수 (VERSION, 캐시 경로/TTL/네임스페이스, 기본 quality, 비용 단가) | 없음 |
| `load.py` | storyboard.json → StoryboardDoc (순수 함수) | 없음 |
| `engines/base.py` | `ImageEngine` ABC, `ImageGenerationError` 정의 | 없음 |
| `engines/openai_gpt_image_2.py` | OpenAI gpt-image-2 호출 → png bytes | 네트워크, OPENAI_API_KEY 의존 |
| `generate.py` | 씬별 dispatch + 캐시 read/write + retry 루프 | 캐시 IO + 디스크 IO (PNG bytes) |
| `output.py` | 디렉토리 생성, scene_NN.png 저장, manifest.json merge·serialize | 디스크 IO |

**원칙**: I/O 경계 (`engines/openai_gpt_image_2.py`, `generate.py` 의 캐시 파일 쓰기, `output.py`) 와 순수 로직 (`load.py`, ABC) 분리. 테스트 시 OpenAI client 만 mock.

**재사용:**
- `yt_scraper.cache.Cache` — SQLite TTL 캐시 (Stage 0~4 공통)

**디커플링:**
- `yt_storyboarder.validate` 등은 import 하지 않음. storyboard.json 의 schema 검증은 자체 `load.py` 에서 수행 (Stage 4 가 schema 바꿔도 Stage 5 자체 검증으로 명확히 실패하도록).
- `yt_tts.engines.base.TTSEngine` ABC 도 import 하지 않음. 같은 패턴이지만 *복제* — 두 ABC 가 다른 책임이라 공통 base 도입은 premature.

**새 외부 의존:** 없음 (`openai>=1.0.0` 이미 pyproject 에 등록됨).

## 5. 핵심 로직 사양

### 5.1 `load.py`

```python
from dataclasses import dataclass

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
    aspect_ratio: str  # "9:16" | "16:9"
    global_style: str
    scenes: list[SceneSpec]


class StoryboardLoadError(ValueError): ...


def load_storyboard(text: str) -> StoryboardDoc:
    """storyboard.json 텍스트 → StoryboardDoc.

    검증:
    - top-level 필수 키: schema_version, brief_id, aspect_ratio, global_style, scenes
    - aspect_ratio in {"9:16", "16:9"}
    - scenes 는 list, 길이 ≥ 1
    - 각 scene 필수 키: scene_idx, label, duration_s, visual_hint_ko, image_prompt
    - scene_idx 는 1부터 연속
    - image_prompt 는 비어있지 않은 str

    위반 시 StoryboardLoadError(reason).
    """
```

**규약:**
- `schema_version` 이 spec 의 `"1.0"` 과 *다르면* warning (stderr) 만 출력하고 진행 — minor 변경 호환을 위해. 향후 major 변경 시 spec 갱신.
- `global_style` 은 manifest.json 에 보존되지 않음 (image_prompt 안에 이미 녹아 있음). storyboard_snapshot.json 으로 보존.

### 5.2 `engines/base.py`

```python
from abc import ABC, abstractmethod


class ImageGenerationError(RuntimeError):
    """이미지 생성 호출 실패 (rate limit/4xx/5xx/timeout)."""


class ImageEngine(ABC):
    name: str  # "gpt-image-2", "dalle3", "flux", ...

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

### 5.3 `engines/openai_gpt_image_2.py`

```python
class GptImage2Engine(ImageEngine):
    name = "gpt-image-2"

    QUALITIES = ["low", "medium", "high", "auto"]
    ASPECT_RATIOS = ["9:16", "16:9", "1:1"]

    # gpt-image-2 의 size 매핑 (aspect → API size 문자열).
    # 정확한 size 인자 형식은 OpenAI 문서에 따름 — 구현 단계에서 SDK 응답으로 확인 후 조정 가능.
    # gpt-image-2 가 "9:16" 같은 비율 문자열을 직접 받으면 size 대신 aspect_ratio 인자로 분기.
    _SIZE_BY_ASPECT = {
        "9:16": "1024x1820",   # 9:16 portrait (정확한 픽셀은 모델 문서 기준)
        "16:9": "1820x1024",   # 16:9 landscape
        "1:1":  "1024x1024",
    }

    def __init__(self, api_key: str | None = None, client=None):
        if client is not None:
            self._client = client
        else:
            from openai import OpenAI
            self._client = OpenAI(api_key=api_key)  # None → env OPENAI_API_KEY

    def generate(self, prompt, aspect_ratio, quality) -> bytes:
        if quality not in self.QUALITIES:
            raise ValueError(f"unsupported quality: {quality}")
        if aspect_ratio not in self.ASPECT_RATIOS:
            raise ValueError(f"unsupported aspect_ratio: {aspect_ratio}")

        size = self._SIZE_BY_ASPECT[aspect_ratio]
        response = self._client.images.generate(
            model="gpt-image-2",
            prompt=prompt,
            size=size,
            quality=quality,
            n=1,
            response_format="b64_json",
        )
        # 응답 구조: response.data[0].b64_json (str) → bytes
        import base64
        return base64.b64decode(response.data[0].b64_json)
```

**Rate limit / retry**: OpenAI SDK 내장 retry 활용 + `generate.py` 에서 1회 추가 retry on `openai.RateLimitError` / `openai.APIStatusError(>=500)` / `openai.APITimeoutError`. 4xx (`openai.BadRequestError` — prompt rejected, content policy 등) 은 즉시 raise → cli 가 exit 2.

**예상 응답 시간**: medium quality 기준 10-15초/장 (sequential 6장 = 60-90초).

### 5.4 `generate.py`

```python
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
    """단일 씬 생성. (png_bytes, meta_extras) 반환.

    meta_extras keys: cache_hit, retry_count, elapsed_s, prompt_hash
    """


def generate_all_scenes(
    *,
    doc: StoryboardDoc,
    target_idxs: set[int],   # cli.py 가 --scenes 파싱 후 전달
    engine: ImageEngine,
    quality: str,
    cache: Cache,
    images_cache_dir: Path,
    skip_cache: bool,
    on_progress: Callable[[int, int, str, str], None] | None = None,  # (idx, total, label, status_line)
) -> dict[int, dict]:
    """씬별 결과 dict. key=scene_idx, value={png_bytes, meta_extras}.

    target_idxs 가 빈 set 이면 전 씬, 아니면 해당 idx 만.

    부분 실패 시: ImageGenerationError 즉시 raise (이미 생성된 씬은 호출자가 디스크에 저장한 뒤 재실행 가능하도록).
    """
```

**Retry 정책:** generate_scene 안에서 1회 — `OpenAIRateLimitError`/`APIStatusError(5xx)`/`APITimeoutError` 발생 시 backoff (1·2·4초 차례, 첫 retry 만 도입), 재시도 성공 시 `retry_count=1` 로 보고. 4xx 또는 retry 후에도 실패면 `ImageGenerationError` raise.

**Sequential 처리:** `generate_all_scenes` 안에서 단순 for 루프. 향후 asyncio 도입 시 본 함수 시그니처 유지하면서 내부 구현만 변경.

### 5.5 `output.py`

```python
def save_partial_result(
    *,
    output_dir: Path,
    brief_id: str,
    scene_idx: int,
    png_bytes: bytes,
) -> Path:
    """단일 씬 PNG 를 output_dir/<safe_brief_id>/scenes/scene_NN.png 에 저장. 경로 반환.

    cli.py 가 매 씬 끝날 때 호출 — 부분 실패 시에도 이미 생성된 씬은 디스크에 남는다.
    """


def save_manifest(
    *,
    output_dir: Path,
    brief_id: str,
    doc: StoryboardDoc,
    engine_name: str,
    quality: str,
    scene_results: dict[int, dict],   # generate_all_scenes 결과
    target_idxs: set[int],            # 이번 호출에 (재)생성된 씬 idx
    storyboard_text: str,             # snapshot 저장용 원본 JSON 문자열
) -> Path:
    """manifest.json + inputs/storyboard_snapshot.json 저장. 디렉토리 경로 반환.

    target_idxs 에 포함되지 않은 씬은 기존 manifest.json 에서 행을 가져와 merge.
    기존 manifest 가 없으면 그 씬 행은 생략 (또는 previous_run=true 로 표기).
    totals 는 이번 (재)생성된 씬만의 합계.
    """
```

### 5.6 `cli.py` — `--scenes` 파싱

```python
def parse_scenes_spec(spec: str | None, available: set[int]) -> set[int]:
    """spec=None → available 전체. spec 형식: "3" / "3,4" / "3-5" / "1,3-5".

    - 숫자/하이픈/콤마/공백 외 다른 문자 → ValueError
    - 빈 spec → ValueError
    - available 에 없는 idx 포함 → ValueError(어느 idx 인지 명시)
    """
```

**파싱 예시:**
- `"3"` → `{3}`
- `"3,4"` → `{3, 4}`
- `"3-5"` → `{3, 4, 5}`
- `"1,3-5"` → `{1, 3, 4, 5}`
- `"1, 3 - 5"` (공백 허용) → `{1, 3, 4, 5}`
- `"3-3"` (단일 idx 의 range 형) → `{3}`
- `"5-3"` (역순) → `ValueError`

## 6. 캐싱

`yt_scraper.cache.Cache` 재사용 + 별도 image bytes 디렉토리.

```python
# yt_imager/config.py
CACHE_DB_PATH       = Path("data/stage5_cache.db")
IMAGES_CACHE_DIR    = Path("data/stage5_cache/images")
CACHE_NAMESPACE     = "image_gpt_image_2"
CACHE_TTL           = timedelta(days=30)
```

**캐시 키 규약:**

| Namespace | Key | Value |
|---|---|---|
| `image_gpt_image_2` | `<sha256(model + ":" + quality + ":" + aspect_ratio + ":" + image_prompt)>` | `{"image_relpath": "images/<sha256>.png", "bytes": N, "elapsed_s": F}` |

**효과:**
- 같은 prompt + 같은 (model, quality, aspect) → cache hit (즉시 재사용)
- prompt 한 글자만 바뀌면 → 새 hash → miss
- quality 변경 시 → 다른 hash → 새 호출 (저화질로 검수 후 high 로 재생성 시나리오)
- `--no-cache` 시 read·write 모두 skip

**향후 엔진 추가 시 namespace 분리:** `image_dalle3`, `image_flux_dev` 등.

**디스크 사용:** PNG 한 장 ~500KB-2MB. 30일 TTL, prune 도구는 향후. POC 1차에선 사용자가 수동으로 `data/stage5_cache/` 정리.

## 7. 에러 처리

| 상황 | 대응 | exit |
|---|---|---|
| storyboard.json 파일 없음 | stderr (경로) + 종료 | 1 |
| storyboard.json 파싱 실패 (JSONDecodeError) | stderr + 종료 | 1 |
| StoryboardLoadError (필수 키 누락 / scene_idx 불연속 / 빈 prompt 등) | stderr (어느 필드가 깨졌는지) + 종료 | 1 |
| `--scenes` 형식 오류 (`"abc"` 등) | stderr + 종료 | 1 |
| `--scenes` 가 storyboard 의 scene_idx 에 없는 번호 포함 | stderr (어느 idx 가 없는지) + 종료 | 1 |
| `OPENAI_API_KEY` 환경변수 없음 | 안내 메시지 + 종료 | 1 |
| `--engine` 미지원 값 | argparse choices 단계에서 거부 (현재는 `gpt-image-2` 만 등록) | 2 |
| `--quality` 미지원 값 | argparse choices 단계에서 거부 | 2 |
| OpenAI rate limit (429) | exponential backoff 1·2초, 최대 1회 retry → 그래도 실패 시 종료 | 2 |
| OpenAI 5xx 또는 timeout | 1회 retry → 실패 시 종료 | 2 |
| OpenAI 4xx (`BadRequestError`, content policy) | 즉시 raise, retry 없음 → 종료 | 2 |
| 캐시 디렉토리 쓰기 실패 | stderr warning, 캐시 비활성화 (read·write 둘 다 skip) 후 계속 진행 | 0 |
| `--output-dir` 쓰기 권한 없음 | 명확한 메시지 + 종료 | 1 |

**부분 실패 정책:** 6 씬 중 N번째 씬이 실패하면 그 시점에 종료. 이미 생성된 N-1 씬은 디스크에 그대로 (cli 가 매 씬 끝날 때 즉시 `save_partial_result` 호출). manifest.json 은 *모든* 씬이 끝난 뒤에만 작성 — 부분 실패 시 manifest.json 은 갱신되지 않음 (이전 manifest 가 있으면 그대로 유지). 사용자가 `--scenes <남은 씬>` 으로 이어서 재실행 → 그때 manifest 가 합쳐짐.

## 8. 테스트 전략

### 8.1 단위 테스트

- **`test_load.py`** (10 tests) — 정상 storyboard.json / schema_version 누락(warning) / 필수 top-level 키 누락 / aspect_ratio 잘못된 값 / scenes 가 list 아님 / scenes 빈 배열 / scene_idx 1부터 시작 안 함 / scene_idx 불연속 / 각 scene 필수 키 누락 / image_prompt 비어있음(whitespace only)
- **`test_engines/test_openai_gpt_image_2.py`** (8 tests) — OpenAI client mock, supported_qualities/aspect_ratios 반환, generate 호출 시 size 매핑, b64 응답 → bytes 디코드, RateLimitError → ImageGenerationError, BadRequestError → ImageGenerationError(즉시), 미지원 quality → ValueError, 미지원 aspect_ratio → ValueError
- **`test_generate.py`** (10 tests) — 단일 씬 happy path, cache hit, cache miss → write, --no-cache skip read·write, retry 1회 후 성공, retry 후에도 실패 시 raise, 4xx 즉시 raise, target_idxs 부분 (다른 씬 호출 안 됨), prompt_hash 일관, on_progress 콜백 호출
- **`test_output.py`** (6 tests) — `tmp_path` 에 scenes/scene_01.png 저장, scene_NN.png 1-padded 2자리, manifest.json round-trip (한국어 보존), 부분 재생성 시 기존 manifest merge, snapshot 파일 byte-identical, 같은 brief_id 재실행 시 다른 씬 파일 보존
- **`test_cli.py`** (10 tests) — argparse 정상, `script_path` 누락 → 에러, `--scenes "3"`/`"3,4"`/`"3-5"`/`"1,3-5"` 파싱, `--scenes "abc"` 거부, `--scenes "9"` (없는 idx) 거부, `--quality` choices, `--engine` 미지원 거부, `--no-cache` 동작, OPENAI_API_KEY 없음 → exit 1, missing storyboard.json → exit 1

### 8.2 통합 테스트 (`test_e2e.py`, OpenAI client 만 mock)

- 정상 흐름: storyboard_sample.json (3 씬) → 3 PNG + manifest + snapshot
- 캐시 hit (두 번째 호출이 OpenAI client 안 부름)
- `--no-cache` 동작 (cache write 안 하고 매번 호출)
- `--scenes 2` 부분 재생성 — 첫 호출은 3 씬 생성, 두 번째 `--scenes 2 --no-cache` 호출 후 scene_01.png / scene_03.png 가 *수정되지 않음* (mtime/내용 비교) + manifest 갱신
- rate limit retry → 성공 → manifest 의 retry_count=1
- 4xx (content policy) → exit 2
- OPENAI_API_KEY 없음 → exit 1
- storyboard.json 파일 없음 → exit 1

### 8.3 수동 통합 테스트

실제 Stage 4 산출물 + 실제 OPENAI_API_KEY 로 1회 실행:

```bash
yt-imager output/stage4/주식-투자--20260508-083540/storyboard.json
```

검증:
- 6 PNG 파일 9:16 비율 (1024×1820)
- 각 씬의 image_prompt 의도 반영 (KOSPI 6,000 차트가 갈라져 보이는지, 외국인 순매도 그래프 등 — 사람 시각 검수)
- 한글 텍스트가 이미지에 *굽히지 않았는지* (no on-image text 룰 준수)
- 두 번째 실행 → cache hit 6/6, 비용 0
- `yt-imager <storyboard> --scenes 3,4 --no-cache` 로 부분 재생성 → 1·2·5·6 PNG 변경 없음 (mtime 또는 hash 비교)

## 9. 비용 영향

- **gpt-image-2 medium 1024×1820**: 토큰 기반, 추정 ~$0.10/장
  - 6 씬 1 사이클 ≈ $0.60
  - low ($0.04/장) 1 사이클 ≈ $0.24
  - high ($0.35/장) 1 사이클 ≈ $2.10
- 캐시 적중 시 0원
- 향후 비교 (POC 후 검토): DALL-E 3 ($0.04 × 6 = $0.24), Flux dev fal.ai ($0.025 × 6 = $0.15)

대량 운영 시 캐시 적중률이 비용 결정. 동일 storyboard 재생성 시 0원.

## 10. 향후 확장 (이 spec 범위 외)

- **추가 엔진**: DALL-E 3 (`DALLE3Engine`), Flux dev (`FluxEngine`, fal-client SDK), Grok (`GrokEngine`, openai SDK + base_url override). `--engine` flag dispatch 만 늘림.
- **asyncio 병렬화**: 6 호출 동시 → 60-90s → 10-20s. `generate_all_scenes` 내부만 변경.
- **씬당 N장 variant**: `--variants 4` 플래그. manifest 의 `scenes[].variants[]` 배열, 사용자가 `selected: <idx>` 로 선택 후 `--commit` 으로 정리.
- **비디오 클립**: `VideoEngine` ABC + `RunwayEngine` / `Veo3Engine`. 또는 별도 패키지 `yt_videogen`. storyboard 의 *일부 씬*에만 video, 나머지는 image (Stage 4 가 `asset_type=image|video` 분기 필드 추가).
- **prune 도구**: `yt-imager-cache-prune --older-than 30d` — 만료 항목 정리.
- **비용 정확화**: gpt-image-2 응답에 토큰 사용량이 포함되면 `estimated_cost_usd` 를 실측치로 교체.
- **품질 검사기**: 생성된 PNG 의 텍스트 OCR 검사 — "no text" 룰 위반 자동 감지.
- **동일 캐릭터/배경 일관성**: IP-Adapter, LoRA, reference image 활용. brief 의 character description 도입 후.

## 11. 다음 단계

이 spec 승인 후, `writing-plans` skill 을 통해 구체적인 구현 plan 을 작성한다 (`docs/plans/2026-05-08-stage5-imager.md`).
