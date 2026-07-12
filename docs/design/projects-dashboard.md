# Projects Dashboard — Home (8개 stage 진입 *이전*) · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 stage 별 화면이 아니라 **앱을 켰을 때 가장 먼저 보이는 Home 화면 1종** 만 다룬다.

---

## 1. 화면 정체

stage canvas (`Stage 0~7`) 진입 *이전* 의 **프로젝트 리스트 + 실행 액션** 화면. 사용자가 `~/projects` 아래 모든 프로젝트를 한눈에 보고, 행 클릭으로 stage canvas 로 진입하거나 `+ New project` 로 새 프로젝트를 시작한다.

> **핵심:** stage 화면이 "현재 작업하는 한 영상" 의 깊이라면, dashboard 는 "오늘까지 만든 모든 영상" 의 너비. 1년 매일 사용자에게 dashboard 는 **앱의 첫 시민** — stage rail 보다 먼저 마주하는 표면이다.

### 입출력 컨텍스트 (디자이너용)

| 입력 | 출력 |
|---|---|
| 로컬 SQLite 의 `projects` + `runs` 테이블 (CLI 와 공유) | 행 클릭 → stage canvas 진입 (해당 프로젝트의 활성 stage) |
| 오늘의 quota / spend 집계 | `+ New` → New Search modal (Stage 0 의 sheet 와 동일) |
| | `Open` → stage canvas |

### 1차 시민 데이터 필드

`PROJECTS[]` row 의 시각화 우선순위 (출처: `prototype/ver.1.0.0/projects-dashboard.jsx:3-96`):

| 필드 | 위치 |
|---|---|
| `title` | 행 메인 텍스트 (text.sm display Medium) |
| `slug` | 행 아래 mono `~/projects/<slug>` (text.muted) |
| `stage` (0~7) | stage progress bar 8 segment + stage 이름 inline |
| `stageStatus` | progress 아래 1줄 메모 (예: `thumbnailer · 2/6 generating`) |
| `status` (running/success/error/queued/cached/idle/archived) | LED + 라벨 |
| `cost` | mono tabular-nums `$4.82` |
| `runs` | mono `14` |
| `updated` | "방금" / "14h 전" / "2일 전" 등 |
| `pinned` | 좌측 ★ (amber) |

---

## 2. 화면 영역

dashboard 화면은 **5개 영역**.

### 2.1. Hero header — 4 stat card

화면 최상단 "이번 영상이 아니라 전체 경영 상황" 을 한 줄로 보여주는 행. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:227-281`.

```
~/projects                                    [Refresh]  [+ New project ⌘N]
All projects
10 projects · 1 running · 4 published · 1 error

┌────────────────┬────────────────┬────────────────┬────────────────┐
│ Spend · today  │ Spend · all-tim│ YouTube quota  │ Active runs    │
│ $4.82          │ $34.92         │ 3,840 / 10k    │ 1   + 1 queued│
│ $2.40 / hr     │ across 10 proj │ ▓▓▓▓▓░░░░ 38%  │ ●thumbnailer  │
│ within budget  │                │                │  · ai-news     │
└────────────────┴────────────────┴────────────────┘
```

| 카드 | 핵심 사인 |
|---|---|
| **Spend · today** | display 24, today's USD. 작은 mono 부제 ("$2.40 / hr · within budget") |
| **Spend · all-time** | display 24, 누적 USD. 부제 "across N projects" |
| **YouTube quota** | display "3,840 / 10k" + 진행 바 (amber, % 너비) |
| **Active runs** | display 숫자 + 옆 "+ N queued" + amber LED + 현재 진행 stage 한 줄 |

- 카드 4개 동등 너비 grid. `space.6 (12px)` gap.
- 각 카드 상단 라벨 — `mono text-xs uppercase letter-spacing 0.08em` (TUI-flavored 톤)
- 본문 숫자 — display 24 (Cabinet Grotesk Medium)
- amber 는 **active run 카드** 와 **quota 진행 바** 둘에서만 등장 — "지금 무엇이 활성인가" 의 직무를 그대로 따른다

### 2.2. Filter row — 검색 + 필터 칩 + 정렬

stat card 아래 한 줄. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:283-312`.

```
› search projects, queries, slugs…    [/]    [all 10] [running 1] [error 1] [queued 1] [published 4] [archived 1]      sort: updated ↓
```

| 컴포넌트 | 디테일 |
|---|---|
| **Search input** | 좌측 `›` mono 프롬프트 + 트랜스페어런트 input + 우측 `[/]` Kbd. width 380px max. TUI-flavored GUI 의 시그니처 |
| **Filter chip row** | `all` / `running` / `error` / `queued` / `published` / `archived` 6종. 각 칩 우측에 mono 카운트 — 활성 chip 만 `bg.elevated` + `border.strong`, 나머지 ghost |
| **정렬 표식** | 우측에 `mono muted` "sort: updated ↓" — 클릭 시 popover (updated / cost / runs / created 4종) |

### 2.3. Project table grid — 메인 콘텐츠

dashboard 의 본체. 한 행 = 한 프로젝트. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:146-208, 314-346`.

```
                                                          COST     RUNS
   PROJECT                  STAGE · PROGRESS       STATUS  ▼        ▼     UPDATED
─────────────────────────────────────────────────────────────────────────────────
★  GPT-5는 정말 출시될까?    07 Thumb               ● running $4.82   14   방금
   ~/projects/ai-news-…     ▓▓▓▓▓▓▓░ thumbnailer…
                            
   K2 전차 수출 어디까지…    07 Thumb               ● ok      $6.14   21   14h 전
   ~/projects/k2-tank-…     ▓▓▓▓▓▓▓▓ published…    
                            
   주식 폭락의 이유          00 Scraper             ● error   $0.00    1   12h 전
   ~/projects/stock-crash…  █░░░░░░░ QuotaExceeded
   ...
```

#### 행 anatomy

```
┌───┬───────────────────────┬────────────────────┬──────────┬──────┬─────┬────────┬──────────┐
│ ★ │ title (display Medium)│ stage · progress   │ ● status │ cost │ run │ updated│ [Open]⋯ │
│   │ ~/projects/<slug>     │ progress bar 8 seg │  LED+lbl │ $.. │  N  │       │          │
│   │                       │ stage status memo  │          │      │     │        │          │
└───┴───────────────────────┴────────────────────┴──────────┴──────┴─────┴────────┴──────────┘
```

| 컬럼 | 디테일 |
|---|---|
| **★ pinned** | 24px. amber `★` (pinned) 또는 빈 칸 |
| **project** | `1.6fr`. title (text-sm display Medium) + 아래 mono `~/projects/<slug>` (text-muted) |
| **stage · progress** | `1.2fr`. 상단: `mono "0N"` + display stage 이름. 가운데: 8-segment progress bar (각 segment 4px). 아래: `stageStatus` 한 줄 (text-muted) |
| **status** | 110px. LED + 라벨 (`running` / `ok` / `error` / `queued` / `cached` / `idle` / `archived` 7종) |
| **cost** | 80px right-aligned. mono tabular-nums `$4.82` |
| **runs** | 60px right-aligned. mono `14` |
| **updated** | 110px. "방금" / "14h 전" / "2일 전" 자연어 |
| **actions** | 90px. `[Open]` ghost sm + `⋯` icon button |

#### Stage progress bar (8 segment) anatomy

- 각 segment width 1/8, height 4px, gap 2px (출처: `projects-dashboard.jsx:100-126`).
- segment `i` 의 색:
  - `i < stage` (지나간 stage) — `statusColor` full opacity
  - `i === stage` 이고 `running` — `statusColor` + amber LED pulse animation
  - 나머지 — `bg.elevated` opacity 0.4
- `statusColor` 매핑: running=`accent.amber` / success=`status.success` / error=`status.error` / 나머지=`text.muted`

#### 행 상태 (focus / archived / pinned)

- **focus** — 좌측 2px amber border + `accent.amber.soft` 배경. 키보드 j/k 이동 시 한 행만 active
- **archived** — opacity 0.55, 비활성 톤
- **pinned** — 좌측 ★ amber. 정렬 시 항상 상단

### 2.4. HomeRail (좌측 240px) — Workspace + Quick actions + Today's burn

stage canvas 의 stage rail 자리에 **dashboard 모드 전용 rail** 이 들어간다. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:370-418`.

```
┌──────────────────────┐
│ WORKSPACE      main  │
├──────────────────────┤
│ ▎ All projects   10  │  ← active
│   Running         1  │
│   Needs review    2  │
│   Errors          1  │
│   Published       4  │
│   Archived        1  │
├──────────────────────┤
│ QUICK ACTIONS        │
│ + New project    ⌘N  │
│ Import RSS feed      │
│ Schedule run         │
├──────────────────────┤
│ TODAY'S BURN         │
│ $4.82                │
│ ▓▓░░░░░░░░ 24%       │
│ 24% of $20 daily cap │
└──────────────────────┘
```

| 영역 | 디테일 |
|---|---|
| **Workspace 섹션** | filter row 와 1:1 매핑. 6 항목 + 카운트 + 옵션 키보드 단축키 (`⌘1`~`⌘6`). amber 활성 (현재 view) / status LED (running/error) |
| **Quick actions** | `+ New project` (⌘N), `Import RSS feed`, `Schedule run` 3종 ghost sm 버튼 |
| **Today's burn (rail-footer)** | display 18 USD + 진행 바 (amber, % 너비) + mono "X% of $Y daily cap". DESIGN.md §5 의 rail-footer 와 동일 패턴 |

> dashboard 모드와 stage 모드의 좌측 rail 은 다른 레이아웃이지만, 위치/너비/스타일 토큰은 동일 (240px width, `bg.surface`, hairline right border).

### 2.5. Empty state — 프로젝트 0개

처음 앱 켰을 때 또는 모든 프로젝트 archived 상태. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:335-340`.

```
┌──────────────────────────────────────────────┐
│                                              │
│          No projects yet                     │
│   Press ⌘N or run yt-auto new to start.      │
│                                              │
│        [+ New project ⌘N]                    │
│                                              │
└──────────────────────────────────────────────┘
```

- 중앙 정렬, 80px padding
- 큰 muted 텍스트 (text.lg display) "No projects yet"
- 작은 보조 텍스트 — `mono` "yt-auto new" CLI 힌트 inline
- amber primary CTA `[+ New project]`
- Hero header / filter row / table grid 자리는 빈 공간 (skeleton 아님 — 비어 있음을 명확히)

### 2.6. Bottom status bar — 하단 키보드 hint 라인

table 아래 1줄. 출처: `prototype/ver.1.0.0/projects-dashboard.jsx:348-362`.

```
3 of 10 · live · refreshed 12s ago        [↑↓] navigate  [↵] open  [⌘K] commands
```

| 영역 | 디테일 |
|---|---|
| 좌측 | `mono muted` "N of M · live · refreshed Xs ago" — 필터 적용 결과 카운트 + 데이터 신선도 |
| 우측 | Kbd 토큰 + 짧은 라벨 3쌍 — 현재 화면에서 가능한 핵심 단축키만 |

DESIGN.md §5 의 "bottom status bar" 가 모든 stage 에 들어가는 패턴이지만, dashboard 가 가장 명확한 사례.

---

## 3. 인터랙션 / 키보드

| 입력 | 동작 |
|---|---|
| 행 single-click | 행 focus (이동만, 진입 X) |
| 행 double-click | stage canvas 진입 (해당 프로젝트의 활성 stage 자동 선택) |
| 행 우클릭 | context menu (Open · Reveal in Finder · Pin / Unpin · Archive · Delete) |
| `[Open]` 버튼 | stage canvas 진입 (double-click 와 동일) |
| `⋯` 버튼 | 우클릭 context menu 와 동일 |
| `+ New project` 버튼 / `⌘N` | New Search modal 호출 (Stage 0 sheet) |
| `/` 키 | search input focus |
| `j` / `↓` | 다음 행 focus |
| `k` / `↑` | 이전 행 focus |
| `↵` (Enter) | focused 행 진입 (double-click 동등) |
| `⌘K` | command palette |
| `⌘1`~`⌘6` | HomeRail 의 workspace 항목 전환 |

> 키보드 j/k 는 vim-flavored. TUI-flavored GUI 정체성의 한 부분.

---

## 4. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `slug` | 행 아래 mono `~/projects/<slug>` | text-muted, ellipsis 1-line |
| `title` | 행 메인 텍스트 | text-sm display Medium, ellipsis 1-line |
| `query` | (UI 노출 X — search 매칭 대상) | — |
| `stage` (0~7) | progress bar fill 위치 + stage 이름 inline | mono "0N" + display |
| `stageStatus` | progress 아래 1줄 메모 | text.xs muted, ellipsis |
| `status` (7종 enum) | LED + 라벨 + progress bar 색 | LED 6×6 + mono 라벨 |
| `cost` | cost column | mono tabular-nums `$4.82` |
| `mins` | (UI 노출 X — 1차) | — |
| `runs` | runs column | mono `14` |
| `updated` | updated column | text.xs primary |
| `pinned` | 좌측 ★ | amber `★` |
| `archived` | 행 opacity 0.55 + filter chip | — |

---

## 5. Dashboard → Stage canvas 전환

행 더블클릭 또는 `Open` / `↵`:

1. 메인 캔버스가 stage canvas 로 전환 (좌측 rail 도 HomeRail → StageRail 로 swap).
2. 활성 stage 는 `projects.stage` 가 결정 (예: stage 7 thumbnailer 진행중 → Stage 7 canvas + Thumbnail Review 화면).
3. activity feed 는 dashboard 에서는 안 보이지만 stage canvas 진입과 함께 등장 (3-pane 표준).

> 핵심: dashboard 가 "여러 프로젝트의 너비" 라면, stage canvas 는 "한 프로젝트의 깊이". 두 모드 사이에 modal 전환은 없고, 메인 캔버스 + rail 만 swap (in-place 업데이트).

---

## 6. Edge cases & 안티-패턴

### Edge cases
- **프로젝트 0개** — empty state (§2.5)
- **filter 결과 0개** (예: `error` filter 인데 error 없음) — table 자리에 "No matching projects." muted + "Clear filter" ghost
- **active run 이 1개** — Active runs 카드의 amber LED pulse + 진행 stage 한 줄 inline. 2개 이상이면 pulse 첫 번째만 (overload 방지)
- **quota 90%+** — YouTube quota 카드의 진행 바가 status.warning 색으로 (amber 아님 — warning 시각 분리)
- **today spend 가 daily cap 초과** — Today's burn rail-footer 의 진행 바가 status.error 색
- **archived 만 모인 view** — opacity 0.55 행만 노출. filter chip "archived" 활성화

### 안티-패턴 (절대 하지 말 것)
- ❌ 카드 grid (Pinterest 스타일) — table grid 가 본질. table 의 정연함이 dashboard 의 정체성
- ❌ 행 hover 에 큰 그림자 / scale 변화 — 50ms 미세 hover 만 (DESIGN.md §7)
- ❌ stat card 4개를 amber 로 통일 — amber 1~2 군데 룰 깬다. quota + active runs 만
- ❌ progress bar 8 segment 를 곡선 / 둥근 — 산업적 정밀감. 4px height 직각
- ❌ `[Open]` 을 amber primary 로 — 메인 액션은 `+ New project`. open 은 보조
- ❌ HomeRail 자리에 stage rail 그대로 — dashboard 컨텍스트에 stage 0~7 항목은 무관, 혼란만
- ❌ search input 에 `🔍` 돋보기 아이콘 — `›` mono 프롬프트가 시그니처 (TUI-flavored)
- ❌ 행 클릭 시 즉시 진입 — 의도 없는 click 으로 화면 전환 발생. double-click 또는 `[Open]` 명시적
- ❌ archived 프로젝트를 별도 화면으로 분리 — filter chip 으로 같은 표면 안에서 토글이 마찰 적음

---

## 7. 미정 항목 / 다음 단계 인터페이스

- **`+ New project` modal 의 정확한 모양** — Stage 0 의 New Search sheet 와 동등? 아니면 dashboard 전용 더 가벼운 modal? 1차 디자인에서는 Stage 0 sheet 그대로 호출
- **Schedule run** — `cron`-style 예약 실행은 Stage 8 자동화와 비슷한 위치 (영구 제외 후보). HomeRail Quick actions 자리는 보존하되 "(coming soon)" 라벨 검토
- **Import RSS feed** — Stage 0 가 키워드 입력만 지원. RSS 통합은 미구현. Quick action 자리 보존 + "(coming soon)" 검토
- **command palette (`⌘K`)** — DESIGN.md §9 에 항목만 등록. dashboard 에서 가장 자주 호출되는 entry point — 별도 spec 후보

---

## 8. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 dashboard 가 충족해야 하는 emotional / journey 항목.

### 8.1. 첫 진입 호 (앱 켰을 때)
- 앱 켜자마자 dashboard. **3초 안에 "오늘 어디까지 왔는가"** 시각적으로 명확 — Hero header 4 stat card 가 그 직무
- active run 이 있으면 amber LED 펄스 + stage 이름 즉시 보여 사용자가 "지금 무엇이 도는가" 인지
- error 가 있으면 stat card 에 빨간 카운트 + filter chip 에 카운트 — **주의가 필요한 1건이 정확히 1번 시야에 들어옴**
- **"안 봐도 됨"** 톤 기본 — 의심 갈 때만 행 클릭으로 깊게

### 8.2. 30번째 사용 호 (1년 매일)
- 10~30개 프로젝트가 쌓인 상태에서도 table 이 답답하지 않아야 함. ★ pinned 위로 + filter chip + sort + search 가 빠르게 좁힘
- archived 도 같은 표면에 토글로 — "옛날 영상 다시 보고 싶다" 가 1클릭
- ⌘K command palette 가 dashboard 에서 가장 자주 호출되는 entry point — "특정 프로젝트로 즉시 점프" 가 매일 자연스럽게

### 8.3. 신뢰 시그널
- **`mono muted` "live · refreshed 12s ago"** — 데이터 신선도가 visible. CLI 와 같은 SQLite 라는 SSOT 가 사용자에게 cognitive 신뢰
- Today's burn rail-footer — daily cap 대비 비율이 항상 보여 비용 통제 신뢰
- focus row 의 amber border — 키보드 navigation 의 "지금 어디" 신호. 1년 매일 사용자가 j/k 으로 행 이동을 외운다
