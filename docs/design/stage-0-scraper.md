# Stage 0 — yt-scraper · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 0 화면 1~2종** 만 다룬다.

---

## 1. Stage 정체

키워드 한 개 → YouTube Data API → 채널 평균 대비 outlier 점수가 높은 **바이럴 후보 영상 30개**. 다음 stage(`yt_benchmarker`) 의 입력이 되는 JSON 한 덩어리를 만든다.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| 키워드 (한국어/영문 가능) + 5~6개 옵션 | `output/<safe_query>__<YYYYMMDD_HHMMSS>.json` 1개 파일 |
| | + `quota_used` (이번 실행에 쓴 YouTube API quota unit) |
| | + 캐시 hit 여부 |

### 출력 JSON 의 핵심 모양 (UI 가 보여줘야 하는 데이터)

```json
{
  "query": "AI 뉴스",
  "fetched_at": "2026-05-07T05:34:30.011510Z",
  "params": { "days": 30, "type": "all", "regions": ["KR","US"], "top": 30 },
  "quota_used": 480,
  "candidates": [
    {
      "rank": 1,
      "video_id": "AFvgmyRDQDA",
      "url": "https://youtube.com/watch?v=AFvgmyRDQDA",
      "title": "자신이 만든 AI 안경 테스트하다 생긴 일",
      "channel_id": "UCe28...",
      "channel_title": "쳐밀도",
      "subscriber_count": 477,
      "published_at": "2026-05-02T01:22:17Z",
      "duration_seconds": 34,
      "type": "short",                                    // "long" | "short"
      "region": "KR",                                     // "KR" | "US" | ...
      "stats": { "views": 1430882, "likes": 32483, "comments": 698 },
      "scores": {
        "outlier_score": 1430.882,
        "score_method": "fallback_performance_index",     // 또는 "channel_recent_avg"
        "channel_recent_avg_views": null,
        "engagement_rate": 0.023189
      },
      "thumbnail_url": "https://i.ytimg.com/vi/AFvgmyRDQDA/hqdefault.jpg",
      "description": "#감동 #반전 #인류애 #AI #실험카메라"
    },
    ... 29개 더
  ]
}
```

> 디자인이 위 모든 필드를 무조건 노출할 필요는 없음. 단 **rank · thumbnail · title · channel · subscriber · views · outlier_score · type · region · engagement_rate** 는 카드에 1차 시민이어야 함 (사용자가 후보 검수의 핵심 신호로 쓰는 값).

---

## 2. 핵심 화면

Stage 0 의 화면은 **2종**.

### 2.1. New Search (검색 입력 sheet)

사용자가 좌측 stage rail 의 Stage 0 항목을 클릭하거나 cmd+N 으로 호출. 우측 슬라이드 sheet 또는 modal.

#### 와이어프레임 (텍스트 묘사)

```
┌──────────────────────────────────────────────────────┐
│ ← New Search · Stage 0                       [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Keyword                                             │
│  ┌─────────────────────────────────────────────────┐ │
│  │ AI 뉴스                                         │ │
│  └─────────────────────────────────────────────────┘ │
│  한국어 또는 영문. 1개만.                             │
│                                                      │
│  Lookback                              Type          │
│  ┌──────────────┐                ┌─────────────────┐ │
│  │ 30 days  ▾  │                │ Long + Short ▾ │ │
│  └──────────────┘                └─────────────────┘ │
│                                                      │
│  Regions                                Top N        │
│  ┌──────────────────────┐        ┌────────────────┐ │
│  │ [KR] [US] +          │        │ 30      ◄ ►  │ │
│  └──────────────────────┘        └────────────────┘ │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Min views      [    50,000 ]                    │ │
│   │ Min likes      [       500 ]                    │ │
│   │ Output dir     [ output/ ]              [pick] │ │
│   │ ☐ Skip cache                                    │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated quota: ~480 units · ~$0.00                │
│  Today used: 1,240 / 10,000                          │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Sheet header | "← New Search · Stage 0" + 우측 amber primary CTA `[Run]` (키보드 cmd+Enter) |
| Keyword input | 단일 라인 text input. autoFocus. placeholder "검색어 한 개" |
| Lookback select | 7 / 14 / 30 / 60 / 90 days. 기본 30. |
| Type select | "Long + Short" (기본 `all`) / "Long only" / "Short only" |
| Regions multi-chip | 칩 형태 ([KR] [US] [+]). 기본 KR, US 선택. 클릭으로 토글, "+" 로 신규 region code 추가 |
| Top N stepper | 5~50 범위 number input + 좌우 화살표. 기본 30 |
| Advanced (접기) | 기본 접힘. min-views / min-likes / output-dir / skip-cache 체크박스 |
| Quota footer | 예상 quota (실행 전 추정) + 오늘 누적 사용량 / 일일 한도. 예상치가 한도의 90% 초과 예상이면 amber → status.warning 으로 전환, 95% 면 [Run] 버튼 disabled |

#### 상태 (idle / validating / in-flight / quota-warn / error)

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임 그대로. [Run] 활성 |
| validating | 키워드 빈 칸이거나 region 0개일 때. [Run] disabled, 입력 필드 아래 hairline 가 status.warning 색으로 |
| in-flight | sheet 가 자동으로 닫히고, 메인 캔버스가 "후보 영상 카드 그리드" 화면의 loading 상태로 전환. activity feed 에 "stage 0 시작" 엔트리 추가 |
| quota-warn | 오늘 사용량 80% 초과 시 footer 가 amber, 95% 초과 시 brick 으로 전환. [Run] 옆에 ⚠ 아이콘 |
| error (API 키 없음 등) | sheet 안 footer 자리에 brick 박스 + 메시지 ("YOUTUBE_API_KEY 가 .env 에 없음") + [Settings] 버튼 |

#### CLI 매핑 표

UI 의 **모든** 입력은 CLI 의 어떤 플래그에 정확히 대응한다. 디자이너는 폼 라벨에 (선택사항으로) 작은 mono 힌트(`--days`)를 다는 것을 고려할 수 있음.

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Keyword | positional `query` | (필수) |
| Lookback | `--days N` | 30 |
| Type | `--type {long,short,all}` | `all` |
| Regions | `--region KR,US` (콤마 구분) | `KR,US` |
| Top N | `--top N` | 30 |
| Min views | `--min-views N` | (type별 기본값) |
| Min likes | `--min-likes N` | (type별 기본값) |
| Output dir | `--output DIR` | `output/` |
| Skip cache | `--no-cache` | off |

---

### 2.2. 후보 영상 카드 그리드 (Stage 0 결과)

검색이 끝나면 메인 캔버스가 30개 후보 카드 그리드로 채워진다. 이 화면이 Stage 0 의 "검수" 화면이자 "Stage 1 으로 넘기기" 액션의 출발점.

#### 와이어프레임 (텍스트 묘사)

```
┌── main canvas ─────────────────────────────────────────────────────┐
│ Stage 0 · "AI 뉴스"     30 candidates · quota 480 · 2분 14초 전     │
│  Sort: outlier ▾   Type: all ▾   Region: all ▾   [Send selected →]  │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐             │
│  │ [thumb]      │  │ [thumb]      │  │ [thumb]      │             │
│  │ #1 · short · KR│ #2 · short · KR │ #3 · long · US │             │
│  │              │  │              │  │              │             │
│  │ 자신이 만든  │  │ 이완규       │  │ AI ETF       │             │
│  │ AI 안경      │  │ 안가모임…    │  │ 폭락…        │             │
│  │              │  │              │  │              │             │
│  │ 쳐밀도 477   │  │ 사안을…10K   │  │ Bloomberg…2M │             │
│  │ 1.4M views   │  │ 890K views   │  │ 410K views   │             │
│  │              │  │              │  │              │             │
│  │ ●outlier 1430│  │ ●outlier 89  │  │ ●outlier 12  │             │
│  │  engage 2.3% │  │  engage 1.8% │  │  engage 0.6% │             │
│  │              │  │              │  │              │             │
│  │ ☐ select     │  │ ☐ select     │  │ ☐ select     │             │
│  └──────────────┘  └──────────────┘  └──────────────┘             │
│                                                                    │
│  ... 27개 더 ...                                                   │
└────────────────────────────────────────────────────────────────────┘
```

그리드는 **3-column (1280 viewport)** / 4-col (1440+) / 5-col (1920+). 카드 비율은 9:16 썸네일 + 메타 영역 합쳐 약 220 × 380 (3-col 기준).

#### 카드 anatomy

```
┌──────────────────────────────┐
│ ┌──────────────────────────┐ │  16:9 썸네일 (radius xs 위, 카드는 sm)
│ │ thumbnail                │ │  좌상단 #rank 배지 (display 폰트, amber)
│ │ #1                       │ │  우상단 type 배지 ("short"/"long", muted)
│ │           00:34 · KR    │ │  우하단 duration · region (mono, text.xs)
│ └──────────────────────────┘ │
│                              │
│ 자신이 만든 AI 안경        │  title: text.md, Cabinet Grotesk Medium
│ 테스트하다 생긴 일          │  2 line clamp
│                              │
│ 쳐밀도 · 477 subs            │  channel_title · subscriber: text.sm secondary
│                              │
│ ┌──────────┬───────────────┐ │  통계 row (mono, tabular-nums)
│ │ 1.4M     │ 32K           │ │  views     likes
│ │ views    │ likes         │ │  text.muted text.xs
│ └──────────┴───────────────┘ │
│                              │
│ ●  outlier  1430.9   2.3%   │  amber LED + outlier_score (display)
│    via fallback             │  + engagement_rate (mono)
│                              │  + score_method 작게 (text.xs muted)
│                              │
│ [☐ Select for Stage 1]      │  카드 하단 ghost 체크박스 + 라벨
└──────────────────────────────┘
```

#### 핵심 시각 결정
- **thumbnail 은 YouTube 원본을 그대로 표시.** 그 위에 amber rank 배지(좌상단), type 배지(우상단), duration·region(우하단) 만 오버레이.
- **outlier_score 가 카드의 "사인."** display 폰트로 가장 큰 숫자. amber LED 가 옆에 항상 켜져 있음.
- **score_method 가 "fallback_performance_index" 면 LED 색을 blueprint 로 바꾼다.** (메모리에 따르면 작은 채널 잭팟의 핵심 신호 — 디자이너가 디테일로 살릴 만함)
- **카드 hover:** border.strong 으로 경계 강조 + scale 1.005 미세, 50ms.
- **카드 열기:** 작은 `↗` 버튼 또는 double-click 으로 YouTube 외부 링크. backend 는 파일 open command 를 재사용하지 않고 `video_id` 만 받아 watch URL 을 조립한다.
- **카드 우클릭:** Copy URL / Open on YouTube / View JSON / Exclude.

#### 상단 컨트롤 바
- 좌: 결과 요약 (`searched 42 · enriched 12 · passed 3 · saved 2 · quota 204`) — text.sm muted
- 중: Sort (`outlier` / `views` / `likes` / `engagement` / `published`), Type 필터, Region 필터 — 모두 select dropdown
- 우: **`[Send selected →]`** primary CTA. 선택된 카드 수가 0 이면 disabled, ≥1 이면 amber filled. 클릭 시 Stage 1 새 run 의 input picker 로 점프 + 자동 선택

#### 상태

| 상태 | 화면 |
|---|---|
| loading (검색중) | 카드 그리드 자리에 8~12개 skeleton 카드. 활성 stage 0 의 scanline 모션이 좌측 rail 의 Stage 0 위에 흐름 |
| results | 위 와이어프레임 그대로 |
| empty (0 results) | 그리드 자리에 큰 muted 텍스트 "No outliers above the threshold." + [Lower thresholds & retry] CTA |
| error | brick 박스 + 에러 텍스트 + [Retry] |
| stale | results 가 5분 이상 오래된 경우 상단에 "Last fetched 2시간 전" + [Refresh] 보조 버튼 |

#### 인터랙션 / 키보드
- 카드 single-click — 카드 select 토글
- 카드 double-click — YouTube 외부 링크 열림 (Cmd 동시 누르면 background 탭)
- 우클릭 — context menu
- cmd+A — 전체 선택
- cmd+Enter — Send selected 실행
- 화살표 키 — 카드 간 키보드 이동
- 드래그 — 카드를 우측 activity feed 의 "Send to Stage 1" drop zone 으로 떨어뜨려 즉시 보내기

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `rank` | 카드 좌상단 배지 | display Cabinet Grotesk Bold, amber |
| `thumbnail_url` | 카드 상단 16:9 영역 (YouTube 원본) | 그대로 |
| `title` | 카드 본문 제목 | text.md Cabinet Grotesk Medium, 2-line clamp |
| `channel_title` + `subscriber_count` | 카드 메타 row | text.sm secondary, 점(`·`) 구분 |
| `duration_seconds` | 썸네일 우하단 오버레이 | mono `MM:SS` |
| `type` | 썸네일 우상단 배지 | text.xs muted ("long"/"short") |
| `region` | 썸네일 우하단 (duration 옆) | mono text.xs |
| `stats.views` / `likes` / `comments` | 카드 stat row | mono tabular-nums, K/M 축약 |
| `scores.outlier_score` | 카드 하단 "사인" — amber LED + 큰 display 숫자 | display Bold, 1자리 소수 |
| `scores.engagement_rate` | outlier 옆 작은 % | mono, % 변환, 소수점 1자리 |
| `scores.score_method` | outlier 아래 메모 | text.xs muted, "fallback" 일 때 LED → blueprint 로 시각 강조 |
| `published_at` | (카드 hover 시 tooltip 또는 우클릭 메뉴 안) | mono ISO 8601 |
| `description` | 카드에 노출 X (우클릭 → "View JSON" 시 모달에서) | mono |

---

## 4. Stage 0 → Stage 1 전환

`Send selected →` 액션이 일어나면:

1. 사용자가 선택한 후보 ID 목록과 출처 JSON 경로(`output/AI_뉴스__<ts>.json`)가 Stage 1 의 New Run sheet 로 전달.
2. 메인 캔버스가 Stage 1 화면으로 전환 (좌측 rail 의 Stage 1 활성).
3. activity feed 에 "stage 0 → stage 1: 5 candidates queued" 엔트리.

> 핵심: **사용자가 30개 중 N개만 골라서 Stage 1 으로 넘긴다** (전체 30개를 다 brief 분석하지는 않음 — 비용 / Claude 호출 횟수 절약). 이 사실이 카드의 select 체크박스의 디자인적 무게를 결정한다.

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **Quota exceeded** 중 검색 시도 → New Search sheet footer 가 brick 박스로 전환, [Run] disabled, "Daily quota 95% used. Retry after 14:00 KST" 메시지
- **No internet / API down** → 결과 그리드 자리에 brick 박스 + "YouTube API unreachable. CLI may also be affected." + [Retry]
- **Cache hit** → 결과 카드 그리드 위에 작은 muted 배지 "served from cache · 12분 전 fetch" + [Refresh] 보조 버튼
- **Title 이 80자 초과** → 2 line clamp + 말줄임. 카드 hover 시 full title tooltip
- **Thumbnail 404** → fallback 그라데이션(blueprint → muted) 위에 video_id mono 텍스트
- **`channel_recent_avg_views: null`** (= fallback 점수) → outlier LED 색 blueprint, score_method 텍스트가 카드에 등장. 사용자가 "이 outlier 는 잭팟형" 이라고 즉시 인지

### 안티-패턴 (절대 하지 말 것)
- ❌ 카드를 둥근 bubble 로 만들기 (radius.sm 4px 고정)
- ❌ outlier_score 옆에 ↑ ↗ 같은 화살표 트렌드 아이콘 (점수는 절대값이지 변화량이 아님)
- ❌ engagement_rate 를 색으로 grading (예: 빨강~녹색) — 색 시스템이 amber 단일이라는 규칙 깬다
- ❌ 카드 그리드를 "Pinterest 식 masonry" 로 — 정연한 그리드가 산업적 톤. masonry 는 산만함
- ❌ thumbnail 에 그라디언트 오버레이 (검정 → 투명) 로 텍스트 가독성 보강 — 산업적 평면색 규칙 깬다. 텍스트는 카드 하단 메타 영역으로
- ❌ "Send selected" CTA 를 floating action button 으로 — 우상단 고정 위치가 일관됨

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 0 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 크롤 진행 UX
- `--top 50` + 다중 region + `--with-comments` 조합이면 60~120s 가능. 검색 sheet 가 닫힌 뒤 메인 캔버스의 카드 그리드 자리에 ambient scanline + sub-phase 1줄 (`keyword resolve` · `search` · `channel avg` · `scoring`) + ETA
- 펼치면 ✓ / ◐ / ○ 4단계 체크리스트
- menubar: `42% · scoring` 한 줄만
- 윈도우 닫고 돌아오면: "12초 전 시작 · 78% · ETA 24초" 카드 한 장으로 컨텍스트 즉시 복원
- 기본 톤은 **"안 봐도 됨"** — 의심 갈 때만 펼쳐서 깊게

### 6.2. 실패 복구 호 (mid-crawl 단절)
- API quota / 네트워크 단절로 중간 실패 시 sub-phase 단위 ✓ / ✗ 시각화
- 검색 단계까지 받아둔 raw 결과는 캐시 보존, `[Resume from scoring]` 1 버튼으로 실패 phase 부터만 재시작
- 60s 중 30s 시점 실패 → 30s 만 재투자, 처음부터 다시 X

### 6.3. Retention / identity
- **첫 검색 결과 카드 그리드까지 30분 이내** (onboarding 호) — keyword 한 개 입력 → 카드 30개 검수까지 절차상 30분 안에 첫 사용 완료
- **30번째 검색에서도 지치지 않는 정보 밀도** (long-term 호) — Stage 1 의 Source picker 가 Last 5 runs 를 항상 살려두고, cmd+O 로 history 전수 fast access. 매일 새 검색을 던지는 사용자에게도 dropdown 이 답답하지 않아야 함
