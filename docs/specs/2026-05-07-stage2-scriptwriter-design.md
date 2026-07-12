# Stage 2 설계: 대본 작성기 (`yt-scriptwriter`)

**작성일**: 2026-05-07
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 2단계 — Stage 1의 brief.json을 받아 씬 단위 마크다운 대본을 생성

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [Stage 1 설계](2026-05-07-stage1-benchmarker-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

Stage 1이 생성한 다음 영상 brief (`brief.json`)를 입력으로 받아, 사람이 검수 가능하고 Stage 3·4·7이 그대로 받아 쓸 수 있는 **씬 단위 마크다운 대본** (`script.md`)을 생성한다.

후속 단계 (이 spec 범위 외):
- Stage 3: script.md → audio.mp3 + subtitles.srt (TTS)
- Stage 4: script.md → 씬 + 이미지 프롬프트 JSON (스토리보드)
- Stage 7: brief + script.md → 썸네일 PNG

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 기본 흐름 | **사람 검수 포함** (script.md draft → 사람 수정 → Stage 3·4·7) | POC 단계 LLM 출력 품질 디버깅에 가장 빠름. Stage 1 brief.md 검수 패턴과 일관성 |
| 출력 형식 | **씬 단위 마크다운 + 마크다운 주석 메타** | 사람 검수 친화. SSML 변환은 Stage 3 책임 (단계별 책임 분리) |
| 생성 전략 | **one-shot** (claude CLI 1회 호출로 전체 대본 생성) | POC 단순성 우선. 8분 (~1200자) 한국어 대본은 1회 호출로 충분 |
| 확장 인터페이스 | `generate_script(brief) -> (markdown, meta)` 함수 시그니처로 분리 | 추상 클래스 없이 향후 `per_scene` / `hybrid` strategy 추가 가능 (cli flag 분기) |
| LLM 호출 방식 | **Claude CLI** (`claude -p`) — `yt_benchmarker.claude_runner` 재사용 | 통일성. 이미 검증된 wrapper |
| 검수 워크플로 | **단순 파일 수정** (script.md 직접 수정, 별도 approval 단계 없음) | POC 가벼움. Stage 3는 그 파일 그대로 읽음 |
| 패키지 위치 | `src/yt_scriptwriter/` (yt_scraper, yt_benchmarker와 같은 src/) | 단계별 책임 명확. 향후 모노레포 분리 디딤돌 |
| 캐시 | `yt_scraper.cache.Cache` 재사용 + 별도 DB 파일 (`data/stage2_cache.db`) | 단계별 격리. Stage 1과 동일 패턴 |
| 프롬프트 관리 | 별도 `.md` 파일로 분리 (`prompts/`) | 반복 튜닝 쉬움. 코드와 분리. Stage 1 패턴 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-scriptwriter <brief_json_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<brief_json_path>` | (필수) | Stage 1이 생성한 brief.json 경로 |
| `--output-dir <DIR>` | `output/stage2/` | 결과 저장 위치 |
| `--strategy <S>` | `oneshot` | 생성 전략. POC는 `oneshot` 만 구현. 향후 `per_scene`, `hybrid` 추가 가능 |
| `--no-cache` | (off) | 모든 캐시 무시 |
| `--cache-db <PATH>` | `data/stage2_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage2/<brief_id>/
├── script.md              # ← 사람 검수 대상 + Stage 3·4·7 입력
├── meta.json              # 실행 메타데이터
└── inputs/
    └── brief_snapshot.json  # 디버깅 보존용 brief 복사본
```

`<brief_id>` 형식은 brief.json의 `brief_id` 필드 그대로 사용 (예: `ai-news-20260507-103000`).

### 3.3 script.md 형식

```markdown
<!-- yt-scriptwriter@v0.1.0 / brief: ai-news-20260507-103000 / generated: 2026-05-07T11:00:00Z -->

# GPT-5는 정말 출시될까? 5가지 핵심 정황

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 + 약간의 음모론 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 + 빨간 X자 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: AI 뉴스 콜라주 -->

OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 — 오늘 그 5가지 정황을 정리합니다.

## Scene 3 — Body 1: 정황 1~2
<!-- duration_s: 120, visual_hint: 내부 leak 캡처, Sam Altman 인터뷰 클립 -->

첫번째 정황은 ...

## Scene N — Conclusion + CTA
<!-- duration_s: 60, visual_hint: 화면 분할 — 본인 얼굴 + 댓글 창 -->

여기까지 들으셨다면 ...
댓글로 본인의 GPT-5 출시일 예측 남겨주세요.
```

**형식 규약**:
- **파일 첫 줄**: 트레이서빌리티 주석 — `yt-scriptwriter@<version> / brief: <id> / generated: <iso8601>`
- **`# H1`**: `brief.video_proposal.title_primary` 그대로
- **H1 직후 주석**: 영상 단위 메타 — `target_length_s`, `target_type`, `style_tone`
- **씬 헤더**: `## Scene N — <section_name>` (section_name은 brief.structure[].section)
- **씬 헤더 다음 라인**: 씬 메타 주석 — `<!-- duration_s: ..., visual_hint: ... -->` (헤더 바로 다음 라인 고정. 한 줄 띄지 않음)
- **본문**: 자연스러운 한국어. 줄바꿈은 호흡 단위
- **마크다운 주석 `<!-- ... -->`**: 사람 검수 시 마크다운 렌더에 안 보임 + Stage 3·4가 정규식으로 추출 가능

### 3.4 meta.json schema

```json
{
  "brief_id": "ai-news-20260507-103000",
  "generated_at": "2026-05-07T11:00:00Z",
  "yt_scriptwriter_version": "0.1.0",
  "strategy": "oneshot",
  "duration_seconds_sum": 488,
  "scene_count": 6,
  "char_count": 1247,
  "target_length_s": 480,
  "length_delta_pct": 1.7,
  "cache_hit": false,
  "input_hash": "sha256:abc123..."
}
```

### 3.5 stdout 요약

```
🎬 Stage 2 시작 — input: ai-news-20260507-103000/brief.json
   제목:  GPT-5는 정말 출시될까? 5가지 핵심 정황
   목표:  long form, 480s, 차분한 정보 전달 톤

🤖 대본 생성 중 (oneshot)... ✓ (6개 씬, 1247자, cache_hit=False)

📋 Script 요약:
   씬 수:  6개 (Hook · Intro · Body 1~3 · CTA)
   길이:  488s (target 480s, +1.7%)
   글자:  1247자

💾 Saved: output/stage2/ai-news-20260507-103000/
   ├── script.md      ← 검수하고 다듬은 뒤 Stage 3로 넘기세요
   ├── meta.json
   └── inputs/brief_snapshot.json
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] brief.json 입력
       ↓
[2] brief 유효성 검사 (필수 필드 존재)
       ↓
[3] 캐시 확인 (input hash 기반)
       --no-cache → skip
       hit       → 결과 사용
       miss      → 다음 단계
       ↓
[4] Strategy 선택 (--strategy 플래그)
       oneshot (POC) → generate_oneshot
       per_scene     → (향후) generate_per_scene
       hybrid        → (향후) generate_hybrid
       ↓
[5] Claude CLI 호출
       prompts/system.md + user.md.tmpl 렌더 → claude -p
       응답에서 <output>...</output> 마커 안 마크다운 추출
       ↓
[6] script.md 렌더 (헤더 주석 추가, 형식 검증)
       ↓
[7] 결과 저장 + meta.json + 캐시 write + stdout 요약
```

### 4.2 디렉토리 구조

```
src/yt_scriptwriter/
├── __init__.py
├── cli.py                 # argparse 진입점
├── config.py              # TTL, 기본값, version 상수
├── generate.py            # generate_script(brief) -> (markdown, meta)
├── render.py              # script.md 마크다운 렌더 (헤더 주석 + 형식 검증)
├── prompts/
│   ├── system.md
│   └── user.md.tmpl
└── output.py              # 디렉토리 생성 + 파일 저장 + meta.json

tests/test_scriptwriter/
├── __init__.py
├── test_generate.py       # generate_script (claude mock)
├── test_render.py         # render 단위 (헤더 주석, 마크다운 검증)
├── test_output.py         # 파일 저장 + meta.json
├── test_cli.py            # CLI 인자 파싱
├── test_e2e.py            # 전체 파이프라인 (claude mock)
└── fixtures/
    ├── brief_sample.json
    └── claude_response_sample.md
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 파이프라인 오케스트레이션 | 표준 입출력, 파일 쓰기 |
| `config.py` | TTL, 기본값, version 상수 | 없음 |
| `generate.py` | brief → 마크다운 텍스트 + meta dict | claude_runner 호출 (subprocess) |
| `render.py` | 마크다운 헤더 주석 추가, 형식 검증 | 없음 (순수) |
| `output.py` | 디렉토리 생성, 파일 저장, meta.json 직렬화 | 디스크 IO |

**원칙**: 의존성 주입을 받아 순수 함수처럼 동작. 부수효과 (subprocess, 디스크) 격리.

**재사용 (yt_benchmarker에서 import)**:
- `yt_benchmarker.claude_runner.call_claude` — Claude CLI subprocess wrapper
- `yt_benchmarker.claude_runner.ClaudeCliError` 등 예외 클래스
- `yt_scraper.cache.Cache` — SQLite TTL 캐시

## 5. 핵심 로직 사양

### 5.1 `generate.py`

```python
from typing import Literal

Strategy = Literal["oneshot", "per_scene", "hybrid"]

def generate_script(
    brief: dict,
    cache,                            # yt_scraper.cache.Cache
    strategy: Strategy = "oneshot",
    skip_cache: bool = False,
) -> tuple[str, dict]:
    """Generate a markdown script from a Stage 1 brief.

    Returns (markdown_text, meta).
    meta keys: brief_id, generated_at, yt_scriptwriter_version, strategy,
               duration_seconds_sum, scene_count, char_count,
               target_length_s, length_delta_pct, cache_hit, input_hash.
    """
```

**캐시 키**: `script:<strategy>:<input_hash>` — `input_hash` = brief 의 정렬된 JSON 직렬화 SHA256.

**TTL**: 7일. 동일 brief + 동일 strategy면 동일 결과를 재현 (creative하지만 이전 출력 재사용도 의미 있음).

### 5.2 프롬프트 구성

`prompts/system.md`:
- 역할: "당신은 YouTube 영상 대본 작가다."
- 입력 설명: brief 의 어떤 필드가 무엇을 의미하는지
- 출력 형식 강제:
  - 씬 단위 마크다운 (`## Scene N — <section_name>`)
  - 씬 메타 주석 (`<!-- duration_s: ..., visual_hint: ... -->`)
  - 본문 자연스러운 한국어
  - 응답 마지막에 `<output>...</output>` 마커로 감싸기

`prompts/user.md.tmpl`:
- brief.json 직렬화 + 제목 + 훅 + structure[] + style_tone + key_talking_points
- 출력 예시 1개 (3.3 섹션의 sample 일부)
- 길이 가이드: target_length_seconds → "한국어 1초 ≈ 4~5자 가정으로 ~X자 내외"

**모델 선택**: Claude CLI 의 현재 설정 모델 사용. CLI 옵션으로 명시적 선택 가능 여부는 추후 `claude --help`로 확인 (Stage 1과 동일 정책).

### 5.3 길이 제어

- prompt 안에 명시적 가이드: "한국어 발화 속도는 1초 ≈ 4~5자. target X초면 ~4X~5X자가 적절."
- 절대 정확 X — 검수에서 사람이 마무리.
- meta.json 의 `length_delta_pct` 로 목표 대비 ±%를 계산해 사용자가 조정 판단.

### 5.4 Strategy 인터페이스 (확장 길)

`generate_script`는 단일 함수지만 `strategy` 파라미터로 분기:

```python
def generate_script(brief, cache, strategy="oneshot", skip_cache=False):
    if strategy == "oneshot":
        return _generate_oneshot(brief, cache, skip_cache)
    raise NotImplementedError(f"strategy={strategy} 아직 미구현")
```

향후 `_generate_per_scene` 또는 `_generate_hybrid` 추가 시 dispatch 만 늘리면 됨. 추상 클래스 도입은 첫 구현체가 둘 이상이 될 때.

### 5.5 마크다운 검증 (`render.py`)

생성된 마크다운이 형식 규약을 지키는지 확인:
- 첫 줄이 트레이서빌리티 주석인지
- `# H1` 이 정확히 1개인지
- `## Scene N` 헤더가 brief.structure[] 와 같은 개수인지
- 각 씬 헤더 다음에 메타 주석이 있는지

검증 실패 시 `ScriptFormatError` 발생 → cli에서 재시도 1회.

## 6. 캐싱

`yt_scraper.cache.Cache` 클래스 그대로 import. 별도 DB 파일.

```python
# yt_scriptwriter/config.py
CACHE_DB_PATH = Path("data/stage2_cache.db")

CACHE_TTL = {
    "script_oneshot": timedelta(days=7),
}
```

**캐시 키 규약**:
- `script:oneshot:<input_hash>` → `{markdown: str, meta: dict}` 직렬화

향후 strategy 추가 시: `script:per_scene:<input_hash>`, `script:hybrid:<input_hash>`.

## 7. 에러 처리

| 상황 | 대응 | exit code |
|---|---|---|
| brief.json 파일 없음/형식 오류 | stderr 메시지 + 종료 | 1 |
| brief.json 필수 필드 누락 (`video_proposal`, `structure` 등) | 누락 필드 명시 + 종료 | 1 |
| Claude CLI 미설치/PATH 부재 | "claude" 명령어 not found 메시지 + 종료 | 1 |
| Claude CLI timeout | 1회 재시도, 그래도 실패 시 종료 | 2 |
| Claude CLI 비정상 종료 | stderr 일부와 함께 종료 | 2 |
| `<output>` 마커 없음 | 1회 재시도 (강화 prompt), 실패 시 raw response를 meta.json에 기록 후 종료 | 2 |
| 마크다운 형식 검증 실패 | 1회 재시도, 실패 시 raw markdown을 meta.json에 기록 후 종료 (사용자가 보고 수동 수정 가능) | 2 |
| `output_dir` 쓰기 권한 없음 | 명확한 메시지 + 종료 | 1 |

## 8. 테스트 전략

### 8.1 단위 테스트

- `generate.py`: 캐시 hit/miss, claude_runner mock, strategy dispatch (oneshot 외 NotImplementedError)
- `render.py`: 헤더 주석 포맷, 형식 검증 (정상 / 첫 줄 누락 / H1 누락 / 씬 개수 불일치)
- `output.py`: 디렉토리 생성, JSON 직렬화, brief snapshot 저장
- `cli.py`: argparse, 잘못된 인자 처리

### 8.2 통합 테스트 (`test_e2e.py`)

- brief fixture → 전체 파이프라인 → script.md + meta.json 생성 (Claude CLI mocked)
- `--no-cache` 동작 (캐시 우회)
- 캐시 hit 케이스 (두 번째 호출 시 LLM 미호출)
- 형식 검증 실패 후 재시도 (강화 prompt 동작)
- brief 필수 필드 누락 케이스

### 8.3 수동 통합 테스트

실제 Stage 1 brief.json + 실제 `claude` CLI로 1회 실행 (사용자 수동, plan 마지막 단계).

## 9. 비용 / Quota 영향

- **YouTube Data API quota**: 영향 없음 (Stage 2는 외부 API 호출 없음)
- **Claude 호출**: 1회 / 영상 (oneshot). Claude Code 구독으로 통합 — 별도 비용 추적 불필요.
- 추정 토큰: 입력 brief ~3K + 시스템/사용자 프롬프트 ~1K + 출력 마크다운 ~4K ≈ 8K tokens / 영상.

## 10. 향후 확장 (이 spec 범위 외)

- **per_scene strategy**: brief.structure[] 의 각 씬을 별도 LLM 호출로 생성. 씬당 캐시 + `--regen-scene N` 같은 부분 재생성 가능.
- **hybrid strategy**: 1차 outline 생성 → 씬별 expansion. 일관성 + 디테일 균형.
- **검수 자동화**: 생성된 script.md의 길이/구조 자동 점검. target 대비 ±20% 초과 시 사용자에게 경고.
- **Human-in-the-loop 강화**: `yt-scriptwriter approve <path>` 명령으로 검수 완료 마킹 + 다음 단계 자동 트리거.
- **다국어 지원**: 영어 / 일본어 등 언어별 길이 가이드 분기 (한국어 4~5자/초 ≠ 영어 ~2단어/초).
- **TTS 친화 후처리**: 사람 검수 후 별도 변환 단계로 SSML 생성 (Stage 3 책임).

## 11. 다음 단계

이 spec 승인 후, `writing-plans` skill을 통해 구체적인 구현 plan을 작성한다.
