# Stage 6 — yt-editor · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 6 화면 3종** 만 다룬다.

---

## 1. Stage 정체

Stage 5 의 `manifest.json` + `scenes/*.png` 와 Stage 3 의 `audio.mp3` + `subtitles.srt` 를 받아 **Remotion (React 기반 영상 합성 엔진)** 으로 합성해 시청 가능한 `final.mp4` 1개를 만든다. AI 가 프레임을 생성하는 게 아니라 **이미 만들어진 정지 이미지에 코드로 움직임을 부여**하는 자동화 채널 표준 패턴.

**1차 MVP 의 좁힘**:
- 합성기만 (자산 *생성* X, *합성* 만)
- Ken Burns + crossfade + 자막 burn-in 최소 셋
- Remotion 한 엔진 (`ffmpeg-python` 폴백 없음)
- 9:16 (1080×1920) 기본, 16:9 옵션 (1920×1080, blur-fill)

> **이 stage 의 정체는 "1시간짜리 렌더가 도는 동안 사용자가 어떻게 살아있는가"**. Pass 3 의 long-form UX 가 가장 중요하게 적용되는 stage. 메인 산출물 화면은 비디오 플레이어지만, **그 전 단계의 "렌더 진행" 화면이 Stage 6 의 정체성을 결정** — 그래서 화면 3종.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 5 dir (`manifest.json` + `scenes/*.png`) | `output/stage6/<brief_id>/` 디렉토리 |
| Stage 3 dir (`audio.mp3`, `subtitles.srt`, `meta.json`) | ├── `final.mp4` (메인 산출물) |
| (선택) `--aspect {9:16, 16:9}` | ├── `subtitles.srt` (Stage 3 SRT 그대로 복사 — YouTube 자막 트랙용) |
| (선택) `--fps N` (기본 30) | ├── `meta.json` (입력 hash, fps, aspect, duration_s, render_elapsed_s) |
| (선택) `--quality {draft, final}` | └── `inputs/{manifest, stage3_meta, props}_snapshot.*` |
| (선택) `--no-burn-in` (자막 burn-in off) | |

### `meta.json` 핵심 필드

```json
{
  "brief_id": "주식-투자--20260508-083540",
  "yt_editor_version": "0.1.0",
  "aspect": "9:16",
  "fps": 30,
  "quality": "final",
  "audio_duration_s": 472.3,
  "scene_count": 6,
  "burn_in": true,
  "render_elapsed_s": 1842.6,
  "output_resolution": "1080x1920",
  "output_size_bytes": 184325120
}
```

> 디자이너 핵심 시각 결정 3개. (1) **렌더 진행 화면** — Pass 3 long-form UX 의 정수. 1시간 동안 사용자가 "관제탑" 을 떠나도 안전. (2) **메인 산출물 = video player** — Stage 3 audio player 의 위상. (3) **씬 timeline** — 영상 하단에 6 segment 시각화 + 모션 phase. Stage 0 의 outlier_score / Stage 3 의 length 게이지처럼 "어디서 어떻게 흘러가는가" 의 사인.

---

## 2. 핵심 화면

Stage 6 의 화면은 **3종**.

### 2.1. New Run · Stage 6 (Editor) 입력 sheet

Stage 5 의 `Send to Stage 6 →` 또는 좌측 rail Stage 6 직접 진입 시.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 6 (Editor)                 [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 5 (images)                           │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540    9:16 · 6 scenes ▾ │ │
│  └─────────────────────────────────────────────────┘ │
│                                                      │
│  Source — Stage 3 (audio + subs)                     │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540    472.3s · 38 cues ▾│ │
│  └─────────────────────────────────────────────────┘ │
│  자동: brief_id 가 같으면 자동 매칭. 불일치 시 경고.   │
│                                                      │
│  Aspect                                              │
│  ⦿ 9:16   (1080×1920 · Shorts/Reels)                 │
│  ⚪ 16:9   (1920×1080 · longform · blur-fill)         │
│                                                      │
│  Quality                                             │
│  ⦿ final   (1080p · ~10-60min)                       │
│  ⚪ draft   (720p low CRF · ~3-15min · 빠른 검수용)   │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir   [ output/stage6/ ]      [pick]   │ │
│   │ FPS          [ 30 ▾ ]                         │ │
│   │ ☐ No burn-in (자막 burn-in 끄기, SRT 동봉만) │ │
│   │ Remotion dir [ remotion/ ]                    │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: ~30-45min · 1080×1920 · ~180MB           │
│  Dependencies: ✓ node ✓ npx ✓ ffprobe                │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Stage 5 picker | dropdown — 최근 stage5 dir 5개. 선택 시 `aspect_ratio · scene_count` 보조 메타. **brief_id 로 자동 매칭** |
| Stage 3 picker | dropdown — 최근 stage3 dir 5개. **stage5 picker 의 brief_id 와 같으면 자동 채움**. 불일치 시 amber warning "brief_id 불일치 — 의도된 조합인지 확인" |
| Aspect radio | 9:16 / 16:9. **각 옵션에 해상도 + 용도 inline mono** |
| Quality radio | final / draft. **각 옵션에 예상 시간 mono** — daily workflow 의 핵심 결정 (draft 검수 → final 정식) |
| Advanced | output dir + fps + burn-in toggle + remotion dir |
| Footer 의존성 체크 | node / npx / ffprobe 자동 감지. ✓ / ✗ 표시. 누락 시 amber warning + 설치 안내 |
| Footer 예상 | 시간 + 해상도 + 파일 크기 (mono) |

#### 상태

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임. [Run] 활성 |
| validating (의존성 누락) | Footer 의존성 체크 ✗ 표시 + brick 박스 + 설치 안내 (`brew install ffmpeg`, `nvm install node` 등) + [Run] disabled |
| validating (입력 일관성 깨짐) | manifest.scene_count ≠ stage3.scene_count → brick 박스 + "Stage 5 (6 scenes) ↔ Stage 3 (5 scenes) 불일치. Stage 3 또는 5 재생성 필요" + Stage 3/5 deep-link |
| validating (brief_id 불일치) | amber warning (차단 X) + "[Continue anyway] [Switch sources]" |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 **§2.2 렌더 진행 화면**으로 전환 |
| first-run npm install | sheet 닫히고 amber pill "remotion deps 설치 중 (5-10min, first run only)" — 진행 화면 도달 전 단계 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Stage 5 source | positional `<stage5_dir>` | (필수) |
| Stage 3 source | `--stage3-dir DIR` | brief_id 자동 추론 |
| Aspect | `--aspect {9:16,16:9}` | `9:16` |
| Quality | `--quality {draft,final}` | `final` |
| FPS | `--fps N` | `30` |
| No burn-in | `--no-burn-in` | off |
| Output dir | `--output-dir DIR` | `output/stage6/` |
| Remotion dir | `--remotion-dir DIR` | `remotion/` |

---

### 2.2. 렌더 진행 화면 — Pass 3 long-form UX 의 정수

**1시간까지 갈 수 있는 작업** — 사용자는 윈도우를 떠난다. Stage 6 의 정체는 **"떠나도 안전, 돌아오면 즉시 컨텍스트 복원"**.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 6 · "주식이 폭락한 날…"   final · 9:16 · 1080p   [✕ Cancel]     │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│   ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  38%                │  ← scanline 잔잔
│                                                                       │
│   Step 4 of 6 · Rendering frames                                     │
│   ETA 37 min · Started 23 min ago                                    │
│                                                                       │
│   ▾ Sub-phase checklist                                              │
│    ✓ npm install              (4 min · cached this run)             │
│    ✓ Prepare props.json       (8s)                                   │
│    ✓ Chrome warmup            (12s)                                  │
│    ◐ Rendering frames         (11 min · 4232/14169 frames)          │
│    ○ Encoding mp4             (~18 min)                              │
│    ○ Finalize                 (~30s)                                 │
│                                                                       │
├───────────────────────────────────────────────────────────────────────┤
│  Recent log (tail)                                              [📋]  │
│   ───────────────────────────────────────────────────                │
│   [11:42:18]  Bundling Remotion project... done in 8.4s              │
│   [11:42:26]  Chromium launching...                                   │
│   [11:42:38]  Rendering frame 1/14169                                 │
│   [12:01:14]  Rendering frame 4232/14169 (29.9%)                      │
│   ...                                                                 │
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 status row** — 영상 제목 + quality/aspect/해상도 + Cancel CTA (brick destructive)
- **큰 progress bar** — 38% scanline 잔잔 (amber → transparent shimmer, opacity 0.4 max)
- **현재 Step 메인** — `Step 4 of 6 · <phase>` (text.lg display) + ETA + 시작 시각 (text.sm muted)
- **Sub-phase checklist 펼침** — 6단계 ✓/◐/○ 시각화 (Pass 3 결정한 핵심 패턴). 펼침 가능, 기본 펼침
- **Recent log tail** — Remotion subprocess stdout/stderr 마지막 8~10줄 mono. 스크롤 lock + [📋] 클립보드 복사

#### Sub-phase checklist anatomy

```
✓ npm install              (4 min · cached this run)
✓ Prepare props.json       (8s)
✓ Chrome warmup            (12s)
◐ Rendering frames         (11 min · 4232/14169 frames)
○ Encoding mp4             (~18 min)
○ Finalize                 (~30s)
```

- ✓ — 완료 (text.muted, status.success LED 색)
- ◐ — 진행중 (amber LED 펄스 + amber accent bar 좌측 4px)
- ○ — 대기 (text.muted, hairline)
- 각 phase 우측 — **누적 시간** (완료) / **현재 진행 + 예상** (진행중) / **예상 시간만** (대기)
- "Rendering frames" 같이 frame-grained 한 phase 는 `4232/14169 frames` 같은 mono 카운터 추가
- "npm install (cached this run)" 처럼 첫 실행 vs 재실행 차이도 inline 명시

#### 상단 status row

```
Stage 6 · "주식이 폭락한 날…"   final · 9:16 · 1080p     [✕ Cancel]
```

- 좌: stage 이름 + 영상 제목
- 중: mono inline 메타 — quality · aspect · 해상도
- 우: **[✕ Cancel]** brick destructive button. 클릭 시 confirm modal "렌더 취소? 진행한 frame 들 폐기됩니다 (재시작 시 처음부터)"

#### menubar (윈도우 떠났을 때)

```
yt-automation · S6 · 38% · rendering frames · ETA 37min
```

- 좌측 amber LED 펄스
- 영상 제목 너무 길면 stage 약어 + % + 현재 phase
- 클릭 시 윈도우 복원 + Stage 6 화면으로 점프

#### 복귀 카드 (윈도우 닫고 다시 켰을 때)

```
┌──────────────────────────────────────────────────────┐
│ ▎ Stage 6 진행중                                     │
│   ───────────────────────                            │
│   주식이 폭락한 날… · final · 9:16                   │
│                                                      │
│   23분 전 시작 · 38% · ETA 37분                      │
│   현재: Rendering frames (4232/14169)                │
│                                                      │
│   ✓ 3 phases done · ◐ 1 in-flight · ○ 2 waiting     │
│                                                      │
│   [Continue watching] [Cancel run]                   │
└──────────────────────────────────────────────────────┘
```

- 윈도우 켜자마자 메인 캔버스에 카드 한 장 (modal X, 화면 정중앙)
- "Continue watching" 누르면 §2.2 렌더 진행 화면 그대로
- 23분이라는 **시작 시각 절대 거리** + **남은 ETA 절대 거리** 둘 다 표시 — 사용자가 "내가 얼마나 비워뒀나" 즉시 인지

#### 상태

| 상태 | 화면 |
|---|---|
| in-flight (정상) | 위 와이어프레임 |
| in-flight (npm install 첫 실행) | 첫 phase 가 "npm install (~5-10min, first run only)" 로 길어짐. 우측에 amber pill "first-run setup" |
| Cancel 누름 | confirm modal → 확정 시 Remotion subprocess kill + 화면이 New Run sheet 로 복귀. activity feed 에 "stage 6 cancelled · 23분 후 (38% 폐기)" |
| Render 실패 (Remotion subprocess non-zero) | 진행 바 brick 으로 + Step 자리 brick 박스 + "Render failed at Step 4 (frame 4232)" + Recent log tail 의 마지막 50줄 자동 펼침 + [Retry] [Open log file] [Open in Finder] |
| 의존성 런타임 누락 (실행 중 발견) | 진행 바 brick + "ffprobe not in PATH (was OK at sheet)" + 설치 안내 |
| Chrome 다운로드 (첫 실행) | "Chromium 자동 다운로드 중 (Remotion 의존성, ~120MB)" amber pill — npm install 다음 단계 |

#### 인터랙션 / 키보드

- esc — Cancel confirm 호출
- cmd+L — Recent log 클립보드 복사
- cmd+, — Sub-phase checklist 토글 (접기/펼침)
- 윈도우 close — 백그라운드 진행 + menubar + 복귀 카드 활성

---

### 2.3. Video Review — 메인 산출물

렌더가 끝나면 메인 캔버스가 **비디오 플레이어 + 씬 timeline + 자막 viewer** 로 전환. Stage 6 의 사용자가 가장 오래 보는 화면 — **재생하면서 OK/NG 판정**.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 6 · "주식이 폭락한 날…"   472.3s · 9:16 · 1080p · 184MB   [Send]│
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│            ┌────────────────────────────────────┐                    │
│            │                                    │                    │
│            │                                    │                    │
│            │                                    │                    │
│            │                                    │                    │
│            │       Video player                 │                    │
│            │       9:16 native render           │                    │
│            │                                    │                    │
│            │                                    │                    │
│            │                                    │                    │
│            │                                    │                    │
│            └────────────────────────────────────┘                    │
│                                                                       │
│   ▶  ─────│──────────────────────────────────  02:34 / 07:52        │
│                                                                       │
├───────────────────────────────────────────────────────────────────────┤
│  Scene timeline (6)                                                   │
│  ┌──┬───┬──────┬─────────┬─────────┬──┐                             │
│  │1 │ 2 │  3   │    4    │    5    │6 │                             │
│  │5s│ 8s│ 12s  │  15s    │  20s    │7s│                             │
│  └──┴───┴──────┴─────────┴─────────┴──┘                             │
│   Hook Intro Body1   Body2     Body3   CTA                          │
│   ▎       ▎ ◀ now                                                    │
├──────────┬────────────────────────────────────────────────────────────┤
│ Cues (38)│  Now playing — cue 14 of 38                                │
│ ──────   │  ───────────────────────────────                          │
│ #14 ◄ ▎  │  00:02:34,200 → 00:02:38,900                                │
│ 2:34    │  "외국인 순매도가 3분기 들어                                 │
│ 외국인…  │   200% 급증한 결정적 이유는…"                               │
│ ──       │                                                            │
│ #15      │  burn-in: ✓ on                                             │
│ 2:39    │  ──── prev / next cue ────                                  │
│ 한국    │                                                            │
│ ──       │                                                            │
│ ... 24  │                                                            │
│ more   │                                                            │
├──────────┴────────────────────────────────────────────────────────────┤
│ [View .srt] [Open in Finder] [View meta.json]   [⟲ Re-render] [Send →]│
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 status row** — 영상 제목 + 길이 / aspect / 해상도 / 파일 크기 + Send CTA
- **중앙 비디오 플레이어** — full-width centered. 9:16 native 비율 (max-height 480px) 또는 16:9 (max-height 360px). 좌우 빈 자리는 bg.surface
- **하단 scrubber** — Stage 3 의 audio player 와 같은 패턴. amber playhead
- **씬 timeline** — 6 segment, 각 segment 너비가 duration 비례. 현재 재생중 segment 는 amber accent bar
- **좌측 Cue 리스트 rail** (260px) — Stage 3 와 동일 패턴
- **우측 Now playing** — 현재 cue + burn-in 상태 표시 + prev/next
- **하단 액션 바** — 보조 + primary CTA

#### 비디오 플레이어 keyboard

- space — 재생 / 정지
- ← / → — 5초 점프
- Shift + ← / → — cue 단위 점프
- Shift + 1~6 — 씬 단위 점프
- F — fullscreen (이 stage 만 fullscreen 지원, 다른 stage 는 X)
- M — mute (audio 만, 영상 visual 은 그대로)
- 0~9 — 10% 단위 시간 점프

#### 씬 timeline anatomy

```
┌──┬───┬──────┬─────────┬─────────┬──┐
│1 │ 2 │  3   │    4    │    5    │6 │
│5s│ 8s│ 12s  │  15s    │  20s    │7s│
└──┴───┴──────┴─────────┴─────────┴──┘
 Hook Intro Body1   Body2     Body3   CTA
 ▎       ▎ ◀ now
```

- 가로 막대 6 segment, **너비 = duration 비례**. Stage 2 의 scene rail 막대와 같은 원칙 (전체 길이 안 비율)
- segment 안 mono `Ns` (duration). 아래 라벨 (Hook/Intro/...)
- 현재 playhead 위치는 amber 좌측 bar `▎` (segment 안 정확한 비율 위치) + `◀ now` 라벨
- segment 클릭 → 그 씬 시작 시각으로 점프
- 씬 hover → 해당 씬의 image_prompt tooltip (Stage 4/5 추적)

#### NLE 4트랙 timeline (Edit 모드 — amber 단일 룰의 명시적 예외)

Video review 화면 외에 사용자가 클립 / 자막 / 음원 위치를 직접 보고 미세 조정하려 할 때 진입하는 **Edit 모드 timeline**. 출처: `prototype/ver.1.0.0/stage-6.jsx:3-37`. 4트랙 동시 식별이 본질이라 amber 단일 룰의 **명시적 예외** — "트랙 구분은 보조 데이터 색상" 이라는 시각 언어를 받아들인다.

```
                  0:00       1:00       2:00       3:00       4:00       5:00
ruler             |          |          |          |          |          |
 ▎ now playhead = amber                              
                  ────────────────────────────────────────────────────────
 V1  Stills      [shot1][shot2 ][shot3  ][shot4    ][shot5  ][shot6][...]    sage   (#5dd39e)
 CC  Captions    [한국어][ 한국어        ][ 한국어     ][한국어   ][...]        blueprint (#7aa2f7)
 A1  Narration   [s01 ][s02         ][s03            ][s04        ][...]    amber  (var(--accent-amber))
 A2  Music bed   [cinematic_pad_loop · -18 dB ducked.....................]   violet (#c397ff)
                  ────────────────────────────────────────────────────────
```

| 트랙 | enum | 역할 | 색 (hex) | 토큰 |
|---|---|---|---|---|
| **V1** | stills | Stage 5 PNG 클립의 영상 트랙 | `#5dd39e` | sage |
| **CC** | captions | Stage 3 SRT 의 자막 트랙 | `#7aa2f7` | blueprint |
| **A1** | narration | Stage 3 audio.mp3 의 1차 오디오 (TTS) | `var(--accent-amber)` | amber |
| **A2** | music bed | 배경 음악 (선택) | `#c397ff` | violet |

#### 왜 amber 단일 룰의 예외인가

- 4트랙이 **동시에 같은 timeline 위에서 같은 시각 무게**로 보여야 함. 한 트랙만 amber 면 나머지 3트랙이 muted 가 되어 정보 균등성 깨진다.
- DESIGN.md §4 의 "amber 는 한 화면에 1~2 군데만" 룰은 **chrome / status / CTA** 자리에 적용 — timeline 의 트랙 색은 **데이터 시각화 자리** (status.queued = blueprint 가 데이터 시각화에 쓰이는 것과 같은 위계).
- 단, 다른 amber 시민(playhead, primary CTA, 활성 LED) 은 그대로. **amber 는 트랙 *콘텐츠* 가 아니라 *현재 위치*** 의 직무를 유지 — playhead 만 amber, A1 트랙은 amber 색이지만 A1 의 *클립* 들은 채도 18% 정도의 약한 fill.

#### 트랙별 클립 시각화 anatomy

각 트랙의 클립은 트랙 색을 받되 안의 콘텐츠 시각화는 트랙 종류에 맞게 다르게 그린다 (출처: `stage-6.jsx:58-106`).

| 트랙 | 클립 안 시각화 |
|---|---|
| **V1** stills | seed-driven mini thumbnail (해당 PNG 의 hash 로 모자이크 그라디언트) + 우상단 amber `#N` 라벨 |
| **CC** captions | mono "한국어" 텍스트 + 클립 fill 색 18% alpha |
| **A1** narration | mini waveform (`Waveform` 컴포넌트, amber 톤) — Stage 3 의 inline waveform 과 동일 패턴 |
| **A2** music bed | mini waveform (violet 톤) + ducked 라벨 (`-18 dB`) — A1 narration 자리와 겹칠 때 amplitude 0.4× |

#### 인접 컴포넌트

- **ruler** — timeline 상단 시간 눈금. mono `text.xs muted`. 30초마다 큰 tick, 5초마다 작은 tick.
- **amber playhead** — 4트랙을 가로지르는 1px amber vertical bar. timeline 전체에서 한 줄. 사용자가 어느 트랙을 보든 "지금" 의 위치는 amber 1줄로 통일.
- **clip 별 미니 thumbnail/waveform/caption pill** — 위 4트랙 anatomy 각각.

> **결정 근거:** 4트랙 동시 NLE 패턴은 Final Cut / DaVinci 의 카테고리 표준. 사용자가 다른 NLE 도구를 매일 쓰는 사용자라 트랙 색 enum 이 amber 단일보다 **인지적으로 더 가벼움**. amber 단일 룰의 예외는 *이* 화면에 한정 — 다른 stage / 다른 화면에는 violet/sage/blueprint 가 트랙 색으로 등장하지 않는다.

#### 상단 status row

```
Stage 6 · "주식이 폭락한 날…"   472.3s · 9:16 · 1080p · 184MB   [Send]
```

- 좌: stage 이름 + 영상 제목 (text.lg display)
- 중: **mono inline 메타** — duration · aspect · 해상도 · 파일 크기. **render_elapsed_s 는 노출 X** — 검수 단계엔 노이즈
- 우: primary CTA `[Send to Stage 7 →]` (썸네일 단계로). 또는 final 모드면 [Open in Finder] 가 primary

#### Now playing 영역

```
Now playing — cue 14 of 38
───────────────────────────────

00:02:34,200 → 00:02:38,900
"외국인 순매도가 3분기 들어
 200% 급증한 결정적 이유는…"

burn-in: ✓ on
──── prev / next cue ────
```

- Stage 3 와 같은 패턴
- 추가: **burn-in: ✓/✗ 라인** — 영상에 자막 그렸는지 명시. SRT 동봉만이면 ✗

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View .srt] | SRT raw viewer modal |
| [Open in Finder] | 출력 디렉토리 (`final.mp4` 위치) Finder 열기 |
| [View meta.json] | meta.json viewer modal |
| [⟲ Re-render] | New Run sheet 재호출 (현재 옵션 prefill). draft → final cycle 의 핵심. amber 강조 X |
| [Send to Stage 7 →] | primary CTA. Stage 7 (썸네일) New Run 으로 brief + script + final.mp4 (hook 인트로 후보로) prefill |

#### 상태

| 상태 | 화면 |
|---|---|
| draft 결과 (검수용) | 상단 status row 우측에 amber pill "draft 720p" + [Re-render as final] 강조 (final cycle 안내) |
| final 결과 | 위 와이어프레임 그대로 |
| burn-in 끔 (`--no-burn-in`) | Now playing 의 `burn-in: ✗` + 우측 mono pill "burn-in off" — 자막은 SRT 동봉만 |
| 16:9 결과 (blur-fill) | 비디오 플레이어 가로형 + 좌우 blur-fill 시각적으로 보임 |
| meta 검증 실패 (드물게) | "Render completed but meta.json missing" amber warning + [View .mp4 in Finder] |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `aspect` | sheet radio + 상단 status row | mono badge |
| `fps` | (UI 노출 X — meta viewer) | mono |
| `quality` | sheet radio + 상단 status row pill (draft 일 때만) | mono |
| `audio_duration_s` | 상단 status row 길이 + scrubber 분모 | mono `472.3s` |
| `scene_count` | 씬 timeline segment 수 + Cue rail 헤더 | mono |
| `burn_in` | Now playing 영역 + 옵션 pill | text.sm mono |
| `render_elapsed_s` | (UI 노출 X — meta viewer) | mono |
| `output_resolution` | 상단 status row | mono `1080p` |
| `output_size_bytes` | 상단 status row | mono `184MB` |
| `subtitles.srt` (cue list) | 좌측 Cue rail + Now playing | Stage 3 와 동일 패턴 |
| `manifest.scenes[].label` | 씬 timeline 라벨 + Cue tooltip | text.xs muted |
| `manifest.scenes[].image_prompt` | 씬 timeline hover tooltip | mono Plex |

---

## 4. Stage 6 → Stage 7 전환

Stage 6 까지 끝나면 보통 Stage 7 (썸네일) 이 마지막 자동화 단계. (Stage 8 업로드는 자동화 영구 제외.)

`Send to Stage 7 →` 액션:

1. brief.json + script.md (이전 stage 들의) + `final.mp4` (썸네일 후보 추출용) + Stage 5 manifest 가 Stage 7 New Run 입력으로 prefill.
2. activity feed: "stage 6 → stage 7 — final ready, thumb generation queued".

> Stage 6 → 7 은 1:1. final.mp4 가 Stage 7 의 hook 인트로 후보 이미지 추출 source 로 쓸 수 있어 함께 전달.

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **node/npx/ffprobe 누락** → sheet 단계에서 차단 + 설치 안내 (Footer 의존성 체크 ✗)
- **첫 실행 npm install (5-10min)** → sheet 닫히고 진행 화면 진입 전에 amber pill "remotion deps 설치 중 (first-run only)". 첫 phase 가 그 시간만큼 길어짐
- **Chrome headless 다운로드** (Remotion 첫 호출) → "Chromium 자동 다운로드 중 (~120MB)" amber pill — 두 번째 phase 단계
- **manifest.scene_count ↔ stage3.scene_count 불일치** → sheet 단계 brick + 어느 stage 가 stale 인지 → 그 stage deep-link
- **brief_id 불일치** (의도된 mix 가능) → amber warning, [Continue anyway] 가능
- **Remotion 렌더 중 실패** (Chrome crash / disk full / OOM) → 진행 화면 brick + Recent log tail 자동 펼침 + [Retry] [Open log file]
- **draft 모드 사용 후 final 안 돌림** → Video review 화면 상단 amber pill "draft 720p" + [Re-render as final] 강조. Send CTA 도 final 권장
- **사용자가 1시간 렌더 도중 윈도우 close** → 백그라운드 진행 (Remotion subprocess 살아있음) + menubar 활성 + 다음에 윈도우 켜면 복귀 카드
- **사용자가 macOS sleep** → Remotion subprocess 가 Chrome headless 와 함께 잠시 멈출 수 있음. 깨어나면 자동 재개 (대부분 OK). 비정상 종료 시 진행 화면 brick + Retry
- **`--no-burn-in` 으로 렌더 후 다시 burn-in 으로 재렌더** → 캐시 없음 (spec 결정), 처음부터 다시. ETA 그대로

### 안티-패턴 (절대 하지 말 것)
- ❌ 렌더 진행 화면을 modal 로 — 1시간 동안 modal 차단은 사용자 답답함. 메인 캔버스 inline 화면이어야 다른 stage 도 동시 작업 가능
- ❌ Cancel 을 amber primary 로 — destructive 는 brick. 1시간 일을 실수로 폐기하면 안 됨
- ❌ 진행 % 만 큰 글씨로 — "남은 ETA" + "시작 시각" + "현재 phase" 셋이 같이 있어야 컨텍스트 복원 가능
- ❌ Sub-phase checklist 를 닫아두기 (기본) — 1시간 작업의 정체성. 기본 펼침이 정확
- ❌ Recent log tail 을 본문에서 없애기 — 사용자가 의심 갈 때 즉시 진단 가능해야. 노이즈처럼 느껴질 수 있지만 1년 매일 사용자에겐 신뢰 시그널
- ❌ menubar 표기를 "running…" 으로 — % + 현재 phase + ETA 가 첫 시민. menubar 는 사용자가 윈도우 떠난 동안 유일한 신호
- ❌ 복귀 카드를 toast 로 — 사용자가 못 보고 지나칠 수 있음. 정중앙 카드, 클릭으로만 dismissible
- ❌ Quality radio 에서 예상 시간 inline 제거 — final 1시간이라는 사실이 결정 시점에 명확해야. "draft 권장" 이 자연스럽게 유도됨
- ❌ 비디오 플레이어 fullscreen 금지 — 다른 stage 와 다르게 Stage 6 만 fullscreen 허용 (영상 검수의 본질)
- ❌ 씬 timeline 막대 너비를 균등하게 — duration 비례여야 시청 흐름 파악 가능 (Stage 2 scene rail 와 동일 원칙)
- ❌ Scene-by-scene re-render 옵션을 추가 — 본 spec MVP 범위 외. UI 도 보조 강조 X (후속 사이클)

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 6 가 충족해야 하는 emotional / journey 항목. **이 stage 가 Pass 3 의 모범 사례**.

### 6.1. 장시간 렌더 진행 UX (10분 ~ 1시간)
- final 모드 1080p = **수 분 ~ 1시간**. Pass 3 의 long-form UX 원형이 적용되는 stage
- **윈도우**: scanline 잔잔 + 큰 progress bar (38%) + 현재 Step + ETA + **시작 시각 절대 거리 (23분 전)** + sub-phase 체크리스트 (✓/◐/○ 6단계) + Recent log tail
- **menubar**: `S6 · 38% · rendering frames · ETA 37min` — 윈도우 떠나도 첫 시민
- **복귀 카드**: 윈도우 켜면 메인 캔버스 정중앙. "23분 전 시작 · 38% · ETA 37분 · 현재 Rendering frames (4232/14169)" — 컨텍스트 즉시 복원, 의심 갈 때만 [Continue watching] 으로 깊게
- **draft → final cycle**: draft 720p 3-15분으로 검수 후 final 로 정식. Quality radio 가 daily workflow 의 핵심 결정 — inline 시간 표시로 "draft 권장" 자연 유도
- 1년 매일 사용자에게 가장 자주 윈도우를 떠나는 stage — menubar + 복귀 카드가 **모든 다른 stage 의 모범**

### 6.2. 실패 복구 호 (Remotion 렌더 실패)
- Remotion subprocess non-zero exit → 진행 바 brick + 어느 phase 에서 깨졌는지 sub-phase checklist 가 즉시 시각화 (✓ 3 / ✗ 1 / ○ 2)
- Recent log tail 의 마지막 50줄 자동 펼침 — 사용자가 즉시 진단
- [Retry] (처음부터 다시) / [Open log file] (전체 로그) / [Open in Finder] (부분 산출물 확인) 3개 액션
- **retry 자동 X** (spec 결정) — 영상 렌더는 길고, 1회 실패 시 원인 진단이 더 중요. 사용자가 명시적으로 [Retry] 누름
- macOS sleep 으로 Chrome 잠시 멈춤은 자동 복구 시도. 영구 실패 시에만 사용자에게 노출
- 의존성 누락 (sheet 통과 후 실행 중 발견) → 매우 드물지만 brick + 설치 안내

### 6.3. Retention / identity
- **첫 final.mp4 검수 + Send 까지 30분 이내** (onboarding 호) — Stage 5 → Stage 6 New Run → **draft 모드 첫 사이클** (~3-15분) → Video review → 만족 시 final 또는 Send. **draft 모드가 onboarding 의 결정적 장치**
- **30번째 영상에서도 지치지 않는 정보 밀도** (long-term 호) — Stage 5 / 3 source picker Last 5 / brief_id 자동 매칭 / Quality 토글 (draft → final cycle 1클릭) / 진행 화면의 "안 봐도 됨" 톤 / menubar / 복귀 카드 — 매일 1편씩 만드는 사용자에게 **"렌더 도는 동안 다른 stage 작업 가능"** 이 핵심. Stage 6 는 background-friendly 해야 함
