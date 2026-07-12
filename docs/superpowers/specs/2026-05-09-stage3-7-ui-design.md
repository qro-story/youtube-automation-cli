# Stage 3-7 UI — Design Spec

**Status:** Approved (brainstorming 산출). 구현 plan 은 stage 별로 분할 (`docs/superpowers/plans/2026-05-09-stage{3,4,5,6,7}-ui.md`, 후속 작성).

**Goal:** Tauri 데스크톱 앱 안에서 Stage 3 (yt-tts), Stage 4 (yt-storyboarder), Stage 5 (yt-imager), Stage 6 (yt-editor), Stage 7 (yt-thumbnailer) 의 UI 를 구현해 사용자가 한 번의 daily flow (sheet → review → send) 로 영상 한 편을 끝까지 만들 수 있게 한다.

**Scope:** MVP. 각 stage 의 1순위 사용자 흐름만 v1, 부가 시민은 v2 위임 — Stage 2 UI spec 패턴과 동일.
- 포함: 5 stage 의 New Run sheet + 결과 검수 화면 + Send 핸드오프, Daily-friction primitives 4종 공유, Stage 6 의 렌더 진행 화면 (long-form UX 정수)
- 제외 (v2): 부분 재생성, [Resume from #N], NLE 4-track edit mode timeline, deep-link 역방향, 외부 도구 실 동작, 카드 확장 view / 우클릭 context menu / ✓ ok 토글

**Non-goals (영구 제외):**
- multi-user / 협업 UI (DESIGN.md §1)
- Stage 8 자동 업로드 (memory + DESIGN.md §1)

**참조 디자인:** `DESIGN.md` (디자인 시스템 SSOT) + `docs/design/stage-{3,4,5,6,7}.md` (각 stage 화면 사양, 시각적으로 픽스됨).
**참조 시스템:** Stage 2 UI spec (`docs/superpowers/specs/2026-05-09-stage2-ui-design.md`) — 동일한 4-state branching · 신규 command 패턴 · store/lib 구조.
**전제 plan:** UI Phase 0~3 plan (`docs/superpowers/plans/2026-05-09-tauri-ui-foundation-dashboard-stage01.md`, 미구현) 와 Stage 2 UI plan (다른 세션 작성중) 위에 얹힌다.
**전제 backend:** macOS app foundation plan (`docs/superpowers/plans/2026-05-09-macos-app-foundation.md`, 미구현) 의 Tauri 모듈 (db / spawn / stdout_reader / cancel / recovery / caffeinate / tray / cost / poll) 가 가져다 쓸 수 있는 상태라고 가정.

---

## 1. Architecture

### 1.1. 한 줄 요약

Stage 3-7 UI 는 *frontend-heavy* canvas 5종. 백엔드는 stage 별 read-only 조회 command + 파일 IO command + 기존 `spawn_stage` 재사용. **DB 스키마 변경 없음** (foundation plan 이 정의한 `runs / stage_runs / stage_outputs / cost_events` 그대로 사용).

### 1.2. 추상화 수준 — Medium (primitives 만 공유)

| 층 | 결정 |
|---|---|
| 디자인 토큰 (색·폰트·간격·radius) | DESIGN.md SSOT, 모든 stage 동일 |
| 공통 primitives (4종, §2) | shared 컴포넌트 — `<SourcePicker>` `<CostChip>` `<CacheBadge>` `<RegenLED>` |
| Asset Review canvas | stage 별 자체 구현 — 메인 자산 영역의 차이가 커 추상화 가치 낮음 |
| New Run sheet 골격 | stage 별 자체 구현, 단 4종 primitives + DESIGN.md §9.7 field-label `.cli` hint 일관 |
| Tauri commands | stage 별 신규 추가 (Stage 2 UI spec 의 list_recent_briefs / read_script_file / write_script_file 패턴) |

> **결정 근거:** Stage 3 (waveform + cue rail) / Stage 4 (텍스트 카드 그리드) / Stage 5 (이미지 그리드) / Stage 6 (비디오 + timeline) / Stage 7 (썸네일 카드 + 텍스트 패널) 의 메인 자산 영역이 시각적으로 너무 다름. canvas 자체를 추상화하면 prop 폭발 또는 escape hatch. **High abstraction (slot 기반 canvas)** 는 선택지로 검토했으나 거부.

### 1.3. 5 stage 의 공통 4-state 분기

Stage 2 UI spec § 1.3 와 동일 패턴:

```
Stage{N}Canvas mount
  └─ invoke list_stage_runs({projectId, stage}) → 최근 row
     ├─ row 없음              → <NewRunSheet/>                         (idle)
     ├─ status = "running"    → <{Stage}Review mode="generating"/>      (skeleton)
     ├─ status = "completed"  → invoke read_<output>_file → <{Stage}Review mode="complete"/>
     └─ status = "failed"     → <{Stage}Review mode="error" message=…/>
```

5 stage 모두 동일. 단 Stage 6 만 generating 상태가 **별도의 진행 화면 (§4.3)** — Pass 3 long-form UX 의 정수.

### 1.4. 3-pane 안에서의 자리

| pane | 변경 |
|---|---|
| 좌측 stage rail (240px) | 변경 없음. cmd+3~7 / click 으로 진입 (UI Phase 0~3 plan 의 stage rail 재사용) |
| 메인 canvas | 각 stage 의 화면이 점유 |
| 우측 activity feed (320px) | 변경 없음. 각 stage 의 stage-event 가 자동 등장 |

### 1.5. Cross-stage concurrency

Stage 6 final 렌더 (10분~1시간) 가 도는 동안 사용자는 다른 stage 로 자유 이동 가능 — design doc 의 "background-friendly" 정합. foundation 의 setsid + tray + recovery 인프라가 이미 다중 동시 실행을 보장.

UI 표현:
- stage rail 의 진행중 stage 항목에 **amber LED 펄스** (DESIGN.md §9.1 status LED 패턴)
- menubar (in-app, DESIGN.md §5) 우측에 가장 시간이 큰 진행중 stage 의 progress 표시 (e.g., `S6 · 38% · ETA 37min`)
- 단 한 화면에 amber 1~2 군데 룰 (DESIGN.md §4) — 진행중 stage 가 여러 개면 menubar 만 amber, rail 항목은 muted LED 펄스로 톤 다운

---

## 2. Phase A — 공통 Daily-friction Primitives

| Primitive | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 |
|---|:---:|:---:|:---:|:---:|:---:|
| `<SourcePicker>` | ✓ | ✓ | ✓ | ✓ (×2 multi-source) | ✓ (×2 multi-source) |
| `<CostChip>` | ✓ | — (TimeEstimateChip 사용) | ✓ | — (TimeEstimateChip 사용) | ✓ |
| `<CacheBadge>` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `<RegenLED>` | — | — | ✓ (씬 카드별) | — | ✓ (variant 카드별) |

`<RegenLED>` 는 카드 그리드 자리에서만 — Stage 3/4/6 은 단일 자산 (waveform / 한↔영 페어 / 비디오) 이라 카드별 LED 가 의미 없음. Stage 3/6 은 단계별 cache hit 시 `<CacheBadge>` 만으로 충분.

### 2.1. `<SourcePicker>`

```tsx
interface SourcePickerProps {
  stageType: "script" | "storyboard" | "image_pack" | "audio_pack" | "brief" | "final";
  selectedRunId: number | null;
  onSelect: (run: StageOutputRow) => void;
  // multi-source 자리 (Stage 6/7) 에서는 picker 를 N 개 stack
  // brief_id 자동 매칭은 부모 (stage canvas) 가 두 picker 의 selected 를 보고 처리
}
```

| 시민 | 동작 |
|---|---|
| dropdown 본체 | "Last 5 by recency" — `list_recent_<output_type>` 결과 |
| "Browse…" 항목 | Tauri `dialog::open` 으로 native file picker. 외부 brief 선택 가능 (DB 에 없는 — CLI 로만 돌린 산출물 — 도 시작 가능) |
| 선택된 row 의 inline 메타 | stage 별 다름 (Stage 3 = `488s · 6 ▾`, Stage 5 = `9:16 · 6 scenes ▾`, etc.) |
| Regenerate prefill 동작 | 부모가 `selectedRunId` 를 직전 run 으로 prefill — 사용자가 옵션 일부만 바꾸고 [Run] |

### 2.2. `<CostChip>`

```tsx
interface CostChipProps {
  amountUsd: number;
  variant?: "footer" | "inline";  // footer = "Estimated: ~$0.30", inline = "$0.30"
  breakdown?: { label: string; amountUsd: number }[];  // Stage 3 의 "TTS $0.018 + Whisper $0.048" 단계별 표시 시
}
```

mono `$0.32` tabular-nums (DESIGN.md §3 mono 룰). breakdown 이 있으면 footer 자리에서 `"Estimated: TTS $0.018 + Whisper $0.048 ≈ $0.07"` 형식. Stage 4 (Claude subscription, 비용 0) 는 amountUsd 대신 `time_estimate` 만 받는 별도 footer 시민 (`<TimeEstimateChip>`) 사용 — CostChip 과 동일 자리, 다른 컴포넌트.

### 2.3. `<CacheBadge>`

```tsx
interface CacheBadgeProps {
  cachedAt: number;  // unix ts
  scope?: "all" | "partial";  // all = "served from cache · X분 전", partial = "5/6 served from cache"
}
```

muted pill (DESIGN.md §4 status.cached 톤). 출처 위치:
- Stage 3-7 결과 화면의 상단 status row 우측
- Stage 5/7 의 카드별 ●cached LED 는 별도 시민 (`<RegenLED state="cached"/>`) — 같은 톤이지만 자리/크기가 다름

### 2.4. `<RegenLED>`

```tsx
type RegenLEDState = "cached" | "elapsed";  // v1
// type RegenLEDState = "cached" | "elapsed" | "fail" | "inflight";  // v2

interface RegenLEDProps {
  state: RegenLEDState;
  elapsedS?: number;  // state="elapsed" 시 표시
  retryCount?: number;  // v2
}
```

v1 시각화:
- `cached` — muted dot + "cached" 라벨 (text.muted + text.xs mono)
- `elapsed` — amber dot + `12.4s` mono tabular-nums

v2 추가 variants (`fail` / `inflight`) + retry 표시는 후속 plan.

### 2.5. Regenerate v1 동작

5 stage 공통:

1. 결과 화면 하단 액션 바의 `[⟲ Regenerate]` 또는 `[⟲ Re-synthesize]` 또는 `[⟲ Re-render]` 버튼 (ghost · 비-amber)
2. 클릭 시 New Run sheet 가 **현재 run 의 옵션 prefill 상태로** 다시 열림
3. 사용자가 일부 값 변경 (voice / quality / variants / skip cache 등) 후 [Run]
4. spawn_stage 가 새로 호출됨. cache key 가 옵션에 따라 hit / miss

multi-source stage (6, 7) 도 동일 패턴 — 두 SourcePicker 모두 prefill, 사용자가 한쪽만 바꿔서 [Run] 가능.

이 패턴이 **부분 재생성 v2** 를 자연스럽게 대체:
- voice 만 바꿔서 재합성 → SourcePicker 동일 + voice 변경 → TTS 캐시 miss + Whisper 캐시 miss (audio_hash 변경)
- quality 만 변경 → SourcePicker 동일 + quality 변경 → 전체 cache key 변경

### 2.6. New Run sheet 공통 골격 (stage 별 자체 구현)

primitives 사용 + DESIGN.md §9.7 field-label `.cli` hint 일관:

```
┌─ <stage> New Run sheet ──────────────────────────────────┐
│  Source — <SourcePicker stageType={...}/>                │
│  (선택 stage 만) Source 2 — <SourcePicker .../>          │  ← Stage 6/7 multi-source
│  Engine radio (POC 1개 활성, 나머지 disabled "(coming soon)")│
│  Quality / Voice / Variants … (stage 별 다름)            │
│  ▾ Advanced (output dir + skip cache)                    │
│  ─────────────                                            │
│  Footer: <CostChip amountUsd=... variant="footer"/>      │
│         또는 <TimeEstimateChip seconds=...></>            │
│         의존성 체크 (Stage 6 만, Footer 우측)             │
└──────────────────────────────────────────────────────────┘
```

각 stage 의 sheet 컴포넌트는 자체 파일 (`frontend/src/views/stage{N}/NewRunSheet.tsx`).

---

## 3. Phase B — Stage 4 Storyboarder (단순)

화면 2종 — `Stage4Canvas.tsx` 가 §1.3 의 4-state 분기 후 NewRunSheet / StoryboardReview 로.

### 3.1. New Run sheet 핵심 시민

- `<SourcePicker stageType="script"/>`
- Script preview (접기, 기본 닫힘 — 펼치면 title / length / style_tone / aspect_ratio)
- Advanced (output dir + skip cache)
- Footer: `<TimeEstimateChip>` "1 Claude call · ~30s"

CLI 매핑은 design doc § 2.1 그대로.

### 3.2. Storyboard 검수 화면 핵심 시민

```
┌── main canvas ────────────────────────────────────────────────────┐
│ Stage 4 · "주식이 폭락한 날…"   6 scenes · 9:16   [Send to 5 →]   │
│ <CacheBadge.../>  (cache hit 시)                                   │
├───────────────────────────────────────────────────────────────────┤
│ ▎ Global style banner [Copy]                                      │
├───────────────────────────────────────────────────────────────────┤
│  scene 카드 그리드 (2-col 1280 / 3-col 1440+)                     │
│   - 카드 헤더: #N · <label> · <duration>s                          │
│   - 본문: 한 (Instrument Sans) ↕ EN (IBM Plex Mono) 세로 페어     │
│   - 액션: [Copy prompt]                                           │
├───────────────────────────────────────────────────────────────────┤
│ [View .json] [View meta.json]    [⟲ Regenerate]  [Send to 5 →]    │
└───────────────────────────────────────────────────────────────────┘
```

### 3.3. 컴포넌트 / 파일 구조

```
frontend/src/views/stage4/
├── Stage4Canvas.tsx           # 진입점, 4-state 분기
├── NewRunSheet.tsx            # idle 화면
├── StoryboardReview.tsx       # generating / complete / error 화면
├── components/
│   ├── GlobalStyleBanner.tsx  # 상단 amber accent banner + [Copy]
│   ├── SceneCard.tsx          # 한↔영 페어 + [Copy prompt]
│   └── SceneCardGrid.tsx      # 2/3-col 그리드 layout
├── store/
│   └── storyboard.ts          # storyboard.json 결과 + derived signals
└── lib/
    └── parseStoryboard.ts     # JSON 파싱 (이미 yt_storyboarder 가 schema 정의)
```

### 3.4. Tauri commands (신규 2개)

- `list_recent_storyboards(limit) → Vec<RecentStoryboard>` — Last 5 + brief_id, scene_count, aspect_ratio
- `read_storyboard_file(path) → String` — allowlist `<project_root>/output/stage4/`

`spawn_stage("storyboarder", ...)` 재사용.

### 3.5. v2 위임

- 카드 클릭 확장 view (한↔영 매핑 1:1 강조)
- 카드 ✓ ok 토글 (검수 진척 시그널)
- 카드 hover / 우클릭 context menu (Copy visual_hint_ko, View raw scene JSON, Mark for re-prompt)

---

## 4. Phase C — Stage 6 Editor (수렴점, long-form UX 정수)

화면 3종 — `Stage6Canvas.tsx` 가 NewRunSheet / RenderProgress / VideoReview 로 분기. **렌더 진행 화면이 별도 컴포넌트** 인 점이 다른 stage 와 다름.

### 4.1. 진입 시 첫 표시 분기 (§1.3 변형)

```
Stage6Canvas mount
  └─ invoke list_stage_runs({projectId, stage: "editor"}) → 최근 row
     ├─ row 없음              → <NewRunSheet/>                  (idle)
     ├─ status = "running"    → <RenderProgress/>               (long-form)
     ├─ status = "completed"  → invoke read_final_meta → <VideoReview/>
     └─ status = "failed"     → <RenderProgress mode="error"/>
```

### 4.2. New Run sheet (multi-source)

- `<SourcePicker stageType="image_pack"/>` (Stage 5)
- `<SourcePicker stageType="audio_pack"/>` (Stage 3) — **brief_id 자동 매칭** 으로 prefill, 불일치 시 amber warning + [Continue anyway]
- Aspect 라디오 (9:16 / 16:9, mono inline 해상도)
- Quality 라디오 (final / draft, mono inline 예상 시간) — **둘 다 v1**
- Advanced (FPS / no-burn-in / output dir / remotion dir)
- Footer: `<TimeEstimateChip>` + dependency check (✓ node ✓ npx ✓ ffprobe)

`check_dependencies` Tauri command 신규.

### 4.3. 렌더 진행 화면 (Pass 3 long-form UX 정수)

```
┌── main canvas ────────────────────────────────────────────────────┐
│ Stage 6 · "주식…"   final · 9:16 · 1080p   [✕ Cancel]              │
├───────────────────────────────────────────────────────────────────┤
│  ▓▓▓▓▓▓▓▓░░░░░░░░░░░░  38%   ← scanline 잔잔 (DESIGN.md §9.8)    │
│                                                                    │
│  Step 4 of 6 · Rendering frames                                   │
│  ETA 37 min · Started 23 min ago                                  │
│                                                                    │
│  ▾ Sub-phase checklist                                            │
│   ✓ npm install              (4 min · cached this run)           │
│   ✓ Prepare props.json       (8s)                                 │
│   ✓ Chrome warmup            (12s)                                │
│   ◐ Rendering frames         (11 min · 4232/14169 frames)         │
│   ○ Encoding mp4             (~18 min)                            │
│   ○ Finalize                 (~30s)                               │
├───────────────────────────────────────────────────────────────────┤
│  Recent log (tail)                                          [📋]  │
│   [11:42:18] Bundling Remotion project... done in 8.4s            │
│   [12:01:14] Rendering frame 4232/14169 (29.9%)                    │
│   ...                                                              │
└───────────────────────────────────────────────────────────────────┘
```

핵심 시민 — design doc § 2.2 그대로:
- 큰 progress bar + scanline (`<RenderProgressBar/>`)
- 현재 Step + ETA + 시작 시각 절대 거리
- Sub-phase ✓/◐/○ checklist (`<SubPhaseChecklist/>`, 기본 펼침)
- Recent log tail (마지막 8-10줄 mono, 스크롤 lock + 클립보드 복사)

#### menubar tray + 복귀 카드 wire-up

foundation 의 `tray.rs` (menubar 표시 모듈) 와 `recovery.rs` (윈도우 닫혔다 다시 켜졌을 때 orphan reconcile) 를 **UI 가 wire-up 만**:

| 시민 | 구현 |
|---|---|
| menubar tray text | foundation tray.rs API 호출 — `update_tray("S6 · 38% · rendering frames · ETA 37min")` |
| 복귀 카드 | recovery.rs 가 startup 시 active stage_run 발견 시 frontend 에 emit. App.tsx 가 listen 해서 메인 캔버스 정중앙에 카드 표시 |
| sleep 방지 | foundation `caffeinate.rs` 가 stage_run status="running" 인 동안 자동. UI 영향 X |

> 요점: **foundation 이 인프라를 다 처리**. UI 는 표시 + cosmetic 만.

### 4.4. Video Review 화면

```
┌── main canvas ────────────────────────────────────────────────────┐
│ Stage 6 · "주식…"   472.3s · 9:16 · 1080p · 184MB   [Send to 7 →]│
│ <CacheBadge.../> (해당 시)                                         │
├───────────────────────────────────────────────────────────────────┤
│  중앙 비디오 플레이어 (9:16 native, max-height 480px)              │
│  하단 scrubber (amber playhead)                                    │
├───────────────────────────────────────────────────────────────────┤
│  씬 timeline (6 segment, 너비 = duration 비례, click jump)         │
├──────────┬─────────────────────────────────────────────────────────┤
│ Cue rail │ Now playing — cue 14 of 38                              │
│ (260px)  │ 00:02:34 → 00:02:38 + 본문 + burn-in 상태 + prev/next   │
├──────────┴─────────────────────────────────────────────────────────┤
│ [View .srt] [Open in Finder] [View meta.json] [⟲ Re-render] [Send] │
└───────────────────────────────────────────────────────────────────┘
```

핵심 시민 — design doc § 2.3 그대로:
- 비디오 플레이어 (`<VideoPlayer/>`, fullscreen 지원 — Stage 6 만의 예외)
- 씬 timeline segment (`<SceneTimeline/>`, 너비 비례 + amber playhead)
- cue rail + Now playing — Stage 3 의 컴포넌트 (`<CueRail/>`, `<NowPlaying/>`) 그대로 재사용

draft 모드 결과면 상단 status row 우측에 amber pill `"draft 720p"` + `[Re-render as final]` 강조.

### 4.5. 컴포넌트 / 파일 구조

```
frontend/src/views/stage6/
├── Stage6Canvas.tsx           # 진입점, 4-state + render-in-flight 분기
├── NewRunSheet.tsx
├── RenderProgress.tsx         # long-form UX 화면 (별도 컴포넌트)
├── VideoReview.tsx            # 결과 검수
├── components/
│   ├── RenderProgressBar.tsx  # 큰 progress bar + scanline
│   ├── SubPhaseChecklist.tsx  # ✓/◐/○ 체크리스트
│   ├── RecentLogTail.tsx      # 8-10줄 스크롤 lock + [📋]
│   ├── DependencyCheck.tsx    # node/npx/ffprobe ✓✗
│   ├── SceneTimeline.tsx      # 6 segment 비례 timeline (Video Review 자리)
│   └── ResumeCard.tsx         # 복귀 카드 (윈도우 재진입 시)
├── store/
│   └── render.ts              # render in-flight signals + foundation event 구독
└── lib/
    └── parseRenderEvent.ts    # foundation stage-event JSON-line 파싱 (sub-phase 매핑)
```

### 4.6. Tauri commands (신규 4개)

- `list_recent_image_packs(limit) → Vec<RecentImagePack>` — Stage 5 의 manifest.json 들 (Stage 6 source picker 1)
- `list_recent_audio_packs(limit) → Vec<RecentAudioPack>` — Stage 3 의 audio.mp3+srt+meta 들 (Stage 6 source picker 2)
- `check_dependencies() → DependencyStatus` — node / npx / ffprobe PATH 검사
- `read_final_meta(path) → FinalMeta` — meta.json + srt 함께 읽음

`spawn_stage("editor", ...)` 재사용.

### 4.7. v2 위임

- **NLE 4-track edit mode timeline** (V1 stills sage / CC captions blueprint / A1 narration amber / A2 music violet) — design doc § 2.3 의 "amber 단일 룰의 명시적 예외" 섹션 전체. Edit mode 진입 버튼 자체가 v2.
- Scene-by-scene re-render (design doc § 5 의 안티-패턴에도 명시)
- 렌더 도중 macOS sleep 후 재개 시 자동 진행 표시 (caffeinate 가 sleep 자체를 막아서 발생 빈도 낮음)

---

## 5. Phase D — 크로스-스테이지 흐름

### 5.1. Cross-stage concurrency 시그널

- **stage rail 의 진행중 항목** — amber LED 펄스 (DESIGN.md §9.1) + 옆에 mono `38%` 또는 `2/6`
- **menubar tray** — foundation tray.rs 가 가장 시간이 큰 진행중 stage 의 progress 노출
- **activity feed** — 모든 stage-event 가 자동 등장

이 시그널은 stage canvas 어디서든 보이며, 사용자가 다른 stage 작업 중에도 진행 상황 인지.

### 5.2. Stage rail navigation

UI Phase 0~3 plan 의 stage rail 컴포넌트 그대로 재사용. 단축키 cmd+1~7 매핑은 거기서 정의됨. Stage 3-7 plan 들은 각 자기 stage rail 항목의 mini-icon (DESIGN.md §9.6, kind 별로 wave / board / img / video / thumb) 만 wire.

### 5.3. Activity feed

foundation 의 `stage-event` Tauri event 구독 → activity feed entry 자동 추가. 단순 wire-up:

```ts
// App.tsx 또는 layout level
listen("stage-event", (event) => {
  activityFeed.push({
    timestamp: event.payload.timestamp,
    stage: event.payload.stage,
    status: event.payload.status,
    message: event.payload.message,  // e.g., "stage 4 → stage 5 — storyboard adopted, 6 prompts queued"
  });
});
```

별도 신규 command 불필요.

### 5.4. Send to N → handoff (prefill 패턴)

Stage 2 UI spec 의 `stage2InitialBrief` signal 패턴과 동일. 신규 signal:

| signal | 어느 stage 의 [Send to N] 가 set |
|---|---|
| `stage3InitialScript` | Stage 2 의 [Adopt for Stage 3 →] |
| `stage4InitialScript` | Stage 2 의 [Adopt for Stage 4 →] |
| `stage5InitialStoryboard` | Stage 4 의 [Send to Stage 5 →] |
| `stage6InitialSources` | Stage 3 / 5 의 [Send to Stage 6 →] (image + audio 둘 다 set) |
| `stage7InitialSources` | Stage 6 의 [Send to Stage 7 →] (brief + script + final.mp4 set) |

각 stage canvas mount 시 `<SourcePicker selectedRunId={initialSignal()?.runId}/>` 로 prefill. signal 은 한 번 사용 후 null clear.

### 5.5. brief_id 자동 매칭 (Stage 6/7 multi-source)

multi-source picker 가 있는 stage 에서, 첫 picker 가 변경되면 두 번째 picker 가 동일 `brief_id` 의 row 를 자동 prefill. `brief_id` 는 foundation 의 `stage_outputs.original_data_json.brief_id` 에 박혀 있음 (Stage 1 plan contract).

```ts
// Stage 6 NewRunSheet
const imagePack = createSignal<RecentImagePack | null>(null);
const audioPack = createMemo(() => {
  if (!imagePack()) return null;
  const matched = recentAudioPacks().find(a => a.brief_id === imagePack()!.brief_id);
  return matched ?? null;  // 불일치면 사용자가 직접 선택, 그때 amber warning
});
```

### 5.6. v2 위임

- **deep-link 역방향** — Stage 5 의 content policy 4xx 카드의 [Edit prompt in Stage 4] 같은 cross-stage deep-link. v1 은 단순 brick + 메시지만, [Edit] 버튼 자체 X.
- **[Open in Photoshop] 실 동작** — Stage 7 의 외부 도구 deep-link. v1 은 macOS `open` command (Finder fallback) 단순 호출만, Photoshop / Figma fallback chain 은 v2.
- **[Resume from #N]** — Stage 5/7 의 partial fail 복구 버튼. v1 은 단순 brick + "재시도하려면 Regenerate" 안내만.

---

## 6. Tauri commands (총 정리)

신규 commands per stage. 모두 `src-tauri/src/commands.rs` 에 추가. 패턴 (`Result<T, String>` + `State<'_, Arc<Db>>`) 은 Stage 2 UI spec § 3 와 동일.

| Stage | 신규 command | 용도 |
|---|---|---|
| 3 | `list_recent_audio_packs(limit)` | Stage 6 source picker 가 사용. Stage 3 자체의 source picker 는 `list_recent_scripts` (Stage 2 가 정의 필요) |
|   | `read_audio_meta(path)` | meta.json + subtitles.srt 함께 |
| 4 | `list_recent_storyboards(limit)` | Stage 5 source picker 가 사용 |
|   | `read_storyboard_file(path)` | storyboard.json |
| 5 | `list_recent_image_packs(limit)` | Stage 6 source picker 가 사용 |
|   | `read_image_manifest(path)` | manifest.json + scenes 디렉토리 metadata |
|   | `read_image_file(path)` | 개별 PNG byte stream (Tauri asset protocol) |
| 6 | `list_recent_finals(limit)` | Stage 7 source picker 가 사용 |
|   | `check_dependencies()` | node / npx / ffprobe PATH 검사 |
|   | `read_final_meta(path)` | meta.json + subtitles.srt |
|   | `read_video_file(path)` | final.mp4 stream (asset protocol) |
| 7 | `read_thumbnail_pack(path)` | thumbnails/ 디렉토리 + text_candidates.json + manifest.json |
|   | `open_in_external(path, app)` | macOS `open -a` wrapper. v1 은 `open <path>` 단순화 (Finder), v2 가 Photoshop/Figma fallback |

`spawn_stage` / `list_stage_runs` / `list_stage_outputs` / stage-event 는 foundation 제공, 모든 stage 가 재사용.

allowlist 정책: 모든 read/write command 가 `<project_root>/output/stage{N}/` 으로 제한 (Stage 2 UI spec § 3.2 패턴).

---

## 7. 에러 핸들링 (3-layer per stage)

Stage 2 UI spec § 4 패턴 동일. 각 stage 별 에러 매트릭스 detail 은 design doc 의 § 5 (Edge cases) 와 § 6.2 (실패 복구 호) 참조.

### 7.1. Generation 에러 (CLI exit non-zero)

- API 키 누락 → New Run sheet 단계에서 차단 + [Settings] 링크
- API 4xx (content policy 등) → 결과 화면 brick + [Retry]. Stage 5/7 partial fail 시 이미 생성된 자산 보존
- API 5xx / rate limit → foundation 의 자동 backoff + amber pill "retrying (1/N)"
- format/parse 검증 실패 → brick + [View raw response] (raw response 가 stage_outputs 에 저장된 경우)

### 7.2. 파일 IO 에러

- allowlist 위반 → dev console error (사용자 invisible — 이건 dev 버그)
- 권한 / fs full → status row "save failed · retrying" amber → 자동 1회 재시도 → 실패 시 modal "저장 실패"
- 외부 파일 삭제 (예: 사용자가 Finder 에서 PNG 삭제) → brick + [Reload]

### 7.3. Format/parse 에러 (frontend 파싱)

- 트레이서빌리티 / 헤더 누락 → brick + [View raw <output>]
- 부분 누락 (메타 주석 등) → partial parse + 해당 row amber `⚠` + tooltip

### 7.4. 핵심 원칙

**에러 발생해도 사용자 작업 손실 X.** 이미 생성된 자산은 디스크 보존, signal 은 메모리 유지, write 실패 시 clipboard fallback. mode="error" 로 가는 건 generation 실패 / read 실패 두 케이스만.

---

## 8. 테스팅 전략

Stage 2 UI spec § 5 패턴. 각 stage 별로:

### 8.1. Backend Rust unit (per command)

- `list_recent_<type>_returns_empty_on_fresh_db`
- `list_recent_<type>_orders_by_started_at_desc`
- `list_recent_<type>_filters_to_completed_<stage>_only`
- `read_<output>_file_rejects_path_outside_output_dir`
- `read_<output>_file_returns_content_inside_allowlist`

Stage 6 만 추가:
- `check_dependencies_detects_missing_node`
- `check_dependencies_detects_missing_ffprobe`

### 8.2. Frontend lib unit

`frontend/src/views/stage{N}/lib/parse<Output>.test.ts` — JSON / SRT / manifest 파싱 라운드트립.

### 8.3. 통합 E2E

`tests/integration/test_stage{N}_full_cycle.py` — backend foundation plan 의 `test_full_cycle.py` 패턴. **read 라운드트립 + spawn → stage_runs/stage_outputs INSERT 검증만**, 실 LLM 호출 X.

### 8.4. Manual smoke (자동으로 못 잡는 부분)

stage 별 design doc 의 § 6 (Pass 3 review) 의 사용자 흐름 시나리오를 manual smoke checklist 로:

- Stage 3 — cmd+3 진입 → BriefPicker → [Run] → 25s 후 waveform + cue rail → space 재생 → cue rail 클릭 점프
- Stage 4 — cmd+4 진입 → ScriptPicker → [Run] → 30s 후 카드 그리드 → [Copy prompt] → [Send to 5]
- Stage 5 — cmd+5 진입 → StoryboardPicker → [Run] → 60-120s sequential 카드 갱신 → [Send to 6]
- Stage 6 — cmd+6 진입 → dual source brief_id 자동 매칭 → [Run] → 진행 화면 sub-phase 전환 → 윈도우 close → menubar 진행 표시 → 다시 윈도우 → 복귀 카드 → [Continue watching] → 완료 후 비디오 플레이어
- Stage 7 — cmd+7 진입 → brief + script picker → [Run] → 70-130s 후 3 카드 + 텍스트 패널 → Quick combo 채움 → [Open in Photoshop]

---

## 9. 의존성 / 가정 / 위험

### 9.1. 의존성

- **Foundation plan (`docs/superpowers/plans/2026-05-09-macos-app-foundation.md`, 미구현)** 의 다음 산출이 선행 필요:
  - `runs / stage_runs / stage_outputs / cost_events` 테이블
  - `spawn_stage` / `list_stage_runs` / `list_stage_outputs` Tauri command
  - stage-event JSON-line protocol (started / progress / output_saved / completed / failed / cost / sub_phase)
  - tray.rs (menubar text 갱신 API)
  - recovery.rs (orphan stage_run 발견 시 frontend emit)
  - caffeinate.rs (자동 sleep 방지)
  - poll.rs (외부 CLI 실행도 activity feed 에 등장)
- **UI Phase 0~3 plan (1차 plan, 미구현)** 의 다음 시민:
  - 좌측 stage rail (240px) — stage 3-7 항목 + cmd+3~7 단축키 매핑
  - 우측 activity feed (320px) — stage-event 구독
  - 메인 menubar (in-app, 28px) + tray API wire-up
  - `activeStage` signal + `setActiveStage(name)` setter
  - DESIGN.md 의 디자인 토큰을 CSS variables 로 노출 (font-family / color / spacing)
  - 공통 atoms (Button / Input / Select / Toggle / Slider / Card / Sheet / Modal / StatusBadge / StatusLED — DESIGN.md §9 그대로)
- **Stage 2 UI plan (다른 세션 작성중)** 와의 정합:
  - `list_recent_briefs` / `read_script_file` / `write_script_file` 신규 command 가 합의된 인터페이스로 구현됨 (Stage 3, 4 가 동일 `list_recent_scripts` 패턴 추가)
  - `<SourcePicker stageType="brief">` 의 첫 구현이 Stage 2 → 본 spec 의 §2.1 와 정합 검증

### 9.2. 가정

- foundation 의 stage-event 가 다음 sub-phase 키를 emit (Stage 6 진행 화면이 사용):
  - Stage 3: `tts_synth` / `whisper_align`
  - Stage 4: `script_parse` / `claude_generate` / `marker_extract` / `format_validate`
  - Stage 5: `scene_<idx>_generate` per scene
  - Stage 6: `npm_install` / `prepare_props` / `chrome_warmup` / `rendering_frames` / `encoding_mp4` / `finalize` (frame_grained 키 별도)
  - Stage 7: `claude_text` / `image_<idx>_generate` per variant
- 한국어 IME composition event 가 plain `<textarea>` / `<input>` 에서 정상 (macOS Big Sur+ 표준)
- Tauri asset protocol (또는 file://) 이 PNG / mp3 / mp4 stream 에 대해 cross-origin 충돌 없이 동작

### 9.3. 위험 (mitigation 전략)

| 위험 | 영향 | 완화 |
|---|---|---|
| Foundation plan 의 stage-event sub_phase 키가 본 spec 의 가정과 다름 | RenderProgress / SubPhaseChecklist 매핑 깨짐 | plan 작성 시 foundation plan 의 정확한 키 확인 + 매핑 라이브러리 통합 |
| Stage 1 plan 의 `stage_outputs.type='brief'` + `original_data_json.brief_id` contract 가 다름 | brief_id 자동 매칭 SQL 깨짐 | plan 작성 시 Stage 1 plan 확인 + 안 되면 brief.json 직접 read fallback (성능 ↓) |
| 한국어 IME composition 의 미묘한 race | auto-save / search input 에서 미완성 한글 처리 | onCompositionEnd 가드 — Stage 2 UI spec 의 동일 위험 매트릭스 따름 |
| Tauri 가 mp3 / mp4 large file 을 메모리 로드 시 성능 ↓ | Stage 3 / 6 의 미디어 재생 끊김 | asset protocol stream + ranged read 사용. 첫 cycle 에서 검증 |
| 5 stage UI 동시 진행 시 stage-event listener 가 중복 등록 | activity feed duplicate / memory leak | App level listener 1개 + per-stage 는 derived signal — Stage 2 UI spec 의 store/script.ts 패턴 따름 |
| Stage 6 final 렌더 1시간 도중 사용자가 macOS 시스템 종료 | 진행한 frame 모두 폐기 | foundation caffeinate.rs 가 sleep 막음. 종료는 cancel 와 동일 처리 (recovery.rs 가 orphan reconcile) |

---

## 10. 후속 plan 으로 넘기는 항목 (Out of scope, v2)

이번 spec 이 *의도적으로* 빼는 것:

### 10.1. 부분 재생성 / 복구 (전 stage)

- Stage 5 per-scene multi-select regenerate + quality popover
- Stage 7 variant select regenerate + `--regenerate-images` 모드
- Stage 5/7 [Resume from #N] partial fail 복구 버튼
- Stage 5 의 [Edit prompt in Stage 4] cross-stage deep-link

### 10.2. Stage 6 NLE Edit mode

- 4-track timeline (V1 stills sage / CC captions blueprint / A1 narration amber / A2 music violet)
- 클립 drag/trim/메타 편집
- amber 단일 룰의 명시적 예외 적용

### 10.3. 외부 도구 deep-link 실 동작

- Stage 7 [Open in Photoshop] → Figma → Preview fallback chain (v1 은 단순 macOS `open` command Finder fallback)
- Stage 6 [Open in Finder] (v1 OK)

### 10.4. 인터랙션 추가 시민

- 카드 클릭 확장 view (Stage 4 한↔영 매핑 강조 / Stage 5 full image + prompt / Stage 7 full thumbnail + image_prompt)
- 카드 / row 우클릭 context menu (Copy / Open in Finder / Re-run / View JSON / Mark for re-prompt 등)
- Stage 4 카드 ✓ ok 토글 (검수 진척 시그널)

### 10.5. 단축키 추가

- v1 단축키: cmd+1~7 (stage rail), cmd+R (Regenerate), cmd+Enter (Send), cmd+, (settings), space (재생/정지), ← / → (5초 점프)
- v2: Stage 별 cue 단위 점프 (Shift + ← / →), 씬 단위 점프 (Shift + 1~6), 0~9 시간 점프, cmd+L (log copy), cmd+, (sub-phase 토글), cmd+1~5 (Stage 7 main_text combo 채움), cmd+Shift+1~3 (sub_label combo)

### 10.6. RegenLED 추가 variants

- v1: cached / elapsed
- v2: fail (brick LED) / inflight (●⋯ 펄스) / retry (●elapsed ↺)

---

## 11. 성공 기준 (per stage)

이 spec 이 plan 으로 변환되어 구현됐을 때 다음 시나리오가 클릭/키보드만으로 동작:

### Stage 3 (TTS)
1. cmd+3 진입 → New Run sheet → ScriptPicker Last 5 → voice/model 선택 → [Run]
2. 25s 동안 두 단계 진행 표시 (TTS step 1/2 → Whisper step 2/2)
3. 완료 후 waveform 플레이어 + cue rail + Now playing → space 재생 → cue rail 클릭 점프
4. voice 만 바꿔 [⟲ Re-synthesize] → sheet prefill → [Run] → 새 audio
5. [Send to Stage 6 →] 클릭 → Stage 6 canvas + audio prefilled

### Stage 4 (Storyboarder)
1. cmd+4 진입 → New Run sheet → ScriptPicker → [Run]
2. 30s 후 카드 그리드 + global_style 배너
3. 카드별 [Copy prompt] 클립보드 복사
4. [Send to Stage 5 →] 클릭 → Stage 5 canvas + storyboard prefilled

### Stage 5 (Imager)
1. cmd+5 진입 → New Run sheet → StoryboardPicker → quality medium → [Run]
2. 60-120s sequential 6장 갱신 (1개씩 PNG 즉시 표시)
3. 완료 후 그리드 + cost $0.60 표시
4. quality 만 high 로 바꿔 [⟲ Regenerate] → sheet prefill → [Run] → 전체 새 6장
5. [Send to Stage 6 →] → Stage 6 canvas + manifest prefilled

### Stage 6 (Editor)
1. cmd+6 진입 → New Run sheet → ImagePack + AudioPack 자동 매칭 (brief_id)
2. quality draft → [Run] → 진행 화면 sub-phase ✓/◐/○ 갱신
3. 윈도우 close → menubar `S6 · 38% · ETA 5min` → 다시 윈도우 → 복귀 카드 → [Continue watching]
4. 5min 후 완료 → Video Review (비디오 플레이어 + 씬 timeline + cue rail)
5. quality final 로 [⟲ Re-render] → 1시간 progress → final 결과
6. [Send to Stage 7 →] → Stage 7 canvas + brief + script + final.mp4 prefilled

### Stage 7 (Thumbnailer)
1. cmd+7 진입 → New Run sheet → BriefPicker + ScriptPicker 자동 매칭 → variants 3 → quality medium → [Run]
2. 70-130s 후 3 PNG 카드 + 텍스트 패널 (main 5 + sub 3)
3. 카드 [☐ select] + 텍스트 행 클릭 → Quick combo 자동 채움
4. [Open in Photoshop ↗] → macOS `open <png>` 실행 (v1 단순화) → activity feed "stage 7 complete · ready for thumbnail compose"

각 stage 의 v1 흐름이 위 6단계 안팎으로 닫혀야 한다. 7단계 이상은 스코프 cut 검토.
