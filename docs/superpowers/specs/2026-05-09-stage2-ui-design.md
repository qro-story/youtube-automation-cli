# Stage 2 UI — Design Spec

**Status:** Approved (brainstorming 산출). 구현 plan 은 별도 (`docs/superpowers/plans/2026-05-09-tauri-ui-stage2.md`, 후속 작성).

**Goal:** Tauri 데스크톱 앱 안에서 Stage 2 (yt-scriptwriter) 의 두 화면 — New Run sheet + Script Editor — 를 구현해 사용자가 Stage 1 의 brief 를 받아 script.md 를 생성하고 직접 편집까지 한 사이클 수행 가능하게 한다.

**Scope:** 가장 좁은 범위 (MVP).
- 포함: Stage 2 화면 2종 + Stage 1 → 2 handoff wiring (Stage 1 의 alert 를 5줄 navigation 으로 교체).
- 제외 (다음 plan): scene drag-reorder, 우클릭 context menu, cmd+J/J navigation, length-over guard, Regenerate, Send to 3·4·7 fan-out sheet 실 동작 (placeholder alert 만).

**Non-goals (영구 제외):**
- brief.json 편집 — Stage 2 에서 brief 는 read-only. 편집은 Stage 1 의 직무. stage rail (cmd+1) 로 돌아가서 재실행.
- WYSIWYG 마크다운 — raw md textarea 본질 유지.
- 백엔드 markdown 파싱 — frontend regex 만으로 충분.

**참조 디자인:** `docs/design/stage-2-scriptwriter.md` (385 lines, ASCII 와이어프레임 포함, 시각적으로 픽스됨).
**참조 시스템:** `DESIGN.md` (572 lines) — amber 단일 액센트, TUI-flavored, 720 reading column.
**전제 plan:** `docs/superpowers/plans/2026-05-09-tauri-ui-foundation-dashboard-stage01.md` (worktree 진행중) 가 만든 foundation + Stage 0/1 위에 얹는다.

---

## 1. Architecture

### 1.1. 한 줄 요약
Stage 2 는 *frontend-heavy* canvas. 백엔드는 read-only command 1개 (`list_recent_briefs`) + 파일 IO command 2개 (`read_script_file`, `write_script_file`) + 기존 `spawn_stage` 재사용. **DB 스키마 변경 없음.**

### 1.2. 3-pane 안에서의 자리

| pane | 변경 |
|---|---|
| 좌측 stage rail (240px) | 변경 없음. cmd+3 / click 으로 Stage 2 진입 |
| 메인 canvas | Stage 2 화면이 점유. 4 상태 분기 (idle / generating / complete / error) |
| 우측 activity feed (320px) | 변경 없음. Stage 2 의 stage-event 가 자동 등장 |

### 1.3. 진입 시 첫 표시 분기

```
Stage2Canvas mount
  └─ invoke list_stage_runs({projectId, stage: "scriptwriter"}) → 최근 row
     ├─ row 없음              → <NewRunSheet/>                         (idle)
     ├─ status = "running"    → <ScriptEditor mode="generating"/>      (skeleton)
     ├─ status = "completed"  → invoke read_script_file → <ScriptEditor mode="complete"/>
     └─ status = "failed"     → <ScriptEditor mode="error" message=…/>
```

### 1.4. 데이터 흐름 (5 시나리오)

```
[1] 진입 (cmd+3)
  list_stage_runs → 분기 (위 1.3)

[2] New Run 시작
  NewRunSheet [Run] → invoke spawn_stage("scriptwriter", ["--run-id", N, briefPath])
                    → yt-scriptwriter 가 stdout JSON-line emit
                    → Tauri stage-event ("started" / "progress" / "output_saved" / "completed")
                    → ScriptEditor 가 mode="generating" 으로 전환

[3] generation 완료
  stage-event status="completed"
  → invoke read_script_file(path) → script signal 갱신 → mode="complete"

[4] 사용자 textarea 편집
  textarea onInput
  → setScript(newRaw)
     ├─ scenes derived 자동 재계산 → SceneRail 갱신
     ├─ lengthDelta derived 재계산 → LengthGauge 갱신
     └─ debouncedAutoSave (1s) → invoke write_script_file → status row "auto-saved 14s ago"

[5] SceneRailRow 클릭 (메타 편집)
  SceneMetaPopover 열림 (duration_s + visual_hint input)
  [Save] click
  → replaceSceneMeta(script(), idx, {duration_s, visual_hint})
  → setScript(updatedRaw)
  → [4] 와 동일 흐름
```

### 1.5. 핵심 invariant

- `script` signal (raw md) 가 single source of truth.
- textarea 와 SceneMetaPopover 둘 다 *write* 는 `setScript()` 를 통해서만.
- *read* 는 derived signal (`scenes`, `lengthDelta`, `traceability`) 만.
- auto-save effect 는 signal 변경 후 1s debounce, fire-and-forget. 실패 시 status row 표시 + clipboard fallback.

---

## 2. File structure & 컴포넌트 책임

```
frontend/src/views/stage2/
├── Stage2Canvas.tsx          # 진입점. 상태 분기 (idle | generating | complete | error)
├── NewRunSheet.tsx           # idle 화면
├── ScriptEditor.tsx          # generating / complete / error 화면
├── components/
│   ├── BriefPicker.tsx       # New Run 의 dropdown (Last 5 + Browse… 항목)
│   ├── BriefPreviewBlock.tsx # 접기/펼치기 brief 미리보기 (read-only)
│   ├── SceneRail.tsx         # 좌측 220px rail
│   ├── SceneRailRow.tsx      # 한 row (id + name + duration + 막대 + 본문 30자 preview)
│   ├── SceneMetaPopover.tsx  # row 클릭 시 inline form (duration_s + visual_hint)
│   ├── LengthGauge.tsx       # 길이 게이지 (상단 status row + rail-footer 둘 다 사용)
│   └── ScriptStatusRow.tsx   # 상단 status row (제목 + 게이지 + Send placeholder)
├── store/
│   ├── briefs.ts             # createResource — list_recent_briefs 캐시
│   └── script.ts             # script raw + scenes derived + auto-save effect
└── lib/
    ├── parseScript.ts        # raw md → { traceability, title, scenes[] }
    └── replaceSceneMeta.ts   # idx + new meta → raw md 의 해당 라인만 string replace
```

### 2.1. 핵심 컴포넌트 anatomy

#### Stage2Canvas
단순 라우팅 + status 분기. ~150 lines 이내. 자체 상태 X — store/script.ts 의 signal + Tauri event listener.

#### NewRunSheet
입력 sheet. 디자인 spec § 2.1 그대로:
- BriefPicker — Last 5 brief dropdown + "Browse…" 항목. Browse… 클릭 시 Tauri `dialog::open` 으로 native file picker 띄워 임의 brief.json 선택 (DB 에 없는 외부 brief — 예: CLI 로만 돌린 brief — 도 시작 가능).
- BriefPreviewBlock (접기, 기본 닫힘 — 펼치면 title/hook/length/style_tone/scenes 미리보기, **read-only**)
- Strategy radio (oneshot 만 enabled, per_scene/hybrid 는 disabled "(coming soon)")
- Advanced details (output dir + skip cache 두 옵션)
- Footer: "Estimated: 1 Claude call · 30~60s" mono 한 줄, 비용 표시 X

[Run] 클릭 → `spawn_stage("scriptwriter", briefPath, --run-id N)` invoke → ScriptEditor 로 in-place 전환.

#### ScriptEditor
4-pane 레이아웃 (디자인 spec § 2.2 그대로):
- 상단 ScriptStatusRow (영상 제목 + 길이 게이지 + Send to 3·4·7 → placeholder)
- 좌측 SceneRail (220px, 씬 row 6~8개 + rail-footer 의 total/delta LED)
- 중앙 본문 textarea (max-width 720px reading column, raw md)
- 하단 액션 바 ([View raw md] · [View meta.json] · [Regenerate disabled] · [Send placeholder])

textarea `value` = `script` signal, `onInput` = `setScript(e.currentTarget.value)`. 좌측 rail 과 본문 textarea 는 양방향 동기 (둘 다 script signal 의 view).

#### SceneMetaPopover
SceneRailRow 클릭 시 row 옆 8px 떨어진 위치에 popover. duration_s number input + visual_hint text input + [Save] [Cancel]. [Save] → `replaceSceneMeta(script(), sceneIdx, newMeta)` 호출 → script signal 갱신 → textarea + rail 자동 동기.

### 2.2. parseScript / replaceSceneMeta 의 약속

```ts
// parseScript: pure function
function parseScript(raw: string): {
  traceability: { version: string; briefId: string; generatedAt: string } | null;
  title: string | null;
  targetLengthS: number | null;        // <!-- target_length_s: ... --> 에서 추출
  targetType: "long" | "short" | null;
  styleTone: string | null;
  scenes: Scene[];
}

interface Scene {
  index: number;             // 1-based, ## Scene N
  label: string;             // — Hook, — Intro 등
  durationS: number;         // 0 if missing (partial parse)
  visualHint: string;        // "" if missing
  body: string;              // 본문 (메타 주석 제외)
  hasMetaError: boolean;     // 메타 주석 누락 여부
  rawStartLine: number;      // raw md 의 라인 번호 (replaceSceneMeta 가 사용)
  rawEndLine: number;
}

// replaceSceneMeta: pure function
function replaceSceneMeta(
  raw: string,
  sceneIndex: number,
  newMeta: { durationS: number; visualHint: string }
): string;
```

regex 패턴 (참조 — 구현 시 yt_scriptwriter/render.py 의 동일 패턴 재사용 검토):
```
씬 헤더:    /^## Scene (\d+) — (.+)$/m
메타 주석:  /^<!-- duration_s: (\d+), visual_hint: (.+?) -->$/m
트레이서빌리티: yt_scriptwriter.config.TRACEABILITY_PATTERN
```

---

## 3. Tauri commands

신규 3개. 모두 `src-tauri/src/commands.rs` 에 추가, 기존 패턴 (`Result<T, String>` + `State<'_, Arc<Db>>`) 따름.

### 3.1. `list_recent_briefs`

```rust
#[derive(Serialize)]
pub struct RecentBrief {
    pub run_id: i64,
    pub project_id: i64,
    pub project_title: Option<String>,
    pub brief_id: String,           // stage_outputs.original_data_json 의 brief_id
    pub brief_path: String,         // stage_outputs.file_path
    pub target_type: Option<String>,
    pub target_length_s: Option<i64>,
    pub created_at: i64,
}

#[tauri::command]
pub async fn list_recent_briefs(
    db: State<'_, Arc<Db>>,
    limit: Option<i64>,             // default 5
) -> Result<Vec<RecentBrief>, String>
```

SQL (개략):
```sql
SELECT
  sr.run_id, p.id AS project_id, p.title AS project_title,
  json_extract(so.original_data_json, '$.brief_id')        AS brief_id,
  so.file_path                                              AS brief_path,
  json_extract(so.original_data_json, '$.target_type')     AS target_type,
  json_extract(so.original_data_json, '$.target_length_s') AS target_length_s,
  sr.started_at                                             AS created_at
FROM stage_runs sr
JOIN stage_outputs so ON so.stage_run_id = sr.id AND so.type = 'brief'
JOIN runs r           ON r.id = sr.run_id
JOIN projects p       ON p.id = r.project_id
WHERE sr.stage = 'benchmarker' AND sr.status = 'completed'
ORDER BY sr.started_at DESC
LIMIT ?
```

> stage_outputs 의 type 컬럼 + original_data_json 의 brief_id 필드는 Stage 1 plan 의 contract — Stage 1 plan 이 그렇게 INSERT 하는지 구현 시 확인 필요.

### 3.2. `read_script_file`

```rust
#[tauri::command]
pub async fn read_script_file(
    app: AppHandle,
    path: String,
) -> Result<String, String>
```

allowlist: `path.starts_with(<project_root>/output/stage2/)` 만 허용. 초과 시 `Err("path not in allowed scope")`.

### 3.3. `write_script_file`

```rust
#[tauri::command]
pub async fn write_script_file(
    app: AppHandle,
    path: String,
    content: String,
) -> Result<(), String>
```

동일 allowlist + 부모 디렉토리 자동 생성 (`std::fs::create_dir_all`). UTF-8 강제.

### 3.4. 기존 재사용 (변경 없음)
- `spawn_stage` — Stage 2 generate 시작
- `list_stage_runs` — 진입 시 status 분기
- `list_stage_outputs` — 결과 lookup
- stage-event Tauri event — generating 진행 상황

---

## 4. 에러 핸들링 (3 layer)

### 4.1. Generation 에러 (yt-scriptwriter exit non-zero)

| 원인 | exit | UI | 복구 |
|---|---|---|---|
| Claude CLI 미설치 | 1 | brick: "claude CLI not found in PATH" + 도움말 링크 | [Retry] |
| brief.json 파싱 실패 | 1 | brick: "brief.json invalid: missing key '<key>'" | [Open Stage 1 ←] (cmd+1) |
| OutputMarkerError | 2 | brick: "Claude response missing `<output>` markers" + [View raw response] | [Retry] |
| ScriptFormatError | 2 | brick: "Generated script failed format validation" + [View raw response] | [Retry] |
| Cancelled | 130 | "cancelled at 14s" + [Retry] | [Retry] |

stage-event 의 `status="failed"` + `error_message` 를 그대로 brick box 에 표시. raw response 가 stage_outputs 에 저장돼 있으면 [View raw response] 활성, 없으면 비활성.

### 4.2. 파일 IO 에러

| 원인 | UI | 복구 |
|---|---|---|
| script.md 외부 삭제 | brick: "script.md not found at <path>" + [Reload] | Reload (Regenerate 는 v2) |
| 권한 / fs full | status row "auto-save failed · retrying" amber → 5s 후 1회 자동 재시도 | 재시도 실패 시 modal "저장 실패 — 클립보드에 복사" + [Copy to clipboard] |
| allowlist 위반 | dev console error (사용자 invisible — 이건 dev 버그) | dev 수정 |

### 4.3. Format/parse 에러 (frontend parseScript)

| 케이스 | 처리 |
|---|---|
| 트레이서빌리티 헤더 없음 | scenes=[] → ScriptEditor brick: "Format error: traceability header missing" + [View raw md] |
| `## Scene N` 헤더 0개 | 위와 동일 처리 |
| 메타 주석 누락된 씬 | partial parse — 그 씬은 `{durationS: 0, visualHint: ""}` + SceneRailRow 의 amber `⚠` + tooltip "metadata missing — Regenerate or edit raw" |
| 씬 본문이 빈 문자열 | 파싱 OK, rail row preview 는 "(empty)" muted |

### 4.4. 핵심 원칙
**에러 발생해도 사용자 작업 손실 X.** script signal 은 메모리에 살아 있고, write 실패 시 clipboard fallback. mode="error" 로 가는 건 generation 실패 / read 실패 두 케이스만.

---

## 5. 테스팅 전략

### 5.1. Backend Rust unit (rusqlite + 임시 DB)

`src-tauri/src/commands.rs` 의 `#[cfg(test)] mod tests`:

- `list_recent_briefs_returns_empty_on_fresh_db`
- `list_recent_briefs_orders_by_started_at_desc`
- `list_recent_briefs_filters_to_completed_benchmarker_only`
- `list_recent_briefs_respects_limit`
- `list_recent_briefs_joins_stage_outputs_for_brief_path`
- `read_script_file_rejects_path_outside_output_dir`
- `read_script_file_returns_content_inside_allowlist`
- `write_script_file_rejects_path_outside_output_dir`
- `write_script_file_creates_parent_dirs`

### 5.2. Frontend lib unit

`frontend/src/views/stage2/lib/parseScript.test.ts`:
- `parseScript_extracts_traceability_title_scenes_from_valid_md`
- `parseScript_returns_empty_scenes_when_traceability_missing`
- `parseScript_handles_missing_meta_comment_in_one_scene`
- `parseScript_preserves_scene_body_including_blank_lines`

`frontend/src/views/stage2/lib/replaceSceneMeta.test.ts`:
- `replaceSceneMeta_only_modifies_target_scene_line`
- `replaceSceneMeta_handles_unicode_visual_hint`
- `replaceSceneMeta_idempotent_when_meta_unchanged`

### 5.3. 통합 E2E

`tests/integration/test_stage2_full_cycle.py` — backend foundation plan 의 `test_full_cycle.py` 패턴 따름. **read/write round-trip 만 검증**, 실 LLM 호출 X (yt_scriptwriter pytest 가 이미 generation 커버):

- 백엔드 spawn → stage_runs / stage_outputs INSERT
- script.md 가 output/stage2/ 에 생성
- read_script_file 로 읽은 내용 = 디스크 내용
- write_script_file 후 다시 read 시 변경 반영

### 5.4. Manual smoke (자동으로 못 잡는 부분)

- [ ] cmd+3 으로 Stage 2 진입 → New Run sheet
- [ ] BriefPicker 의 Last 5 brief 가 실 DB 데이터
- [ ] [Run] → 좌측 rail Stage 2 위 scanline + skeleton
- [ ] 완료 후 textarea raw md + 좌측 rail 씬 row + 길이 게이지
- [ ] textarea 편집 → 1s 후 status row "auto-saved" + fs 확인
- [ ] SceneRailRow 클릭 → popover → duration_s 변경 → textarea 의 메타 주석 갱신 + 길이 게이지 즉시 갱신
- [ ] Stage 1 의 [Adopt for Stage 2 →] → Stage 2 canvas + brief prefilled
- [ ] **한국어 IME** — textarea 에 한국어 입력 시 조합 중 미완성 글자 정상 (이중 입력 X, 커서 X)
- [ ] 외부 터미널 `yt-scriptwriter <brief>` 실행 → activity feed 등장 + Stage 2 진입 시 결과 표시

---

## 6. 의존성 / 가정 / 위험

### 6.1. 의존성
- **Stage 0/1 plan (worktree 진행중)** 의 다음 산출이 선행 필요:
  - `projects` 테이블 + `runs.project_id` FK
  - `list_stage_runs` / `list_stage_outputs` Tauri command
  - frontend 의 stage rail / activity feed / Stage2 placeholder
  - Stage 1 의 `[Adopt for Stage 2 →]` 가 alert 로라도 존재
- **stage_outputs.type = 'brief'** 컨벤션 — Stage 1 plan 이 brief.json 을 INSERT 할 때 이 type 을 박는지 확인 필요. 다르면 list_recent_briefs SQL 조정.
- **stage_outputs.original_data_json** 안에 brief_id / target_type / target_length_s 가 박혀 있는지 — 없으면 brief.json 직접 read 로 fallback (성능 ↓).

### 6.2. 가정
- yt-scriptwriter 의 stdout JSON-line protocol 이 backend foundation plan 의 contract 그대로 (started / progress / output_saved / completed).
- Stage 2 의 generation 시 cache hit 도 stage-event 로 emit 됨 (cache hit 표시는 Stage 2 의 핵심 사인 중 하나).
- 한국어 IME composition event 가 plain `<textarea>` 에서 의도대로 동작 (macOS Big Sur+ 표준).
- Stage 0/1 plan 이 다음 frontend 시민을 만들어 둠 (없으면 plan 작성 시 추가):
  - `activeStage` signal — 현재 표시되는 stage 이름 ("scriptwriter" 등). cmd+1~7 / stage rail click 이 갱신.
  - `setActiveStage(name)` setter — Stage 1 wiring 에서 사용.
  - 또는 Stage 2 plan 이 새 signal `stage2InitialBrief` 를 도입 (Stage 1 의 [Adopt for Stage 2 →] 가 이 signal 갱신 + activeStage 전환).

### 6.3. 위험 (mitigation 전략)

| 위험 | 영향 | 완화 |
|---|---|---|
| stage_outputs.type / original_data_json 의 contract 가 Stage 1 plan 에서 다르게 결정됨 | list_recent_briefs SQL 깨짐 | plan 작성 시 worktree 의 Stage 1 plan 을 정확히 읽고 SQL 맞춤. 안 되면 brief.json 직접 read fallback |
| 한국어 IME 가 textarea 에서 미묘한 버그 (composition 중 onInput 발화 시점) | auto-save 가 미완성 한글 저장 → 사용자 체감 X 다행, 그러나 race | manual smoke 1차 + 발견 시 onCompositionEnd 로 onInput 가드 |
| 사용자가 textarea 에서 마크다운 형식을 깨뜨림 (예: ## Scene N 헤더 삭제) | parseScript 가 partial 또는 빈 scenes → SceneRail 비어 보임 | 4.3 의 partial parse 로 회복 가능. textarea 본문은 라이브 그대로 보존됨 |
| auto-save 가 사용자 의도와 무관하게 매번 fs write — 디스크 활동 ↑ | macOS SSD 에서 무시할 수준 | debounce 1s + 같은 내용일 때 skip (dirty check) |

---

## 7. 후속 plan 으로 넘기는 항목 (Out of scope)

이번 plan 이 *의도적으로* 빼는 것 — Stage 2 의 다음 plan 이 이어서 처리:

- Scene reorder (drag + 우클릭 menu)
- cmd+J / cmd+Shift+J navigation
- Length-over guard (Send 가 placeholder 라 v1 에 무의미)
- Regenerate (yt-scriptwriter --no-cache 재실행)
- Send to 3·4·7 fan-out sheet 실 동작 (Stage 3/4/7 UI 가 도착한 후)
- CodeMirror 6 마이그레이션 (한국어 IME 기준 검증 필요)
- meta.json viewer modal
- raw md viewer modal

---

## 8. 성공 기준

이 design 이 plan 으로 변환되어 구현됐을 때 다음 시나리오가 클릭/키보드만으로 동작:

1. Stage 1 에서 brief 검수 후 [Adopt for Stage 2 →] 클릭 → Stage 2 canvas 가 brief prefilled 로 등장.
2. [Run] 클릭 → 30~60s 동안 skeleton + scanline → 완료 후 script.md 가 textarea 에 등장.
3. 좌측 rail 의 씬 row 6~8개가 duration 막대와 함께 노출. row 클릭 시 popover 로 메타 편집 가능.
4. 본문 textarea 에서 한국어 자유 편집. 1s 후 자동 저장. 다른 stage 갔다 와도 마지막 상태 유지.
5. 외부 터미널에서 `yt-scriptwriter` 돌려도 activity feed 에 등장.
6. 모든 에러 (Claude CLI 미설치, format error, save 실패) 가 brick box 또는 amber 텍스트로 사용자에게 보임 — 작업 손실 없음.
