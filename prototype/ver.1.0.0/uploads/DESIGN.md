# Design System & Product Brief — youtube-automation

> 디자이너에게 전달하는 1차 브리핑 문서. 이 파일은 프로덕트 정체성 + 공통 디자인 시스템의 단일 소스(SSOT). 화면 단위 사양은 `docs/design/stage-*.md` 에 분리되어 있다.

---

## 1. 프로덕트 개요

### 한 줄 정의
**1인 콘텐츠 공장의 관제탑.** YouTube 영상을 8개 stage 로 자동 생산하는 파이프라인을 한 사람이 매일 켜놓고 들여다보는 macOS 데스크톱 앱.

### 사용자
qro 본인 1인. 외부 사용자, 팀, 권한, 공유 개념은 일체 없다. 따라서 **multi-user 권한 UI · 코멘트 · 멘션 · 협업 패널은 디자인 시민 후보에서 영구 제외.**

### 무엇을 하는가
키워드 한 개를 입력하면 다음 8 stage 가 순서대로 돌면서 YouTube 업로드용 영상 + 썸네일이 자동 생성된다.

| # | Stage | 패키지 | 산출 |
|---|---|---|---|
| 0 | scraper | `yt_scraper` | 바이럴 후보 영상 30개 (JSON) |
| 1 | benchmarker | `yt_benchmarker` | 다음 영상 brief (title · hook · structure · talking points) |
| 2 | scriptwriter | `yt_scriptwriter` | 씬 단위 한국어 대본 |
| 3 | tts | `yt_tts` | 씬 단위 음성 mp3 |
| 4 | storyboarder | `yt_storyboarder` | 씬 단위 이미지 prompt |
| 5 | imager | `yt_imager` | 씬 단위 이미지 (9:16 또는 16:9) |
| 6 | editor | `yt_editor` | Remotion 기반 최종 영상 |
| 7 | thumbnailer | `yt_thumbnailer` | 썸네일 후보 |

stage 0~7 은 main 머지 완료. 이 브리핑이 다루는 화면은 **전체 개요 + Stage 0 + Stage 1** 까지.

### 기술 스택 (디자이너가 알아야 하는 만큼만)
- **클라이언트:** Tauri (Rust + WebView). macOS 네이티브 앱으로 빌드.
- **로컬 DB:** SQLite. CLI 와 UI 가 같은 DB 를 본다 — UI 가 백엔드 서버를 따로 두지 않음.
- **렌더링:** WebView 안의 웹 기술 (HTML / CSS / 프레임워크 미정). 즉 모든 디자인 토큰은 웹 표준(CSS variables, 시스템 폰트 fallback) 으로 표현 가능해야 한다.
- **다크 모드 우선.** 라이트 모드는 후순위 (이번 브리핑 범위 외).

### CLI ↔ UI 관계 — β Full GUI 콘솔
이 앱은 단순 모니터링 도구가 **아니다**. CLI 의 모든 기능을 UI 에서 동등하게 수행 가능 (실행 · 재실행 · 취소 · 파라미터 변경). CLI 도 살아 있고, 두 채널이 같은 SQLite 를 향해 동작한다.

| 시나리오 | 동작 |
|---|---|
| UI 에서 "+ New Run" → Start | CLI 가 백그라운드 spawn 또는 CLI 코어 함수 직접 호출, 같은 DB 에 run 레코드 생성 |
| 터미널에서 `yt-scraper "AI 뉴스"` 실행 | UI 의 활동 피드에 즉시 새 run 이 등장, status 동기화 |
| UI 에서 cancel | DB 에 cancel 플래그, 실행 중인 프로세스 정리 |

> **디자이너에게 중요한 함의:** UI 에 보이는 모든 입력 필드는 CLI 의 어떤 플래그에 대응하는지가 명확해야 한다. UI 만의 숨은 옵션은 두지 않는다. 각 stage 문서의 "CLI 매핑 표" 참조.

### 개발 전략 — stage 별 점진
한 번에 7개 화면을 다 그리지 않는다. **공통 디자인 시스템 (이 문서) + stage 별 화면 사양** 을 분리해서, stage 0/1 부터 구현을 시작하고 이후 stage 가 추가될 때마다 같은 시스템 토큰을 재사용해 새 화면을 그린다. 디자이너 입장에서 이번 작업은 "전체 톤 + Stage 0/1 화면 2~3 종" 이다.

---

## 2. 디자인 방향 — Industrial Workshop Console

### Memorable thing (외워야 할 한 줄)
> 이 앱을 처음 본 사람이 더 이상 UI 설명을 읽지 않아도 **"1인 콘텐츠 공장의 관제탑"** 이 한 줄로 남아야 한다. 디자인 결정이 헷갈리면 이 한 줄에 비춰서 재고할 것.

### 카테고리 위에서의 위치
- **Layer 1 (카테고리 베이스라인 — 그대로 가져옴):** 다크 모드, 좌측 rail + 메인 + 우측 feed 의 3-pane, 카드 그리드, tabular-nums 데이터, 단일 액센트.
- **Layer 2 (현재 트렌드 — 부분 차용):** 인라인 토큰/비용 표시, run 시간축 timeline, 라이브 status indicator.
- **Layer 3 (이 제품에서 의도적으로 깬 것):**
  1. 카테고리 표준의 violet/teal 액센트 거부 → **amber/copper 의 물리적 산업 메타포** 채택. NASA 미션 콘트롤 + 1인 공방의 작업등.
  2. 카테고리 표준의 추상 DAG 노드 그래프 거부 → **미디어-퍼스트 stage 카드.** 산출물(영상·이미지·음성)이 워크플로우보다 먼저 보인다. 이 파이프라인은 0→1→…→7 선형이라 DAG 가 필요 없다.
  3. 카테고리 표준의 단일 폰트 시스템 거부 → **display × mono 의 비대칭 듀오.**

### 코어 미감
NASA 미션 콘트롤의 정밀한 콘솔 + 1인 공방의 작업등 + 모던 미니멀 다크의 교차점. 차갑지 않은 산업감, 따뜻한 amber 톤, 절제된 grain · hairline grid · status LED.

---

## 3. 타이포그래피

폰트는 3개. 단일 폰트 시스템(Geist / Inter only)은 의도적으로 거부.

| 역할 | 폰트 | 사용처 | 출처 |
|---|---|---|---|
| **Display** | Cabinet Grotesk | 페이지 제목, stage 이름, 큰 숫자(viral score 등) | https://www.indiantypefoundry.com/fonts/cabinet-grotesk |
| **Body** | Instrument Sans | 본문, 라벨, 설명, 카드 텍스트 | https://fonts.google.com/specimen/Instrument+Sans |
| **Data / Mono** | IBM Plex Mono | run ID, timestamp, 비용($), exit code, JSON 미리보기, 로그 스트림 | https://www.ibm.com/plex/ · Google Fonts |

> ❌ **금지:** Inter, Roboto, Geist (Vercel), Space Grotesk, Helvetica, system-ui only. 이들은 카테고리 수렴 트랩 — 어디서나 보이고 정체성을 깎는다.

### 타입 스케일 (macOS compact 기준, base 14px)

| 토큰 | px | line-height | 용도 |
|---|---:|---:|---|
| `text.xs` | 11 | 14 | 메타·라벨·LED 옆 텍스트 |
| `text.sm` | 12 | 16 | 보조 라벨, 칩 |
| `text.base` | 14 | 20 | 본문 표준 |
| `text.md` | 15 | 22 | 카드 제목 |
| `text.lg` | 18 | 24 | 패널 제목 |
| `text.xl` | 22 | 28 | 페이지 헤더 |
| `text.2xl` | 28 | 34 | 섹션 헤더, big number |
| `text.3xl` | 36 | 42 | 대시보드 메인 숫자 (viral score 등) |
| `display` | 48 | 54 | hero·welcome 화면 한정 |

### 굵기 / 폰트 features
- Cabinet Grotesk: Medium(500), Bold(700) 만 사용. Light·Black 금지.
- Instrument Sans: Regular(400), Medium(500), Semibold(600).
- IBM Plex Mono: Regular(400), Medium(500). **`font-variant-numeric: tabular-nums` 항상 적용** (숫자 정렬용).

---

## 4. 색

다크 only. amber 단일 액센트 — 모든 "현재 작동중 · 선택됨 · 주목" 의 시각 언어를 amber 한 가지로 통일한다. 두 번째 액센트는 도입하지 않는다.

### 토큰 표

| 역할 | 토큰명 | Hex | 사용 |
|---|---|---|---|
| 윈도우 베이스 | `bg.base` | `#0E0F12` | 데스크톱 윈도우 배경 (검은색이 아닌 warm charcoal) |
| 표면 | `bg.surface` | `#16181D` | 카드, 패널, sidebar |
| 표면 + | `bg.elevated` | `#1F2229` | 모달, 드롭다운, 컨텍스트 메뉴, sheet |
| 본문 텍스트 | `text.primary` | `#E8E5DC` | 본문, 제목 (off-white, 약간 따뜻한 종이 톤) |
| 보조 텍스트 | `text.secondary` | `#B6B0A4` | 카드 부제목, 설명 |
| 비활성 텍스트 | `text.muted` | `#8C8478` | 라벨, 메타데이터, placeholder |
| **시그니처 액센트** | `accent.amber` | `#E8A341` | 작동중 / 선택 / primary CTA / scanline / focus ring |
| 액센트 dim | `accent.amber.dim` | `#8A6326` | hover-out 상태, 비활성 amber |
| 데이터 라인 | `data.blueprint` | `#5C7E96` | 차트 라인, 보조 데이터 시각화 |
| status: success | `status.success` | `#7BAA5C` | 완료 stage, 성공 run (sage green) |
| status: warning | `status.warning` | `#D49443` | quota 경고, retry 가능 에러 |
| status: error | `status.error` | `#C9605E` | 실패 run (벽돌 톤) |
| status: queued | `status.queued` | `#5C7E96` | 대기 (= blueprint blue) |
| status: cached | `status.cached` | `#8C8478` | 캐시된 결과 (= text.muted) |
| 경계선 | `border.hairline` | `#2A2D34` | 카드·패널 1px 경계 |
| 경계선 강조 | `border.strong` | `#3D414A` | hover 시 카드 경계, divider |

### 색 사용 규칙
1. **amber 는 한 화면에 1~2 군데만.** 무한히 쓰면 의미를 잃는다. "지금 무엇이 활성인가" 가 amber 의 유일한 직무.
2. **사용자가 만든 콘텐츠 자체(YouTube 썸네일·생성 이미지)는 색 제약 없음.** UI chrome 만 위 토큰을 따른다.
3. **그라디언트 금지.** 산업적 톤은 평면 색만 허용. 단 scanline 모션의 amber → transparent 페이드는 예외.
4. **status 4색은 텍스트가 아니라 LED·배경·테두리에서만 등장.** 본문 텍스트가 빨강·녹색이 되지 않는다.

---

## 5. 간격 & 레이아웃

### 간격 스케일 (base 4px)

| 토큰 | px | 용도 |
|---|---:|---|
| `space.0` | 0 | |
| `space.1` | 2 | LED 안쪽 padding |
| `space.2` | 4 | 칩 안쪽 padding |
| `space.3` | 6 | tight horizontal gap |
| `space.4` | 8 | 카드 내부 항목 간격 |
| `space.6` | 12 | 카드 padding (small) |
| `space.8` | 16 | 카드 padding (default) |
| `space.12` | 24 | 섹션 사이 |
| `space.16` | 32 | 큰 섹션 |
| `space.24` | 48 | 패널 사이 |

### 윈도우 / 레이아웃

- **viewport baseline:** 1440 × 900 (16:10)
- **최소 지원:** 1280 × 800
- **최대 콘텐츠 width:** 메인 캔버스 max 980px (1920 윈도우에서 좌우 여백 확장)
- **3-pane 기본 비율:** sidebar 240 / main flex / activity 320 (사용자가 sidebar 너비 240~320, activity 280~360 범위 안에서 드래그 조정 가능)
- **density 모드:** comfortable (default) — 1인이 하루 8시간 봐도 피로 없는 밀도. compact 모드는 옵션 항목으로 두되 1차 디자인 범위에는 없음.

### 3-pane 구조

```
┌───────────────────────────────────────────────────────────────────┐
│ Window chrome (traffic light · title · cmd+K hint · settings ⚙)  │
├──────────┬─────────────────────────────────────────┬──────────────┤
│ stage    │                                          │ activity    │
│ rail     │            main canvas                   │ feed        │
│  240px   │            (선택 stage / 실행 화면)       │  320px      │
│          │                                          │             │
│ Stage 0  │                                          │ 10:42       │
│ Stage 1  │                                          │ stage 4 시작│
│ Stage 2  │                                          │ 10:38       │
│ ...      │                                          │ ...         │
│ Stage 7  │                                          │             │
└──────────┴─────────────────────────────────────────┴──────────────┘
```

---

## 6. Border radius

산업적 정밀감. **12px 이상의 bubble radius 금지.**

| 토큰 | px | 용도 |
|---|---:|---|
| `radius.xs` | 2 | 작은 LED, 칩, 배지 |
| `radius.sm` | 4 | 카드, 버튼, input |
| `radius.md` | 6 | 큰 카드, sheet, modal |
| `radius.pill` | 9999 | status badge pill |

---

## 7. 모션

산업적 침착함. 큰 페이지 전환은 없다.

| 상황 | duration | easing |
|---|---:|---|
| 버튼 press | 50ms | ease-out |
| hover · focus | 150ms | ease-out |
| sheet · modal enter | 250ms | cubic-bezier(0.2, 0.8, 0.2, 1) |
| sheet · modal exit | 200ms | ease-in |
| 페이지 전환 | 없음 (in-place 업데이트 선호) | — |
| **scanline (active stage)** | 1500ms infinite linear | amber → transparent shimmer, 0.4 max opacity |
| **LED pulse (active run)** | 1200ms infinite ease-in-out | amber LED 가 0.6 ↔ 1.0 opacity 펄스 |
| 토스트·알림 | 200ms enter / 4000ms hold / 250ms exit | ease-in-out |

> ❌ **금지:** 페이지 슬라이드 전환, parallax, 스크롤 기반 애니메이션, 마우스 따라다니는 효과. 관제실은 차분하다.

---

## 8. macOS 특화

| 영역 | 디자이너가 신경 쓸 것 |
|---|---|
| 윈도우 chrome | macOS 표준 traffic light (좌상단). title bar 는 transparent + content 가 그 아래로 흘러도 OK. 우상단에 cmd+K hint, settings ⚙ |
| sidebar vibrancy | macOS Big Sur+ vibrancy(반투명 + 배경 블러). 단 amber 가 흐려지지 않게 strong vibrancy 보다는 light vibrancy 권장 |
| 키보드 단축키 | cmd+K (command palette) / cmd+1~7 (stage 전환) / cmd+R (re-run 활성 run) / cmd+N (new run) / cmd+, (settings) / esc (sheet 닫기) — 모든 단축키는 메뉴바와 동기화 |
| 우클릭 컨텍스트 | 카드·테이블 row·log entry 우클릭 시 context menu (Copy / Open in Finder / Re-run / View JSON) |
| 드래그 앤 드롭 | Stage 0 후보 카드를 메인 캔버스의 "Send to Stage 1" 영역으로 드래그 가능 |
| safe area | 풀 윈도우 배경에 amber accent 가 traffic light 와 충돌하지 않게, top 32px 영역은 amber 지양 |
| 다크모드 동기화 | 시스템 다크모드 따라가되, 라이트모드는 1차 범위 외 |
| 툴팁 | 표준 macOS 톨팁(200ms hover delay) — 너무 자주 띄우지 말 것 |

---

## 9. 1차 컴포넌트 인벤토리

이번 브리핑(전체 + Stage 0/1) 에서 디자이너가 그릴 컴포넌트 목록. stage 별 문서에서 상세 anatomy 가 추가됨.

### 9.1. 글로벌
- **Window chrome bar** — traffic light + 앱 이름 + cmd+K 힌트 + settings 아이콘
- **Stage rail item** — icon + stage 이름 + 상태 LED + 마지막 산출물 mini thumbnail (24×24)
- **Activity feed entry** — timestamp(mono) + icon + 짧은 텍스트 + 비용 chip(옵션)
- **Command palette** — cmd+K 모달, 검색 input + 결과 리스트 + 키보드 navigation
- **Cost chip** — IBM Plex Mono, `$0.32` 형태, 작은 surface 배지
- **Status LED** — 6×6 또는 8×8 dot, amber/sage/blueprint/brick/muted 5종
- **Status badge** — pill, text.xs, sage="completed" / amber="running" / blueprint="queued" / brick="failed" / muted="cached"

### 9.2. 액션
- **Primary CTA button** — amber filled, body Medium, radius.sm, height 32px (compact) / 36px (default)
- **Secondary button** — ghost (transparent + hairline border), text.primary
- **Destructive button** — brick filled (Cancel · Delete)
- **Run controls cluster** — Run / Re-run / Cancel / Pause 4개 버튼이 한 묶음으로 등장
- **Icon button** — 28×28, hover 시 elevated 배경

### 9.3. 입력
- **Text input** — bg.elevated, hairline border, 4px radius, focus 시 amber ring
- **Number input** — text input + 우측 stepper (▲▼)
- **Select / Dropdown** — text input + 우측 chevron, 열림 시 elevated 메뉴
- **Toggle** — macOS 표준 토글 스타일 + amber on-state
- **Slider** — track muted + 활성 구간 amber + handle 6px circle

### 9.4. 컨테이너
- **Card** — bg.surface, hairline border, radius.sm, padding space.8
- **Sheet** — 우측 또는 하단 슬라이드 시트 (modal 변형). header 에 close + title + primary action
- **Modal** — center 정렬, bg.elevated, radius.md, max-width 600px
- **Panel header** — text.lg display, 우측에 secondary action

### 9.5. 데이터 표시
- **Stage card (산출물 미리보기)** — 카드 내부에 stage별로 다른 콘텐츠 (Stage 0 = 영상 카드 / Stage 1 = brief 텍스트 / Stage 5 = 이미지 / 등)
- **Run timeline pill** — 가로 막대, stage 0~7 각각의 stripe 가 status 색으로 채워짐
- **Tabular data table** — IBM Plex Mono, hairline divider, 좌측 정렬 텍스트 + 우측 정렬 숫자, hover 시 row 강조
- **JSON viewer** — IBM Plex Mono, 접기/펼치기 가능, monospace
- **Audio waveform** (Stage 3+ 에서 등장) — blueprint blue 라인, scrub 가능
- **Image grid tile** (Stage 5+ 에서 등장)
- **Video player** (Stage 6 에서 등장)

---

## 10. 안티-패턴 (절대 금지)

디자이너에게 강하게 전달할 것:

| 금지 | 이유 |
|---|---|
| 12px+ bubble radius / pill button | 산업적 정밀감을 깬다. 이 앱은 부드러운 SaaS 가 아님 |
| violet · teal · purple gradient | 카테고리 수렴 트랩. amber 가 정체성. |
| Inter / Geist / Space Grotesk / system-ui only | 단일 폰트 트렌드 거부 — Cabinet Grotesk × IBM Plex Mono 듀오가 핵심 |
| 3-column SaaS feature grid | 마케팅 사이트 패턴. 이 앱은 도구다 |
| centered everything + uniform spacing | 1인 콘솔의 의도적 비대칭이 정체성 |
| 추상 DAG 노드 그래프를 메인 navigation 으로 | 미디어 산출물이 먼저 보여야 함. DAG 는 보조 |
| multi-user · 코멘트 · 공유 · 권한 UI | 1인 사용자 제품. 영구 제외 |
| 화려한 페이지 전환 · parallax · 스크롤 인터랙션 | 관제실은 차분하다 |
| amber 를 한 화면에 5군데 이상 | "현재 활성" 의 의미가 사라짐 |
| 시스템 폰트 only ("system-ui, -apple-system, …") | 타이포그래피를 포기한 신호. Cabinet/Instrument/Plex Mono 미설치 시에만 fallback |

---

## 11. 이번 브리핑 산출물 구조

```
DESIGN.md                                  ← 이 문서 (시스템 SSOT)
docs/design/
├── stage-0-scraper.md                     ← Stage 0 화면 사양
└── stage-1-benchmarker.md                 ← Stage 1 화면 사양
```

Stage 2~7 화면 사양은 후속 브리핑. 시스템 토큰은 동일하게 재사용.

---

## 12. Decisions Log

| 날짜 | 결정 | 근거 |
|---|---|---|
| 2026-05-09 | Memorable thing = "1인 콘텐츠 공장의 관제탑" | 사용자 직접 선택 (4 후보 중) |
| 2026-05-09 | UI ↔ CLI = β Full GUI 콘솔 (동등 SSOT) | UI 가 단순 모니터가 아니라 모든 stage 를 직접 실행할 수 있는 조종석 |
| 2026-05-09 | Tauri macOS 앱, SQLite 로컬 DB | 사용자 정정 (모바일 X) |
| 2026-05-09 | amber 단일 액센트 + warm charcoal | 카테고리 violet/teal 베이스라인 거부, NASA·1인 공방 메타포 |
| 2026-05-09 | Cabinet Grotesk + Instrument Sans + IBM Plex Mono 의 비대칭 듀오 | Geist/Inter 단일폰트 트렌드 거부 — display × mono 의 이중 정체성 |
| 2026-05-09 | 1차 브리핑 범위 = 전체 + Stage 0/1 | stage 별 점진 개발, 한 번에 7개 화면 X |
