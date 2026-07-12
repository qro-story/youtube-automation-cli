# Stage 2 — yt-scriptwriter · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 2 화면 2종** 만 다룬다.

---

## 1. Stage 정체

Stage 1 의 brief (`brief.json`) 를 입력으로 받아 **씬 단위 마크다운 대본** (`script.md`) 을 생성한다. script.md 는 사람이 검수 + **직접 편집**하는 마크다운 파일이며, Stage 3 (TTS) / Stage 4 (storyboarder) / Stage 7 (thumbnailer) 가 동시에 입력으로 사용한다.

> 핵심: brief 가 "받아서 채택만" 했다면, script 는 **"받아서 직접 고친다"**. UI 의 메인 산출물 시민은 마크다운 에디터.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 1 의 `brief.json` 경로 | `output/stage2/<brief_id>/` 디렉토리 |
| (선택) strategy: `oneshot` (POC) | ├── `script.md` (메인 산출물 — 사람 편집 + Stage 3·4·7 입력) |
| (선택) skip cache | ├── `meta.json` (실행 메타) |
| | └── `inputs/brief_snapshot.json` |

### `script.md` 의 핵심 모양 (UI 가 보여줘야 하는 데이터)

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

... 4~6개 더 ...
```

### `meta.json` 핵심 필드

```json
{
  "brief_id": "ai-news-20260507-103000",
  "yt_scriptwriter_version": "0.1.0",
  "strategy": "oneshot",
  "duration_seconds_sum": 488,
  "scene_count": 6,
  "char_count": 1247,
  "target_length_s": 480,
  "length_delta_pct": 1.7,
  "cache_hit": false
}
```

> 디자이너 핵심 시각 결정: 화면의 "사인" 은 **`length_delta_pct`**. Stage 0 의 `outlier_score` 가 amber LED + 큰 숫자였듯, Stage 2 는 **길이 게이지** (`488s / 480s · +1.7%`) 가 그 위치를 차지한다. 사용자가 본문을 직접 편집하면 즉시 갱신.

### 마크다운 주석 처리 (시각 결정의 핵심)

`<!-- duration_s: ... -->` 같은 마크다운 주석은 일반 마크다운 렌더에서는 **보이지 않는다.** Stage 3·4 가 정규식으로 추출하기 위한 메타 채널이다. UI 의 일은 이 주석을 **씬 헤더 아래 inline badge** 로 시각화해 사용자가 인지·편집할 수 있게 하는 것.

---

## 2. 핵심 화면

Stage 2 의 화면은 **2종**.

### 2.1. New Run · Stage 2 (Scriptwriter) 입력 sheet

Stage 1 의 `Adopt for Stage 2 →` 클릭, 또는 좌측 rail Stage 2 직접 진입 시 표시되는 입력 sheet.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 2 (Scriptwriter)           [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 1 brief                              │
│  ┌─────────────────────────────────────────────────┐ │
│  │ ai-news-20260507-103000        long · 480s ▾    │ │
│  └─────────────────────────────────────────────────┘ │
│  Last 5 briefs sorted by recency. cmd+O to browse.   │
│                                                      │
│  ▾ Brief preview (접기, 기본 닫힘)                    │
│   ┌────────────────────────────────────────────────┐ │
│   │ Title:   GPT-5는 정말 출시될까? …              │ │
│   │ Hook:    "지금부터 5분 안에 알려드리는…"       │ │
│   │ Length:  480s long · style: 차분 + 음모론     │ │
│   │ Scenes:  6 (Hook · Intro · Body 1~3 · CTA)     │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│  Strategy                                            │
│  ⦿ oneshot — Claude 1회 호출로 전체 대본 생성        │
│  ⚪ per_scene  (coming soon)                          │
│  ⚪ hybrid     (coming soon)                          │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir   [ output/stage2/ ]      [pick]   │ │
│   │ ☐ Skip cache                                  │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: 1 Claude call · 30~60s                   │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Source picker | dropdown — 최근 brief 5개 + "Browse…" 항목 (cmd+O). 선택된 brief 의 `target_type · target_length_s` 가 보조 메타로 노출 |
| Brief preview (접기, 기본 닫힘) | 펼치면 title / hook / length / style_tone / scene 개수 미리보기. **Stage 1 화면으로 이동 X** — 검수는 Stage 1 에서 이미 끝났다는 가정. 가벼운 컨펌용 |
| Strategy radio | 3종. POC 는 `oneshot` 만 활성. 나머지는 disabled + "(coming soon)" 라벨 — 향후 확장 길이라는 신호를 시각적으로 보존 |
| Advanced | output dir / skip cache 2개. Stage 0/1 보다 옵션이 적다 — 단순한 stage |
| Footer | 예상 호출 수 + 예상 소요시간. **비용 표시 X** (Claude Code 구독 통합) — Stage 1 footer 와의 차이 |

#### 상태 (idle / validating / in-flight / cache-hit / error)

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임 그대로. [Run] 활성 |
| validating | brief.json 경로 없거나 필수 필드 누락이면 [Run] disabled, 입력 필드 아래 hairline 이 status.warning |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 "스크립트 에디터" 의 loading 상태로 전환. 좌측 rail 의 Stage 2 위에 scanline |
| cache hit | sheet 가 닫히고 즉시 결과 화면으로 — 상단에 작은 muted 배지 "served from cache · 12분 전 generation" + [Regenerate] 보조 |
| error (Claude CLI 미설치 / brief 파싱 실패) | sheet footer 자리에 brick 박스 + 에러 메시지 + 도움말 링크 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Source | positional `brief_json_path` | (필수) |
| Strategy | `--strategy {oneshot,per_scene,hybrid}` | `oneshot` |
| Output dir | `--output-dir DIR` | `output/stage2/` |
| Skip cache | `--no-cache` | off |
| (Advanced, 미노출) cache db | `--cache-db PATH` | `data/stage2_cache.db` |

---

### 2.2. Script Editor — 메인 산출물

대본 생성이 끝나면 메인 캔버스가 **마크다운 에디터** 로 전환된다. Stage 2 의 사용자가 가장 오래 보고, 직접 편집하는 화면.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 2 · "GPT-5는 정말 출시될까?"   488s / 480s ●+1.7%   [Send →]    │
├────────────┬──────────────────────────────────────────────────────────┤
│            │                                                          │
│ Scenes     │  # GPT-5는 정말 출시될까? 5가지 핵심 정황                │
│ ──────     │                                                          │
│ ▎ 1 Hook   │  ## Scene 1 — Hook                                       │
│   8s       │  ▎ duration 8s · GPT-5 로고 클로즈업 + 빨간 X자          │
│   ▌▌      │                                                           │
│ ──────     │  지금부터 5분 안에 알려드리는 정황 5가지를 들으면,       │
│   2 Intro  │  GPT-5 출시일이 더 이상 미스터리가 아닙니다.             │
│   30s      │                                                          │
│   ▌▌▌▌    │  ## Scene 2 — Intro                                       │
│ ──────     │  ▎ duration 30s · AI 뉴스 콜라주                         │
│   3 Body 1 │                                                          │
│   120s     │  OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 —    │
│   ▌▌▌▌▌▌  │  오늘 그 5가지 정황을 정리합니다.                         │
│ ──────     │                                                          │
│   4 Body 2 │  ## Scene 3 — Body 1: 정황 1~2                           │
│   180s     │  ▎ duration 120s · 내부 leak 캡처, Sam Altman 인터뷰     │
│   ▌▌▌▌▌▌▌▌│                                                          │
│ ──────     │  첫번째 정황은…                                          │
│   5 Body 3 │                                                          │
│   90s      │  …                                                       │
│   ▌▌▌▌    │                                                           │
│ ──────     │                                                          │
│   6 CTA    │                                                          │
│   60s      │                                                          │
│   ▌▌▌     │                                                           │
│ ──────     │                                                          │
│ total      │                                                          │
│ 488s       │                                                          │
│ ●+1.7%     │                                                          │
├────────────┴──────────────────────────────────────────────────────────┤
│ [View raw md] [View meta.json]    [⟲ Regenerate]    [Send to 3·4·7 →] │
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **좌측 Scene navigation rail** (220px) — 씬별 row, 클릭 시 본문 해당 위치 점프. 현재 캐럿이 있는 씬은 amber accent bar
- **본문 마크다운 에디터** (가변 width, **max 720px reading column**) — 일반 마크다운 + **씬 메타 주석 시각화** (아래)
- **상단 status row** — 영상 제목 + 길이 게이지 + Send CTA
- **하단 액션 바** — 보조 액션 + primary CTA

#### 220 + 720 비율 결정

```
┌─────── 220 ───────┬───────────── 720 (reading column) ───────────┬── 우측 여백 ──┐
│ Scene rail        │ 마크다운 에디터 본문                              │             │
│ (씬 row 6개)      │ (씬 헤더 + meta card + 본문 텍스트)             │             │
└───────────────────┴────────────────────────────────────────────────┴───────────────┘
```

- **220px scenes rail** — 씬 row 의 시각 시민 (id + name + duration + 막대 + 첫 30자 미리보기) 가 모두 한 row 안에 들어가는 최소 너비. 240px 보다 좁게 잡아 본문 reading column 에 시야를 더 양보 (Stage 6 의 좌측 cue rail 260px 와 시각 자리 분리).
- **720px reading column** — DESIGN.md §5 의 reading column 표준. 한국어 본문 ~85자 기준 1줄. 텍스트 stage(Stage 2) 의 본문은 dense canvas (980px) 가 아니라 **reading 자리** 가 본질.
- **우측 여백** — 1440 viewport 에서 약 320~420px. activity feed (320px) 가 들어가면 자연스럽게 채워짐. activity feed 가 닫혀 있으면 본문이 가운데 정렬 + 좌우 여백.

#### 좌측 rail-footer total / delta% LED 게이지

scene rail 의 가장 하단(220px 폭, rail-footer 자리)에 **총 길이 + delta % LED 게이지** 가 항상 보인다 (DESIGN.md §5 의 rail-footer 패턴 확장):

```
─────────────
total
488s
●+1.7%
```

- text.xs muted "total" 라벨
- mono display 18px duration_seconds_sum
- amber LED + mono `+1.7%` length_delta_pct (±5/15/20% 톤 분기)
- 사용자가 본문을 편집하면 이 값이 즉시 갱신 — 좌측 rail 끝 자리이므로 본문에서 시야 이탈 최소화
- 상단 status row 의 길이 게이지와 같은 데이터 두 군데에 표시 (위는 큰 시민, 아래는 작은 시민) — 매일 사용자가 본문에 집중하는 동안 rail-footer 가 보조 신호

#### Scene rail row anatomy

```
┌──────────────────────────────┐
│ ▎ #1 · Hook                  │  ← 좌측 amber accent bar (4px, 활성 씬)
│   8s                         │  ← mono, tabular-nums
│   ▌▌                         │  ← duration 막대 (target 480s 안의 비율)
│   "지금부터 5분 안에…"        │  ← 본문 첫 30자 미리보기 (text.xs muted)
└──────────────────────────────┘
```

- duration 막대는 **씬 안의 비율이 아니라 target 480s 안에서 차지하는 비율.** Hook 8s = 막대 1.6% → 시각적으로 매우 짧게. 사용자가 길이 균형을 즉시 본다.
- rail 하단에 합계 row `total 488s · ●+1.7%`. ±5% 이내 muted, ±5~10% muted bold, ±10~20% amber warning, ±20%+ brick.
- 씬 row 드래그 — 씬 순서 재정렬 (드롭 후 자동으로 `## Scene N` 번호 갱신).

#### 본문 에디터 — 씬 메타 주석 시각화

원본 마크다운의 `<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 -->` 주석을 그대로 노출하지 않고, **씬 헤더 바로 아래 inline meta 카드**로 변환:

```
## Scene 1 — Hook
▎ duration 8s · visual: GPT-5 로고 클로즈업 + 빨간 X자
```

- 좌측 amber bar 4px + mono 톤 inline meta 카드.
- 사용자가 메타를 편집하려면 **카드 클릭** → inline form 으로 toggle (duration_s number input + visual_hint text input). 저장 시 마크다운 주석도 동기 갱신.
- raw markdown 그대로 보고 싶으면 하단 [View raw md] 버튼 → modal viewer.

#### 상단 status row

```
Stage 2 · "GPT-5는 정말 출시될까?"   488s / 480s ●+1.7%   [Send to 3·4·7 →]
```

- 좌: stage 이름 + 영상 제목 (text.lg display) — 영상 제목 클릭 시 brief preview popover
- 중: **길이 게이지** — `488s / 480s ●+1.7%`. amber LED + mono 숫자. 핵심 사인.
- 우: primary CTA `[Send to 3·4·7 →]` amber filled. format validation 통과 + `length_delta_pct` 절대값 ±20% 이내일 때만 활성

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View raw md] | 마크다운 raw viewer (씬 메타 주석 시각화 X, 그대로 노출). modal |
| [View meta.json] | meta.json viewer modal |
| [⟲ Regenerate] | 같은 brief 로 oneshot 재호출 (cache 우회). 변주 받기. amber 강조 X (보조 액션) |
| [Send to 3·4·7 →] | primary CTA. 클릭 시 fan-out sheet 등장 (§4 참조) |

#### 인터랙션 / 키보드

- 본문 마크다운 표준 단축키 (cmd+B / cmd+I 등)
- cmd+J — 다음 씬으로 점프
- cmd+Shift+J — 이전 씬으로 점프
- cmd+R — Regenerate (cache 우회)
- cmd+Enter — Send to 3·4·7
- 씬 메타 카드 클릭 — inline edit form 토글
- 씬 헤더 우클릭 — Move scene up/down · Duplicate · Delete
- 좌측 rail 씬 row 드래그 — 씬 순서 재정렬

#### 상태

| 상태 | 화면 |
|---|---|
| generating (Claude 호출중) | 본문 자리에 skeleton 마크다운 8~10줄 + 좌측 rail skeleton row 6개. 좌측 rail 의 Stage 2 위에 scanline |
| complete | 위 와이어프레임 그대로 |
| length over (±20% 초과) | 길이 게이지가 brick 톤 + [Send] 옆 ⚠ 아이콘 + tooltip "target 480s 대비 ±20% 초과. 본문을 줄이거나 늘려주세요." |
| Claude format error | 본문 자리에 brick 박스 + "스크립트 형식 검증 실패 (씬 헤더 누락 또는 메타 주석 누락)." + [Retry] + [View raw response] |
| cache hit | complete 와 동일하되 상단 우측 muted 배지 "served from cache · 12분 전" + [Regenerate] 보조 |
| empty (씬 0개) | "No scenes generated. Try regenerate or check brief.structure[]." + [Regenerate] |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `# H1` (title) | 상단 status row 영상 제목 | text.lg display Cabinet Medium |
| `target_length_s` | 길이 게이지 분모 + 좌측 rail 막대 비율 기준 | mono tabular-nums |
| `target_type` | 상단 status row 우측 inline badge ("long" / "short") | text.xs muted |
| `style_tone` | brief preview popover 안에서만 | text.sm secondary |
| `## Scene N — <section>` | 좌측 rail row + 본문 헤더 | rail: text.sm Medium / 본문: text.md Cabinet Medium |
| `<!-- duration_s: ... -->` | 씬 헤더 아래 inline meta 카드 (raw 노출 X) | amber bar + mono duration |
| `<!-- visual_hint: ... -->` | 씬 헤더 아래 inline meta 카드 (raw 노출 X) | text.sm muted, "visual:" 접두 |
| 씬 본문 (자연 텍스트) | 마크다운 에디터 본문 | text.base Instrument Sans |
| `meta.duration_seconds_sum` | 좌측 rail 하단 + 상단 status row | mono `488s` |
| `meta.length_delta_pct` | 길이 게이지 우측 | amber LED + mono `+1.7%` |
| `meta.scene_count` | 좌측 rail 헤더 ("6 scenes") | text.xs muted |
| `meta.char_count` | (UI 노출 X — meta.json viewer 에서만) | mono |
| `meta.cache_hit` | 상단 cache 배지 (true 일 때만) | muted pill |
| 트레이서빌리티 주석 (1번째 줄) | (UI 노출 X — raw md viewer 에서만) | mono |

---

## 4. Stage 2 → Stage 3·4·7 전환 (fan-out)

`Send to 3·4·7 →` 액션이 일어나면 메인 캔버스가 **fan-out sheet** 로 전환:

```
┌──────────────────────────────────────────────────────┐
│ ← Send to 3·4·7                            [Run all] │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source script:  ai-news-20260507-103000/script.md  │
│  ✓ 6 scenes · 488s · 1247자                          │
│                                                      │
│  ☑ Stage 3 — TTS         (~$0.30 · 60s)              │
│  ☑ Stage 4 — Storyboard  (Claude only · 30s)         │
│  ☑ Stage 7 — Thumbnail   (~$0.10 · 20s)              │
│                                                      │
│  [Run all] (모두 동시 시작)                           │
│  또는 한 stage 만 선택 후 [Run selected]              │
└──────────────────────────────────────────────────────┘
```

1. script.md (사용자 편집 반영본) 이 Stage 3 / 4 / 7 의 New Run 입력으로 동시 prefill.
2. activity feed 에 "stage 2 → 3·4·7 — script adopted" + 각 stage 시작 엔트리.

> 핵심: Stage 1 의 `Adopt for Stage 2 →` 가 1:1 전환이었던 반면, Stage 2 → 3·4·7 은 **1:3 fan-out**. 사용자는 셋 중 일부만 선택해 시작할 수도 있다 (TTS 만 먼저 돌리고 storyboard 는 나중에 등). 이 선택권이 fan-out sheet 의 디자인 무게를 결정.

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **brief.structure[] 와 생성된 scene 개수 불일치** → 좌측 rail 상단 amber warning "expected 6 scenes (per brief), got 7" + [Compare with brief] 보조 버튼
- **Claude `<output>` 마커 누락** → 본문 자리 brick 박스 + raw response viewer + [Retry with stricter prompt]
- **씬 메타 주석이 씬 헤더 다음 라인이 아닌 곳에** → format validation 실패 → [Retry] 자동 1회, 그래도 실패 시 raw markdown 노출 + 사용자 수동 수정 안내
- **사용자가 본문에서 씬 헤더를 수동으로 추가/삭제** → 좌측 rail 자동 동기, length 게이지 즉시 갱신
- **사용자가 듀레이션 메타를 수동 수정** → `length_delta_pct` 즉시 재계산, 길이 게이지 색 톤 갱신
- **target 480s, 결과 670s** (`length_delta_pct +40%`) → 길이 게이지 brick + [Send] disabled + tooltip "본문을 줄여주세요"
- **cache hit** → 상단 우측 muted 배지 "served from cache · 12분 전" + [Regenerate] 보조

### 안티-패턴 (절대 하지 말 것)
- ❌ 마크다운 에디터를 WYSIWYG 으로 (라이트 워드프로세서 톤) — 산업적 정밀감 깬다. raw markdown 본질 유지하되 씬 메타만 시각화
- ❌ 좌측 rail 막대를 씬 안 비율로 그리기 — target 480s 안의 비율이어야 시각적 길이 의식이 생김
- ❌ 길이 게이지를 traffic-light 3색 (red/yellow/green) 으로 — amber 단일 시스템 깬다. amber LED + brick 만 사용
- ❌ Send CTA 가 fan-out 인데 "Send to Stage 3" 단일 라벨 — `Send to 3·4·7` 처럼 fan-out 임이 라벨에서 명확해야
- ❌ 씬 메타 주석을 본문에 raw 그대로 노출 — 검수 친화 X. badge 카드로 시각화
- ❌ Regenerate 를 amber primary CTA 로 — 메인 액션은 Send, 변주는 보조
- ❌ Strategy 라디오에서 disabled 옵션 (per_scene / hybrid) 을 제거 — 향후 확장 길이라는 신호가 사라짐. "(coming soon)" 라벨로 보존
- ❌ 비용 / 호출 횟수를 큰 글씨로 — Claude Code 구독 통합 stage 라 footer mono 한 줄로 충분

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 2 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 진행 UX (Claude oneshot 호출)
- Claude CLI 1회 호출 = 30~60s. 본문 자리 skeleton 8~10줄 + 좌측 rail skeleton 6 row + ambient scanline + 현재 sub-phase 1줄 (`brief read` · `prompt render` · `claude generate` · `format validate`)
- menubar: `generating · 70%` 한 줄
- 윈도우 닫고 돌아오면: "12초 전 시작 · generating" 카드 한 장으로 컨텍스트 즉시 복원
- 30~60s 면 사용자가 윈도우 떠나는 게 흔함 — menubar 가 **첫 시민**

### 6.2. 실패 복구 호 (format validation 실패 또는 length over)
- Claude `<output>` 누락 / 씬 헤더 형식 깨짐 → raw response 보존 + brick 박스 + [View raw] + [Retry with stricter prompt]
- `length_delta_pct` ±20% 초과 → 길이 게이지 brick + [Send] disabled. 사용자가 본문 직접 편집해서 줄이거나 [Regenerate] 로 변주 받기
- format error 자동 재시도 1회만 — 무한 retry 안 함 (Claude 비용 + 사용자 답답함)
- 실패해도 raw markdown 은 항상 `meta.json` 에 보존 → 사용자가 수동 수정 후 [Validate & accept] 가능

### 6.3. Retention / identity
- **첫 script.md 생성 + 검수 + Send 까지 30분 이내** (onboarding 호) — Stage 1 brief Adopt → Stage 2 New Run → 검수 + 최소 편집 → Send
- **30번째 script.md 에서도 지치지 않는 정보 밀도** (long-term 호) — Source picker 의 Last 5 brief / cmd+O browse / [Regenerate] 변주 / 좌측 scene rail 의 빠른 점프 — 매일 새 script 를 만드는 사용자에게도 화면이 답답하지 않아야 함
