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

### TUI-flavored GUI

이 앱은 macOS 네이티브 GUI 인 동시에 **TUI(터미널 UI) 의 시각 어휘를 자주 빌려온다**. 사용자가 매일 CLI 와 같은 SQLite 를 본다는 사실이 시각 정체성에도 흔적을 남기는 패턴 — IDE 와 NLE 사이, 그리고 터미널과 워크스테이션 사이의 자리.

| 시민 | 자리 |
|---|---|
| **`›` 프롬프트** | search input 좌측 (예: dashboard 검색 박스, command palette). 돋보기 아이콘 대신 mono `›` 가 시그니처 |
| **`▸ Advanced` details summary** | 모든 New Run sheet 의 Advanced 영역 펼침 표식. `▾`/`▸` mono toggle |
| **ASCII 글리프 status** | sub-phase checklist 의 ✓ (완료) / ◐ (진행중) / ○ (대기) / ✗ (실패) / ↻ (retry) 직접 사용 — 아이콘 폰트 대신 unicode |
| **mono 메타데이터 라인** | menubar 우측 끝의 `sqlite · data/yt.db`, sheet footer 의 `Estimated quota: 480 units · ~$0.00` 처럼 "이 화면 아래 깔린 시스템 상태" 1줄 mono |
| **`[Kbd]` 인라인** | 버튼/링크/menubar 안 단축키 표시. `[/] [⌘K] [⌘N]` 처럼 mono pill |

> 단 macOS 네이티브 GUI 코드 (traffic light, 시스템 vibrancy, 표준 toggle) 는 그대로 유지. **TUI flavor 는 시각 어휘**, GUI 는 인터랙션 모델. 둘이 동시에 존재.

#### TUI-flavored GUI 가 거부하는 카테고리 표준

- **돋보기 아이콘** — search 자리는 `›` mono 프롬프트
- **둥근 페이지네이션 도트** — 페이지네이션은 mono `1 / 10 [< >]`
- **로딩 spinner** — scanline shimmer + ◐ ASCII 글리프
- **탭의 active underline** — active 자리는 좌측 amber bar 4px (rail-item 패턴 동일)

---

## 3. 타이포그래피

폰트는 3개. 단일 폰트 시스템(Geist / Inter only)은 의도적으로 거부.

| 역할 | 폰트 | 사용처 | 출처 |
|---|---|---|---|
| **Display** | Cabinet Grotesk | 페이지 제목, stage 이름, 큰 숫자(viral score 등) | https://www.indiantypefoundry.com/fonts/cabinet-grotesk |
| **Body** | Instrument Sans | 본문, 라벨, 설명, 카드 텍스트 | https://fonts.google.com/specimen/Instrument+Sans |
| **Data / Mono** | IBM Plex Mono | run ID, timestamp, 비용($), exit code, JSON 미리보기, 로그 스트림 | https://www.ibm.com/plex/ · Google Fonts |

### Fallback chain (한국어 글리프 처리)

위 3종은 모두 라틴 문자 기반이라 한국어 글리프가 빠진다. 한국어 본문을 표시할 때 글리프 폴백 체인이 분명해야 깨지지 않는다 — 1차 폴백은 **Pretendard**, 2차는 **Apple SD Gothic Neo** (macOS 시스템 한글), 마지막에 system-ui.

```css
--font-display: 'Cabinet Grotesk', 'Pretendard', 'Apple SD Gothic Neo', system-ui, sans-serif;
--font-body:    'Instrument Sans', 'Pretendard', 'Apple SD Gothic Neo', system-ui, sans-serif;
--font-mono:    'IBM Plex Mono', 'D2Coding', ui-monospace, 'SF Mono', Menlo, monospace;
```

> 라틴 글리프는 1차 폰트가 우선 매칭 → 한글이 들어오면 자동으로 Pretendard / Apple SD Gothic Neo 가 그린다. mono 의 경우 코드/숫자에 한글이 섞일 일이 드물지만, 한글 mono 가 필요한 자리(예: 자막 cue text 인접 mono 메타) 에 D2Coding 가 자연스럽게 받친다.

### 한국어 본문 줄바꿈 (`text-wrap: pretty`)

한국어는 단어 단위 break 가 라틴 영문보다 약하기 때문에 표준 `text-wrap: auto` 만 쓰면 어색한 줄바꿈이 잦다. **모든 본문 텍스트(text.base 이상)** 에 `text-wrap: pretty` 표준 룰 적용:

```css
body, p, .display, .display-bold, h1, h2, h3, h4, .panel-title, .sheet-title, .field-help {
  text-wrap: pretty;
}
```

- 카드 제목, 본문 단락, 자막 Now playing, brief preview 등 **2~5 줄 정도 흐르는 텍스트** 가 주 적용 대상.
- mono 데이터 라인(timestamp, cost, exit code 등)은 `text-wrap: nowrap` 또는 ellipsis 가 적절하므로 제외.
- safari/firefox fallback: `text-wrap: pretty` 미지원 시 자동으로 `auto` — 하드코딩 word-break 룰을 별도로 두지 않는다.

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

### Alpha 변종 / soft fill 토큰

위 hex 토큰은 평면 색이지만, 일부 자리는 **부드러운 hover/active 배경**, **focus ring**, **soft fill 배지** 가 필요하다. `prototype/ver.1.0.0/app.css:8-36` 에서 검증된 alpha 변종을 추가 시민으로 둔다.

| 역할 | 토큰명 | 값 | 사용 |
|---|---|---|---|
| 표면 ++ | `bg.elevated.2` | `#262A33` | 한 단계 더 elevated. modal 위의 popover, nested sheet, "elevated 위의 elevated" 자리 |
| amber soft fill | `accent.amber.soft` | `rgba(232, 163, 65, 0.16)` | rail-item active 배경, focused row 배경, badge.running 배경 |
| amber focus ring | `accent.amber.ring` | `rgba(232, 163, 65, 0.32)` | input focus 시 3px outer ring (`box-shadow: 0 0 0 3px var(--accent-amber-ring)`) |
| status.error soft | `status.error.soft` | `rgba(201, 96, 94, 0.14)` | brick 박스 배경, badge.error 배경 |
| data.blueprint soft | `data.blueprint.soft` | `rgba(92, 126, 150, 0.18)` | badge.queued 배경, score_method=fallback LED hover |

> **명명 규칙:** `<role>.<modifier>` 점 표기. soft = 12~18% alpha 평면 배경, ring = 32~35% alpha focus outline. 단일 액센트 룰을 깨지 않으면서 인터랙션 상태를 표현하는 정착된 패턴.

### Accent variants (Tweaks 옵션)

amber 단일 액센트가 시그니처지만, **사용자 선호에 따라 런타임 교체 가능한 3종 variant** 를 시민으로 둔다. `data-accent` HTML attribute 로 토큰 swap (출처: `prototype/ver.1.0.0/app.css:88-106`).

| variant | 메인 hex | 톤 |
|---|---|---|
| **copper** | `#D88454` | amber 보다 붉은 톤, 따뜻한 구리감 |
| **sodium** | `#F2C744` | amber 보다 노란 톤, sodium-vapor lamp 같은 산업 LED 톤 |
| **ember** | `#E07744` | amber 와 copper 사이, 약간 더 빨간 ember 톤 |

```html
<html data-accent="copper">  <!-- 또는 sodium / ember -->
```

```css
:root[data-accent="copper"] {
  --accent-amber: #D88454;
  --accent-amber-dim: #7A4A2E;
  --accent-amber-soft: rgba(216, 132, 84, 0.16);
  --accent-amber-ring: rgba(216, 132, 84, 0.32);
}
```

- 토큰 이름은 `--accent-amber` 그대로 — variant 가 swap 하더라도 컴포넌트 코드는 변경 없음 (대표적인 token-system 활용).
- **1차 디자인 범위 외** — 디자이너가 amber 단일 톤으로 모든 화면 작업. variant 는 Settings → Tweaks 에 노출되는 옵션 항목으로만 시민화.

### 색 사용 규칙
1. **amber 는 한 화면에 1~2 군데만.** 무한히 쓰면 의미를 잃는다. "지금 무엇이 활성인가" 가 amber 의 유일한 직무.
2. **사용자가 만든 콘텐츠 자체(YouTube 썸네일·생성 이미지)는 색 제약 없음.** UI chrome 만 위 토큰을 따른다.
3. **그라디언트 금지.** 산업적 톤은 평면 색만 허용. 단 scanline 모션의 amber → transparent 페이드는 예외.
4. **status 4색은 텍스트가 아니라 LED·배경·테두리에서만 등장.** 본문 텍스트가 빨강·녹색이 되지 않는다.
5. **soft fill 토큰은 hover/active/badge 배경에서만.** 본문 텍스트나 1차 시민 표면(card body)에 soft fill 을 깔지 않는다.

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
- **reading column:** **720px** — Stage 2 마크다운 에디터, brief 본문, 자막 cue list 처럼 **텍스트가 흐르는 자리** 의 max-width. 980px 보다 좁게 잡아 한국어 80~90자 줄당 → 자연스러운 읽기 호흡. text-wrap: pretty (DESIGN.md §3) 와 함께 사용
- **3-pane 기본 비율:** sidebar 240 / main flex / activity 320 (사용자가 sidebar 너비 240~320, activity 280~360 범위 안에서 드래그 조정 가능)
- **density 모드:** comfortable (default) — 1인이 하루 8시간 봐도 피로 없는 밀도. compact 모드는 옵션 항목으로 두되 1차 디자인 범위에는 없음.

### 2층 chrome — titlebar + menubar

macOS 네이티브 윈도우 chrome (titlebar) 위에 **앱 자체 menubar** 를 얹는 2층 구조. 출처: `prototype/ver.1.0.0/app.css:139-219` + `components.jsx:55-99`.

```
┌──────────────────────────────────────────────────────────────────────┐
│ ⚪⚪⚪  yt-automation · ai-news-20260507 · ●running · 38%  ⌘K  ⚙   │ ← titlebar (36px)
├──────────────────────────────────────────────────────────────────────┤
│ File  Edit  Stage  Run  View  Window  Help        sqlite · data/yt.db│ ← menubar (28px)
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   (3-pane main canvas)                                               │
```

| 층 | height | 역할 |
|---|---:|---|
| **titlebar** | 36px | 좌: traffic light 3개 (macOS 표준). 중앙: 앱 이름 + 현재 프로젝트 mono + 활성 run 의 amber LED + % (선택). 우: ⌘K hint + ⚙ settings icon |
| **menubar** | 28px | macOS 표준 menubar 와 *별도로* 앱 안에 들어가는 in-app menubar. File / Edit / Stage / Run / View / Window / Help. 우측 끝에 mono `sqlite · data/yt.db` — 데이터 SSOT 신호 |

> **결정 근거:** titlebar 만으로는 메뉴 아이템이 menu bar (macOS 시스템 상단) 에만 살아 있어 사용자가 마우스 이동을 많이 해야 함. **앱 안 menubar** 가 IDE / NLE / 산업 콘솔 카테고리 표준 — 1인 매일 사용자에게 마우스 이동 비용 절감.

### Rail-footer — 좌측 rail 하단의 today's quota / spend mini 게이지

좌측 rail (stage rail 또는 HomeRail) 의 하단에 **오늘의 burn 과 quota 를 작게** 표시하는 자리. 출처: `prototype/ver.1.0.0/app.css:312-320` + `projects-dashboard.jsx:408-415`.

```
─────────────────────
TODAY'S BURN
$4.82
▓▓░░░░░░░░ 24%
24% of $20 daily cap
```

- 좌측 rail (240px) 하단에 항상 고정. 다른 stage 진입 시에도 사라지지 않음 — daily quota 통제 신호의 1차 시민
- text.xs muted 라벨 (mono uppercase)
- display 18 USD 숫자
- 진행 바 3px high (amber, % 너비) — 70% 초과 시 status.warning, 95%+ status.error 톤
- mono 한 줄 부제 ("X% of $Y daily cap")
- YouTube quota 자리는 별도 카드(dashboard) 또는 sheet footer (Stage 0 New Search) 에 맡기고, rail-footer 는 cost-only 가 더 명확

### Bottom status bar — 하단 키보드 hint 라인

메인 캔버스 또는 dashboard table 하단에 1줄. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:348-362`.

```
3 of 10 · live · refreshed 12s ago        [↑↓] navigate  [↵] open  [⌘K] commands
```

| 영역 | 디테일 |
|---|---|
| 좌측 | `mono muted` 데이터 신선도 / 카운트 (예: "10 candidates · live · refreshed 12s ago") |
| 우측 | Kbd 토큰 + 짧은 라벨 — 현재 화면에서 가능한 핵심 단축키 3~4쌍만 |

- height 약 36~40px, `bg.surface` 배경, hairline top border
- 모든 stage 화면의 표준 — 매번 사용자가 keyboard hint 를 외울 필요 없이 시야에 들어옴
- TUI-flavored GUI 정체성의 한 부분 — 터미널 status line 의 GUI 변환

### Reading column 720 vs 메인 980

| 자리 | max-width | 사례 |
|---|---|---|
| **reading column** | 720px | Stage 2 마크다운 에디터, Stage 1 brief 본문 카드, Stage 6 Now playing 자막 텍스트 |
| **dense canvas** | 980px | Stage 0 카드 그리드 (3~5 col), Stage 5 PNG 그리드, Stage 7 thumbnail variant 그리드, dashboard table |

> reading column 은 텍스트 가독성 우선, dense canvas 는 정보 밀도 우선. 한 stage 안에서 두 자리가 섞이면 **본문 영역만 720**, **그리드/timeline 은 980** 으로 자리별 max-width 분리.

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
- **Status badge (7종)** — pill, text.xs. **`idle` / `warning` 추가로 5→7 종**:
  - `running` — amber, "지금 도는 run". 한 화면에 1~2개만 (amber 룰)
  - `success` — sage, 완료 stage / published video
  - `warning` — status.warning(amber 변종), quota 경고 / retry 가능 에러 / brief_id 불일치
  - `error` — brick, 실패 run / 4xx · 5xx
  - `queued` — blueprint, 대기중 run
  - `cached` — muted, "served from cache" 표시
  - `idle` — muted hairline only, "한 번도 돌지 않은 stage" / draft 상태. 출처: `prototype/ver.1.0.0/app.css:402-420`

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

### 9.6. Stage thumbnail mini-icon (8종)

좌측 stage rail item 의 우측 24×24 자리에 등장하는 **stage 시각 메타포 아이콘**. 단순 픽토그램이 아니라 그 stage 가 만들어내는 산출물을 1초 안에 알아보게 하는 시각 단서. 출처: `prototype/ver.1.0.0/components.jsx:113-124`.

| stage | kind | 시각 메타포 |
|---|---|---|
| 0 scraper | `scraper` | blueprint blue grid (data.blueprint border) + 상단 라인 + 짧은 라인 — "검색 데이터 행" |
| 1 benchmarker | `brief` | mono lines (text-muted) — "텍스트 brief 본문 라인" |
| 2 scriptwriter | `script` | mono `## ## ##` (3줄) — "마크다운 헤더 3개" |
| 3 tts | `wave` | blueprint 작은 막대 7개 — "오디오 파형" |
| 4 storyboarder | `board` | 2×2 grid 칸 (다른 톤) — "씬 보드 4분할" |
| 5 imager | `img` | 그라디언트(blueprint→copper) + 우하단 amber 점 — "이미지 + 액센트" |
| 6 editor | `video` | amber 재생 삼각형 (▶) — "비디오 플레이어" |
| 7 thumbnailer | `thumb` | amber `99%` (display Bold) — "썸네일 위 큰 글씨 모티브" |

- 모든 mini-icon 은 24×24 px, `radius.xs (2px)`, `bg.elevated` 배경, hairline border.
- amber 가 등장하는 자리는 6, 7 두 개만 — "산출물의 정점" stage 에서만 amber 시그너처.
- dashboard 모드에서는 사용 X (HomeRail 은 stage rail 이 아님). stage canvas 의 stage rail 에서만.

### 9.7. field-label `.cli` hint

폼 라벨 옆에 작은 mono 텍스트로 **"이 입력은 CLI 의 어느 플래그에 대응하는가"** 를 inline 표시하는 표준 패턴. 출처: `prototype/ver.1.0.0/app.css:545-559`.

```html
<label class="field-label">
  Lookback
  <span class="cli">--days</span>
</label>
<select class="select">…</select>
```

```css
.field-label .cli {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  margin-left: 8px;
  font-weight: 400;
}
```

- 모든 stage New Run sheet 의 라벨에 표준으로 적용.
- DESIGN.md §1 "CLI ↔ UI 관계 — β Full GUI 콘솔" 의 핵심 시각화 — UI 가 CLI 의 어떤 명령에 대응하는지 사용자가 즉시 추적 가능.
- mono 톤이라 라벨 본문(Instrument Sans)과 시각 분리 — "이건 코드 영역" 신호.
- short 플래그(`--days`, `--top`)는 그대로, positional 인자(`query`)는 `<query>` 형식.

### 9.8. Scanline shimmer / Skeleton utility

loading 상태의 표준 시각화 2종. DESIGN.md §7 모션 표의 `scanline (active stage)` 와 정합.

#### scanline shimmer

활성 stage / 진행중 카드 위에 amber 빛이 좌→우로 흐르는 효과. 출처: `prototype/ver.1.0.0/app.css:719-742`.

```css
.scanline {
  position: relative;
  overflow: hidden;
}
.scanline::after {
  content: '';
  position: absolute; inset: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(232,163,65,0) 30%,
    rgba(232,163,65,0.18) 50%,
    rgba(232,163,65,0) 70%,
    transparent 100%
  );
  animation: scan 1500ms linear infinite;
  pointer-events: none;
}
```

- 사용 자리: 좌측 rail 의 active stage item, 진행중 카드 그리드, sub-phase 의 ◐ 항목 위.
- amber → transparent fade 만 허용 (DESIGN.md §4 그라디언트 금지의 명시적 예외).
- 0.4 max opacity — 본문 텍스트 가독성 깨지 않음.

#### skeleton

generating 상태의 placeholder. linear-gradient 좌우 이동.

```css
.skel {
  background: linear-gradient(90deg, var(--bg-surface) 0%, var(--bg-elevated) 50%, var(--bg-surface) 100%);
  background-size: 200% 100%;
  animation: skel 1500ms linear infinite;
  border-radius: var(--r-xs);
}
```

- 사용 자리: 카드 그리드의 카드 자리, 마크다운 에디터 본문, waveform 자리, 자막 rail row.
- 모양은 실제 콘텐츠의 외곽을 모사 (카드 = 220×380 박스, 자막 row = 60×16 한 줄 등) — "곧 들어올 콘텐츠의 윤곽" 신호.
- bg.surface ↔ bg.elevated 의 부드러운 이동 — amber 사용 X (skel 은 idle 톤이고 scanline 이 active 톤).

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
