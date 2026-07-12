# Stage 5 — yt-imager · 화면 사양 (디자이너 브리핑)

> 공통 디자인 시스템은 `DESIGN.md` 참조. 이 문서는 **Stage 5 화면 2종** 만 다룬다.

---

## 1. Stage 정체

Stage 4 의 `storyboard.json` 을 입력으로 받아, 씬별 영어 `image_prompt` 를 **OpenAI gpt-image-2** API 로 호출해 **씬별 PNG 1장씩 + `manifest.json`** 을 만든다. 이 산출물은 Stage 6 (editor) 가 배경 이미지로 쓴다.

**1차 POC 의 좁힘**:
- 씬당 PNG 1장 fixed (variant 없음, 부분 재생성은 `--scenes`)
- gpt-image-2 한 엔진 (ABC 추상화로 향후 DALL-E 3 / Flux / Grok 추가 자유)
- medium quality 기본 (CLI flag override)
- sequential 6회 호출 (60~120s)

> 핵심: Stage 5 의 사용자 작업은 **"6장 이미지 시각 검수 + NG 씬만 재생성"**. UI 의 메인 시민은 씬 카드 **이미지 그리드**. quality 토글이 daily workflow (low → 검수, medium → 기본, high → 최종 컷) 의 핵심.

### 입출력 계약 (디자이너용)

| 입력 | 출력 |
|---|---|
| Stage 4 의 `storyboard.json` 경로 | `output/stage5/<brief_id>/` 디렉토리 |
| (선택) `--scenes` (부분 재생성) | ├── `scenes/scene_NN.png` × 씬 수 (1-padded 2자리) |
| (선택) quality (`low`/`medium`/`high`/`auto`) | ├── `manifest.json` (engine/quality/aspect/씬별 elapsed/cache/비용) |
| (선택) skip cache | └── `inputs/storyboard_snapshot.json` |

### `manifest.json` 핵심 필드

```json
{
  "brief_id": "주식-투자--20260508-083540",
  "engine": "gpt-image-2",
  "quality": "medium",
  "aspect_ratio": "9:16",
  "scene_count": 6,
  "scenes": [
    {
      "scene_idx": 1,
      "label": "Hook",
      "filename": "scenes/scene_01.png",
      "prompt_hash": "sha256:abc...",
      "cache_hit": false,
      "retry_count": 0,
      "elapsed_s": 12.4,
      "bytes": 412345
    }
  ],
  "totals": {
    "cache_hits": 0,
    "retries": 0,
    "elapsed_s": 78.2,
    "estimated_cost_usd": 0.60
  }
}
```

> 디자이너 핵심 시각 결정: 화면의 "사인" 두 가지. (1) **씬 카드 이미지** — 카드 비율이 `aspect_ratio` 따라감 (9:16 = 세로 카드 / 16:9 = 가로 카드). 사용자가 가장 오래 보는 시민. (2) **비용 가시화** — `$0.60 / 사이클 (medium)` 같은 mono 수치. quality 토글 시 즉시 변동 미리보기.

---

## 2. 핵심 화면

Stage 5 의 화면은 **2종**.

### 2.1. New Run · Stage 5 (Imager) 입력 sheet

Stage 4 의 `Send to Stage 5 →` 또는 좌측 rail Stage 5 직접 진입 시 표시.

```
┌──────────────────────────────────────────────────────┐
│ ← New Run · Stage 5 (Imager)                 [Run]   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  Source — Stage 4 storyboard                         │
│  ┌─────────────────────────────────────────────────┐ │
│  │ 주식-투자--20260508-083540    9:16 · 6 scenes ▾ │ │
│  └─────────────────────────────────────────────────┘ │
│  Last 5 storyboards sorted by recency. cmd+O.        │
│                                                      │
│  Engine                                              │
│  ⦿ gpt-image-2     (OpenAI · 9:16/16:9 native)       │
│  ⚪ dalle3         (coming soon)                      │
│  ⚪ flux           (coming soon)                      │
│  ⚪ grok           (coming soon)                      │
│                                                      │
│  Quality                                             │
│  ⚪ low      ($0.04/장 · 6장 = $0.24 · ~30s)         │
│  ⦿ medium   ($0.10/장 · 6장 = $0.60 · ~60s)          │
│  ⚪ high     ($0.35/장 · 6장 = $2.10 · ~120s)        │
│  ⚪ auto                                              │
│                                                      │
│  Scenes                                              │
│  ⦿ All 6 scenes                                       │
│  ⚪ Specific:  [ 3,4 ]   (idx · range · 콤마 혼합)    │
│                                                      │
│  ▾ Advanced                                          │
│   ┌────────────────────────────────────────────────┐ │
│   │ Output dir   [ output/stage5/ ]      [pick]   │ │
│   │ ☐ Skip cache (강제 재호출)                    │ │
│   └────────────────────────────────────────────────┘ │
│                                                      │
│ ─────────────────────────────────────────────────── │
│  Estimated: 6 calls · ~$0.60 · ~60-90s              │
└──────────────────────────────────────────────────────┘
```

#### 컴포넌트 anatomy

| 컴포넌트 | 디테일 |
|---|---|
| Source picker | dropdown — 최근 storyboard 5개 + "Browse…" (cmd+O). 선택된 storyboard 의 `aspect_ratio · scene_count` 보조 메타 |
| Engine radio | 4종. POC `gpt-image-2` 만 활성. 나머지 disabled + "(coming soon)" |
| Quality radio | 4종. **각 옵션에 비용 + 예상 시간 inline mono** — quality 선택이 daily workflow 의 핵심 결정이라 보이게 노출 |
| Scenes radio | All / Specific 2종. Specific 선택 시 옆 text input 활성. `"3"` / `"3,4"` / `"3-5"` / `"1,3-5"` 형식 (CLI spec 그대로) |
| Advanced | output dir + skip cache 만 |
| Footer | 호출 수 + **합계 예상 비용** mono + 예상 시간. quality 변경 시 즉시 변동 |

#### 상태

| 상태 | 화면 |
|---|---|
| idle | 위 와이어프레임 그대로. [Run] 활성 |
| validating | storyboard.json 파싱 실패 (필수 키 / scene_idx 불연속 / 빈 prompt) → [Run] disabled, sheet footer brick + 어느 필드가 깨졌는지 + Stage 4 로 돌아가는 링크 |
| validating (--scenes 형식 오류) | "Specific" input 옆 hairline status.warning + 도움말 mono `"3" / "3,4" / "3-5" / "1,3-5"` |
| in-flight | sheet 자동 닫힘, 메인 캔버스가 "Image Review" 의 loading 상태로 — **6개 카드 중 진행중인 씬만 spinner**, 완료 씬은 즉시 PNG 표시 |
| cache hit (전부) | sheet 닫히고 즉시 결과 화면 + 상단 muted 배지 "all 6 served from cache · 30초 전" |
| error (`OPENAI_API_KEY` 없음) | sheet footer brick + [Settings] 링크 |

#### CLI 매핑 표

| UI 폼 | CLI 플래그 | 기본값 |
|---|---|---|
| Source | positional `storyboard_json_path` | (필수) |
| Engine | `--engine NAME` | `gpt-image-2` |
| Quality | `--quality {low,medium,high,auto}` | `medium` |
| Scenes — All | (플래그 없음) | (전 씬) |
| Scenes — Specific | `--scenes SPEC` | — |
| Output dir | `--output-dir DIR` | `output/stage5/` |
| Skip cache | `--no-cache` | off |
| (Advanced, 미노출) cache db | `--cache-db PATH` | `data/stage5_cache.db` |

---

### 2.2. Image Review — 메인 산출물

생성이 끝나면 메인 캔버스가 **씬 카드 이미지 그리드** 로 전환. Stage 5 의 사용자가 가장 오래 보는 화면. **6장 시각 검수 + NG 씬만 재생성**.

```
┌── main canvas ────────────────────────────────────────────────────────┐
│ Stage 5 · "주식이 폭락한 날…"   6/6 · 9:16 · medium · $0.60   [Send →]│
├───────────────────────────────────────────────────────────────────────┤
│ ▎ Global style: "Cinematic financial news aesthetic, dark navy…"     │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│ ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐              │
│ │           │ │           │ │           │ │           │              │
│ │           │ │           │ │           │ │           │              │
│ │  scene 1  │ │  scene 2  │ │  scene 3  │ │  scene 4  │              │
│ │   PNG     │ │   PNG     │ │   PNG     │ │   PNG     │              │
│ │   9:16    │ │   9:16    │ │   9:16    │ │   9:16    │              │
│ │           │ │           │ │           │ │           │              │
│ │           │ │           │ │           │ │           │              │
│ │           │ │           │ │           │ │           │              │
│ ├───────────┤ ├───────────┤ ├───────────┤ ├───────────┤              │
│ │ #1 · Hook │ │ #2 · Intro│ │ #3 · Body1│ │ #4 · Body2│              │
│ │ 5s        │ │ 8s        │ │ 12s       │ │ 15s       │              │
│ │ ●12.4s    │ │ ●11.8s    │ │ ●cached   │ │ ●13.1s    │              │
│ │ ☐ regen   │ │ ☐ regen   │ │ ☐ regen   │ │ ☐ regen   │              │
│ └───────────┘ └───────────┘ └───────────┘ └───────────┘              │
│                                                                       │
│ ┌───────────┐ ┌───────────┐                                          │
│ │  scene 5  │ │  scene 6  │                                          │
│ │   PNG     │ │   PNG     │                                          │
│ ├───────────┤ ├───────────┤                                          │
│ │ #5 · CTA  │ │ #6 · End  │                                          │
│ └───────────┘ └───────────┘                                          │
│                                                                       │
├───────────────────────────────────────────────────────────────────────┤
│ [View manifest] [Open in Finder]  [⟲ Regen N selected]  [Send to 6 →]│
└───────────────────────────────────────────────────────────────────────┘
```

#### 시각 구조

- **상단 status row** — 영상 제목 + 생성 진행 + aspect/quality/cost + Send CTA
- **`global_style` 배너** — Stage 4 와 동일 위치. 영상 전체 톤 한 줄
- **씬 카드 그리드** — **카드 비율이 `aspect_ratio` 따라감** (9:16 → 4-column 세로 카드 / 16:9 → 3-column 가로 카드). 그리드 자체는 고정 column 수
- **하단 액션 바** — 보조 + primary CTA + 부분 재생성 동작

#### 씬 카드 anatomy

```
┌───────────────────────┐
│                       │
│                       │
│     [PNG 이미지]      │  ← aspect_ratio 비율 그대로. background fill bg.surface
│      9:16 또는        │
│      16:9             │
│                       │
│                       │
├───────────────────────┤  ← hairline divider
│ #1 · Hook · 5s        │  ← scene_idx · label · duration. mono · text.sm
│ ●12.4s                │  ← amber LED + elapsed (cached 면 ●cached, retry=1 이면 ●12.4s ↺)
│ ☐ regen               │  ← 좌하 체크박스 (multi-select for partial regen)
└───────────────────────┘
```

- 카드 상단 — PNG 이미지 그대로. **사용자 콘텐츠는 색 제약 없음** (DESIGN.md 규약). 이미지 hover 시 image_prompt tooltip
- 카드 하단 메타 strip — `#N · <label> · <Ns>` (mono)
- 상태 LED — `●elapsed` (amber, freshly generated) / `●cached` (muted, 캐시) / `●elapsed ↺` (amber + 화살표, retry 후 성공) / `●fail` (brick, 부분 실패)
- 좌하단 [☐ regen] 체크박스 — multi-select for partial regen. 체크된 씬 수가 하단 액션 바의 [⟲ Regen N selected] 카운트로
- 카드 클릭 — 카드 확장 (full image + image_prompt + visual_hint_ko 강조 + manifest 라인 mono)
- 카드 우클릭 — Regen this scene · Copy prompt · Open in Finder · View as JSON

#### 상단 status row

```
Stage 5 · "주식이 폭락한 날…"   6/6 · 9:16 · medium · $0.60   [Send to 6 →]
```

- 좌: stage 이름 + 영상 제목 (text.lg display)
- 중: **mono inline 메타** — `6/6` (생성/총) · aspect · quality · 합계 비용. 사용자가 "어떤 옵션으로 나온 결과인가" 즉시 인지
- 우: primary CTA `[Send to Stage 6 →]`. 생성된 씬 ≥ 1개일 때 활성 (모두 ✓ 강제 X — 1인 도구 원칙)

#### 진행중 카드 (in-flight) anatomy

```
┌───────────────────────┐
│                       │
│   ░░░░░░░░░░░░░░░░░   │  ← skeleton (회색 grain)
│   ░  generating  ░    │  ← 중앙 amber pill "generating · 8s"
│   ░░░░░░░░░░░░░░░░░   │     scanline 잔잔히 흐름
│                       │
├───────────────────────┤
│ #3 · Body 1 · 12s     │
│ ●⋯                    │  ← amber LED 펄스
│ ☐ regen (disabled)    │
└───────────────────────┘
```

- sequential 6회 호출 → **6개 카드 중 1~2개만 동시에 generating**, 나머지는 queued 또는 complete
- queued 카드: PNG 자리에 muted 색 grain + "queued" muted pill
- complete 카드: 즉시 PNG 표시 + ●elapsed
- in-flight 카드: skeleton + amber scanline + "generating · 8s" 카운터

#### 하단 액션 바

| 버튼 | 역할 |
|---|---|
| [View manifest] | manifest.json viewer modal |
| [Open in Finder] | 출력 디렉토리 열기 (macOS Finder) |
| [⟲ Regen N selected] | 체크된 씬만 cache 무시 재생성. N=0 이면 disabled. quality 토글 popover 가 같이 등장 (low/medium/high) — 검수용 low → 최종 high cycle 빠르게 |
| [Send to Stage 6 →] | primary CTA. 클릭 시 Stage 6 New Run 으로 manifest + scenes 디렉토리 prefill |

#### 인터랙션 / 키보드

- 카드 single-click — regen 체크박스 토글
- 카드 double-click — 확장 view (full image + prompt)
- 카드 우클릭 — context menu
- cmd+A — 전체 씬 regen 선택
- cmd+R — 선택 씬 regen 즉시 실행 (cache 무시)
- cmd+1~6 — 해당 씬 카드로 키보드 포커스
- cmd+Enter — Send to Stage 6
- 카드 hover — image_prompt tooltip (text.sm mono Plex, max 4 줄)

#### 상태

| 상태 | 화면 |
|---|---|
| generating (sequential 진행중) | 6개 카드, 위에서부터 complete → in-flight → queued 단계로 갱신. 좌측 rail Stage 5 위 scanline + 상단 status row 의 `6/6` 가 `3/6` 처럼 진행중 카운트 |
| complete | 위 와이어프레임 그대로 |
| partial fail (3/6 까지 성공 후 실패) | 4번째 카드 brick LED + "fail" 라벨, 5·6 씬은 queued 그대로. 상단 status row 우측 amber pill "3/6 · paused" + [Resume from #4] 버튼 등장. **이미 생성된 1·2·3 PNG 는 디스크 보존** |
| content policy 4xx | 해당 카드 brick + tooltip "prompt rejected (content policy)" + [Edit prompt in Stage 4] (이 prompt 만 Stage 4 로 돌아가서 재생성) |
| rate limit retry | 해당 카드의 ●⋯ 가 amber pill "rate limited · retrying (1/1)" 로 일시 전환 — 자동 backoff 진행 |
| cache hit | complete 와 동일 + 카드별 ●cached LED. 모두 cache hit 이면 상단 우측 muted 배지 "all 6 served from cache · 30초 전" |
| 부분 재생성 후 mismatch | 1·2·5·6 은 이전 generation, 3·4 만 방금 — 카드별 elapsed 로 신선도 노출 (●cached vs ●12.4s). manifest viewer 가 정확한 timestamp |

---

## 3. 데이터 schema 가 디자인에 미치는 영향 (요약)

| 필드 | UI 어디에 | 톤 |
|---|---|---|
| `engine` | 상단 status row + sheet engine radio | mono `gpt-image-2` |
| `model` | (UI 노출 X — manifest viewer) | mono |
| `quality` | 상단 status row + sheet quality radio + 하단 [Regen] popover | mono inline |
| `aspect_ratio` | 상단 status row + 카드 비율 결정 | mono badge `9:16` |
| `scene_count` | 상단 `6/6` 분모 | mono |
| `scenes[].scene_idx` | 카드 헤더 `#N` | text.sm mono |
| `scenes[].label` | 카드 헤더 `· <label>` | text.sm Cabinet Medium |
| `scenes[].duration_s` | 카드 헤더 `· <N>s` | mono |
| `scenes[].filename` | 카드의 PNG 소스 | (이미지 자체) |
| `scenes[].cache_hit` | 카드 LED 색 | amber/muted |
| `scenes[].retry_count` | 카드 LED 옆 ↺ 아이콘 (1+ 일 때만) | amber |
| `scenes[].elapsed_s` | 카드 LED 옆 mono `12.4s` | mono tabular-nums |
| `scenes[].bytes` | (UI 노출 X — manifest viewer) | mono |
| `scenes[].prompt_hash` | (UI 노출 X — manifest viewer) | mono |
| `totals.cache_hits` / `retries` / `elapsed_s` | (UI 노출 X — manifest viewer) | mono |
| `totals.estimated_cost_usd` | 상단 status row mono `$0.60` | mono tabular-nums |

---

## 4. Stage 5 → Stage 6 전환

`Send to Stage 6 →` 액션:

1. `manifest.json` + `scenes/` 디렉토리가 Stage 6 (editor) New Run 입력으로 prefill.
2. 메인 캔버스가 Stage 6 화면으로 전환 (좌측 rail Stage 6 활성).
3. activity feed: "stage 5 → stage 6 — 6 scenes ready, 9:16, medium quality".

> Stage 5 → 6 은 1:1 전환. fan-out 아님.

---

## 5. Edge cases & 안티-패턴

### Edge cases
- **`OPENAI_API_KEY` 없음** → sheet 단계에서 차단 (이 화면 도달 X)
- **storyboard.json 파싱 실패 / scene_idx 불연속 / 빈 prompt** → sheet 단계 차단 + Stage 4 돌아가는 링크
- **`--scenes` 형식 오류** (`"abc"` 등) → sheet 의 Specific input 옆 hairline warning + 도움말
- **`--scenes` 가 storyboard 에 없는 idx 포함** (`"9"` while only 6 scenes) → 동일 위치 brick + 명시적 오류
- **rate limit (429) 자동 retry** → 해당 카드만 amber pill "retrying (1/1)" — 나머지 카드는 영향 X
- **content policy 4xx** (예: 폭력적/선정적 prompt 거부) → 해당 카드 brick + [Edit prompt in Stage 4] (Stage 4 로 deep-link)
- **partial fail 3/6** → 1·2·3 PNG 보존, 상단 [Resume from #4] 버튼. 사용자가 이걸 누르면 `--scenes 4-6` 으로 재실행
- **사용자가 quality 만 바꾸고 [Regen all]** → 새 cache key (다른 hash) → 전체 새 호출. 사용자에게 "비용 새로 발생" 명시 (popover confirm)
- **사용자가 같은 quality 로 [Regen all] (cache 무시)** → confirm modal "기존 6장이 cache 에 있는데 강제 재생성 하시겠습니까? ($0.60)"
- **이미지 한글 텍스트가 굽혔음** → 자동 검출 X. 사용자가 시각 검수 후 [Regen this scene] (prompt 에 `no text` 강조 추가는 Stage 4 작업)
- **brief 없음 (Stage 1 기록 없이 직접 storyboard 만 있음)** → 정상 동작. 영상 제목 자리는 brief_id mono 로 fallback

### 안티-패턴 (절대 하지 말 것)
- ❌ 이미지 카드를 정사각형 강제 (cropping) — 9:16 / 16:9 본 비율을 보여줘야 영상 미리 짐작 가능
- ❌ 6개 이미지를 carousel 로 하나씩 — 그리드가 본질. 한 화면에서 6장 동시 비교가 검수의 핵심
- ❌ 비용 ($0.60) 을 큰 글씨로 — Stage 3 와 같은 원칙. mono 한 줄로 충분. 단 quality 변경 시 즉시 변동 미리보기는 보여야
- ❌ Quality radio 에서 비용/시간 inline 제거 — daily workflow 의 핵심 결정. 비용 보이면서 결정해야 마찰 없음
- ❌ partial fail 시 "처음부터 재시작" 버튼만 — 이미 생성된 씬 보존 + Resume 가 본질
- ❌ Regen 을 amber primary 로 — 메인 액션은 Send. Regen 은 보조
- ❌ 카드에 generation timestamp ISO 표시 — 1년 매일 사용자에게 노이즈. ●cached / ●12.4s 같은 elapsed/state 가 충분
- ❌ in-flight 카드를 "다 끝난 뒤" 한 번에 노출 — sequential 진행은 카드별로 즉시 갱신해야 사용자 대기감 줄어듬
- ❌ Engine radio 에서 "(coming soon)" 옵션 제거 — Stage 2/3/4 와 동일 원칙. 확장 길 보존

---

## 6. 성공 기준 (Pass 3 review)

> "1년 매일 쓰는 도구" 관점에서 Stage 5 가 충족해야 하는 emotional / journey 항목.

### 6.1. 장시간 진행 UX (sequential 6회 호출, ~60-120s)
- 6 호출 sequential = 60~120s. **카드별 즉시 갱신** 이 핵심 — 한 씬 완료될 때마다 카드가 skeleton → PNG 로 즉시 전환. 사용자가 "전체 끝나기 전" 부터 결과 일부 검수 가능
- 좌측 rail Stage 5 위 scanline + 상단 status row 의 `3/6` 가 진행중 카운트
- menubar: `Stage 5 · 3/6 · scene 4 generating`
- 윈도우 닫고 돌아오면: "30초 전 시작 · 3/6 완료 · ETA 50초" 카드 한 장
- 6 sequential 동안 사용자가 자주 윈도우 떠남 (카드 1개당 10~20s) — menubar 가 첫 시민

### 6.2. 실패 복구 호 (partial fail · rate limit · content policy)
- **partial fail 3/6 까지 성공 후 실패** → 1·2·3 PNG 디스크 보존. manifest 는 갱신 X (이전 manifest 그대로). 상단 `[Resume from #4]` 1버튼 → 내부 `--scenes 4-6` 자동 적용
- **rate limit (429)** → 해당 카드만 amber pill "retrying (1/1)" — 자동 backoff 1·2초 — 나머지 카드 영향 X. 사용자 개입 필요 X
- **content policy 4xx** → 해당 카드 brick + [Edit prompt in Stage 4] (Stage 4 로 deep-link). prompt 수정 후 Stage 4 → Stage 5 다시 보내면 그 씬만 재호출
- **OpenAI 5xx / timeout** → rate limit 와 동일 retry 1회 — 실패 시 partial fail 로
- 모든 실패 모드에서 **이미 생성된 씬은 절대 잃지 않음** (cli 가 매 씬 끝날 때 즉시 디스크 저장)

### 6.3. Retention / identity
- **첫 6장 검수 + Send 까지 30분 이내** (onboarding 호) — Stage 4 → Stage 5 New Run → 60~120s 생성 → 시각 검수 + 1~2 씬 regen → Send. quality low 로 첫 사이클 ($0.24) 권장
- **30번째 cycle 에서도 지치지 않는 정보 밀도** (long-term 호) — Source picker Last 5 / quality 토글 1클릭 / multi-select regen / cache hit 시각화 / Resume 1버튼 — 매일 새 영상 만드는 사용자의 "low → medium → high" cycle 마찰이 클릭 1~2회로 끝나야 함
