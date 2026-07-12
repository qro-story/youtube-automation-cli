# Stage 3 — yt-tts · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 3 화면 2종** 만 다룬다.

---

## 1. Stage 정체

Stage 2 의 `script.md` 를 입력으로 받아 **합성 음성 (`audio.mp3`) + 자막 (`subtitles.srt`)** 을 생성한다. 사용자는 들어보고 OK/NG 판정 — NG 면 voice/speed/model 을 바꿔 재합성. **수정은 X, 재생성만 O.**

내부 동작은 두 단계:
- **TTS:** OpenAI TTS API → mp3 bytes (~14s for 8분 영상)
- **Alignment:** OpenAI Whisper API → segment 단위 SRT (~9s)

> UI 는 두 단계를 분리해서 보여줄 수 있어야 한다. voice 만 바꾸면 TTS 만 재실행, language 만 바꾸면 alignment 만 재실행 — 캐시 분리가 그대로 디자인에 드러나야 함.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 2 의 `script.md` 경로 | `output/stage3/<brief_id>/` 디렉토리 |
| (선택) engine: `openai` (POC) | ├── `audio.mp3` (메인 산출물 — Stage 6 입력) |
| (선택) voice: `nova` 등 6종 | ├── `subtitles.srt` (메인 산출물 — Stage 6 입력) |
| (선택) model: `tts-1` / `tts-1-hd` | ├── `meta.json` (engine/voice/duration/hash) |
| (선택) speed: 0.25~4.0 | └── `inputs/script_snapshot.md` |

### `meta.json` 핵심 필드

```json
{
  "brief_id": "ai-news-20260507-103000",
  "engine": "openai",
  "voice": "nova",
  "model": "tts-1",
  "speed": 1.0,
  "language": "ko",
  "target_length_s": 480,
  "actual_duration_s": 472.3,
  "length_delta_pct": -1.6,
  "char_count": 1247,
  "subtitle_count": 38,
  "tts_cache_hit": false,
  "alignment_cache_hit": false
}
```

> 디자이너 핵심 시각 결정: 화면의 "사인" 두 가지. (1) **Waveform 플레이어** — 사용자가 가장 오래 마주하는 시민, audio.mp3 의 시각화. (2) **길이 게이지** — Stage 2 와 동일한 위치·시각 언어 (`472.3s / 480s · -1.6%`).

### `subtitles.srt` 형식 (디자이너용 요점)

표준 SRT (RFC 호환). 각 cue 는 1 segment (Whisper API verbose_json segment 단위). 한 cue 가 한국어 ~15자 또는 영문 ~35 chars 초과면 자연 호흡 기준 1회 줄바꿈. 38개 안팎의 cue 가 표준.

---

## 2. 핵심 화면

Stage 3 의 화면은 **2종**.

### 2.1. New Run · Stage 3 (TTS) 입력 sheet

Stage 2 fan-out 의 `Stage 3 — TTS` 체크 또는 좌측 rail Stage 3 직접 진입 시 표시.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 3 (TTS)                    [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 2 script                             │
│  ┌─────────────────────────────────────────────────┐ │
│  │ ai-news-20260507-103000           488s · 6 ▾    │ │
│  └─────────────────────────────────────────────────┘ │
│  Last 5 scripts sorted by recency. cmd+O to browse.  │
│                                                      │
│  Engine                                              │
│  ⦿ openai          (TTS + Whisper alignment)         │
│  ⚪ elevenlabs     (coming soon)                      │
│  ⚪ google         (coming soon)                      │
│  ⚪ azure          (coming soon)                      │
│                                                      │
│  Voice                                Model          │
│  ┌──────────────┐                ┌─────────────────┐ │
│  │ nova       ▾ │                │ tts-1        ▾ │ │
│  └──────────────┘                └─────────────────┘ │
│  alloy · echo · fable · onyx · nova · shimmer        │
│                                                      │
│  Speed                              Language         │
│  ──────●────────────                ┌──────────────┐ │
│   0.25       1.0       4.0          │ ko         ▾ │ │
│                                      └──────────────┘ │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir         [ output/stage3/ ]  [pick] │ │
│   │ ☐ Skip TTS cache                              │ │
│   │ ☐ Skip alignment cache                        │ │
│   │ ☐ Skip both                                   │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: TTS $0.018 + Whisper $0.048 ≈ $0.07     │
│             ~25s total (TTS 14s + align 9s)          │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Source picker | dropdown — 최근 script 5개 + "Browse…" (cmd+O). 선택된 script 의 `target_length_s · scene_count` 보조 메타 |
| Engine radio | 4종. POC `openai` 만 활성. 나머지 disabled + "(coming soon)" |
| Voice select | OpenAI 6종 dropdown. 선택지 아래 mono 텍스트로 6종 나열 (사용자가 dropdown 안 열어도 인지 가능) |
| Model select | `tts-1` (저렴) / `tts-1-hd` (품질) 2종 — model 선택이 비용에 큰 영향 |
| Speed slider | 0.25 ~ 4.0, 기본 1.0. 0.25 단위 step. handle 이 1.0 위치에 amber LED |
| Language select | `ko` 기본. Whisper alignment 언어 힌트. 5~6개 주요 언어 |
| Advanced | output dir + cache 3종 체크 (TTS / alignment / both) — 캐시 분리가 spec 의 핵심 결정이라 UI 에서도 분리 노출 |
| Footer | TTS + Whisper **각각의 비용**을 mono 로 명시. 합계 + 예상 시간 |

#### 상태

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임 그대로. [Run] 활성 |
| validating | script.md 본문이 비었거나 (헤더만) 시 [Run] disabled, 아래 hairline status.warning |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 "Audio + Subtitle review" 의 loading 상태로. 좌측 rail Stage 3 위 scanline |
| cache hit (TTS + alignment 둘 다) | sheet 닫히고 즉시 결과 화면. 상단 muted 배지 "served from cache · 2분 전" |
| cache hit (TTS 만, voice 변경 후 재실행 시 등) | TTS 단계 skip 표시 + alignment 만 진행 시각화 |
| error (`OPENAI_API_KEY` 없음) | sheet footer brick 박스 + "OPENAI_API_KEY 가 .env 에 없음" + [Settings] 버튼 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Source | positional `script_md_path` | (필수) |
| Engine | `--engine {openai,...}` | `openai` |
| Voice | `--voice V` | `nova` |
| Model | `--model M` | `tts-1` |
| Speed | `--speed F` | `1.0` |
| Language | `--language L` | `ko` |
| Output dir | `--output-dir DIR` | `output/stage3/` |
| Skip TTS cache | `--no-tts-cache` | off |
| Skip alignment cache | `--no-align-cache` | off |
| Skip both | `--no-cache` | off |
| (Advanced, 미노출) cache db | `--cache-db PATH` | `data/stage3_cache.db` |

---

### 2.2. Audio + Subtitle Review — 메인 산출물

TTS + alignment 가 끝나면 메인 캔버스가 **오디오 플레이어 + 자막 viewer split** 으로 전환. Stage 3 사용자가 가장 오래 보는 화면. **들어보고 OK/NG 판정** 이 본질.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 3 · "GPT-5는 정말…"   472.3s / 480s ●-1.6%   [Send to Stage 6 →]│
├───────────────────────────────────────────────────────────────────────┤
│  voice: nova · model: tts-1 · speed: 1.0    cost: $0.07              │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌─────────────────────────────────────────────────────────────────┐ │
│  │  ▶  ─────│──────────────────────────────────  00:42 / 07:52    │ │
│  │      ▁▂▄█▅▃▁▁▂▃▄▆▇▆▄▂▁▂▃▅▇█▆▄▂▁▂▃▄▅▆▇█▇▅▃▁▁                   │ │  ← waveform + playhead
│  │                                                                 │ │
│  │      ┃    ┃   ┃     ┃    ┃   ┃    ┃    ┃   ┃                   │ │  ← cue tick marks (38)
│  │      1    2   3     4    5   6    7    8   9 …                  │ │
│  └─────────────────────────────────────────────────────────────────┘ │
│                                                                       │
├──────────┬────────────────────────────────────────────────────────────┤
│ Subtitle │  Now playing — cue 6 of 38                                 │
│ list     │  ───────────────────────────────                          │
│          │                                                            │
│ #1 0:00  │  00:00:42,300 → 00:00:46,100                               │
│ 지금부터  │  "OpenAI 가 GPT-5 출시를 의도적으로                         │
│ 5분 안에  │   미루는 진짜 이유 — 오늘 그 5가지                          │
│ ──       │   정황을 정리합니다."                                       │
│ #2 0:03  │                                                            │
│ GPT-5    │  ──── prev / next cue ────                                 │
│ 출시일이  │                                                            │
│ ──       │  ▾ Show all cues                                           │
│ #3 0:08  │                                                            │
│ OpenAI 가│                                                            │
│ ▎ #6 ◄  │                                                            │
│ 0:42    │                                                            │
│ ──       │                                                            │
│ ... 32   │                                                            │
│ more    │                                                            │
├──────────┴────────────────────────────────────────────────────────────┤
│ [View .srt] [View meta.json]  [⟲ Re-synthesize]  [Send to Stage 6 →] │
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 메타 strip** — voice / model / speed / cost. mono 한 줄. 사용자가 "어떤 옵션으로 나온 결과인가" 즉시 인지
- **상단 status row** — 영상 제목 + 길이 게이지 + Send CTA (Stage 2 와 같은 위치)
- **중앙 Waveform 플레이어** — full-width. blueprint blue 라인 (data.blueprint 토큰). playhead 는 amber. cue tick marks (38개) 는 hairline
- **좌측 Subtitle 리스트 rail** (260px) — cue row 스크롤. 현재 재생중 cue 는 amber accent bar
- **우측 Now playing 영역** — 큰 mono timestamp + 현재 cue 본문 (text.lg) + prev/next 네비
- **하단 액션 바** — 보조 액션 + primary CTA

#### Waveform 플레이어 anatomy

```
┌─────────────────────────────────────────────────────────────────┐
│  ▶  ─────│──────────────────────────────────  00:42 / 07:52    │
│      ▁▂▄█▅▃▁▁▂▃▄▆▇▆▄▂▁▂▃▅▇█▆▄▂▁▂▃▄▅▆▇█▇▅▃▁▁                   │
│      ┃    ┃   ┃     ┃    ┃   ┃    ┃    ┃   ┃                   │
│      1    2   3     4    5   6    7    8   9 …                  │
└─────────────────────────────────────────────────────────────────┘
```

- 좌측 ▶ 버튼 (amber filled, 32×32). 재생 중에는 ⏸
- 가운데 waveform — `data.blueprint` 라인. amplitude 시각화
- waveform 위 amber playhead (1px vertical bar)
- waveform 아래 cue tick marks — 38개 cue 시작점 표시. hairline `border.strong`. 클릭 시 해당 cue 로 점프
- 우측 timestamp `00:42 / 07:52` mono tabular-nums
- 키보드: space (재생/정지), ← / → (5초 점프), Shift + ← / → (cue 단위 점프), 0~9 (10% 단위 시간 점프)

#### Subtitle 리스트 rail row anatomy

```
┌──────────────────────────────┐
│ ▎ #6 ◄                       │  ← 좌측 amber accent bar (현재 재생중일 때)
│   0:42                       │  ← mono start time
│   "OpenAI 가 GPT-5 출시를…"  │  ← text.xs muted, 첫 30자
└──────────────────────────────┘
```

- 클릭 — 해당 cue 의 시작 시각으로 playhead 점프 + 자동 재생 X (사용자가 ▶ 누름)
- shift+click — 클릭 시점부터 자동 재생
- 우클릭 — Copy text · Copy timestamp · Edit text (X — Stage 3 는 수정 안 함, 재합성)
- 현재 재생중 cue 가 자동으로 visible 영역으로 스크롤

#### 씬 단위 inline mini waveform (Scene rail 변형)

자막 cue rail 외에 **씬 단위로 audio 를 검수** 하는 자리에서는 row 안에 inline 미니 waveform 이 등장한다. Stage 6 timeline 의 A1/A2 트랙에서도 같은 컴포넌트 (출처: `prototype/ver.1.0.0/stage-3.jsx:50-83`).

```
┌─────────────────────────────────────────────────────────────────────────┐
│ #1   Hook    ▁▂▄█▅▃▁▁▂▃▄▆▇▆▄▂▁▂▃▅▇█▆▄▂▁▂▃▄▅▆▇█▇▅▃▁▁     8.2s +0.2  $0.012  ▸│
│ #2   Intro   ▁▂▃▄▅▆▇█▇▅▃▁▂▃▄▅▆▇█▇▆▄▂▁▂▃▄▅▆▇█▇▅▃▁          31.8s +1.8 $0.041  ▸│
│ #3   Body 1  ▁▃▅▇█▆▄▂▁▂▄▆█▇▅▃▁▂▄▆█▇▅▃▁▂▄▆█▇▅▃▁          124.4s +4.4 $0.156  ⏸│  ← 활성 행
│ ...                                                                       │
└─────────────────────────────────────────────────────────────────────────┘
```

#### Waveform 컴포넌트 anatomy

```
▁▂▄█▅▃▁▁▂▃▄▆▇▆▄▂▁▂▃▅▇█▆▄▂▁▂▃▄▅▆▇█▇▅▃▁▁
└─played (amber)──┘└──upcoming (text.muted 또는 fade)──┘
```

- **seed-driven 패턴** — 각 행마다 `seed` (씬 번호 기반) 로 결정되는 hashed amplitude 배열. 같은 씬은 같은 모양 (재현성). `wfBars(seed, count)` 함수가 0.08~1.0 범위 amplitude 생성. 출처: `stage-3.jsx:18-30`
- **bar 개수** — width 에 따라 20~80개. inline rail row 자리는 ~64개, scene rail 자리는 ~80개.
- **bar 단위 styling** — 각 bar `flex: 1`, height `${b * 100}%`, gap 1.5px, `border-radius: 0.5px`.
- **played 비율 highlight** — 현재 playhead 위치 비율 (0~1) 까지의 bar 는 **amber full opacity**, 이후 bar 는 **text.muted (또는 amber 의 약한 hex `#aaa55`)**.
- **height** — 28~36px (inline row 자리). Stage 6 timeline 의 A1/A2 클립 안에서는 클립 height 에 맞게 36~48px.
- **idle / active 색** — 현재 재생중이 아닌 row 는 전체 bar 가 `text.muted` (옅은 회색). 활성 행은 amber 와 muted 가 혼합 — "어디까지 들었나" 가 즉시 보임.

#### 사용 자리

| 자리 | waveform 역할 |
|---|---|
| **씬 단위 검수 rail (Stage 3 확장 모드)** | 씬 행마다 inline mini waveform — 사용자가 씬 단위로 음성 톤 비교 |
| **메인 Waveform 플레이어** (§2.2 그림 참고) | full-width 큰 waveform — playhead + cue tick mark 와 함께 |
| **Stage 6 NLE timeline A1/A2 트랙** | 클립 안 inline waveform — 트랙 색 (A1=amber, A2=violet) 으로 톤 분기 |
| **Stage 0 dashboard / project row의 "지금 재생중" 표시** (옵션) | 24×8px 짜리 mini waveform — "이 프로젝트 현재 audio 합성중" 신호 |

> seed-driven 결정성이 중요한 이유: **같은 씬은 매번 같은 모양**. 사용자가 매일 같은 영상을 검수해도 시각 패턴이 일관되어 학습된 인지가 깨지지 않는다.

#### Now playing 영역

```
Now playing — cue 6 of 38
───────────────────────────────

00:00:42,300 → 00:00:46,100
"OpenAI 가 GPT-5 출시를 의도적으로
 미루는 진짜 이유 — 오늘 그 5가지
 정황을 정리합니다."

──── prev / next cue ────

▾ Show all cues
```

- 큰 mono timestamp (text.md tabular-nums) — start → end
- 현재 cue 본문 (text.lg) — 자막을 들으면서 본문 동기 확인
- prev / next 버튼 — 이전/다음 cue 로 점프
- "Show all cues" 펼치면 전체 38개 cue 가 inline 으로 (rail 보다 큰 화면)

#### 상단 status row

```
Stage 3 · "GPT-5는 정말…"   472.3s / 480s ●-1.6%   [Send to Stage 6 →]
```

- 좌: stage 이름 + 영상 제목 (text.lg display) — 클릭 시 brief preview popover
- 중: 길이 게이지 — Stage 2 와 동일. amber LED + mono. ±5/15/20% 톤 분기. **target 은 script 의 target_length_s, actual 은 audio duration**
- 우: primary CTA `[Send to Stage 6 →]`. ±20% 이내일 때만 활성

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View .srt] | SRT raw viewer modal |
| [View meta.json] | meta.json viewer modal |
| [⟲ Re-synthesize] | New Run sheet 재호출 (현재 voice/model/speed prefill). cache 무시 옵션 토글 가능 |
| [Send to Stage 6 →] | primary CTA. 클릭 시 Stage 6 (editor) New Run 으로 audio + srt prefill |

#### 인터랙션 / 키보드

- space — 재생 / 정지
- ← / → — 5초 점프
- Shift + ← / → — cue 단위 점프
- 0~9 — 10% 단위 시간 점프
- cmd+R — Re-synthesize (sheet 재호출)
- cmd+Enter — Send to Stage 6
- cue rail row 클릭 — playhead 점프
- cue rail row shift+click — 점프 + 자동 재생

#### 상태

| 상태 | 화면 |
|---|---|
| TTS in-flight | 플레이어 자리에 skeleton waveform (회색 grain) + 좌측 rail skeleton 5 row + 상단 strip "synthesizing… (TTS step 1/2)" + scanline |
| Alignment in-flight | 플레이어는 이미 재생 가능 + 좌측 rail 자리에 skeleton 5 row + 상단 strip "aligning subtitles… (Whisper step 2/2)" |
| complete | 위 와이어프레임 그대로 |
| length over (±15% 초과) | 길이 게이지 brick + Send 옆 ⚠ + tooltip "speed 또는 script 길이 조정 검토. (현재 -22.4%)" + Send 활성 (사용자 판단 영역, ±20% 까지는 허용) |
| TTS rate limit | 플레이어 자리 amber pill "rate limited · retrying… (1/3)" — 자동 backoff 진행 |
| OpenAI API 실패 (4xx) | 플레이어 자리 brick 박스 + 에러 메시지 + [Retry] |
| cache hit (TTS+align 둘 다) | complete 와 동일 + 상단 strip 우측 muted 배지 "served from cache · 2분 전" |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `engine` / `voice` / `model` / `speed` | 상단 메타 strip | mono inline `voice: nova · model: tts-1 · speed: 1.0` |
| `language` | (UI 노출 X — meta.json viewer 에서만) | mono |
| `target_length_s` | 길이 게이지 분모 | mono |
| `actual_duration_s` | 길이 게이지 분자 | mono |
| `length_delta_pct` | 길이 게이지 우측 + 색 톤 | amber LED + mono `-1.6%` |
| `char_count` | (UI 노출 X — meta.json viewer 에서만) | mono |
| `subtitle_count` | "Now playing — cue X of N" 의 N | mono |
| `tts_cache_hit` / `alignment_cache_hit` | 상단 cache 배지 (true 일 때만) | muted pill — TTS / Whisper 각각 분리 표시 |
| audio bytes | Waveform 플레이어 본체 | data.blueprint 라인 |
| SRT segment | Subtitle rail + Now playing | rail: text.xs muted / Now playing: text.lg |

---

## 4. Stage 3 → Stage 6 전환

`Send to Stage 6 →` 액션:

1. `audio.mp3` + `subtitles.srt` 가 Stage 6 (editor) New Run 입력으로 prefill.
2. 메인 캔버스가 Stage 6 화면으로 전환 (좌측 rail Stage 6 활성).
3. activity feed: "stage 3 → stage 6 — audio + subs ready".

> Stage 3 → 6 은 1:1 전환. fan-out 아님. (Stage 4 와 5 는 script.md 에서 직접 분기되었기 때문에 audio 와 무관)

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **`OPENAI_API_KEY` 없음** → New Run sheet footer brick 박스 + [Settings] 링크. 결과 화면 도달 X
- **TTS rate limit (429)** → 플레이어 자리에 amber pill "rate limited · retrying (1/3)…" — 사용자가 배경에서 진행 인지
- **TTS 실패 후 alignment 단계 도달 못함** → 상단 strip 의 "step 1/2" 가 brick 으로 + [Retry] 등장
- **Whisper 가 빈 segment 응답** → 자막 0개. Subtitle rail 에 empty state "No subtitles aligned. Audio still playable. [Retry alignment]"
- **사용자가 voice 만 바꾸고 재합성** → TTS miss → alignment 도 miss (audio_hash 가 달라짐). 상단에 "TTS regen + alignment regen" 두 단계 progress
- **사용자가 language 만 바꾸고 재합성** → TTS hit (즉시) + alignment 만 새로. 사용자가 "왜 빠르지" 가 아니라 "캐시 적중" 이 시각적으로 명확해야
- **`length_delta_pct` -22.4%** (script 480s → audio 372s, speed 1.0) → 길이 게이지 brick + tooltip "speed 0.85 시도? script 늘리기?"
- **mp3 디코딩 실패 (브라우저)** → 플레이어 자리 brick + [Open in Finder] (외부 재생기로)

### 안티-패턴 (절대 하지 말 것)
- ❌ Waveform 을 amber 로 — amber 는 playhead/active. waveform 본체는 blueprint blue 가 카테고리 표준
- ❌ 자막을 본문에 풀어서 한 페이지로 보여주기 — 8분 영상 자막은 38개 cue, 한 페이지는 너무 길다. rail + Now playing 분리 유지
- ❌ 자막 cue 를 카드로 그리기 (radius/padding 큰 카드) — 자막은 list/row 가 본질. 카드화하면 시각 무게 과잉
- ❌ Voice select 를 voice 미리듣기 sample 으로 만들기 — 매일 쓰는 사용자는 voice 6종 이미 외움. dropdown + mono 라벨로 충분
- ❌ Re-synthesize 를 amber primary 로 — 메인 액션은 Send. 변주/재생성은 보조
- ❌ TTS step 과 alignment step 을 한 묶음 progress 로 — spec 의 캐시 분리가 디자인에서도 살아 있어야. 두 단계가 분리됨이 시각적으로 명확
- ❌ 비용 ($0.07) 을 큰 글씨로 — footer mono 한 줄로 충분. 1인 매일 사용자에게 매번 비용 강조하면 피곤
- ❌ Engine radio 에서 "(coming soon)" 옵션 제거 — Stage 2 와 동일 원칙. 확장 길 보존

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 3 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 진행 UX (TTS + Whisper, ~25s)
- TTS 14s + Whisper 9s ≈ 25s. **두 단계가 시각적으로 분리** 되어야 함. 상단 strip 에 "synthesizing… (step 1/2)" → "aligning subtitles… (step 2/2)"
- 1단계 끝나면 플레이어가 즉시 재생 가능 (자막 없이). 사용자는 audio 우선 들어보고 alignment 끝나면 자막 합류
- menubar: `step 2/2 · aligning · 70%`
- 25s 정도면 윈도우 안 떠나는 사용자도 많음. 단 voice 변경 후 재합성은 또 25s — 3~4번 반복하면 길게 느껴짐. **캐시 hit 메시지가 "왜 빠른지"** 를 명확히 신호

### 6.2. 실패 복구 호 (TTS rate limit · alignment 실패)
- TTS rate limit 자동 backoff (1·2·4초, 최대 3회) — 사용자에게는 amber pill 로 "retrying (1/3)" 표시. 본인이 재시도할 필요 없음
- alignment 실패 시 audio 는 보존 + Subtitle rail 자리에 brick 박스 + [Retry alignment]. **TTS 재호출은 발생 X** (audio_hash 동일 → alignment 캐시만 invalidate)
- `OPENAI_API_KEY` 누락은 sheet 단계에서 차단 — 결과 화면 도달 X. settings 링크 1클릭
- Whisper invalid response → raw response 보존 + meta.json 안에 + [View raw response]

### 6.3. Retention / identity
- **첫 audio.mp3 검수 + Send 까지 30분 이내** (onboarding 호) — Stage 2 fan-out → Stage 3 New Run → 들어보고 OK → Send. voice 한 번 바꾸는 정도까지 포함해서 30분
- **30번째 audio 에서도 지치지 않는 정보 밀도** (long-term 호) — Source picker Last 5 / voice 6종 한눈에 / [⟲ Re-synthesize] 1클릭 / cache hit 시각화로 voice 비교 마찰 최소화. 매일 새 영상 만드는 사용자에게도 voice 변주가 답답하지 않아야 함

---

## 7. 실패 복구 — Word Alignment Fallback

### 7.1. Alignment 신뢰도 미달 시 segment fallback

word-level alignment 신뢰도(`alignment_confidence`) 가 60% 미만인 경우 자동으로 segment fallback 으로 전환한다.

**원인:**
- 영문/숫자 token ("K2", "GPT-5" 등) 이 Whisper STT 에서 한국어로 오인식 ("케이투", "지피티 파이브")
- script 문장 분할 단위가 너무 길어서 Whisper 단어 stream 에서 정렬 매칭 실패
- 발음이 불명확하거나 배경음이 있는 음성

**UI 시각화:**
- `meta.json` viewer 에서 `alignment_method` 필드가 `"segment_fallback"` 으로 표시
- 메인 캔버스의 "Now playing" 자막 위에 amber warning icon + tooltip: "이 자막이 segment 기반으로 생성되었습니다. 정확도가 낮을 수 있으니 voice/speed 조정 후 [⟲ Re-synthesize] 시도를 권장합니다."
- Subtitle rail 의 다른 cue 는 정상이되 fallback 된 cue 는 `▎ ◇` 심볼로 구분 (diamond ◇ 표시, 각 선택 불가)

**사용자 대응:**
1. [⟲ Re-synthesize] 클릭 → New Run sheet prefill → script 를 짧은 문장 단위로 재분할 후 재실행
2. Whisper prompt 강화: script 의 고유명사·외래어를 전체 명시 (예: "K2, GPT-5, 한국")
3. voice/speed 변경: 다른 음성이나 발화 속도로 재시도하면 STT 결과 개선 가능성
