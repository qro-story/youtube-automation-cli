# Stage 4 — yt-storyboarder · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 4 화면 2종** 만 다룬다.

---

## 1. Stage 정체

Stage 2 의 `script.md` 를 입력으로 받아 **씬별 영어 이미지 프롬프트** 가 담긴 `storyboard.json` 을 생성한다. 이 산출물은 Stage 5 (imager) 가 받아 Flux/Midjourney 등 이미지 모델 호출에 쓴다.

**1차 POC 의 좁힘**:
- 모든 씬을 **이미지 프롬프트** 로만 출력 (비디오 클립 / 차트 분기 없음)
- 씬당 **이미지 1장 고정** (씬 분할 없음)
- 프롬프트는 **영어** — 이미지 모델 품질 + 한글 텍스트는 Stage 6 Remotion 이 별도 레이어로 합성
- Stage 2 의 한국어 `visual_hint` 를 **충실 번역 + 프로덕션 풍부화**

> 핵심: Stage 4 의 사용자 작업은 **"한국어 의도 → 영어 prompt 변환이 잘 됐는지 검수"**. 편집은 X, 재생성만 O. UI 의 메인 시민은 한↔영 prompt 페어가 나란히 보이는 씬 카드.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 2 의 `script.md` 경로 | `output/stage4/<brief_id>/` 디렉토리 |
| (선택) skip cache | ├── `storyboard.json` (메인 산출물 — Stage 5 입력) |
| | ├── `meta.json` (script_hash, scene_count, aspect_ratio) |
| | └── `inputs/script_snapshot.md` |

### `storyboard.json` 핵심 모양 (UI 가 보여줘야 하는 데이터)

```json
{
  "schema_version": "1.0",
  "brief_id": "주식-투자--20260508-083540",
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

> 디자이너 핵심 시각 결정: 화면의 "사인" 두 가지. (1) **`global_style` 배너** — 영상 전체 톤이 한 줄로 박혀 있는 상단 strip. (2) **씬 카드의 한↔영 prompt 페어** — 사용자가 가장 오래 마주하는 시민. 한국어 visual_hint_ko 와 영어 image_prompt 가 **나란히** 보여야 번역 품질 검수가 가능.

---

## 2. 핵심 화면

Stage 4 의 화면은 **2종**.

### 2.1. New Run · Stage 4 (Storyboarder) 입력 sheet

Stage 2 fan-out 의 `Stage 4 — Storyboard` 체크 또는 좌측 rail Stage 4 직접 진입 시 표시.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 4 (Storyboarder)           [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 2 script                             │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540        55s · 6 ▾    │ │
│  └─────────────────────────────────────────────────┘ │
│  Last 5 scripts sorted by recency. cmd+O to browse.  │
│                                                      │
│  ▾ Script preview (접기, 기본 닫힘)                   │
│   ┌────────────────────────────────────────────────┐ │
│   │ Title:   주식이 폭락한 날, 투자해야 하는 이유  │ │
│   │ Length:  55s short · 6 scenes                  │ │
│   │ Style:   차분한 정보 전달 + 시그널 톤           │ │
│   │ Aspect:  9:16  (target_type=short 자동 도출)   │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir   [ output/stage4/ ]      [pick]   │ │
│   │ ☐ Skip cache                                  │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: 1 Claude call · ~30s                     │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Source picker | dropdown — 최근 script 5개 + "Browse…" (cmd+O). 선택된 script 의 `target_length_s · scene_count` 보조 메타 |
| Script preview (접기, 기본 닫힘) | 펼치면 title / length / style_tone / **aspect_ratio 자동 도출 결과**. aspect 가 9:16 / 16:9 중 어느 쪽인지 미리 보여 사용자가 인지 |
| Advanced | output dir + skip cache 만. **engine selector 없음** — Stage 4 는 Claude CLI 단일 옵션 (Stage 2 와 같은 정책) |
| Footer | 1 Claude call · ~30s. **비용 표시 X** (Claude Code 구독 통합) |

#### 상태

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임 그대로. [Run] 활성 |
| validating | script.md 파싱 실패 (traceability / H1 / 씬 헤더 누락 등) → [Run] disabled, sheet footer brick + "어느 패턴이 깨졌는지" 명시 + Stage 2 로 돌아가는 링크 |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 "Storyboard 검수" 화면의 loading 상태로. 좌측 rail Stage 4 위 scanline |
| cache hit | sheet 닫히고 즉시 결과 화면. 상단 muted 배지 "served from cache · 30초 전 generation" |
| error (Claude CLI 미설치 / format 검증 2회 실패) | sheet footer brick 박스 + 에러 + [View raw response] (있을 때만) |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Source | positional `script_md_path` | (필수) |
| Output dir | `--output-dir DIR` | `output/stage4/` |
| Skip cache | `--no-cache` | off |
| (Advanced, 미노출) cache db | `--cache-db PATH` | `data/stage4_cache.db` |

---

### 2.2. Storyboard 검수 화면 — 메인 산출물

생성이 끝나면 메인 캔버스가 **씬 카드 그리드** 로 전환. Stage 4 의 사용자가 가장 오래 보는 화면 — **한국어 의도 → 영어 prompt 번역 품질 검수**.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 4 · "주식이 폭락한 날…"   6 scenes · 9:16        [Send to 5 →]  │
├───────────────────────────────────────────────────────────────────────┤
│  ▎ Global style                                              [Copy]   │
│   "Cinematic financial news aesthetic, dark navy and crimson         │
│    palette, high-contrast volumetric lighting, hyper-realistic       │
│    graphic insert style, 9:16 vertical composition, no text…"        │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌─────────────────────────┐  ┌─────────────────────────┐            │
│  │ ▎ #1 · Hook · 5s        │  │ ▎ #2 · Intro · 8s       │            │
│  │ ───────────────────────  │  │ ───────────────────────  │            │
│  │ 한 (visual_hint_ko)     │  │ 한 (visual_hint_ko)     │            │
│  │ 코스피 6,000 차트가 정중  │  │ 검은 정장의 손이 노트북  │            │
│  │ 앙에서 빨갛게 갈라지는…  │  │ 위로 올라가며 빨간 그래…  │            │
│  │                          │  │                          │            │
│  │ EN (image_prompt)       │  │ EN (image_prompt)       │            │
│  │ Dramatic closeup of a   │  │ Black-suited hand        │            │
│  │ stock market line chart │  │ hovering over a laptop   │            │
│  │ shattering through the  │  │ keyboard, red graph      │            │
│  │ center, fragments…      │  │ rising aggressively…     │            │
│  │                          │  │                          │            │
│  │ [Copy prompt] [✓ ok]    │  │ [Copy prompt] [✓ ok]    │            │
│  └─────────────────────────┘  └─────────────────────────┘            │
│                                                                       │
│  ┌─────────────────────────┐  ┌─────────────────────────┐            │
│  │ ▎ #3 · Body 1 · 12s     │  │ ▎ #4 · Body 2 · 15s     │            │
│  │ ...                     │  │ ...                     │            │
│  └─────────────────────────┘  └─────────────────────────┘            │
│                                                                       │
│  ... 2개 더 ...                                                       │
│                                                                       │
├───────────────────────────────────────────────────────────────────────┤
│ [View .json] [View meta.json]    [⟲ Regenerate]    [Send to 5 →]     │
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 status row** — 영상 제목 + 씬 수 · aspect_ratio · Send CTA
- **`global_style` 배너** — 영상 전체용 스타일 토큰 1줄. amber accent bar + 본문 mono. [Copy] 버튼
- **씬 카드 그리드** — 2-column (1280) / 3-column (1440+) / 3-column max. 카드 안 한↔영 prompt **세로 페어**
- **하단 액션 바** — 보조 액션 + primary CTA

> 참고: aspect_ratio 가 9:16 (short) 일 때도 **카드 자체는 가로 그리드**. 카드 안 prompt 텍스트가 본질이고, 결과 이미지는 Stage 5 에서 보여주므로 카드 비율은 9:16 일 필요 없음.

#### `global_style` 배너 anatomy

```
┌─────────────────────────────────────────────────────────────────────┐
│ ▎ Global style                                              [Copy]  │
│  "Cinematic financial news aesthetic, dark navy and crimson        │
│   palette, high-contrast volumetric lighting…"                     │
└─────────────────────────────────────────────────────────────────────┘
```

- 좌측 amber accent bar 4px (Stage 1 pattern bar 와 같은 시각 언어)
- "Global style" 라벨 (text.sm muted)
- 본문 영어 prompt — text.sm mono (IBM Plex), 2-line clamp + [Show more]
- 우측 [Copy] ghost 버튼 — clipboard 로 복사 (Stage 5 에서 직접 prompt 만 쓰는 경우 대비)

#### 씬 카드 anatomy

```
┌─────────────────────────────────┐
│ ▎ #1 · Hook · 5s                │  ← 좌상단 amber accent bar (선택 시)
│ ───────────────────────────────  │
│                                 │
│ 한 (visual_hint_ko)             │  ← text.xs muted 라벨 "한"
│ 코스피 6,000 차트가 정중앙에서   │  ← text.sm Instrument Sans
│ 빨갛게 갈라지는 인서트 + 단호    │     2~3 line clamp, [Show more] hover
│ 한 클로즈업                     │
│                                 │
│ EN (image_prompt)               │  ← text.xs muted 라벨 "EN"
│ Dramatic closeup of a stock     │  ← text.sm IBM Plex Mono
│ market line chart shattering    │     4~5 line clamp, [Show more]
│ through the center, fragments   │     **monospace** — 영어 production
│ breaking apart in deep crimson, │     prompt 임을 시각적으로 신호
│ KOSPI 6000 milestone…           │
│                                 │
│ [Copy prompt]              [✓]  │  ← 좌: prompt copy / 우: ok 토글
└─────────────────────────────────┘
```

- 카드 헤더 — `▎ #N · <label> · <duration>s`. label 은 text.md Cabinet Medium, duration 은 mono
- 한 prompt — Instrument Sans (자연어), 라벨 `한`
- EN prompt — **IBM Plex Mono** (production 산업적 톤), 라벨 `EN`
- 한↔영 prompt 사이 hairline divider
- 하단 [Copy prompt] — image_prompt 만 clipboard 복사 (Stage 5 직접 사용 대비)
- 하단 [✓ ok] 토글 — 사용자가 검수 완료 표시. 모든 씬 ✓ 면 [Send to 5] 버튼이 추가 amber 강조 (보조 시그널, 강제는 X)
- 카드 hover — border.strong + scale 1.005 미세
- 카드 클릭 — 카드 확장 (full text + visual_hint_ko 의 매핑이 어떻게 됐는지 강조 view)
- 카드 우클릭 — Copy prompt / Copy visual_hint_ko / View raw scene JSON / Mark for re-prompt

#### 상단 status row

```
Stage 4 · "주식이 폭락한 날…"   6 scenes · 9:16          [Send to 5 →]
```

- 좌: stage 이름 + 영상 제목 (text.lg display)
- 중: 씬 개수 + aspect_ratio (mono badge)
- 우: primary CTA `[Send to Stage 5 →]`. format validation 통과 시 항상 활성 (사용자 ✓ 토글은 보조 시그널, 강제 X)

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View .json] | storyboard.json raw viewer modal |
| [View meta.json] | meta.json viewer modal |
| [⟲ Regenerate] | 같은 script 로 Claude 재호출 (cache 무시). 변주. amber 강조 X |
| [Send to Stage 5 →] | primary CTA. 클릭 시 Stage 5 New Run 으로 storyboard.json prefill |

#### 인터랙션 / 키보드

- 카드 클릭 — 확장 view 토글
- 카드 single-click on [Copy prompt] — 영어 prompt 만 clipboard
- cmd+R — Regenerate (cache 우회)
- cmd+Enter — Send to Stage 5
- 화살표 키 — 카드 간 이동
- 카드 우클릭 — context menu

#### 상태

| 상태 | 화면 |
|---|---|
| generating (Claude 호출중) | global_style 배너 자리 + 씬 카드 자리 모두 skeleton (회색 grain). 좌측 rail Stage 4 위 scanline |
| complete | 위 와이어프레임 그대로 |
| Claude format error (2회 실패) | 카드 그리드 자리 brick 박스 + 에러 텍스트 (어느 검증이 깨졌는지) + [Retry] + [View raw response] |
| Claude CLI 미설치 | sheet 단계에서 차단 (이 화면 도달 X) |
| script.md 파싱 실패 | 마찬가지로 sheet 단계에서 차단 — Stage 2 로 돌아가서 script 수정 안내 |
| cache hit | complete 와 동일 + 상단 우측 muted 배지 "served from cache · 30초 전" + [Regenerate] 보조 |
| 씬 수 mismatch (script.md 6씬 / storyboard 5씬) | format validation 단계에서 retry → 최종 실패 시 brick 박스 + "expected 6 scenes, got 5" |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `schema_version` | (UI 노출 X — meta.json viewer) | mono |
| `brief_id` | (UI 노출 X — meta.json viewer 또는 trace) | mono |
| `aspect_ratio` | 상단 status row badge + sheet preview | mono `9:16` / `16:9` |
| `global_style` | 상단 amber accent banner | mono Plex 2-line clamp + [Copy] |
| `scenes[].scene_idx` | 카드 헤더 `#N` | text.md display |
| `scenes[].label` | 카드 헤더 `· <label>` | text.md Cabinet Medium |
| `scenes[].duration_s` | 카드 헤더 `· <N>s` | mono tabular-nums |
| `scenes[].visual_hint_ko` | 카드 본문 "한" 페어 | text.sm Instrument Sans |
| `scenes[].image_prompt` | 카드 본문 "EN" 페어 | **text.sm IBM Plex Mono** (산업적 톤) |
| `meta.cache_hit` | 상단 우측 cache 배지 (true 일 때만) | muted pill |
| `meta.retry_count` | (UI 노출 X — meta.json viewer 안에서만) | mono |

---

## 4. Stage 4 → Stage 5 전환

`Send to Stage 5 →` 액션:

1. `storyboard.json` 이 Stage 5 (imager) New Run 입력으로 prefill.
2. 메인 캔버스가 Stage 5 화면으로 전환 (좌측 rail Stage 5 활성).
3. activity feed: "stage 4 → stage 5 — storyboard adopted, 6 prompts queued".

> Stage 4 → 5 는 1:1 전환. fan-out 아님. (Stage 5 가 6개 prompt 를 받아 6개 이미지 병렬 생성)

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **script.md 파싱 실패** (traceability / H1 / 메타 / 씬 헤더 누락) → New Run sheet 단계에서 차단. brick 박스 + 어느 패턴이 깨졌는지 + Stage 2 로 돌아가는 링크
- **Claude `<output>` 마커 누락 / JSON 깨짐 / 씬 수 mismatch** → retry 1회 자동, 두 번째 실패 시 brick 박스 + 에러 + [View raw response]
- **`image_prompt` 가 한국어 단어 다수 섞임** → 자동 검증 X (false positive 우려). 사용자가 카드 EN 페어 시각 검사 후 [Regenerate] 로 재호출
- **사용자가 visual_hint_ko vs image_prompt 매핑에 의문** → 카드 클릭 → 확장 view 에서 좌측 한국어 / 우측 영어 1:1 align 강조
- **씬 0개** → script.md 파싱 단계에서 ScriptParseError → sheet 차단
- **cache hit** → 상단 우측 muted 배지 "served from cache · 30초 전" + [Regenerate] 보조
- **사용자가 [Copy prompt] 누름** → 영어 prompt 만 clipboard. toast "Prompt copied · scene #1" 200ms

### 안티-패턴 (절대 하지 말 것)
- ❌ 카드에 미리 생성된 placeholder 이미지 표시 — Stage 4 는 prompt 만 만들고 이미지는 Stage 5. 카드에 이미지 그리면 사용자가 "이게 결과인가" 혼동
- ❌ 한↔영 prompt 를 좌우 column 으로 — 화면 좁아지면 깨짐. **세로 페어** 가 안전
- ❌ `image_prompt` 를 자연어 폰트 (Instrument Sans) 로 — 영어 production prompt 임을 IBM Plex Mono 로 시각 신호 (Stage 1 의 video_id mono 와 같은 원칙)
- ❌ `global_style` 을 작게 footer 에 두기 — 영상 전체 톤이 박힌 핵심 시그널. 상단 배너로 시민화
- ❌ 카드를 9:16 비율로 그리기 (target_type=short 이라고) — 카드 안 콘텐츠는 prompt **텍스트** 임. 비율은 가독성에 맞춤
- ❌ Regenerate 를 amber primary 로 — 메인 액션은 Send. 변주는 보조
- ❌ 사용자 ✓ 토글을 강제 (모두 ✓ 안 하면 Send 막기) — 1인이 매일 쓰는 도구. ✓ 는 보조 시그널, 강제 X
- ❌ 씬 카드 grid 를 masonry 로 — 정연한 그리드가 산업적 톤 (Stage 0 카드와 같은 원칙)

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 4 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 진행 UX (Claude oneshot, ~30s)
- Claude CLI 1회 호출 = ~30s. 카드 그리드 자리 skeleton 6개 카드 + global_style 배너 자리 skeleton 1줄 + ambient scanline + 현재 sub-phase 1줄 (`script parse` · `claude generate` · `marker extract` · `format validate`)
- menubar: `generating · 50%`
- 30s 면 사용자가 윈도우 머무는 게 흔함 — 단 Stage 2/3 도 동시 진행이면 menubar 가 첫 시민
- 윈도우 닫고 돌아오면: "20초 전 시작 · validating" 카드 한 장으로 컨텍스트 즉시 복원

### 6.2. 실패 복구 호 (marker / JSON / format 검증 실패)
- Claude `<output>` 마커 누락 / JSON 깨짐 / 씬 수 mismatch — **3가지 모두 retry 1회 통합 슬롯**. 두 번째 실패 시 exit
- 두 번째 실패 시 raw response 저장 + brick 박스 + [View raw response] (사용자가 prompt 디버깅 가능)
- retry 동안 사용자에게는 "응답 형식 보강 + 재호출 중 (1/1)" amber pill — 자동 진행 인지
- script.md 파싱 실패는 sheet 단계에서 차단 — Stage 2 돌아가는 링크 (잘못된 stage 에서 시간 안 쓰게)

### 6.3. Retention / identity
- **첫 storyboard.json 검수 + Send 까지 30분 이내** (onboarding 호) — Stage 2 fan-out → Stage 4 New Run → 6~10개 씬 카드 검수 → Send. 한↔영 페어 시각 비교가 빠르도록 카드 고정 layout
- **30번째 storyboard 에서도 지치지 않는 정보 밀도** (long-term 호) — Source picker Last 5 / [Copy prompt] 1클릭 / [Regenerate] 변주 / cache hit 시각화 — 매일 새 영상 만드는 사용자에게도 검수 마찰이 30초 미만이어야 함
