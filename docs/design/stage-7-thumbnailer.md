# Stage 7 — yt-thumbnailer · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 7 화면 2종** 만 다룬다.

---

## 1. Stage 정체

Stage 1 의 `brief.json` + Stage 2 의 `script.md` 를 입력으로 받아, **배경 이미지 3장(variant) + 썸네일에 올릴 한국어 텍스트 후보 (main 5개 + sub 3개)** 를 같이 묶어서 어셋 패키지로 만든다. 텍스트 합성(Photoshop/Figma) 은 사람이 외부 도구에서 수행 — Stage 7 은 **어셈블리 직전까지의 어셋만 책임**.

**분담 구조**:
- **AI 책임**: 배경 PNG 3장 (concept-diverse) + 한국어 텍스트 후보 (제목 변형 + 라벨 변형)
- **사람 책임**: Photoshop/Figma 에서 텍스트 타이포그래피 합성

> 이 stage 는 **자동화의 종착점이자 사람과의 인터페이스**. UI 는 "AI 가 만든 어셋을 사람 손으로 넘기기 직전" 의 깔끔한 패키지 뷰여야 함. 메인 시민은 **3 PNG variant + 텍스트 후보 패널이 한 화면에 함께**.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 1 의 `brief.json` 경로 | `output/stage7/<brief_id>/` 디렉토리 |
| Stage 2 의 `script.md` 경로 | ├── `thumbnails/thumbnail_v01_native.png` × 3 (1536×1024, 16:9) |
| (선택) `--variants N` (기본 3) | ├── `text_candidates.json` (main 5 · sub 3) |
| (선택) quality (`low/medium/high/auto`) | ├── `manifest.json` (engine/quality/variant 별 elapsed/cache/비용) |
| (선택) `--regenerate-images` (텍스트 유지, 이미지만 재생성) | └── `inputs/{brief, script}_snapshot.*` |
| (선택) hook strategy 힌트 | |

### Hook strategy enum (6종)

각 썸네일 variant 는 **hook strategy** 한 가지에 따라 합성 layout 이 결정된다. 사용자가 명시 선택 가능 (`--strategy <id>`) 또는 AI 가 자동 분배 (3 variant → 3 strategy 무작위 mix). 출처: `prototype/ver.1.0.0/stage-7.jsx:3-147`.

| id | label | 설명 | 합성 미리보기 (구조) | 예측 CTR (참고) |
|---|---|---|---|---|
| `face` | Face + bold text | 우측 reaction face 실루엣 + 좌측 3-word hook + 하단 amber sub label | 좌상단 큰 hook (60px) + 우하단 face 원형 + amber sub box | 8.4 |
| `split` | Split-screen comp | 좌/우 50:50 분할 (Before/After), 가운데 흰 VS 박스 | 좌측 cool 톤 / 우측 warm 톤 + 중앙 VS 박스 (`#fff` bg) + 하단 headline | 7.1 |
| `arrow` | Arrow + circle | MrBeast-style 빨간 동그라미 + 노란 화살표 annotation | 우측 photo plate + 빨간 원 + 노란 SVG arrow + 좌측 headline (Bebas Neue) | 9.2 |
| `minimal` | Minimal type | 조용한 타입 중심, 우측 빈 카드 + 좌측 큰 sans serif | 좌측 38px sans + 우측 ratio 1:1 빈 frame + 좌하단 amber sub label | 5.6 |
| `data` | Data + chart | 좌상단 큰 숫자 (110px) + 우측 sparkline + 하단 mono sub | 좌측 huge num (Space Grotesk Bold) + 우상단 sage line chart + amber headline | 6.8 |
| `face2` | Closeup + emoji | tight crop + single 큰 emoji + 좌상단 short headline | 우측 face implied (radial gradient) + 좌상단 헤드라인 + 좌하단 emoji | 7.7 |

#### UI 노출 위치

- New Run sheet 에 strategy 자동 mix 가 기본 (3 variants → 3 strategies 무작위). Advanced 영역에서 사용자가 변경 가능
- Thumbnail Review 화면의 카드 헤더 메타 strip 에 strategy id (`face` / `split` / ...) inline 표시 — 사용자가 "이 variant 는 어떤 hook strategy 였는가" 즉시 인지
- 각 strategy 의 합성 미리보기 (SVG 합성) 는 New Run sheet 의 strategy picker 에 thumbnail 형태로 동행 — 사용자가 strategy 별 예시를 미리 본다
- 예측 CTR 은 strategy 옆에 mono inline (`ctr 8.4`) — variants 별 CTR 평균 데이터가 쌓이면 자동 갱신, 1차에는 prototype hardcoded 값. **자리 보존이 본질**, 정확한 수치는 후속 사이클

### `text_candidates.json` 핵심 모양

```json
{
  "main_text": [
    "7월에 폭락한다",
    "코스피 6,000, 위험합니다",
    "팔아야 할 시점입니다",
    "외국인이 먼저 팝니다",
    "지금 비중 줄이세요"
  ],
  "sub_label": [
    "경고 3가지",
    "7월 D-30",
    "긴급 점검"
  ]
}
```

### `manifest.json` 핵심 필드

```json
{
  "brief_id": "주식-투자--20260508-083540",
  "engine": "gpt-image-2",
  "quality": "medium",
  "aspect_ratio": "16:9",
  "size": "1536x1024",
  "variant_count": 3,
  "thumbnails": [
    {
      "variant_idx": 1,
      "filename": "thumbnail_v01_native.png",
      "concept_label": "person-closeup",
      "image_prompt": "A close-up portrait of ...",
      "cache_hit": false,
      "elapsed_s": 55.0
    }
  ],
  "totals": {
    "estimated_cost_usd": 0.30
  }
}
```

> 디자이너 핵심 시각 결정 2개. (1) **3 PNG variant + 텍스트 후보 패널 동시 노출** — 사용자가 합성 의도를 즉시 결정 가능 (예: "concept B 의 차트 이미지 + main_text #2 '코스피 6,000 위험합니다' + sub_label #3 '긴급 점검'"). (2) **외부 도구 deep-link** ([Open in Photoshop] 같은) — Stage 7 은 자동화 종착점이고 다음 작업은 외부에서 수행되므로.

---

## 2. 핵심 화면

Stage 7 의 화면은 **2종**.

### 2.1. New Run · Stage 7 (Thumbnailer) 입력 sheet

Stage 6 의 `Send to Stage 7 →` 또는 좌측 rail Stage 7 직접 진입 시 표시.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 7 (Thumbnailer)            [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 1 brief                              │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540                    ▾ │ │
│  └─────────────────────────────────────────────────┘ │
│                                                      │
│  Source — Stage 2 script                             │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540    472s · 6 scenes ▾│ │
│  └─────────────────────────────────────────────────┘ │
│  자동: brief_id 가 같으면 자동 매칭.                   │
│                                                      │
│  Engine                                              │
│  ⦿ gpt-image-2     (OpenAI · 16:9 native)            │
│  ⚪ dalle3         (coming soon)                      │
│  ⚪ flux           (coming soon)                      │
│                                                      │
│  Variants                                            │
│  ───●──────────────                                  │
│   2          3 (default)        5                    │
│   $0.20      $0.30             $0.50                 │
│                                                      │
│  Quality                                             │
│  ⚪ low      ($0.04/장 · 3장 = $0.12 · ~30s)         │
│  ⦿ medium   ($0.10/장 · 3장 = $0.30 · ~70s)          │
│  ⚪ high     ($0.35/장 · 3장 = $1.05 · ~140s)        │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir   [ output/stage7/ ]      [pick]   │ │
│   │ ☐ Skip cache (전체 강제 재호출)              │ │
│   │ ☐ Regenerate images (텍스트 유지)            │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: 1 Claude call + 3 image calls · ~$0.30  │
│             ~70-130s total                           │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Brief picker | dropdown — 최근 brief 5개 + "Browse…". **Stage 6 와 다르게 brief 가 직접 입력** |
| Script picker | dropdown — 최근 script 5개. **brief picker 와 brief_id 매칭** 자동 |
| Engine radio | gpt-image-2 / dalle3 / flux. POC `gpt-image-2` 만 활성 |
| Variants slider | 2~5, 기본 3. **각 위치 아래 비용** mono 표시 (slider 가 비용 결정) |
| Quality radio | low/medium/high. **각 옵션에 비용 + 시간 inline mono** (Stage 5 와 동일) |
| Advanced | output dir + skip cache + regenerate images. **둘 동시 켜면 skip cache 우선** 명시 (CLI spec 그대로) |
| Footer | Claude + image 호출 수 + 합계 비용 + 예상 시간 |

#### 상태

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임. [Run] 활성 |
| validating (brief / script 파싱 실패) | sheet footer brick + 어느 필드가 깨졌는지 + Stage 1/2 deep-link |
| validating (brief_id 불일치) | amber warning + [Continue anyway] (의도된 mix 가능) |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 "Thumbnail Review" 의 loading 상태로 — 텍스트 패널 skeleton + 3 PNG 카드 skeleton |
| cache hit (text + 모든 image) | sheet 닫히고 즉시 결과 화면 + 상단 muted 배지 "all served from cache · 30초 전" |
| `--regenerate-images` 명시 | 텍스트 패널 즉시 표시 (cache hit) + 3 PNG 카드만 generating |
| error (`OPENAI_API_KEY` / claude CLI 누락) | sheet footer brick + 설치/설정 안내 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Brief | positional `<brief_json_path>` | (필수) |
| Script | positional `<script_md_path>` | (필수) |
| Engine | `--engine NAME` | `gpt-image-2` |
| Variants | `--variants N` | `3` |
| Quality | `--quality {low,medium,high,auto}` | `medium` |
| Output dir | `--output-dir DIR` | `output/stage7/` |
| Skip cache | `--no-cache` | off |
| Regenerate images | `--regenerate-images` | off |
| (Advanced, 미노출) cache db | `--cache-db PATH` | `data/stage7_cache.db` |

---

### 2.2. Thumbnail Review — 메인 산출물

생성이 끝나면 메인 캔버스가 **3 PNG variant + 텍스트 후보 패널 split** 으로 전환. Stage 7 의 사용자가 가장 오래 보는 화면 — **Photoshop 합성 의도 결정 + 외부 도구로 떠나기 직전**.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 7 · "주식이 폭락한 날…"   3 variants · 16:9 · medium · $0.30   │
│                                                       [Open in Photoshop ↗]│
├──────────────────────────────────┬────────────────────────────────────┤
│                                  │                                    │
│  Thumbnails (3)                  │  Text candidates                   │
│  ─────────────                    │  ─────────────                     │
│                                  │                                    │
│  ┌──────────────────────────┐   │  ▎ Main text (5)                   │
│  │                          │   │   ───────────                      │
│  │                          │   │                                    │
│  │     [PNG 16:9]           │   │   #1 7월에 폭락한다                │
│  │     1536×1024            │   │   #2 코스피 6,000, 위험합니다       │
│  │     concept: person-     │   │   #3 팔아야 할 시점입니다           │
│  │              closeup     │   │   #4 외국인이 먼저 팝니다           │
│  │                          │   │   #5 지금 비중 줄이세요             │
│  ├──────────────────────────┤   │                                    │
│  │ #1 · person-closeup      │   │  ▎ Sub label (3)                   │
│  │ ●55.0s                   │   │   ───────────                      │
│  │ [Copy] [Open] ☐ select   │   │                                    │
│  └──────────────────────────┘   │   #1 경고 3가지                    │
│                                  │   #2 7월 D-30                      │
│  ┌──────────────────────────┐   │   #3 긴급 점검                     │
│  │ ... PNG ...              │   │                                    │
│  ├──────────────────────────┤   │                                    │
│  │ #2 · chart-numbers       │   │  ▾ Show all prompts                │
│  │ ●52.4s                   │   │                                    │
│  │ [Copy] [Open] ☐ select   │   │  ┌────────────────────────────┐   │
│  └──────────────────────────┘   │  │ Quick combo                 │   │
│                                  │  │ ─────────                   │   │
│  ┌──────────────────────────┐   │  │ Image #2 (chart) +          │   │
│  │ ... PNG ...              │   │  │ Main #2 (코스피 6,000…) +   │   │
│  ├──────────────────────────┤   │  │ Sub  #3 (긴급 점검)         │   │
│  │ #3 · minimalist-metaphor │   │  │                             │   │
│  │ ●cached                  │   │  │ [Copy combo to clipboard]  │   │
│  │ [Copy] [Open] ☐ select   │   │  │ [Open in Photoshop ↗]      │   │
│  └──────────────────────────┘   │  └────────────────────────────┘   │
│                                  │                                    │
├──────────────────────────────────┴────────────────────────────────────┤
│ [View text_candidates.json] [View manifest] [Open in Finder]          │
│                                  [⟲ Regenerate selected]              │
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 status row** — 영상 제목 + variant/aspect/quality/cost + **외부 도구 deep-link CTA**
- **좌측 Thumbnail variant 그리드** (가변 width) — 3 PNG 카드 세로 배치. 카드 비율 16:9
- **우측 Text candidates 패널** (340px) — main_text 5 + sub_label 3 + Quick combo 영역
- **하단 액션 바** — 보조 + Regen primary

#### 썸네일 카드 anatomy

```
┌───────────────────────────────┐
│                               │
│                               │
│        [PNG 16:9]             │  ← 1536×1024 native, 카드 너비에 맞춰 scale
│        1536×1024              │
│                               │
│                               │
│                               │
├───────────────────────────────┤  ← hairline divider
│ #1 · person-closeup           │  ← variant_idx · concept_label
│ ●55.0s                        │  ← amber LED + elapsed (cached 면 ●cached)
│ [Copy] [Open] ☐ select        │  ← Copy prompt / Open file / select 토글
└───────────────────────────────┘
```

- 카드 상단 — PNG 그대로. 16:9 비율 유지
- 카드 하단 메타 strip — `#N · <concept_label>` (mono) — Stage 5 와 비슷하지만 라벨이 concept 임에 주목 ("person-closeup" / "chart-numbers" / "minimalist-metaphor" 등)
- 상태 LED — Stage 5 와 같은 패턴 (●elapsed / ●cached / ●elapsed ↺ / ●fail)
- [Copy] — image_prompt 만 clipboard
- [Open] — `open` macOS command 으로 PNG 외부 viewer 열기
- [☐ select] — multi-select. 체크된 variant 의 prompt 가 Quick combo 영역에 자동 반영
- 카드 hover — image_prompt tooltip (mono Plex 4-line clamp)
- 카드 우클릭 — Copy prompt · Open in Photoshop · Open in Finder · Regenerate this variant

#### 텍스트 후보 패널 anatomy

```
▎ Main text (5)
 ───────────

 #1 7월에 폭락한다
 #2 코스피 6,000, 위험합니다
 #3 팔아야 할 시점입니다
 #4 외국인이 먼저 팝니다
 #5 지금 비중 줄이세요

▎ Sub label (3)
 ───────────

 #1 경고 3가지
 #2 7월 D-30
 #3 긴급 점검
```

- 좌측 amber accent bar 4px (Stage 1 / Stage 4 와 같은 시각 언어)
- 카테고리 라벨 (Main text / Sub label) — text.sm muted
- 후보 텍스트 — text.md Cabinet Medium (한국어). 행 hover 시 [Copy] ghost 버튼 등장 우측
- 행 클릭 — 해당 텍스트가 Quick combo 영역에 채워짐 (main 칸 또는 sub 칸 자동 분기)
- 행 우클릭 — Copy text · Pin to combo · Edit text (X — Stage 7 은 수정 안 함)

#### Quick combo 영역

```
┌────────────────────────────┐
│ Quick combo                │
│ ─────────                  │
│ Image #2 (chart) +         │
│ Main #2 (코스피 6,000…) +   │
│ Sub  #3 (긴급 점검)        │
│                            │
│ [Copy combo to clipboard]  │
│ [Open in Photoshop ↗]      │
└────────────────────────────┘
```

- 사용자가 카드 [☐ select] 토글하거나 텍스트 행 클릭하면 자동 채움
- Image / Main / Sub 3개 슬롯. 각 슬롯에 변경 가능 (X 표시로 비우기)
- [Copy combo to clipboard] — `image_path\nmain_text\nsub_text` 줄로 clipboard (Photoshop 의 텍스트 도구로 직접 붙여넣기)
- **[Open in Photoshop ↗]** — macOS `open -a "Adobe Photoshop" <image_path>` + main/sub 텍스트는 별도 clipboard. Photoshop 미설치면 Figma → Preview 순으로 fallback

#### 상단 status row

```
Stage 7 · "주식이 폭락한 날…"   3 variants · 16:9 · medium · $0.30
                                                  [Open in Photoshop ↗]
```

- 좌: stage 이름 + 영상 제목 (text.lg display)
- 중: mono inline 메타 — variants · aspect · quality · 합계 비용
- 우: **primary CTA 가 외부 도구 deep-link** — Quick combo 의 첫 selected variant 로 Photoshop 열기. 다른 stage 의 [Send to →] 자리. **Stage 8 (업로드) 자동화는 영구 제외** 라 다음 stage 가 없음

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View text_candidates.json] | text_candidates.json viewer modal |
| [View manifest] | manifest.json viewer modal |
| [Open in Finder] | 출력 디렉토리 Finder 열기 (모든 PNG 한 번에 보고 싶을 때) |
| [⟲ Regenerate selected] | 선택된 variant 만 cache 무시 재생성 (`--regenerate-images` + variant filter). N=0 이면 disabled. quality 토글 popover 동행 |

#### 인터랙션 / 키보드

- 카드 single-click — select 토글
- 카드 double-click — Open file (외부 viewer)
- 카드 우클릭 — context menu
- 텍스트 행 single-click — Quick combo 슬롯에 채움
- cmd+1~5 — main_text 행 #N 을 combo 에 채움
- cmd+Shift+1~3 — sub_label 행 #N 을 combo 에 채움
- cmd+C (combo 영역 포커스 시) — Copy combo to clipboard
- cmd+O — Open in Photoshop (combo 의 selected image)
- cmd+R — Regenerate selected (cache 무시)
- 카드 hover — image_prompt tooltip

#### 상태

| 상태 | 화면 |
|---|---|
| generating (텍스트 + 3 image sequential) | 텍스트 패널 자리 skeleton 8줄 + 3 카드 skeleton + 좌측 rail Stage 7 위 scanline. 텍스트 먼저 끝나면 즉시 표시 (Stage 5 와 동일 패턴 — 부분 결과 즉시 visible) |
| complete | 위 와이어프레임 |
| partial fail (3개 중 1개 fail) | 실패 카드 brick LED + 정상 2개 카드는 그대로. [Resume failed variants] 버튼 등장 |
| content policy 4xx | 해당 카드 brick + tooltip + [Open prompt in Stage 4 …] (X — Stage 4 와 무관, 자체 prompt). [Edit prompt manually] 또는 [Regenerate] |
| `--regenerate-images` 모드 | 텍스트 패널 즉시 cache hit 표시 (●cached) + 3 카드 generating |
| cache hit (전부) | complete + 상단 muted 배지 "all served from cache · 30초 전" |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `variant_count` | 상단 status row + sheet variants slider | mono `3 variants` |
| `aspect_ratio` / `size` | 상단 status row | mono `16:9 · 1536×1024` |
| `quality` | 상단 status row | mono inline |
| `text_candidates.main_text[]` | 우측 패널 Main text 섹션 | text.md Cabinet Medium |
| `text_candidates.sub_label[]` | 우측 패널 Sub label 섹션 | text.md Cabinet Medium |
| `thumbnails[].variant_idx` | 카드 헤더 `#N` | text.sm mono |
| `thumbnails[].concept_label` | 카드 헤더 `· <concept>` | text.sm muted |
| `thumbnails[].image_prompt` | 카드 hover tooltip | mono Plex |
| `thumbnails[].cache_hit` | 카드 LED 색 | amber/muted |
| `thumbnails[].elapsed_s` | 카드 LED 옆 | mono `55.0s` |
| `text_candidates.from_cache` (manifest) | 텍스트 패널 헤더 cache 배지 (true 일 때만) | muted pill |
| `totals.estimated_cost_usd` | 상단 status row | mono `$0.30` |

---

## 4. Stage 7 → 종착점

Stage 7 까지 끝나면 자동화 파이프라인의 끝. **Stage 8 (업로드) 은 OAuth 복잡도 + multi-account 위험으로 자동화 영구 제외** (memory).

다음 작업은 사용자가 외부 도구에서 수행:

1. Photoshop/Figma 에서 [Open in Photoshop ↗] 로 선택 variant + 텍스트 합성
2. 합성한 1280×720 PNG 를 YouTube Studio 에 수동 업로드
3. final.mp4 (Stage 6 산출물) 도 같은 화면에서 수동 업로드

> 핵심: Stage 7 의 UI 는 **"AI 가 만든 어셋을 사람 손으로 깔끔하게 인계"**. 다른 stage 의 [Send to →] 자리에 [Open in Photoshop ↗] 가 들어가는 게 정체성. activity feed 에는 "stage 7 complete · ready for thumbnail compose" 엔트리.

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **brief.json 또는 script.md 파싱 실패** → sheet 단계 차단 + Stage 1/2 deep-link
- **brief_id 불일치** → amber warning, [Continue anyway] 가능
- **`OPENAI_API_KEY` / `claude` CLI 누락** → sheet 단계 차단 + 설치/설정 안내
- **Claude CLI 마커/JSON/형식 검증 실패** → retry 1회 통합 → 두 번째 실패 시 brick + [View raw response]. 이 경우 텍스트 패널 + 3 카드 모두 fail (이미지 호출 자체 안 됨)
- **gpt-image-2 partial fail** (3 중 1 실패) → 정상 2개 보존 + 실패 1개 brick LED + [Resume failed variants] (실패한 idx 만 `--regenerate-images --variants <subset>`)
- **content policy 4xx** → 해당 카드 brick + 사용자가 수동으로 prompt 수정 후 재시도 (Stage 4 와 다르게 prompt 가 Stage 7 자체 산출물이라 외부 stage 영향 X)
- **rate limit (429) 자동 retry** → 해당 카드 amber pill "retrying (1/1)" — 자동 backoff
- **사용자가 같은 brief 로 `--variants 5` 재실행** → text 캐시 키에 variants 가 포함 → miss → 새 5개 prompt + 5장 신규
- **`--regenerate-images`** → 텍스트 패널 ●cached 표시 + 3 카드만 generating
- **`--no-cache` + `--regenerate-images` 동시** → CLI spec 따라 `--no-cache` 우선. UI 도 명시 (Advanced 영역에 inline 안내)
- **Photoshop 미설치** → `[Open in Photoshop]` 클릭 시 Figma → Preview 순으로 fallback. 셋 다 없으면 [Open in Finder] 로 graceful

### 썸네일 *콘텐츠* 폰트 예외

DESIGN.md §3 의 "Cabinet Grotesk + Instrument Sans + IBM Plex Mono" 듀오 룰은 **UI chrome** 자리에 적용된다. 썸네일은 **사용자 콘텐츠 영역** — 카테고리 표준 (MrBeast, 한국 유튜브) 의 thumbnail 폰트 패턴이 그대로 살아있어야 클릭률 패턴이 깨지지 않는다. **Stage 7 의 합성 미리보기 안의 텍스트는 본 spec 의 폰트/색 anti-pattern 룰 외**.

| 자리 | 룰 |
|---|---|
| **썸네일 *안* 텍스트 (headline / sub / num)** | Bebas Neue / Impact / Space Grotesk Bold / Anton 등 자유. text-shadow / outline / stroke 자유. 색은 흰색 + 검정 outline 또는 노랑/빨강 callout 자유. **DESIGN.md §3 / §4 룰 외** |
| **썸네일 *위* UI chrome** (카드 헤더 메타, 라벨, 액션 버튼, status row) | DESIGN.md §3 룰 그대로. Cabinet Grotesk / Instrument Sans / IBM Plex Mono 만 |
| **strategy preview 안의 mono sub** | 카테고리 표준 (예: `data` 의 mono "MARKET" / `arrow` 의 "⚠ ALERT") 자유. UI chrome 의 mono 와 시각 분리 |

> 출처: `prototype/ver.1.0.0/stage-7.jsx:56, 75-77, 93-96, 107-112, 119-130, 140-145` 의 inline `fontFamily: '"Bebas Neue", ...'` / `'"Space Grotesk", sans-serif'` 직접 사용.

#### 왜 이 예외가 필요한가

- 카테고리 표준 (유튜브 thumbnail) 의 시각 언어는 Bebas Neue / Impact 등 **두께 + outline** 의 hook 폰트가 결정. Cabinet Grotesk Bold 만으로는 시청자 학습된 "thumbnail 같다" 톤이 안 나옴.
- 썸네일은 외부 표면 (YouTube 검색결과) 에서도 노출 — UI chrome 룰 따라 만들면 "약하다" 인상.
- 단 **썸네일 위에 얹힌 UI** (카드 헤더, copy 버튼, select 체크박스 등) 는 DESIGN.md 룰 그대로 — 시각 자리 분리가 정체성.

### 안티-패턴 (절대 하지 말 것)
- ❌ 텍스트 합성을 UI 안에서 시도 — POC spec 의 분담 구조 깬다. 외부 도구가 본질
- ❌ [Send to Stage 8 →] 같은 다음 stage CTA 를 만들기 — Stage 8 은 자동화 영구 제외 (memory). 외부 도구 deep-link 가 그 자리
- ❌ 3 PNG 카드를 carousel 로 — 그리드 동시 비교가 검수 본질 (Stage 5 와 같은 원칙)
- ❌ 텍스트 후보 패널을 modal 로 — 항상 좌측 PNG 그리드와 함께 보여야 합성 의도 결정 가능
- ❌ Quick combo 슬롯을 자동 채워두지 않기 — 사용자가 select 토글 / 행 클릭 한 즉시 채움 자동화가 마찰 줄임
- ❌ Variants slider 옆 비용 mono 제거 — daily workflow 의 핵심 결정. slider 위치 = 비용
- ❌ Quality radio 의 비용/시간 inline 제거 — Stage 5 와 동일 원칙
- ❌ Engine radio 에서 "(coming soon)" 옵션 제거 — 다른 stage 와 동일 원칙
- ❌ 카드의 concept_label 을 안 보여주기 — 3 variant 다양화의 본질. 사용자가 "왜 이 셋인가" 인지 가능해야
- ❌ Regenerate 를 amber primary 로 — 메인 액션은 Open in Photoshop. Regen 은 보조

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 7 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 진행 UX (Claude + 3 image sequential, ~70-130s)
- Claude CLI 8s + sequential 3회 image gen = 70~130s. **텍스트 패널 먼저 끝나면 즉시 표시** (Stage 5 와 동일 — 부분 결과 즉시 visible). 사용자가 텍스트 후보 검수하는 동안 이미지 백그라운드 진행
- 좌측 rail Stage 7 위 scanline + 상단 status row 의 진행 카운트 (e.g. `1/3`)
- menubar: `S7 · text done · 1/3 images · ETA 60s`
- 1~2분 정도면 사용자가 윈도우 머무는 게 흔함. 단 Stage 6 final 렌더와 동시 진행이면 menubar 가 첫 시민

### 6.2. 실패 복구 호 (Claude format 실패 · 이미지 partial fail)
- Claude 마커/JSON/형식 검증 실패 (3가지 모두 retry 1회 통합 슬롯) → 두 번째 실패 시 brick + [View raw response]. 텍스트 + 이미지 모두 fail (이미지 호출 자체 안 됨)
- gpt-image-2 partial fail (3 중 1) → 정상 2개 보존 + 실패 1개 brick + `[Resume failed variants]` 1버튼 (`--regenerate-images` + variant filter 자동 적용)
- content policy 4xx → 해당 카드 brick + [Edit prompt manually] (Stage 7 자체 prompt 라 외부 stage 영향 X)
- rate limit 자동 backoff (Stage 5 와 동일 패턴)
- 모든 실패 모드에서 **이미 생성된 variant + 텍스트 후보는 절대 잃지 않음**

### 6.3. Retention / identity
- **첫 thumbnail 패키지 생성 + Photoshop 으로 인계까지 30분 이내** (onboarding 호) — Stage 6 → Stage 7 New Run → 70~130s 생성 → 검수 + Quick combo → [Open in Photoshop]. 외부 도구 deep-link 가 onboarding 의 결정적 장치
- **30번째 썸네일에서도 지치지 않는 정보 밀도** (long-term 호) — Brief/Script source picker Last 5 / Variants slider 1클릭 / Quality 토글 / Quick combo 자동 채움 / multi-select Regenerate / cache hit 시각화 — 매일 새 영상 만드는 사용자에게 **"썸네일 후보 검수 + 외부 도구로 인계" 가 클릭 5회 미만** 으로 끝나야 함
