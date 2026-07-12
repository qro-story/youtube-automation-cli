# Stage 4 설계: 스토리보드 (`yt-storyboarder`)

**작성일**: 2026-05-08
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 4단계 — Stage 2의 `script.md`를 입력으로 받아 씬별 영어 이미지 프롬프트가 담긴 `storyboard.json`을 생성

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [Stage 1 설계](2026-05-07-stage1-benchmarker-design.md)
- [Stage 2 설계](2026-05-07-stage2-scriptwriter-design.md)
- [Stage 3 설계](2026-05-07-stage3-tts-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

Stage 2가 생성한 씬 단위 마크다운 대본 (`script.md`)을 입력으로 받아, **씬별 영어 이미지 프롬프트**가 담긴 `storyboard.json`을 만든다. 이 산출물은 Stage 5(이미지/영상 생성)가 입력으로 받아 Flux/Midjourney 등 이미지 모델을 호출하는 데 쓰인다.

**1차 POC 의 좁힘**:
- 모든 씬을 **이미지 프롬프트** 로만 출력 (비디오 클립 / 차트 데이터 분기 없음)
- 씬당 **이미지 1장 고정** (씬 분할 없음)
- 프롬프트는 **영어** (이미지 모델 품질 + 워크플로우 표준)
- Stage 2 의 한국어 `visual_hint` 를 **충실히 번역 + 프로덕션 풍부화**

후속 단계 (이 spec 범위 외):
- Stage 5: 프롬프트 → 이미지 생성 (Flux/Midjourney/SDXL)
- Stage 6: 조립 (Remotion 이 이미지에 Ken Burns + 한글 텍스트 오버레이 + 차트 컴포넌트 합성)
- Stage 7: 썸네일 (별도 brainstorm → spec 사이클)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 출력 자산 타입 | **이미지 프롬프트만** | script.md 의 시각 인서트가 그래픽 위주 → 정적 이미지 + Stage 6 Remotion Ken Burns 로 충분. 비디오 모델 비용·가변성 회피 |
| 샷 밀도 | **씬당 이미지 1장 고정** | POC 단순화. duration_s 가 길어도 한 마스터샷 + Stage 6 무빙으로 시간 채움 |
| 프롬프트 언어 | **영어** | Flux/Midjourney/SDXL 모두 영어 우위. 한글 텍스트는 이미지에 굽지 않고 (`no text` 명시) Stage 6 Remotion 이 별도 텍스트 레이어로 합성 |
| visual_hint 처리 | **충실 번역 + 프로덕션 풍부화** | Stage 2 의 시각 의도를 1:1 영어 변환 + 조명·구도·렌즈 등 영어 production keyword 만 추가. Stage 4 책임을 "한 → 영 production prompt 번역기" 로 좁힘 |
| 입력 | **script.md 1개** (brief.json 보지 않음) | Stage 3 와 동일 패턴. 핵심 메타(`target_length_s`, `target_type`, `style_tone`, `brief_id`)는 이미 script.md 헤더에 박혀 있음. brief 결합도 회피 |
| LLM 호출 | **Claude CLI oneshot** | Stage 1·2 와 동일. Claude 가 영상 전체 흐름을 보고 씬간 일관성 확보. retry 1회 |
| 스타일 일관성 | **`global_style` 1줄을 oneshot 출력에 포함** | Claude 가 영상 전체용 스타일 토큰을 한 번 정해서 모든 씬 프롬프트에 자연스럽게 녹여 넣음. 다운스트림은 별도 prepend 가능 |
| aspect_ratio | **`target_type` 에서 자동** | `short` → `9:16`, `long` → `16:9`. JSON 별도 필드 + 프롬프트 내부에도 명시 |
| 캐시 | `script_hash` 단일 키, 7일 TTL | 같은 script.md 재실행 시 즉시 재사용 |
| 사람 검수 | **단순 파일 검수** (storyboard.json 직접 열어보고 OK/NG, NG 면 재호출) | Stage 1·2·3 과 일관성 |
| 패키지 위치 | `src/yt_storyboarder/` | 단계별 책임 명확. `yt_scriptwriter`, `yt_tts` 와 동일 layout |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-storyboarder <script_md_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<script_md_path>` | (필수) | Stage 2 `script.md` 경로 |
| `--output-dir <DIR>` | `output/stage4` | 결과 저장 위치 |
| `--no-cache` | (off) | 캐시 무시 (Claude CLI 재호출 강제) |
| `--cache-db <PATH>` | `data/stage4_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage4/<brief_id>/
├── storyboard.json
├── meta.json
└── inputs/
    └── script_snapshot.md
```

`<brief_id>` 는 `script.md` 첫 줄 traceability 주석에서 추출. `[^\w._-]` → `_` 치환 (Stage 2 와 동일 규약). 같은 brief_id 로 다시 돌리면 덮어쓴다.

### 3.3 `storyboard.json` 스키마

```json
{
  "schema_version": "1.0",
  "brief_id": "주식-투자--20260508-083540",
  "yt_storyboarder_version": "0.1.0",
  "generated_at": "2026-05-08T10:30:00Z",

  "aspect_ratio": "9:16",
  "global_style": "Cinematic financial news aesthetic, dark navy and crimson palette, high-contrast volumetric lighting, hyper-realistic graphic insert style, 9:16 vertical composition, no text or captions in image",

  "scenes": [
    {
      "scene_idx": 1,
      "label": "Hook",
      "duration_s": 5,
      "visual_hint_ko": "코스피 6,000 차트가 정중앙에서 빨갛게 갈라지는 인서트 + 단호한 클로즈업",
      "image_prompt": "Dramatic closeup of a stock market line chart shattering through the center, fragments breaking apart in deep crimson, KOSPI 6000 milestone collapsing, dark navy background with red rim lighting, hyper-realistic financial news graphic insert, ominous mood, 9:16 vertical composition, no text"
    }
  ]
}
```

**필수 키** (검증 대상):
- top-level: `schema_version`, `brief_id`, `aspect_ratio`, `global_style`, `scenes`
- 각 scene: `scene_idx`, `label`, `duration_s`, `visual_hint_ko`, `image_prompt`

**규약**:
- `scenes[].scene_idx` 는 `script.md` 의 `## Scene N` 과 **반드시 1:1 일치** (씬 누락/추가 모두 위반)
- `scenes` 배열 순서는 `scene_idx` 오름차순
- `image_prompt` 는 영어, 빈 문자열·공백만 불허
- `aspect_ratio` 는 `"9:16"` 또는 `"16:9"` (POC 한정)
- `visual_hint_ko` 는 추적·디버그용 원본 보존. 다운스트림(Stage 5) 이 무시해도 무방

### 3.4 `meta.json` 스키마

```json
{
  "brief_id": "주식-투자--20260508-083540",
  "yt_storyboarder_version": "0.1.0",
  "generated_at": "2026-05-08T10:30:00Z",
  "script_hash": "sha256:abc...",
  "scene_count": 6,
  "target_length_s": 55,
  "target_type": "short",
  "aspect_ratio": "9:16",
  "cache_hit": false,
  "retry_count": 0
}
```

### 3.5 stdout 요약

```
🎨 Stage 4 시작 — input: output/stage2/주식-투자--20260508-083540/script.md
   brief_id: 주식-투자--20260508-083540
   씬 수:   6 · target_type: short · aspect_ratio: 9:16

🤖 Claude CLI 호출 중... ✓ (cache_hit=False, retry=0)
✅ JSON 검증 통과 — global_style + 6 scenes

📋 결과 요약:
   global_style:  Cinematic financial news aesthetic, dark navy and crimson palette ...
   scenes:        6 (모두 image_prompt 포함)

💾 Saved: output/stage4/주식-투자--20260508-083540/
   ├── storyboard.json    ← 열어보고 OK 면 Stage 5 로
   ├── meta.json
   └── inputs/script_snapshot.md
```

캐시 hit 시:
```
🤖 Claude CLI 호출 중... ✓ (cache_hit=True, retry=0)
```

retry 후 성공 시:
```
🤖 Claude CLI 호출 중... ✓ (cache_hit=False, retry=1)
⚠️ 1회차 응답이 형식 위반(<reason>) — 재시도 후 성공
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] script.md 입력
       ↓
[2] script 파싱 (extract.py)
       traceability 헤더 → brief_id, yt_scriptwriter_version
       영상 메타 코멘트  → target_length_s, target_type, style_tone
       씬 헤더 + 메타     → scenes=[{idx, label, duration_s, visual_hint, body}, ...]
       파싱 실패 시 stderr + exit 1
       ↓
[3] 캐시 확인 (script_hash 단일 키)
       --no-cache → skip
       hit  → storyboard.json + meta(cache_hit=True) 재사용
       miss → 다음 단계
       ↓
[4] Claude CLI oneshot (generate.py)
       prompts/system.md + prompts/user.md.tmpl(scenes 채움)
       claude -p ... → stdout 캡처
       응답에서 <output>...</output> 마커 안 JSON 추출 (OutputMarkerError 시 retry 1회)
       ↓
[5] JSON 형식 검증 (validate.py)
       필수 키, scene_idx 1:1 일치, 빈 image_prompt 금지
       위반 시 (StoryboardFormatError) retry 1회 — 그래도 실패면 exit 2
       ↓
[6] 결과 저장 (output.py)
       output/stage4/<brief_id>/{storyboard.json, meta.json, inputs/script_snapshot.md}
       ↓
[7] stdout 요약 + exit 0
```

### 4.2 디렉토리 구조

```
src/yt_storyboarder/
├── __init__.py             # __version__ = "0.1.0"
├── cli.py                  # entry point + 오케스트레이션
├── config.py               # VERSION, 캐시 TTL/경로/네임스페이스, 정규식, 모델명 등 상수
├── extract.py              # script.md → ScriptDoc 데이터클래스
├── generate.py             # Claude CLI subprocess + 마커 추출 + 캐시 + retry
├── validate.py             # storyboard JSON 검증 (StoryboardFormatError)
├── output.py               # 디렉토리 생성 + 파일 저장
└── prompts/
    ├── system.md           # Claude system prompt — 한 → 영 production prompt 작성 규약
    └── user.md.tmpl        # ScriptDoc 을 채워 넣는 템플릿

tests/test_storyboarder/
├── __init__.py
├── test_extract.py
├── test_generate.py        # Claude CLI subprocess mock
├── test_validate.py
├── test_output.py
├── test_cli.py
├── test_e2e.py
└── fixtures/
    ├── script_sample.md          # 6씬짜리 mini Stage 2 산출물
    ├── claude_response_ok.txt    # <output>{...}</output> 형태의 정상 응답
    ├── claude_response_bad.txt   # 마커 누락 / JSON 깨진 응답 (retry 시뮬)
    └── storyboard_expected.json  # script_sample 에 대한 기대 출력
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 파이프라인 오케스트레이션, exit code 결정 | stdout/stderr, 파일 쓰기 |
| `config.py` | 상수 (VERSION, 캐시 TTL/경로, regex, Claude CLI 경로) | 없음 |
| `extract.py` | `script.md` → `ScriptDoc` (순수 함수) | 없음 |
| `generate.py` | Claude CLI subprocess 호출, 마커 추출, 캐시 read/write, retry | subprocess, 캐시 IO |
| `validate.py` | storyboard dict → 형식 검증 (예외 raise 또는 통과) | 없음 (순수) |
| `output.py` | 디렉토리 생성, JSON 직렬화, snapshot 복사 | 디스크 IO |

**원칙**: I/O 경계 (`generate.py`, `output.py`) 와 순수 로직 (`extract.py`, `validate.py`) 분리. 테스트 시 mock 경계가 명확.

**재사용**:
- `yt_scraper.cache.Cache` — SQLite TTL 캐시 (Stage 0~3 와 동일 활용)
- `yt_benchmarker.claude_runner.call_claude(prompt, timeout_s)` — Claude CLI subprocess wrapper (Stage 1·2 가 이미 재사용 중). 마커 추출·검증·retry 는 storyboarder 자체 로직으로 처리

**의존성 결합 회피**:
- `yt_scriptwriter.render` 의 `TRACEABILITY_PATTERN` 등 정규식·검증 로직은 **재사용하지 않고** `yt_storyboarder/config.py` 에 자체 복제. 모듈 간 디커플링 유지 (Stage 2 가 패턴 바꿔도 Stage 4 가 깨지지 않음). Claude CLI wrapper 같은 인프라성 helper 만 재사용, stage 별 의미 패턴은 자기 책임.

**새 외부 의존**: 없음 (Stage 2 와 동일하게 Claude CLI 만)

## 5. 핵심 로직 사양

### 5.1 `extract.py`

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class SceneEntry:
    scene_idx: int       # script.md 의 ## Scene N 의 N
    label: str           # "Hook" 등 라벨
    duration_s: int
    visual_hint_ko: str
    body: str            # 발화 본문 (Stage 4 는 직접 안 쓰지만 디버그/프롬프트에 활용)


@dataclass(frozen=True)
class ScriptDoc:
    brief_id: str
    yt_scriptwriter_version: str | None
    target_length_s: int
    target_type: str        # "short" | "long" | (그 외 → "long" fallback)
    style_tone: str
    title_line: str         # H1 한 줄
    scenes: list[SceneEntry]


class ScriptParseError(Exception): ...


def parse_script(markdown: str) -> ScriptDoc:
    """script.md → ScriptDoc.

    - 1줄: <!-- yt-scriptwriter@<ver> / brief: <id> / generated: <ts> -->
    - H1: # <제목>
    - 영상 메타: <!-- target_length_s: N, target_type: short, style_tone: ... -->
    - 씬: ## Scene N — <label> + <!-- duration_s: X, visual_hint: ... --> + 발화 본문

    파싱 실패 시 ScriptParseError(어느 단계에서 깨졌는지).
    """
```

**파싱 실패 케이스** (모두 `ScriptParseError`):
- 첫 줄이 traceability 패턴과 match 안 됨
- H1 없음
- 영상 메타 코멘트 없음 또는 필수 키(`target_length_s`, `target_type`, `style_tone`) 부족
- `## Scene N — label` 헤더 없음 (씬 0개)
- 씬 메타 코멘트(`duration_s`, `visual_hint`) 누락된 씬 존재
- `scene_idx` 가 1부터 연속이 아닌 경우

**aspect_ratio 도출** (extract 단계에서가 아니라 cli/output 단계에서):
```python
def aspect_for(target_type: str) -> str:
    return "9:16" if target_type == "short" else "16:9"
```

### 5.2 `generate.py`

```python
class OutputMarkerError(Exception): ...
class ClaudeCLIError(Exception): ...


def generate_storyboard(
    script_doc: ScriptDoc,
    *,
    cache,
    skip_cache: bool = False,
    claude_cli: str = "claude",
) -> tuple[dict, dict]:
    """ScriptDoc → (storyboard_dict, meta_extras).

    meta_extras keys:
      - script_hash: sha256 of script.md raw text (cli 가 주입)
      - cache_hit: bool
      - retry_count: 0 | 1
    """
```

**Claude CLI 호출** (Stage 1·2 패턴 재사용):
- 단일 prompt 텍스트 = `system.md` 본문 + `\n\n` + `user.md.tmpl` 을 ScriptDoc 으로 채운 결과
- `yt_benchmarker.claude_runner.call_claude(prompt, timeout_s=CLAUDE_TIMEOUT_S)` 호출 → stdout 텍스트 반환 (subprocess 는 `[claude, "-p", prompt]` 단일 인자)
- stdout 에서 `<output>(.*)</output>` 추출 (re.DOTALL) → JSON parse
- 추출 실패 시 `OutputMarkerError`, JSON 깨짐 시 `json.JSONDecodeError`, 검증 실패 시 `StoryboardFormatError` 모두 동일 retry 트리거

**캐시**:
- key: `sha256(script.md raw bytes)` — script 가 같으면 입력 동일 → 같은 결과 기대
- value: `{"storyboard": {...}, "scene_count": N}` (JSON 직렬화)
- TTL: 7일
- skip_cache=True 면 read·write 모두 skip (강제 재호출, 결과는 저장 안 함)

**retry 정책**:
- `OutputMarkerError` (마커 추출 실패) → 1회 retry
- `json.JSONDecodeError` (JSON 깨짐) → 1회 retry
- `StoryboardFormatError` (검증 실패) → 1회 retry
- retry 한 번에 grouped — 즉 마커 + JSON + 검증 통틀어 최대 1회 retry. 두 번째 실패 시 cli.py 가 exit 2

### 5.3 `validate.py`

```python
class StoryboardFormatError(Exception): ...


def validate_storyboard(
    data: dict,
    *,
    expected_scene_idxs: list[int],
    expected_aspect_ratio: str,
) -> None:
    """위반 시 StoryboardFormatError(이유) raise. 통과 시 반환값 없음."""
```

**검증 항목**:
1. top-level 필수 키: `schema_version`, `brief_id`, `aspect_ratio`, `global_style`, `scenes`
2. `aspect_ratio == expected_aspect_ratio`
3. `global_style` 은 비어있지 않은 str
4. `scenes` 는 list, 길이가 `len(expected_scene_idxs)` 와 일치
5. 각 scene 필수 키: `scene_idx`, `label`, `duration_s`, `visual_hint_ko`, `image_prompt`
6. `scenes[i].scene_idx` 는 `expected_scene_idxs[i]` 와 일치 (정렬 + 1:1)
7. 각 `image_prompt` 는 비어있지 않은 str (strip 후 길이 > 0)

`image_prompt` 가 영어인지에 대한 자동 검증은 하지 않는다 (false positive 우려 — 고유명사·약어가 한글로 섞일 수 있음). 영어 강제는 prompt(`system.md`) 차원에서 지시.

### 5.4 `output.py`

```python
def save_result(
    *,
    output_dir: Path,
    brief_id: str,
    storyboard: dict,
    meta: dict,
    script_md_text: str,
) -> Path:
    """output_dir/<safe_brief_id>/ 에 storyboard.json, meta.json, inputs/script_snapshot.md 저장.

    safe_brief_id = re.sub(r"[^\w._-]", "_", brief_id)
    같은 brief_id 로 재실행 시 덮어쓴다.
    """
```

### 5.5 `cli.py` 오케스트레이션

```python
def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    script_text = _read_text_or_exit(args.script_path)              # exit 1
    script_doc  = _parse_or_exit(script_text)                       # exit 1
    script_hash = sha256(script_text.encode("utf-8")).hexdigest()
    cache       = Cache(args.cache_db, default_ttl=CACHE_TTL)
    storyboard, extras = _generate_or_exit(script_doc, cache,       # exit 2
                                           skip_cache=args.no_cache)
    meta = _build_meta(script_doc, script_hash, extras)
    out  = save_result(...)
    _print_summary(...)
    return 0
```

## 6. 캐싱

`yt_scraper.cache.Cache` 재사용.

```python
# yt_storyboarder/config.py
CACHE_DB_PATH       = Path("data/stage4_cache.db")
CACHE_NAMESPACE     = "storyboard_oneshot"
CACHE_TTL           = timedelta(days=7)
```

| Namespace | Key | Value |
|---|---|---|
| `storyboard_oneshot` | `<script_hash>` | `{"storyboard": {...}, "scene_count": N}` |

**효과**:
- 같은 `script.md` 재실행 → 즉시 재사용 (cache_hit=True)
- script.md 한 글자만 바뀌면 → miss (script_hash 변경) → 새로 호출
- `--no-cache` 시 read·write 모두 skip

**디스크 사용**: storyboard.json 은 KB 단위라 SQLite 부담 없음 (audio bytes 처럼 별도 파일 분리 불필요).

## 7. 에러 처리

> **retry 1회 통합 정책**: 아래 표의 "retry 1회"는 모두 같은 하나의 retry 슬롯을 가리킨다. 한 호출의 결과 처리(마커 추출 → JSON parse → 검증) 중 어느 단계에서 실패하든 retry 1회를 소진하고, 두 번째 호출에서 다시 실패하면 그 시점에 exit 2. retry 가 단계별로 누적되지 않는다.

| 상황 | 대응 | exit |
|---|---|---|
| script.md 파일 없음 | stderr (경로 출력) + 종료 | 1 |
| script.md 파싱 실패 (`ScriptParseError`) | stderr (어느 패턴이 깨졌는지) + 종료 | 1 |
| 씬 0개 | `ScriptParseError` 로 처리 | 1 |
| Claude CLI 실행 실패 (`FileNotFoundError`) | "claude CLI 가 PATH 에 있어야 합니다" + 종료 | 1 |
| Claude CLI subprocess non-zero exit | stderr 일부 출력 + retry 1회 → 실패 시 종료 | 2 |
| `OutputMarkerError` (마커 누락) | retry 1회 → 실패 시 종료 | 2 |
| `json.JSONDecodeError` | retry 1회 → 실패 시 종료 | 2 |
| `StoryboardFormatError` (필수 키/씬수/빈 prompt) | retry 1회 → 실패 시 종료 | 2 |
| `--output-dir` 쓰기 권한 없음 | 명확한 메시지 + 종료 | 1 |

**retry 정책**: 마커 + JSON 파싱 + 검증을 **묶어서 1회 retry**. 즉 동일 호출이 두 번 실패하면 그 회차에서 어떤 단계가 깨졌든 exit 2.

## 8. 테스트 전략

### 8.1 단위 테스트

- **`test_extract.py`** — 정상 script.md / traceability 누락 / H1 누락 / 영상 메타 누락 / 씬 0개 / scene_idx 불연속 / 멀티 라인 발화
- **`test_generate.py`** — Claude CLI subprocess **mock** (정상 응답 / 마커 누락 / JSON 깨짐 / non-zero exit), 마커 추출 정규식, 캐시 hit/miss/write, retry 동작 (1회 후 성공·실패 둘 다)
- **`test_validate.py`** — 필수 키 누락 / 빈 image_prompt / scene_idx mismatch / 씬 수 불일치 / aspect_ratio 불일치 / 모두 정상
- **`test_output.py`** — `tmp_path` 에 저장 후 디렉토리 트리 검증 (storyboard.json + meta.json + inputs/script_snapshot.md), 같은 brief_id 재호출 시 덮어쓰기
- **`test_cli.py`** — argparse 정상 / 필수 인자 누락 / `--no-cache` / `--cache-db` override / `--output-dir` 권한 없음

### 8.2 통합 테스트 (`test_e2e.py`)

전체 파이프라인 (Claude CLI 모킹) — 케이스:
- 정상 흐름: `script_sample.md` → `storyboard.json` + `meta.json` + `inputs/script_snapshot.md` 생성, 모든 씬에 `image_prompt` 채워짐
- `--no-cache` 동작 (캐시 read·write 안 함)
- 캐시 hit (두 번째 호출이 Claude CLI 안 부름 — subprocess mock call_count 검증)
- 형식 위반 → 1회 retry → 성공
- 형식 위반 → 1회 retry → 실패 → exit 2
- 마커 누락 → retry → 성공
- script.md 파일 없음 → exit 1
- script.md 파싱 실패 → exit 1
- Claude CLI 미설치 (`FileNotFoundError`) → exit 1

### 8.3 수동 통합 테스트 (plan 마지막 단계)

실제 Stage 2 산출물로 1회 실행:
```bash
yt-storyboarder output/stage2/주식-투자--20260508-083540/script.md
```

검증:
- 6씬 모두 `image_prompt` 채워짐
- `global_style` 이 brief 의 톤과 부합 (다크 네이비 + 크림슨 등)
- `aspect_ratio == "9:16"` (target_type=short 이므로)
- `image_prompt` 가 영어로 작성되었는지 시각 검증 (한국어 단어 다수 섞이면 prompts 보강 검토)
- 두 번째 실행 시 cache_hit=True

## 9. 비용 영향

- **Claude CLI**: Claude Code 구독에 포함 → 추가 API 비용 없음 (Stage 1·2 와 동일).
- 향후 Anthropic SDK 직접 호출로 전환 시 추정: Sonnet 기준 input ~3K tokens (script.md + system prompt) + output ~2K tokens (storyboard JSON) → run 당 약 $0.03-0.05.

대량 운영 시 캐시 적중률이 비용 결정. 동일 script 재실행 시 0원.

## 10. 향후 확장 (이 spec 범위 외)

- **씬 분할 (씬당 N샷)** — `duration_s` 기반 자동 분할 또는 Claude 가 시각 비트 수 판단. JSON 스키마는 미리 `scenes[].shots[]` 배열 구조로 두고 POC 는 길이 1 고정도 가능 (지금은 단순화 위해 제외)
- **차트/타임라인 데이터 자산 타입** — `asset_type=image|chart|timeline` 분기. chart 는 Claude 가 데이터(라벨, 값) 추출 → Stage 6 Remotion 컴포넌트가 코드로 렌더
- **비디오 클립 프롬프트** — 씬 단위 `video_prompt` 추가, Stage 5 가 분기 (Veo3/Runway/Kling)
- **한글 텍스트 오버레이 분리** — visual_hint 안의 자막·박스 지시를 `text_overlay_ko` 필드로 추출 → Stage 6 Remotion 이 텍스트 레이어로 합성
- **캐릭터/배경 일관성** — IP-Adapter / LoRA / reference image 활용. brief 의 character description 이 도입되어야 의미 있음
- **다중 aspect_ratio** — 1:1 (Reels), 4:5 (Instagram), 21:9 (Cinema) 등
- **Stage 2 의 brief 통합** — brief.json 의 audience, hook_pattern, thumbnail_concept 까지 받아 더 fine-grained 한 프롬프트

## 11. 다음 단계

이 spec 승인 후, `writing-plans` skill 을 통해 구체적인 구현 plan 을 작성한다 (`docs/plans/2026-05-08-stage4-storyboarder.md`).
