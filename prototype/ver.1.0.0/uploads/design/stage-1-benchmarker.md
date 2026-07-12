# Stage 1 — yt-benchmarker · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 1 화면 3종** 만 다룬다.

---

## 1. Stage 정체

Stage 0 가 뽑은 후보 영상 JSON 을 입력으로 받아, 자막·메타데이터(·옵션 댓글)를 모은 뒤 **Claude CLI 를 두 번 호출** 해서 **다음 영상의 기획서(`brief.json`)** 를 만든다. Stage 0 는 "재료 수집", Stage 1 은 "기획안 작성". 사용자는 Stage 1 의 산출물(brief)을 검수하고 한 개를 채택해 Stage 2(scriptwriter) 입력으로 넘긴다.

내부 동작은 두 패스로 나뉜다:
- **Pass 1 (`patterns.json`):** 후보 영상들의 자막 + 메타 + (옵션) 댓글로부터 **공통 패턴**을 추출. 어떤 video_id 가 어떤 패턴의 evidence 인지 매핑.
- **Pass 2 (`brief.json`):** Pass 1 의 패턴 + 후보 영상을 입력으로 **차기 영상 기획서**를 작성 (title primary + alternatives + hook + structure + key talking points + analysis).

> UI 는 **두 패스의 산출물을 분리해서** 보여줄 수 있어야 한다. Pass 2 만 다시 돌리는 게 빈번한 작업(`--skip-pass1`)이기 때문 — 사용자는 patterns 는 그대로 두고 brief 만 여러 번 변주해 볼 수 있다.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 0 의 결과 JSON 경로 | `output/stage1/<run_dir_name>/` 디렉토리 한 묶음 |
| (선택) 후보 중 상위 N개 | ├── `patterns.json` (Pass 1) |
| (선택) 댓글 포함 여부 | ├── `brief.json` (Pass 2 메인 산출물) |
| (선택) Pass 1 skip | ├── `brief.md` (사람용 마크다운 버전) |
| | ├── `meta.json` (실행 메타) |
| | └── `inputs/` (transcripts.json, comments.json) |

### 출력 JSON 의 핵심 모양 (UI 가 보여줘야 하는 데이터)

#### `brief.json` (메인 산출물)

```json
{
  "video_proposal": {
    "title_primary": "[해외감동사연] 폴란드 국민 99%가 한국 K2 전차 앞에서 감격의 눈물 흘린 진짜 이유",
    "title_alternatives": [
      "[해외감동사연] 한국이 보낸 K2 전차 한 대에 폴란드 국방장관이 무너진 충격적인 이유",
      "[해외감동사연] 독일도 못 한 일을 한국이 6개월 만에 끝내자, 폴란드 전체가 멈췄다",
      "[해외감동사연] 폴란드 국방장관 감격의 눈물! 한국 무기에 진심으로 감동한 현지 상황"
    ],
    "hook_first_5s": "유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽…",
    "topic_angle": "한국 K-방산을 매개로 한 국뽕 감동사연 long-form…",
    "target_length_seconds": 240,
    "target_type": "short",
    "style_tone": "차분한 뉴스체 내레이션 베이스에 클라이맥스 구간만 감정 톤…",
    "thumbnail_concept": "좌측: 눈물짓는 국방장관 클로즈업 / 우측: K2 전차 + 폴란드 국기 / 중앙: 빨간 박스 '99%'…",
    "cta": "이 영상이 한국이 자랑스러우셨다면…",
    "proposed_title": "(== title_primary 의 alias)",
    "hook": "(== hook_first_5s 의 alias)"
  },
  "structure": [
    { "section": "Hook",            "duration_s":   8, "content": "..." },
    { "section": "본문 1 — ...",    "duration_s": 100, "content": "..." },
    { "section": "본문 2 — ...",    "duration_s": 110, "content": "..." },
    { "section": "마무리 · CTA",    "duration_s":  22, "content": "..." }
  ],
  "key_talking_points": [
    "2022년 우크라이나 침공 직후 폴란드의 SOS 공문…",
    "독일 레오파드2 인도 대기 1년 vs 한국 K2 6개월…",
    "..."
  ],
  "analysis": {
    "patterns_observed": [ "...", "...", "..." ],
    "top_outlier_insights": [
      {
        "video_id": "Uj6C000vFxM",
        "title": "...",
        "why_it_worked": "outlier 22.6 — 'UAE 감격의 눈물 + 천궁' 국뽕·감동 더블 프레임…"
      },
      ...
    ],
    "what_to_avoid": [ "...", "...", "..." ]
  }
}
```

#### `patterns.json` (Pass 1)

```json
{
  "patterns_observed": [
    {
      "pattern": "제목에 '감동사연/감동스토리' 같은 장르 라벨을 명시적으로 박아…",
      "evidence": ["seTHch1RX9Q", "_JV6C8hpZf0", "LbExIp59-Fc", "Uj6C000vFxM"]
    },
    ...
  ],
  "top_outlier_insights": [
    { "video_id": "58wjZkJYrOY", "title": "...", "why_it_worked": "..." },
    ...
  ]
}
```

#### `meta.json`

```json
{
  "source_query": "감동적인 이야기",
  "source_path": "output/감동적인_이야기__20260509_091349.json",
  "n_candidates": 3,
  "captions_ok": 0,
  "captions_total": 3,
  "comments_analyzed": 0,
  "with_comments": false,
  "skip_pass1": true
}
```

> 디자이너 핵심 시각 결정: brief.json 은 **단 하나의 큰 텍스트 산출물 (= Pass 2 결과)** 처럼 보이게 한다. 그 옆에 patterns.json 의 패턴 카드 8~10개가 evidence 영상 썸네일과 함께 살아 있게 둔다 — 사용자는 brief 가 "왜 이렇게 나왔는지" 가 한 화면에서 추적 가능해야 한다.

---

## 2. 핵심 화면

Stage 1 의 화면은 **3종**.

### 2.1. New Run · Stage 1 (입력 picker)

Stage 0 의 `Send selected →` 클릭, 또는 Stage 1 rail 직접 진입 시 표시되는 입력 sheet.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 1 (Benchmarker)            [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 0 result                             │
│  ┌─────────────────────────────────────────────────┐ │
│  │ AI_뉴스__20260507_103000.json    30 candidates ▾│ │  ← Stage 0 출력 picker
│  └─────────────────────────────────────────────────┘ │
│  Last 5 runs sorted by recency. cmd+O to browse.    │
│                                                      │
│  Subset                                              │
│  Top  [ 5 ]  of 30 candidates                       │
│  ──────●───────────────────────────                 │
│   1                            30                    │
│  ▾ 또는 Stage 0 에서 선택한 5개 그대로 사용          │
│                                                      │
│  Pass 1 (pattern extraction)                         │
│  ⦿ Run Pass 1 fresh                                  │
│  ⚪ Reuse existing patterns.json (skip-pass1)        │
│                                                      │
│  Comments                                            │
│  ☐ Include top comments  (max 15 per video)         │
│  Adds ~30 quota units                                │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: 2 Claude calls · ~$0.08 · 1~2 min       │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Source picker | dropdown — 최근 Stage 0 run 5개 + "Browse…" 항목 (cmd+O). 선택된 항목은 "30 candidates" 같은 보조 메타 표시 |
| Subset row | "Top N of M" + slider. Stage 0 에서 사용자가 N개를 미리 선택해서 넘겼다면 자동 채워지고 slider 비활성. 직접 Stage 1 진입한 경우 활성 |
| Pass 1 모드 | radio 2종. "Run Pass 1 fresh" 가 기본. "Reuse existing" 은 같은 source 의 patterns.json 이 이미 있을 때만 활성 |
| Comments toggle | 기본 off. on 시 우측에 quota cost 힌트 |
| Footer | 예상 Claude API 호출 수 + 예상 비용 ($) + 예상 소요시간 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Source | positional `stage0_json` | (필수) |
| Subset N | `--top N` | 전체 (Stage 0 의 candidates 수) |
| Pass 1 모드 | `--skip-pass1` (off = fresh, on = reuse) | fresh |
| Comments toggle | `--with-comments` | off |
| (Advanced) max comments per video | `--max-comments-per-video N` | 15 |
| (Advanced) cache | `--no-cache` / `--cache-db PATH` | use cache |
| (Advanced) output dir | `--output-dir DIR` | `output/stage1/` |

---

### 2.2. Pass 1 — Patterns 검수 화면

Pass 1 이 완료되면 (또는 reuse 모드면 즉시) 메인 캔버스 좌측에 **patterns 패널**이 등장. 메인 우측에는 brief (2.3) 가 함께 보이는 split 레이아웃.

```
┌── main canvas ─────────────────────────────────────────────────────┐
│ Stage 1 · "감동적인 이야기"   3 candidates · 0 captions / 3        │
│  patterns.json · 8 patterns                       [Re-run Pass 2]   │
├──────────────────────────┬─────────────────────────────────────────┤
│                          │                                         │
│  Patterns observed       │  Brief (← 2.3 화면)                     │
│  ─────────────────────    │  ─────────────────────                  │
│                          │                                         │
│  ▎ #1 패턴               │  Title (primary)                        │
│   "제목에 '감동사연/감동  │   [해외감동사연] 폴란드 국민…           │
│    스토리' 장르 라벨…"   │                                         │
│   evidence (4)           │  Alternatives (3)                       │
│   [thumb][thumb]         │   • 한국이 보낸 K2 전차 한 대에…        │
│   [thumb][thumb]         │   • 독일도 못 한 일을 한국이…           │
│                          │   • 폴란드 국방장관 감격의 눈물!…       │
│  ▎ #2 패턴               │                                         │
│   "제목 첫 구절에 강한   │  Hook (first 5s)                        │
│    감정 트리거 키워드…"  │   "유럽 전체가 한국에 등을…"             │
│   evidence (4)           │                                         │
│   [thumb][thumb]…        │  Structure                              │
│                          │   ▎ Hook · 8s                            │
│  ... 8개 패턴 ...         │   ▎ 본문 1 · 100s                       │
│                          │   ▎ 본문 2 · 110s                       │
│  Top outlier insights    │   ▎ 마무리 · 22s                        │
│  ─────────────────────    │   ─────                                 │
│  ▎ Uj6C000vFxM           │   total 240s                            │
│   outlier 22.6           │                                         │
│   "UAE 감격의 눈물 +     │  Key talking points (8)                 │
│    천궁 더블 프레임…"    │   • 2022년 폴란드 SOS 공문…             │
│  [thumb]                 │   • 독일 레오파드2 vs 한국 K2…          │
│                          │   • ...                                 │
│  ▎ ... 더 ...            │                                         │
│                          │  ▾ Analysis                             │
│                          │   patterns_observed (6)                 │
│                          │   top_outlier_insights (3)              │
│                          │   what_to_avoid (3)                     │
└──────────────────────────┴─────────────────────────────────────────┘
```

#### Pattern 카드 anatomy

```
┌──────────────────────────────────┐
│ ▎ Pattern #1                     │  ← amber accent bar 좌측 (4px)
│  제목에 '감동사연/감동스토리'…   │  text.base, Cabinet Medium, 3-line clamp
│                                  │
│  evidence · 4                    │  text.xs muted
│  [▦][▦][▦][▦]                  │  4개 영상 썸네일 mini (40×24)
│                                  │
│  [Open evidence ▸]               │  hover 시 등장하는 ghost 버튼
└──────────────────────────────────┘
```

#### Top outlier insight 카드 anatomy

```
┌──────────────────────────────────┐
│ ▎ Uj6C000vFxM         outlier  │  ← video_id mono, 우측 outlier_score
│                          22.6  │
│  UAE 감격의 눈물 + 천궁…         │  영상 제목 (Cabinet Medium, 2-line)
│  (영상 thumbnail 좌측 64×36)     │
│                                  │
│  Why it worked:                  │  text.sm secondary
│  "UAE 감격의 눈물 + 천궁 국뽕   │  why_it_worked 본문
│   더블 프레임. 시사 이슈…"      │  text.sm primary, 4-line clamp
└──────────────────────────────────┘
```

#### 인터랙션
- pattern 카드 클릭 → 우측 brief 패널의 "Analysis" 섹션이 자동 스크롤하여 해당 패턴이 brief 에 어떻게 반영됐는지 하이라이트
- evidence 썸네일 hover → tooltip 으로 video_id + title
- evidence 썸네일 클릭 → Stage 0 카드 그리드의 해당 영상으로 점프 (좌측 rail 의 Stage 0 활성 + 그 카드로 scroll/highlight)
- top outlier insight 의 video_id mono 클릭 → YouTube 외부 링크
- 우측 상단 `[Re-run Pass 2]` → 같은 patterns 로 brief 만 다시 생성 (변주 받기)

---

### 2.3. Brief 검수 — 메인 산출물

위 와이어프레임의 우측 패널이 사실상 Stage 1 의 메인 산출물 시민. 사용자가 가장 오래 보는 영역.

#### 섹션 구조 (위 → 아래)

| 섹션 | 컴포넌트 | 비고 |
|---|---|---|
| **Title primary** | display Cabinet Bold 24px, amber underline | 가장 위에 가장 크게 |
| **Title alternatives (3)** | bullet list, text.md, hover 시 [Adopt ▸] 등장 | 클릭 시 primary 와 swap |
| **Hook (first 5s)** | 인용 박스 (좌측 amber bar 4px + bg.elevated padding 16) | text.base, Italic 살짝 |
| **Topic angle** | 본문 단락 | text.base secondary, 2~3 line clamp + [Show more] |
| **Target spec row** | inline mono badges: `length 240s` `type short` | tabular-nums |
| **Style tone** | 본문 단락 | text.base secondary |
| **Thumbnail concept** | 본문 단락 + 작은 라벨 "for Stage 7" | text.sm muted |
| **CTA** | 본문 단락 | text.base secondary |
| **Structure** | 섹션별 row: ▎ section 이름 / duration_s / content (접기 가능) | 위 와이어프레임 참조 |
| **Key talking points** | numbered list, text.base | hover 시 [Pin] / [Remove] 등장 (선택사항) |
| **Analysis (접기, 기본 닫힘)** | patterns_observed (list) / top_outlier_insights (카드) / what_to_avoid (list) | 펼치면 상당히 길어지므로 기본 collapse |

#### 화면 하단 액션 바

```
─────────────────────────────────────────────────────────────────
  [View patterns.json] [View brief.md]    [⟲ Re-run Pass 2]    [Adopt for Stage 2 →]
─────────────────────────────────────────────────────────────────
```

- `[View patterns.json]` / `[View brief.md]` — JSON viewer modal 또는 외부 에디터 open
- `[Re-run Pass 2]` — brief 만 다시 생성 (patterns 유지). amber 강조 X (보조 액션)
- `[Adopt for Stage 2 →]` — primary CTA, amber filled. 클릭 시 메인 캔버스가 Stage 2 New Run sheet 로 전환되며 이 brief 가 입력으로 prefill

#### Title alternatives 의 swap 인터랙션
사용자가 "alternatives" 중 한 개를 더 마음에 들어할 수 있음. 그 항목 hover → [Adopt as primary ▸] 등장. 클릭하면 현재 primary 와 자리 swap. 이 변경은 **로컬 UI 상태로만** 두고, "Adopt for Stage 2" 액션 시점에 실제 brief.json 의 `title_primary` 가 그 값으로 갱신되어 다음 stage 입력으로 전달.

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `video_proposal.title_primary` | brief 패널 최상단 | display Cabinet 24px, amber underline |
| `video_proposal.title_alternatives[]` | title 아래 3 bullet | text.md, hover 시 swap CTA |
| `video_proposal.hook_first_5s` | 인용 박스 | text.base + amber 좌측 bar |
| `video_proposal.topic_angle` | 본문 단락 | text.base secondary |
| `video_proposal.target_length_seconds` / `target_type` | inline mono badge | mono tabular-nums |
| `video_proposal.style_tone` | 본문 단락 | text.base secondary |
| `video_proposal.thumbnail_concept` | 본문 단락 + Stage 7 라벨 | text.base secondary |
| `video_proposal.cta` | 본문 단락 | text.base secondary |
| `video_proposal.proposed_title` / `hook` | UI 노출 X (alias 필드) | (시각화 X — 메모리에 따르면 양방향 호환을 위한 alias) |
| `structure[].section` / `duration_s` / `content` | structure 섹션, 접기 가능 | text.base, mono duration |
| `key_talking_points[]` | numbered list | text.base |
| `analysis.patterns_observed[]` | brief 패널 Analysis 안 list | text.sm secondary |
| `analysis.top_outlier_insights[]` | brief 패널 Analysis 안 카드 | 위 anatomy 참조 |
| `analysis.what_to_avoid[]` | brief 패널 Analysis 안 list | text.sm warning 톤 (아이콘 ⚠) |
| `patterns.json` 의 `patterns_observed[]` | 좌측 patterns 패널의 큰 카드 8~10개 | 위 pattern 카드 anatomy 참조 |
| `meta.json` 의 `captions_ok / captions_total` | 화면 상단 요약 row | mono `0 captions / 3` 형태 |

> **alias 필드 처리 주의:** `video_proposal.proposed_title` 과 `hook` 은 각각 `title_primary` 와 `hook_first_5s` 의 alias. UI 는 둘 다 받지만 표시는 한 번만. 메모리에 기록된 [Stage 1 schema 양방향 수용](file://./../../) 패턴 — 디자이너가 알 필요는 없으나 엔지니어가 쪽과 의식해서 mapping.

---

## 4. 상태별 화면

| 상태 | 화면 |
|---|---|
| Pass 1 진행중 | 좌측 patterns 패널 자리에 "Extracting patterns…" 문구 + scanline shimmer + 진행 바 (skeleton 3~4개 카드) |
| Pass 2 진행중 | 좌측은 이미 patterns 들어와 있고, 우측 brief 패널 자리에 "Drafting brief…" + scanline (혹은 Pass 1 도 동시에 진행이면 양쪽 다 skeleton) |
| 완료 | 위 와이어프레임 그대로 |
| caption 없음 | 메인 상단 요약 row 가 amber warning: `0 captions / 3 — pattern 정확도 저하 가능` + [Retry with comments] |
| Claude CLI 실패 | brief 패널 자리에 brick 박스 + 에러 ("ClaudeCliError" / "ClaudeOutputParseError") + [Retry] + [View raw response] |
| 빈 patterns / brief | "No usable patterns extracted. Try `--with-comments` or different candidates." + [Open New Run] |

---

## 5. Stage 1 → Stage 2 전환

`Adopt for Stage 2 →` 액션이 일어나면:

1. 현재 brief (사용자가 swap 한 title_primary 반영됨) 가 Stage 2 New Run 의 input 으로 전달.
2. 메인 캔버스가 Stage 2 화면으로 전환 (Stage 2 화면 사양은 후속 브리핑 — 현재 범위 외).
3. activity feed 에 "stage 1 → stage 2 — brief adopted" 엔트리.

---

## 6. Edge cases & 안티-패턴

### Edge cases
- **Pass 1 reuse 인데 patterns.json 없음** → Source picker 옆 mono 텍스트 "no patterns.json yet" + Pass 1 모드 자동 fresh 로 강제, radio reuse 옵션 disabled
- **Claude CLI 가 PATH 에 없음** → New Run sheet footer 에 brick 박스 + "claude CLI not found in PATH" + 도움말 링크
- **자막 0 / 3** → 진행은 하지만 상단 amber warning 으로 "정확도 저하 가능" 명시 + [Re-run with comments] 보조 CTA
- **brief 의 structure 합계 ≠ target_length_seconds** → 전체 합계가 amber warning 표시 (예: `total 240s ≠ target 240s` → 일치하면 muted, 어긋나면 amber)
- **Re-run Pass 2 가 같은 결과를 또 만듦** → "no change from previous run" 작은 muted 노트
- **brief.md 의 사람용 마크다운 vs brief.json** — 디자이너는 UI 가 brief.json 을 메인으로 그리고, brief.md 는 [View brief.md] 에서 viewer 로만 열어주는 것으로 가정. (둘이 분기되면 brief.json 이 SSOT)

### 안티-패턴 (절대 하지 말 것)
- ❌ patterns 와 brief 를 탭(tab)으로 분리하기 — 사용자는 둘을 *같이* 봐야 한다. split 레이아웃 고정
- ❌ title_primary 와 alternatives 를 동등한 시각 무게로 — primary 가 명확히 더 큼
- ❌ structure 섹션을 시간 timeline 가로 막대로 시각화 — 시간 비례가 핵심이 아니고 *내용*이 핵심. row 형태 유지
- ❌ analysis 를 항상 펼쳐두기 — 본문 길어서 기본 collapse. 사용자가 명시적으로 펼쳐야 함
- ❌ Re-run Pass 2 를 amber primary CTA 로 — 메인 액션은 "Adopt for Stage 2". 변주는 보조
- ❌ Claude API 호출 횟수 / cost 를 화면에 큰 글씨로 — footer 에 muted 한 줄로 충분. 1인 본인이 매일 보는 화면이라 비용 강조하면 피곤함
- ❌ 후보 영상 30개를 다시 그리기 — Stage 0 의 출처 표시는 source picker 의 한 줄로만, 카드 그리드는 이 화면에 없음

---

## 7. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 1 가 충족해야 하는 emotional / journey 항목.

### 7.1. 장시간 진행 UX (Pass 1 + Pass 2)
- Claude CLI 두 번 호출 = 1~2분 소요가 표준. patterns 패널 / brief 패널 각각 ambient scanline + 현재 sub-phase 1줄 (`transcript fetch` · `pattern extract` · `brief draft`)
- menubar: `Pass 2 of 2 · drafting brief` 한 줄
- 두 패스가 동시 진행이면 양쪽 다 skeleton, 한 쪽만 진행이면 반대편은 prior result 가 살아 있게 둠
- 윈도우 닫고 돌아오면 두 패스 누적 진행을 한 카드로 복원

### 7.2. 실패 복구 호 (Pass 2 만 깨짐)
- Pass 1 ✓ / Pass 2 ✗ 시 `patterns.json` 보존, brief 패널은 brick 박스 + ✓/✗ 체크리스트 시각화
- `[Resume Pass 2]` 1 버튼 — 내부적으로 `--skip-pass1` 자동 적용해 Pass 1 비용 재발생 X
- Claude CLI 가 invalid JSON 을 뱉었을 때 raw response 보존 + `[View raw response]` 로 복원 경로 (사용자가 수동 fix 후 재시도 가능)

### 7.3. Retention / identity
- **첫 brief Adopt 까지 30분 이내** (onboarding 호) — Stage 0 결과 → New Run sheet → patterns + brief 검수 → Adopt 까지 절차상 30분 안에 첫 사용 완료
- **30번째 brief 에서도 지치지 않는 정보 밀도** (long-term 호) — Source picker 의 Last 5 / cmd+O browse / Reuse patterns 옵션 / Re-run Pass 2 변주 — 같은 keyword 로 매일 변주를 만드는 사용자에게도 화면이 답답하지 않아야 함
