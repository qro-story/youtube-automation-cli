# Stage 1 설계: 벤치마킹 분석기 (`yt-benchmarker`)

**작성일**: 2026-05-07
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 1단계 — Stage 0의 viral 후보를 LLM으로 분석해 다음 영상 brief 생성

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

Stage 0이 생성한 viral 후보 30개 (`output/<query>__<ts>.json`)를 입력으로 받아, **LLM 기반 패턴 분석**을 통해 Stage 2(대본 작성)가 그대로 받아 쓸 수 있는 **다음 영상 brief**를 생성한다.

후속 단계 (이 spec 범위 외):
- Stage 2: brief.json → 대본 작성
- Stage 3 이후: 음성, 스토리보드, 이미지/영상, 썸네일, 업로드

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 결과물 종류 | **다음 영상 brief 생성** (옵션 B) | 자동화 끊김 방지. Stage 2가 그대로 받아 대본 가능 |
| LLM 호출 방식 | **Claude CLI** (`claude -p`) | API key 관리 불필요. Claude Code 구독 활용 |
| 입력 데이터 범위 | **메타데이터 + 자막** 기본, **`--with-comments`로 댓글 추가** | 핵심 신호(훅·구성)는 자막에서. 댓글은 옵션 |
| 분석 전략 | **Two-Pass**: 패턴 추출 → Brief 생성 | 디버깅 용이, 중간 산출물 캐시 가능 |
| 패키지 위치 | **`src/yt_benchmarker/`** (Stage 0의 yt_scraper와 별개 패키지, 같은 src/) | 단계별 책임 명확. 향후 모노레포 분리 디딤돌 |
| 캐시 | `yt_scraper.cache.Cache` 재사용 + 별도 DB 파일 (`data/stage1_cache.db`) | 같은 monorepo 내 import. 단계별 격리 |
| 프롬프트 관리 | 별도 `.md` 파일로 분리 (`prompts/`) | 반복 튜닝 쉬움. 코드와 분리 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-benchmarker <stage0_json_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<stage0_json_path>` | (필수) | Stage 0이 생성한 JSON 파일 경로 |
| `--with-comments` | (off) | 영상별 top 댓글 가져와서 분석에 포함 |
| `--top <N>` | 입력 JSON의 candidates 수 (보통 30) | 상위 N개만 분석 |
| `--max-comments-per-video <N>` | 15 | 영상당 가져올 top 댓글 개수 (likeCount 기준) |
| `--output-dir <DIR>` | `output/stage1/` | 결과 저장 위치 |
| `--skip-pass1` | (off) | 기존 `patterns.json` 재사용, Pass 2만 재실행 |
| `--no-cache` | (off) | 모든 캐시 무시 |
| `--cache-db <PATH>` | `data/stage1_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage1/<query_safe>__<timestamp>/
├── patterns.json     # Pass 1 출력 (패턴 + 아웃라이어 인사이트)
├── brief.json        # Pass 2 출력 — Stage 2의 입력
├── brief.md          # 사람이 읽는 마크다운 리포트
├── meta.json         # 실행 메타데이터
└── inputs/           # 디버깅 보존
    ├── transcripts.json   # 30개 영상 자막
    └── comments.json      # 댓글 (--with-comments일 때만)
```

`<query_safe>__<timestamp>` 형식은 Stage 0 입력 파일명에서 그대로 추출 (예: `AI_뉴스__20260507_103000`).

### 3.3 brief.json schema (Stage 2의 입력 계약)

```json
{
  "brief_id": "ai-news-20260507-103000",
  "generated_at": "2026-05-07T10:30:00Z",
  "source_query": "AI 뉴스",
  "source_candidates": 30,

  "video_proposal": {
    "title_primary": "GPT-5는 정말 출시될까? 5가지 핵심 정황",
    "title_alternatives": [
      "OpenAI가 숨기는 GPT-5 출시일의 비밀",
      "GPT-5 출시일 추적, 이건 못 막는다"
    ],
    "hook_first_5s": "지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.",
    "topic_angle": "GPT-5 출시 루머 정리가 아니라, '왜 OpenAI가 의도적으로 미루는가'에 초점",
    "target_length_seconds": 480,
    "target_type": "long",
    "style_tone": "차분한 정보 전달 + 약간의 음모론 톤",
    "thumbnail_concept": "GPT-5 로고 + 빨간 X자 + 충격받은 표정 클로즈업",
    "cta": "댓글로 본인의 GPT-5 출시일 예측 남기기"
  },

  "structure": [
    {"section": "Hook", "duration_s": 8, "content": "..."},
    {"section": "Intro", "duration_s": 30, "content": "..."},
    {"section": "Body 1: 정황 1~2", "duration_s": 120, "content": "..."},
    {"section": "Body 2: 정황 3~4", "duration_s": 120, "content": "..."},
    {"section": "Body 3: 정황 5", "duration_s": 90, "content": "..."},
    {"section": "Conclusion + CTA", "duration_s": 60, "content": "..."}
  ],

  "key_talking_points": [
    "OpenAI 내부 leak이 시사하는 출시 시그널",
    "Sam Altman의 최근 인터뷰에서 발견되는 미묘한 변화"
  ],

  "analysis": {
    "patterns_observed": [
      "이 niche의 viral 영상은 평균 8분, 훅 길이 평균 7초",
      "제목에 숫자 포함 비율 73%"
    ],
    "top_outlier_insights": [
      {
        "video_id": "abc123",
        "title": "...",
        "why_it_worked": "구독자 477명 채널이 1.4M views — 호기심 훅 + 짧은 길이의 시너지"
      }
    ],
    "what_to_avoid": [
      "단순 뉴스 나열형",
      "한국어 톤이 너무 격앙되면 retention 떨어짐"
    ]
  },

  "metadata": {
    "captions_available": 25,
    "comments_analyzed": 0,
    "analyzed_videos": 30,
    "model_used": "claude-opus-4-7",
    "tokens_estimated": 95000
  }
}
```

### 3.4 stdout 요약

```
🎬 Stage 1 시작 — input: AI_뉴스__20260507_103000.json (30 candidates)

📥 자막 수집...                   25/30 OK, 5/30 fallback (자막 없음)
💬 댓글 수집은 옵션 — skip
🤖 Pass 1: 패턴 추출 중...        ✓ (94K tokens, 47s)
🤖 Pass 2: Brief 생성 중...       ✓ (12K tokens, 23s)

📋 Brief 요약:
   제목: GPT-5는 정말 출시될까? 5가지 핵심 정황
   훅:   "지금부터 5분 안에 알려드리는..."
   길이: 8분 (long form)
   톤:   차분한 정보 전달 + 약간의 음모론

💾 Saved: output/stage1/AI_뉴스__20260507_103000/
   ├── patterns.json   (Pass 1 결과)
   ├── brief.json      (Stage 2 입력용)
   ├── brief.md        (사람이 읽는 리포트)
   └── meta.json       (실행 정보)
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] Stage 0 JSON 입력
       ↓
[2] 자막 수집 (youtube-transcript-api)
       - 영상 30개 각각
       - 자막 부재 시 메타데이터 fallback
       - cache: 30일 TTL
       ↓
[3] (옵션) 댓글 수집 (--with-comments)
       - YouTube Data API commentThreads.list
       - 영상당 top N (기본 15, likeCount 기준)
       - cache: 6시간 TTL
       ↓
[4] Pass 1: 패턴 추출
       - Claude CLI 호출 #1
       - 입력: 30개 영상 데이터 (자막 + 메타 [+ 댓글])
       - 출력: patterns.json (공통 패턴 + 아웃라이어 인사이트)
       - cache key: 입력 데이터의 SHA256 해시
       - cache TTL: 7일
       ↓
[5] Pass 2: Brief 생성
       - Claude CLI 호출 #2
       - 입력: patterns.json + 원본 일부
       - 출력: brief.json + brief.md
       ↓
[6] 결과 저장 + stdout 요약
```

### 4.2 디렉토리 구조

```
src/yt_benchmarker/
├── __init__.py
├── cli.py                    # yt-benchmarker 진입점 (argparse)
├── config.py                 # TTL, claude 옵션, 기본값
├── transcripts.py            # 자막 수집 + 캐시
├── comments.py               # 댓글 수집 + 캐시 (YouTube API 활용)
├── claude_runner.py          # Claude CLI subprocess wrapper + JSON 추출
├── pass1_patterns.py         # 패턴 추출 호출
├── pass2_brief.py            # Brief 생성 호출
├── prompts/
│   ├── pass1_system.md       # Pass 1 system prompt
│   ├── pass1_user.md.tmpl    # Pass 1 user prompt template
│   ├── pass2_system.md
│   └── pass2_user.md.tmpl
└── output.py                 # 결과 저장 + 마크다운 렌더

tests/test_benchmarker/
├── test_transcripts.py
├── test_comments.py
├── test_claude_runner.py
├── test_pass1_patterns.py
├── test_pass2_brief.py
├── test_output.py
└── fixtures/
    ├── stage0_sample.json
    ├── transcript_sample.txt
    ├── pass1_response_sample.json
    └── pass2_response_sample.json
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 파이프라인 오케스트레이션 | 표준 입출력, 파일 쓰기 |
| `config.py` | TTL, 기본값, 프롬프트 경로 | 없음 |
| `transcripts.py` | video_id 리스트 → 자막 텍스트 dict | 네트워크 (youtube-transcript-api), 캐시 IO |
| `comments.py` | video_id 리스트 → top 댓글 dict | 네트워크 (YouTube API), 캐시 IO |
| `claude_runner.py` | 프롬프트 → Claude CLI 호출 → 응답 파싱 | subprocess |
| `pass1_patterns.py` | 입력 데이터 → patterns.json | claude_runner 호출 |
| `pass2_brief.py` | patterns + 원본 → brief.json | claude_runner 호출 |
| `output.py` | brief → JSON 저장 + brief.md 렌더 | 디스크 IO |

**원칙**: 각 모듈은 의존성 주입을 받아 순수 함수처럼 동작. 부수효과(네트워크, 디스크, subprocess)는 명확히 격리.

## 5. 핵심 로직 사양

### 5.1 자막 수집 (`transcripts.py`)

```python
def fetch_transcripts(
    video_ids: list[str],
    cache: Cache,
    languages: list[str] = ("ko", "en"),
) -> dict[str, str | None]:
    """Return {video_id: transcript_text or None}."""
```

**동작**:
1. 캐시 hit → 캐시 값 사용
2. 캐시 miss → `YouTubeTranscriptApi.get_transcript(video_id, languages=...)`
3. 자막 부재 (`NoTranscriptFound`, `TranscriptsDisabled`) → `None` 캐시
4. Rate limit 에러 → exponential backoff 1·2·4초, 최대 3회

**자막 텍스트 정제**: 타임스탬프 제거, 줄바꿈으로 단락 분리.

### 5.2 댓글 수집 (`comments.py`, `--with-comments`만)

```python
def fetch_comments(
    video_ids: list[str],
    youtube_client,    # yt_scraper의 YouTubeClient 재사용
    max_per_video: int = 15,
    cache: Cache,
) -> dict[str, list[dict]]:
    """Return {video_id: [{author, text, like_count, ...}, ...]}."""
```

**동작**:
1. 캐시 hit → 사용 (TTL 6시간)
2. 캐시 miss → `commentThreads.list(part="snippet", videoId=..., order="relevance", maxResults=max_per_video)`
3. 댓글 비활성화 (`commentsDisabled`) → 빈 리스트 캐시
4. quota 1 unit per call

**Stage 0의 `YouTubeClient` 재사용** (`yt_scraper.api.client`에서 import).

### 5.3 Claude CLI 호출 (`claude_runner.py`)

```python
import subprocess, json, re

class ClaudeCliError(RuntimeError): pass
class ClaudeOutputParseError(RuntimeError): pass

def call_claude(prompt: str, timeout_s: int = 300) -> str:
    """Run `claude -p <prompt>` and return stdout."""
    result = subprocess.run(
        ["claude", "-p", prompt],
        capture_output=True, text=True, timeout=timeout_s,
    )
    if result.returncode != 0:
        raise ClaudeCliError(f"claude exited {result.returncode}: {result.stderr[:500]}")
    return result.stdout

def extract_json(response: str) -> dict:
    """Extract JSON from <output>...</output> markers."""
    match = re.search(r"<output>\s*(.+?)\s*</output>", response, re.DOTALL)
    if not match:
        raise ClaudeOutputParseError("No <output> JSON markers found")
    return json.loads(match.group(1))

def call_claude_json(prompt: str, timeout_s: int = 300, retries: int = 1) -> dict:
    """Call Claude, expect JSON between <output> tags. Retry on parse error."""
    last_err = None
    last_response = None
    for attempt in range(retries + 1):
        try:
            response = call_claude(prompt, timeout_s)
            last_response = response
            return extract_json(response)
        except ClaudeOutputParseError as e:
            last_err = e
            prompt = (
                "Your previous response did not contain valid JSON between "
                "<output> and </output> tags. Please respond again with the "
                "exact requested format.\n\n" + prompt
            )
    # final failure: include last raw response in exception for debugging
    raise ClaudeOutputParseError(f"{last_err} | last_response: {last_response[:1000]!r}")
```

**프롬프트 형식 강제**:
- Pass 1과 Pass 2의 system prompt 끝에:
  > "Respond with a single valid JSON object between `<output>` and `</output>` tags. No other text."

**모델 선택**: Claude CLI의 현재 설정 모델 사용. CLI 옵션으로 명시적 선택 가능 여부는 `claude --help`로 추후 확인 (지금은 default 사용).

### 5.4 Pass 1: 패턴 추출 (`pass1_patterns.py`)

```python
def extract_patterns(
    candidates: list[dict],          # Stage 0 candidates
    transcripts: dict[str, str],     # video_id → transcript
    comments: dict[str, list[dict]] | None,  # None if --with-comments off
    cache: Cache,
) -> dict:
    """Return parsed patterns.json. Cached by input hash."""
```

**캐시 키**: 입력 데이터(candidates + transcripts + comments)의 직렬화된 SHA256 해시.

**프롬프트 (개념적)**:
- System: "당신은 YouTube viral 영상 패턴 분석가다. 30개 영상 데이터를 보고 공통 패턴과 아웃라이어 인사이트를 추출한다."
- User: 30개 영상의 메타+자막+(옵션 댓글) 직렬화 + 출력 schema 명시

**출력 (`patterns.json`)**:
```json
{
  "patterns_observed": [...],
  "top_outlier_insights": [...],
  "what_to_avoid": [...],
  "audience_signals": [...],   // 댓글 분석 시
  "topic_clusters": [...]
}
```

### 5.5 Pass 2: Brief 생성 (`pass2_brief.py`)

```python
def generate_brief(
    patterns: dict,                  # Pass 1 출력
    candidates: list[dict],          # 원본 (제목/썸네일 등 참조용)
    source_query: str,
    source_path: str,
) -> dict:
    """Return parsed brief.json."""
```

**캐시 안 함**: brief은 매번 새로 생성하는 게 자연스러움 (창의 작업). `--skip-pass1`로 Pass 1만 재사용.

**프롬프트 (개념적)**:
- System: "당신은 YouTube 영상 기획자다. 분석된 패턴을 바탕으로 다음 영상의 brief를 생성한다."
- User: patterns + 원본 일부 + 출력 schema (Q3 합의 형식)

## 6. 캐싱

`yt_scraper.cache.Cache` 클래스 그대로 import해서 사용. 별도 DB 파일.

```python
# yt_benchmarker/config.py
CACHE_DB_PATH = Path("data/stage1_cache.db")

CACHE_TTL = {
    "transcript":      timedelta(days=30),    # 자막 안정적
    "comments":        timedelta(hours=6),    # 댓글 변동
    "pass1_patterns":  timedelta(days=7),     # 결정적
}
```

**캐시 키 규약**:
- `transcript:<video_id>` → 자막 텍스트 (없으면 `null`)
- `comments:<video_id>:max15` → 댓글 리스트
- `pass1_patterns:<input_hash>` → patterns dict

## 7. 에러 처리

| 상황 | 대응 | exit code |
|---|---|---|
| Stage 0 JSON 형식 오류/파일 없음 | stderr 메시지 + 종료 | 1 |
| 자막 부재 (영상별) | fallback (메타데이터만), brief에 표시 | (계속) |
| `youtube-transcript-api` rate limit | exponential backoff 3회, 실패 시 fallback | (계속) |
| 댓글 비활성화 (영상별) | skip, brief에 표시 | (계속) |
| YouTube API quota 초과 (`--with-comments`) | 명확한 메시지 | 2 |
| Claude CLI 미설치/PATH 부재 | "claude" 명령어 not found 메시지 + 설치 안내 | 1 |
| Claude CLI timeout | 1회 재시도, 그래도 실패 시 종료 | 2 |
| Claude CLI 비정상 종료 | stderr 일부와 함께 종료 | 2 |
| Pass 1/2 JSON 파싱 실패 | 1회 재시도 (강화 프롬프트), 실패 시 raw response를 meta.json에 기록 후 종료 | 2 |

## 8. 테스트 전략

### 8.1 단위 테스트

- `transcripts.py`: 캐시 hit/miss, fallback (자막 부재)
- `comments.py`: 캐시 hit/miss, 비활성화 댓글 처리
- `claude_runner.py`:
  - subprocess mocking으로 정상 호출
  - JSON 파싱 (정상/실패)
  - 재시도 동작
  - timeout 처리
- `pass1_patterns.py`: 캐시 키 생성, 캐시 hit/miss, 호출 후 결과 캐시
- `pass2_brief.py`: 호출, 결과 검증
- `output.py`: 디렉토리 생성, JSON 저장, 마크다운 렌더

### 8.2 통합 테스트 (`test_e2e.py`)

- Stage 0 fixture JSON → 전체 파이프라인 → brief.json 생성 (Claude CLI mocked)
- `--with-comments` on/off 양쪽
- `--skip-pass1` 동작 (기존 patterns.json 재사용)
- 자막 일부 부재 케이스 (5/30 fallback)

### 8.3 수동 통합 테스트

실제 `claude` CLI + 실제 YouTube API로 1회 실행 (사용자 수동, plan 마지막 단계).

## 9. Quota 영향

`--with-comments` 사용 시:
- 영상당 1 unit (commentThreads.list)
- 30개 영상 = 30 units
- Stage 0의 ~480 units에 더해 일일 quota 부담 증가

자막은 `youtube-transcript-api`가 내부적으로 다른 엔드포인트 사용 (YouTube의 timedtext) — Data API quota 영향 **없음**.

## 10. 향후 확장 (이 spec 범위 외)

- **C 옵션 (썸네일 시각 분석)**: Claude CLI vision 지원 확인 후 Pass 1.5 추가
- **D 옵션 (댓글 클러스터링)**: 댓글 분석 별도 Pass로 분리
- **Brief 품질 자동 평가**: 생성된 brief을 다시 LLM으로 평가하는 메타 단계
- **Human-in-the-loop**: brief.md를 사람이 수정한 뒤 Stage 2로 전달하는 워크플로우
- **다국어 지원**: 자막 언어 priority CLI 옵션화

## 11. 다음 단계

이 spec 승인 후, `writing-plans` skill을 통해 구체적인 구현 plan을 작성한다.
