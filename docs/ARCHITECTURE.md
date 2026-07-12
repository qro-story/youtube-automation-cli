# Architecture: YouTube 영상 제작 자동화 파이프라인

## 개요

검색어 한 줄 → 완성된 YouTube 영상까지를 자동화하는 **9단계 파이프라인** (Stage 0~8). 각 단계는 명확한 입출력 계약을 가진 독립 모듈이며, 앞 단계의 출력을 뒷 단계가 입력으로 받는다.

목표는 "AI가 영상 만들어줘" 한마디로 시청 가능한 결과물이 나오는 것. Stage 6 (편집) 은 Remotion (코드 합성) 으로 자동화 완료. Stage 8 (업로드) 만 OAuth 사용자 토큰 의존 때문에 자동화 범위에서 제외 — 사람이 final.mp4 + 썸네일을 직접 업로드.

---

## 전체 파이프라인 (한눈에 보기)

```mermaid
flowchart TB
    User([사용자]) -->|"검색어"| S0

    subgraph DONE["✅ 완료"]
        S0["<b>Stage 0: 크롤러</b><br/>yt-scraper<br/>검색어 → viral 후보 30개"]
        S1["<b>Stage 1: 벤치마킹</b><br/>yt-benchmarker<br/>30개 영상 분석 → brief"]
        S2["<b>Stage 2: 대본</b><br/>yt-scriptwriter<br/>brief → 씬 단위 마크다운 대본"]
        S3["<b>Stage 3: 음성+자막</b><br/>yt-tts<br/>대본 → audio.mp3 + subtitles.srt"]
        S4["<b>Stage 4: 스토리보드</b><br/>yt-storyboarder<br/>대본 → 씬별 영어 이미지 프롬프트"]
        S5["<b>Stage 5: 이미지 생성</b><br/>yt-imager<br/>storyboard → 씬별 PNG"]
        S6["<b>Stage 6: 편집</b><br/>yt-editor (Remotion)<br/>PNG + audio + SRT → final.mp4"]
        S7["<b>Stage 7: 썸네일</b><br/>yt-thumbnailer<br/>brief + script → thumbnail PNG"]
    end

    subgraph EXCL["⚠️ 자동화 제외"]
        S8["<b>Stage 8: 업로드</b><br/>final.mp4 + thumbnail → YouTube<br/>(OAuth 사용자 토큰 — 수동)"]
    end

    S0 -->|"candidates JSON"| S1
    S1 -->|"brief JSON"| S2
    S1 -->|"brief"| S7
    S2 -->|"대본 텍스트"| S3
    S2 -->|"대본 텍스트"| S4
    S2 -->|"대본"| S7
    S4 -->|"이미지 프롬프트"| S5
    S3 -->|"오디오 + SRT"| S6
    S5 -->|"PNG 이미지"| S6
    S6 -->|"final.mp4"| S8
    S7 -->|"썸네일"| S8
    S8 -->|"업로드"| YT([YouTube])

    classDef doneStyle fill:#d4edda,stroke:#28a745,color:#155724
    classDef exclStyle fill:#f8d7da,stroke:#dc3545,color:#721c24

    class S0,S1,S2,S3,S4,S5,S6,S7 doneStyle
    class S8 exclStyle
```

---

## 단계별 상세

각 단계는 **독립 모듈**로 구현되며, 이전 단계의 산출물을 입력으로 받는다.

| # | 단계 | 상태 | 핵심 기술 | 입력 | 출력 |
|---|---|---|---|---|---|
| 0 | 크롤러 (`yt-scraper`) | ✅ 완료 | YouTube Data API v3 + Python | 검색어 (string) | `output/<query>__<ts>.json` (top 30 viral 후보) |
| 1 | 벤치마킹 분석 (`yt-benchmarker`) | ✅ 완료 | Claude CLI + youtube-transcript-api | Stage 0 JSON | `output/stage1/<id>/brief.json` + brief.md + patterns.json |
| 2 | 대본 작성 (`yt-scriptwriter`) | ✅ 완료 | Claude CLI | Stage 1 brief.json | `output/stage2/<id>/script.md` + meta.json (씬 단위 마크다운) |
| 3 | 음성 + 자막 (`yt-tts`) | ✅ 완료 | ElevenLabs / OpenAI TTS + Whisper | Stage 2 script.md | `audio.mp3` + `subtitles.srt` |
| 4 | 스토리보드 (`yt-storyboarder`) | ✅ 완료 | Claude CLI | Stage 2 script.md | `output/stage4/<id>/storyboard.json` + meta.json |
| 5 | 이미지 생성 (`yt-imager`) | ✅ 완료 | OpenAI gpt-image-2 | Stage 4 `storyboard.json` | `output/stage5/<id>/scenes/*.png` + `manifest.json` |
| 6 | 편집 (`yt-editor`) | ✅ 완료 | Remotion (React) | Stages 3·5 산출물 | `output/stage6/<id>/final.mp4` + subtitles.srt + meta.json |
| 7 | 썸네일 (`yt-thumbnailer`) | ✅ 완료 | Claude CLI + OpenAI gpt-image-2 | Stage 1 brief + Stage 2 script | `output/stage7/<id>/thumbnails/*.png` + `text_candidates.json` + `manifest.json` |
| 8 | 업로드 | ⚠️ 자동화 제외 | YouTube Data API v3 (videos.insert) — OAuth 2.0 사용자 토큰 필요 | Stage 6 final.mp4 + Stage 7 thumbnail + 메타 | YouTube 영상 ID + URL (사람이 업로드) |

### 상태 범례
- ✅ **완료**: 구현 + 실제 API/CLI smoke test 통과 (필요 시 실 데이터 통합 검증 포함)
- ⚠️ **자동화 제외**: OAuth 사용자 토큰 등 자동화 한계 → 사람이 직접 수행

---

## 데이터 흐름 — 단계 간 계약

각 단계의 입출력은 **JSON 또는 표준 미디어 파일**로 명확히 규정된다. 이 계약을 지키면 단계를 독립적으로 개발/교체/병렬화 가능.

```
[사용자 입력]
   keyword: "AI 뉴스"
   ↓
┌──────────────────────────────────────────────────┐
│ Stage 0: 크롤러                                   │
│   IN:  keyword + 옵션                              │
│   OUT: output/AI_뉴스__20260507.json              │
│        { candidates: [{rank, video_id, title,   │
│           channel, views, outlier_score, ...}] } │
└──────────────────────────────────────────────────┘
   ↓
┌──────────────────────────────────────────────────┐
│ Stage 1: 벤치마킹 분석                              │
│   IN:  Stage 0 JSON                              │
│   OUT: brief JSON                                │
│        { proposed_title, hook, structure,        │
│          target_length_s, topic_angle, ...,      │
│          analysis: { patterns, evidence }  }     │
└──────────────────────────────────────────────────┘
   ↓
┌──────────────────────────────────────────────────┐
│ Stage 2: 대본                                     │
│   IN:  brief JSON                                │
│   OUT: script.md (씬 단위 마크다운)                 │
└──────────────────────────────────────────────────┘
   ├─→ Stage 3 (음성+자막) ─────────────────────────┐
   ├─→ Stage 4 (스토리보드) → Stage 5 (이미지 생성) ─┤
   └─→ Stage 7 (썸네일, brief+script 입력) ──────────┤
                                                    │
       Stage 3 + Stage 5  ─────→  [Stage 6: 조립]   │
                                       │            │
                                       ↓            ↓
                                  final.mp4    thumbnail.png
                                       └──── + ─────┘
                                              ↓
                                  [Stage 8: 업로드 — 수동]
                                              ↓
                                    [YouTube 영상 게시]
```

---

## Tauri 보안 경계

Tauri webview 는 stage 실행 요청에서 `stage` 와 제한된 CLI 옵션만 넘긴다. 백엔드는 stage slug 를 hard-coded allowlist 로 `stage_order` 와 실행 program 에 매핑하고, webview 가 넘긴 `program`, `env`, path 성격의 출력/캐시 flag 는 받지 않는다.

`spawn_stage_run` 은 stage별 argv allowlist 를 적용한다. 입력 파일/디렉토리 positional 인자는 canonicalize 후 `output/` 하위의 해당 stage 디렉토리에 있는 기존 파일/디렉토리만 허용한다. `--output`, `--output-dir`, `--cache-db`, `--remotion-dir` 처럼 임의 write/read 위치를 바꿀 수 있는 flag 는 GUI spawn 경로에서 금지한다. 각 CLI 를 터미널에서 직접 실행하는 경우에는 CLI README 의 전체 옵션 계약을 따른다.

Tauri 가 stdout `output_saved.file_path` 를 artifact snapshot 으로 DB 에 저장할 때도 같은 `output/` 경계 안의 text artifact 만 읽는다. 경계 밖 path 는 파일 내용을 읽지 않고 event JSON 만 저장한다.

## output_type 계약

아래 값이 현재 CLI 가 emit 하는 canonical `output_type` 이다. Tauri recent-asset 조회는 기존 app.db row 를 보이게 하기 위해 일부 legacy alias 도 함께 읽지만, 새 emit 은 canonical 값만 사용한다.

| Stage | CLI | Canonical `output_type` | Legacy alias |
|---|---|---|---|
| 0 | `yt-scraper` | `scraper_candidates` | - |
| 1 | `yt-benchmarker` | `patterns`, `brief` | `benchmarker_brief` |
| 2 | `yt-scriptwriter` | `scriptwriter_script` | `script` |
| 3 | `yt-tts` | `audio` | `audio_pack` |
| 4 | `yt-storyboarder` | `storyboard` | - |
| 5 | `yt-imager` | `image` | `image_pack` |
| 6 | `yt-editor` | `video` | `final` |
| 7 | `yt-thumbnailer` | `thumbnail` | `thumbnail_pack` |

---

## 기술 스택

### 공통

- **언어**: Python 3.10+
- **LLM 호출**: Claude CLI (`claude -p`) — 별도 API key 관리 불필요, Claude Code 구독 활용
- **패키지 관리**: `pyproject.toml` (각 sub-project별 분리)
- **테스트**: pytest + TDD
- **저장**: 단계별 산출물은 `output/<stage>/<run_id>/` 디렉토리에 파일로 저장 (단계 간 통신은 파일 기반)

### Stage별 외부 의존

| Stage | 외부 의존 |
|---|---|
| 0 | YouTube Data API v3, SQLite (캐시) |
| 1 | Claude CLI, `youtube-transcript-api` |
| 2 | Claude CLI |
| 3 | ElevenLabs API 또는 OpenAI TTS API |
| 4 | Claude CLI |
| 5 | OpenAI Images API (`gpt-image-2`), SQLite (이미지 sha256 캐시, 30일 TTL) |
| 6 | **Remotion 4.x** + React 18 + TypeScript (Node, `npm install` 필요), Chromium headless (Remotion 자동 다운로드), FFmpeg (Remotion 내장) |
| 7 | Claude CLI, OpenAI Images API (`gpt-image-2`), SQLite (이미지 + 텍스트 후보 분리 캐시) |
| 8 | YouTube Data API v3 (OAuth 2.0 필요 — Stage 0의 단순 API key와 다름) |

---

## 핵심 설계 결정

### 1. 단계 분리 (Pipeline of Files)

각 단계는 **파일 in / 파일 out** 으로만 다음 단계와 통신한다.

**장점**:
- 단계 독립 개발/테스트 가능 (Stage 2 만들 때 Stage 0만 미리 한 번 돌려두면 됨)
- 중간 산출물 직접 검수 가능 (사람이 brief를 보고 수정한 뒤 Stage 2를 돌려도 됨)
- 단계 교체 자유 (TTS 엔진 바꿔도 Stage 2/4는 영향 없음)

**단점**:
- 단계 사이 latency 작은 영상 만들 때는 약간 비효율 (큰 문제 아님)

### 2. CapCut 제외 → Remotion 대체

CapCut은 공식 자동화 API 부재. **Remotion** (React 기반 영상 합성)으로 대체하면:
- 코드(JSX)로 영상 정의 → CI에서 렌더링 가능
- Stages 3·5·7의 산출물(오디오, 비디오 클립, 자막, 썸네일)을 props로 받아 조립
- FFmpeg는 백엔드에서 자동 실행

이 결정은 6단계 sub-project로 들어갈 때 다시 확인.

### 3. Claude CLI 우선

LLM 호출이 필요한 단계 (1·2·4·7)는 모두 **Claude CLI** 활용:
- API key 관리 불필요 (Claude Code 구독으로 통합)
- 모델 선택은 CLI 설정으로 일괄 관리
- subprocess 호출만 하면 끝 → 간단한 통합

API 호출 형태가 필요해지면 Anthropic SDK로 전환 가능.

### 4. 단계별 sub-project 분리

각 단계는 **독립된 Python 패키지**로 만든다:
- `yt-scraper` (Stage 0), `yt-benchmarker` (Stage 1), `yt-scriptwriter` (Stage 2)
- `yt-tts` (Stage 3), `yt-storyboarder` (Stage 4), `yt-imager` (Stage 5)
- `yt-editor` (Stage 6) — Python 오케스트레이션 + `remotion/` Node 합성기 두 런타임
- `yt-thumbnailer` (Stage 7)

이유:
- 의존성 격리 (TTS 라이브러리가 크롤러에 들어갈 이유 없음)
- 단계별 brainstorming → spec → plan → 구현 사이클 깔끔하게 관리
- 향후 각 단계를 microservice로 분리하기 쉬움 (필요 시)

각 단계는 **CLI 진입점** 또는 **Python 함수** 두 가지로 사용 가능하게 만든다.

---

## 현재 상황 — 어디까지 와 있나

### ✅ Stage 0 완료 (2026-05-07)

`yt-scraper` 패키지:
- 검색어 → KR + US 시장 viral 후보 top N 추출
- Channel-relative outlier scoring (작은 채널 잭팟 영상 식별)
- SQLite TTL 캐시로 quota 절약 (cold ~480 → warm ~400 units)
- 자동 테스트 통과 + 실제 API smoke test 검증 완료

### ✅ Stage 1 완료 (2026-05-07)

`yt-benchmarker` 패키지:
- Stage 0 JSON → 자막 (+옵션 댓글) 수집 → Two-pass LLM 분석
- Pass 1 패턴 추출 (캐시 7일) + Pass 2 brief 생성
- Claude CLI subprocess wrapper + `<output>...</output>` 마커 추출
- 자동 테스트 통과 + 실제 통합 검증 (to_be_rich_man 5 영상 → brief.json)

### ✅ Stage 2 완료 (2026-05-07)

`yt-scriptwriter` 패키지:
- Stage 1 brief.json → 씬 단위 마크다운 대본 (script.md)
- one-shot Claude CLI 호출 (향후 per_scene / hybrid strategy 확장 길)
- traceability 헤더 + 영상/씬 메타 주석 self-contained
- 형식 검증 + 위반 시 1회 retry (마커 누락 / 형식 오류 둘 다)
- 사람 검수 흐름 (script.md 직접 수정 → Stage 3로)
- 자동 테스트 152 PASS + 실제 통합 검증 (180s, 7씬, 한국어 시네마틱 톤)

### ✅ Stage 3 완료 (2026-05-08)

`yt-tts` 패키지:
- Stage 2 script.md → TTS 음성 합성 + Whisper 정렬
- ElevenLabs / OpenAI TTS 지원, Whisper force-alignment로 씬 타이밍 보정
- POC E2E 한 사이클 성공 (주식-투자 brief)

### ✅ Stage 4 완료 (2026-05-08)

`yt_storyboarder` 패키지:
- Stage 2 `script.md` → 씬별 영어 `image_prompt` 가 담긴 `storyboard.json` 생성
- Claude CLI oneshot, 마커 추출 + JSON parse + 형식 검증 통합 retry 1회
- `script_hash` 단일 키 SQLite 캐시 (7일 TTL)
- 자동 테스트 56 PASS + 실제 통합 검증 (주식-투자 brief 6씬, 모두 영어 prompt + 9:16 일관)

### ✅ Stage 5 완료 (2026-05-08)

`yt_imager` 패키지:
- Stage 4 `storyboard.json` → 씬별 PNG (씬당 1장 fixed) + `manifest.json` 생성
- OpenAI gpt-image-2 호출 (medium quality 기본), `ImageEngine` ABC + `GptImage2Engine` 첫 구현
- 통합 retry 1회 (rate limit / 5xx / timeout)
- `data/stage5_cache.db` 인덱스 + `data/stage5_cache/images/<sha256>.png` 분리 캐시 (30일 TTL)
- `--scenes "1,3-5"` 부분 재생성 + manifest merge
- CLI 진입점에서 `load_dotenv()` 호출 → 다른 stage 와 일관되게 `.env` 자동 로드
- 자동 테스트 62 PASS + **실 API 통합 검증 완료** (주식-투자 6 씬, medium, 9:16, 캐시 1 hit + 신규 5 호출, retry 0, ~4.6분, 추정 $0.50)

### ✅ Stage 6 완료 (2026-05-09)

`yt_editor` 패키지 + `remotion/` Node 프로젝트:
- Stage 3 `audio.mp3`/`subtitles.srt` + Stage 5 `manifest.json`/`scenes/*.png` → Remotion 합성 → `final.mp4`
- 다중 phase Ken Burns + crossfade + 한국어 자막 burn-in 애니
- 9:16 기본 + 16:9 (blur-fill) 옵션
- 씬 timing: audio 실측 × `scene_durations` 비율 분배 (rounding 누적 보정)
- Asset staging: `cli.py` 가 PNG/audio 를 `<work_dir>/public/` 으로 hardlink 후 `--public-dir` + `staticFile()` 로 Remotion 에 전달 (Chromium `file://` 보안정책 우회)
- 자동 테스트 60 PASS (57 unit + 3 e2e — 실 `npx remotion render` + `ffprobe` 검증, ~30s)
- **실 통합 검증 완료**: 주식-투자 6 씬 / 86.6s / 9:16 draft → 720×1280 h264, 76.6s 렌더, audio/video duration 일치
- PR #6 (본구현) + PR #8 (Stage 3↔5↔6 schema 정합 fix) 머지 완료

### ✅ Stage 7 완료 (2026-05-09)

`yt_thumbnailer` 패키지:
- Stage 1 `brief.json` + Stage 2 `script.md` → 한국어 텍스트 후보 (main 5 + sub 3) + 배경 PNG 3장 variant + manifest 패키지
- Claude CLI 1회 호출로 텍스트 후보 + 영어 image_prompt N개 동시 생성 (variant 다양화)
- `yt_imager.engines.GptImage2Engine` + `yt_scraper.cache.Cache` 재사용 (의존 0 추가)
- `data/stage7_cache.db` 분리 + namespace 2개 (text 7일 / image 30일 TTL)
- `--variants` `--regenerate-images` `--no-cache` 사람 검수 NG 흐름 분기
- 자동 테스트 64 PASS · PR #5 머지 완료

### ⚠️ Stage 8 자동화 제외

YouTube Data API v3 `videos.insert` 가 OAuth 2.0 사용자 토큰을 요구해서 헤드리스 자동화 범위에서 제외. Stage 6 `final.mp4` + Stage 7 thumbnail 을 사람이 YouTube Studio 등에서 직접 업로드.

---

## 향후 확장 — 단일 영상을 넘어

지금 파이프라인은 "검색어 1개 → 영상 1개" 구조. 다음 단계 확장 후보:

- **시리즈 자동화**: 한 주제로 5~10개 영상 자동 생산
- **A/B 자동 테스트**: 같은 brief로 제목/썸네일 변형 여러 개 → 업로드 후 CTR 비교
- **트렌드 모니터링**: Stage 0을 스케줄러로 매일 돌려 viral 후보 풀 시계열 축적
- **웹 대시보드**: brief 검수, 히스토리 조회, 영상 제작 큐 관리

이 확장은 Stage 1~8이 일단 한 번 완성된 뒤 추가.

---

## 디렉토리 레이아웃

```
youtube-automation/             # 단일 모노레포
├── docs/
│   ├── ARCHITECTURE.md         # ← 이 문서
│   ├── architecture.html       # ← HTML 인터랙티브 버전
│   ├── specs/                  # 단계별 설계 spec
│   │   ├── 2026-05-07-step0-viral-crawler-design.md
│   │   ├── 2026-05-07-stage1-benchmarker-design.md
│   │   ├── 2026-05-07-stage2-scriptwriter-design.md
│   │   ├── 2026-05-07-stage3-tts-design.md
│   │   ├── 2026-05-08-stage4-storyboarder-design.md
│   │   ├── 2026-05-08-stage5-imager-design.md
│   │   ├── 2026-05-09-stage6-editor-design.md
│   │   └── 2026-05-09-stage7-thumbnailer-design.md
│   └── plans/                  # 단계별 구현 plan
│       ├── 2026-05-07-step0-viral-crawler.md
│       ├── 2026-05-07-stage1-benchmarker.md
│       ├── 2026-05-07-stage2-scriptwriter.md
│       ├── 2026-05-07-stage3-tts.md
│       ├── 2026-05-08-stage4-storyboarder.md
│       ├── 2026-05-08-stage5-imager.md
│       ├── 2026-05-09-stage6-editor.md
│       └── 2026-05-09-stage7-thumbnailer.md
│
├── pyproject.toml              # 단일 패키지 + 8 entry points
│                               #   yt-scraper / yt-benchmarker / yt-scriptwriter
│                               #   / yt-tts / yt-storyboarder / yt-imager
│                               #   / yt-editor / yt-thumbnailer
├── remotion/                   # Stage 6 — Remotion (Node) 프로젝트 (npm)
│   ├── package.json + tsconfig.json + remotion.config.ts
│   └── src/
│       ├── Root.tsx, MainVideo.tsx, types.ts, index.ts
│       └── components/         # KenBurnsImage, BlurFillBackground, AnimatedSubtitle,
│                               #   SceneSequence, HighlightOverlay (placeholder)
├── src/
│   ├── yt_scraper/             # Stage 0 (+ README.md)
│   ├── yt_benchmarker/         # Stage 1 (+ README.md)
│   ├── yt_scriptwriter/        # Stage 2 (+ README.md)
│   ├── yt_tts/                 # Stage 3 (+ README.md)
│   ├── yt_storyboarder/        # Stage 4 (+ README.md, prompts/)
│   ├── yt_imager/              # Stage 5 (+ README.md, engines/)
│   ├── yt_editor/              # Stage 6 (+ README.md) — cli, config, inputs, timing, srt,
│   │                           #   props, render, output (Remotion subprocess 오케스트레이션)
│   └── yt_thumbnailer/         # Stage 7 (+ README.md, prompts/) — cli, config, generate_text,
│                               #   generate_images, load, output
├── tests/
│   ├── test_*.py               # Stage 0 단위 + e2e
│   ├── test_benchmarker/       # Stage 1
│   ├── test_scriptwriter/      # Stage 2
│   ├── test_tts/               # Stage 3
│   ├── test_storyboarder/      # Stage 4
│   ├── test_imager/            # Stage 5 (62 tests)
│   ├── test_editor/            # Stage 6 (60 tests; @pytest.mark.integration e2e 포함)
│   └── test_thumbnailer/       # Stage 7 (64 tests)
├── data/                       # SQLite 캐시 (gitignore)
│   ├── cache.db                # Stage 0
│   ├── stage1_cache.db
│   ├── stage2_cache.db
│   ├── stage3_cache.db         # tts_openai / align_whisper 네임스페이스
│   ├── stage3_cache/audio/     # audio bytes 파일 캐시
│   ├── stage4_cache.db         # storyboard_oneshot 네임스페이스
│   ├── stage5_cache.db         # image_gpt_image_2 네임스페이스
│   ├── stage5_cache/images/    # <sha256>.png 분리 캐시 (30일 TTL)
│   ├── stage7_cache.db         # text_candidates_claude (7일) + image_gpt_image_2 (30일)
│   └── stage7_cache/images/    # <sha256>.png 분리 캐시 (30일 TTL)
├── .env                        # YOUTUBE_API_KEY, OPENAI_API_KEY 등 (gitignore)
└── output/                     # 단계별 산출물 (gitignore)
    ├── <query>__<ts>.json      # Stage 0 결과
    ├── stage1/<id>/            # brief.json + brief.md + patterns.json
    ├── stage2/<id>/            # script.md + meta.json
    ├── stage3/<id>/            # audio.mp3 + subtitles.srt + meta.json (scene_count + scene_durations 포함)
    ├── stage4/<id>/            # storyboard.json + meta.json
    ├── stage5/<id>/            # scenes/*.png + manifest.json
    ├── stage6/<id>/            # final.mp4 + subtitles.srt + meta.json
    └── stage7/<id>/            # variants/*.png + manifest.json + inputs/

```

**참고**: 지금은 단일 패키지 + 다중 entry point 구조 (CLI 8개 등록). Stage 6 만 Python + Node (Remotion) 두 런타임을 같이 쓰고, 나머지는 Python 단일. 향후 코드량이 더 늘어나면 `packages/yt-*/` 모노레포 구조로 분리 검토.
