# Stage 1 Brief 피드백 / 편집 — Design Spec

**Status:** Approved (brainstorming 산출). 구현 plan 은 별도 (`docs/superpowers/plans/2026-05-10-stage1-feedback-edit.md`, 후속 작성).

**Goal:** Stage 1 의 brief.json 결과를 사용자가 (a) 텍스트 필드를 인라인으로 직접 수정하거나 (b) 자연어 instructions 로 새 버전을 재생성해서, 마음에 드는 버전을 골라 Stage 2 로 인계할 수 있게 한다. 현재는 "전체 다시 돌리거나" "그대로 받아들이거나" 두 옵션밖에 없음.

**Scope:** MVP.
- 포함:
  - BriefPanel 좌측 세로 timeline rail (V1 ~ Vn) + active 마킹 + 클릭 시 active 전환
  - timeline 맨 위 inline compose (자연어 instructions → 새 버전 재생성)
  - BriefPanel 의 텍스트 필드 클릭 → contenteditable → 저장 (active 버전 덮어쓰기)
  - 5단계 LIFO undo (⌘Z) — 직접 편집에 한해
  - CLI `--regenerate-instructions "..."` 모드 + Tauri commands 3종
- 제외 (다음 plan):
  - 비텍스트 필드 편집 (duration_s, target_length_seconds, target_type)
  - 배열 add/delete (alternatives, structure rows, key_talking_points)
  - 좌측 PatternsPanel 편집 — 지금은 read-only 그대로
  - 버전 간 diff view, 버전별 prompt history 패널

**Non-goals (영구 제외):**
- WYSIWYG / 마크다운 위지윅 — contenteditable 평문만
- 버전 무한 누적 후 GC — 디스크 한계 신경 안 씀 (한 brief ≈ 수 KB)
- streaming 재생성 progress — 기존 stage spawn 패턴 (started/output_saved/completed event) 그대로

**참조:**
- `frontend/src/components/stage1/Stage1Canvas.tsx` (350L) — 현재 진입점
- `frontend/src/components/stage1/BriefPanel.tsx` (455L) — 재구성 대상
- `src/yt_benchmarker/cli.py:cli` (288L) + `pass2_brief.py:generate_brief`
- `db/migrations/0001_init.sql` — `stage_outputs` 의 `edited_data_json` / `user_edited` / `status` 컬럼 활용
- 기존 design doc 양식: `docs/superpowers/specs/2026-05-09-stage2-ui-design.md`

---

## 1. Architecture

### 1.1. 한 줄 요약
**DB 스키마 변경 0건.** `stage_outputs.status` 의 enum 값으로 `'active'` / `'inactive'` 를 활용해 다중 버전을 표현. 자연어 재생성은 기존 stage spawn 패턴 (`spawn_stage_run`) 으로 yt-benchmarker CLI 의 신규 `--regenerate-instructions` 모드 호출. 직접 편집은 Tauri command 한 개로 파일 + DB 동시 patch.

### 1.2. 4-레이어 변경 요약

| 레이어 | 변경 |
|---|---|
| **CLI** (`yt_benchmarker`) | `--regenerate-instructions "<text>"` flag 추가, `pass2_brief.generate_brief(..., instructions=)` 인자 추가, output 파일명 suffix `_v{N}` 지원 |
| **DB** | 스키마 변경 없음. `stage_outputs.status` 가 `'active'` / `'inactive'` 도 가질 수 있음을 코드/문서로 명시 |
| **Tauri** | `regenerate_brief`, `set_active_brief`, `save_brief_edits` command 3종 신규 |
| **Frontend** | `BriefPanel` 2-col 재구성 + `BriefVersionRail` / `BriefVersionCompose` / `EditableText` / `useUndoStack` 신규 |

### 1.3. 데이터 흐름 — 자연어 재생성

```
[사용자] timeline 맨 위 compose 칸 click
        → textarea 펼침
[사용자] "hook 좀 더 도발적으로" 입력 + Generate
        → invoke regenerate_brief({ runId, instructions })
[Tauri]  spawn_stage_run(stage="benchmarker",
                         args=[stage0_json,
                               "--skip-pass1",
                               "--regenerate-instructions", "<text>",
                               "--brief-version-suffix", "v2"])
[CLI]    Pass 1 skip → patterns.json 재사용
        → generate_brief(patterns, candidates, source_query,
                         instructions="<text>")
        → brief_v2.json 저장 (output dir 안에)
        → emit_output_saved(output_type="brief", file_path=".../brief_v2.json")
[Tauri]  stdout_reader 가 output_saved event 수신
        → stage_outputs INSERT (status='active',
                                user_edited=0,
                                file_path=".../brief_v2.json",
                                original_data_json=<file 내용>)
        → 같은 stage_run_id 의 기존 active brief row 들을 status='inactive' 로 UPDATE
[Frontend]
        ActivityFeed event 수신 → Stage1Canvas 가 listStageOutputs 재조회
        → BriefVersionRail 에 V2 가 active 로 합류
```

### 1.4. 데이터 흐름 — 직접 편집

```
[사용자] BriefPanel 의 title_primary 클릭
        → EditableText 가 contenteditable 모드
[사용자] "..." 수정 후 blur 또는 ⌘↵
        → useUndoStack.push({ outputId, fieldPath: "video_proposal.title_primary",
                              prev: "이전 값" })
        → invoke save_brief_edits({ outputId, fieldPath, value })
[Tauri]  active brief row 조회
        → 파일 read → JSON path patch → write 동기화
        → stage_outputs UPDATE
            edited_data_json = <patched json>
            user_edited = 1
[Frontend]
        낙관적 업데이트는 이미 EditableText 안에서 완료
        → 실패 시 prev 로 rollback + 토스트
```

### 1.5. 데이터 흐름 — Undo

```
[사용자] ⌘Z
        → useUndoStack.pop() → { outputId, fieldPath, prev }
        → invoke save_brief_edits({ outputId, fieldPath, value: prev })
        → BriefPanel re-render
        → 이 undo 자체는 stack 에 push 안 함 (Cmd+Shift+Z redo 는 out-of-scope)
```

### 1.6. 데이터 흐름 — Active 전환

```
[사용자] timeline 의 V1 click
        → invoke set_active_brief({ stageRunId, outputId: V1.id })
[Tauri]  stage_outputs UPDATE
            SET status='inactive' WHERE stage_run_id=? AND output_type='brief'
            SET status='active' WHERE id=?
[Frontend]
        Stage1Canvas 재조회 → BriefPanel 우측이 V1 내용으로 swap
```

### 1.7. 데이터 흐름 — Adopt → Stage 2

기존과 동일. 단, `Stage1Canvas` 의 `briefOut` 선택 로직이 바뀐다:

```ts
// 이전
const briefOut = outs.find(o => o.output_type === "brief");

// 이후
const briefOut =
  outs.find(o => o.output_type === "brief" && o.status === "active") ??
  outs.filter(o => o.output_type === "brief").sort((a,b) => b.id - a.id)[0];
```

마이그레이션이 없으므로 기존 brief row 는 status='ready' (default) 인 채로 존재. fallback `sort((a,b) => b.id - a.id)[0]` 가 그 케이스를 잡는다.

### 1.8. 핵심 invariant

- **stage_outputs row N개 = 버전 N개.** active 는 동시에 정확히 1개 (혹은 0개 — 마이그레이션 안 된 기존 데이터).
- **edit 와 regenerate 는 독립.** regenerate 는 항상 새 row, edit 는 항상 active row 에 in-place.
- **regenerate 의 base 는 "현재 active 의 (edited 가 있으면) edited, 없으면 original".** 즉 사용자가 직접 편집한 결과가 다음 재생성의 컨텍스트로 들어감 (의도된 동작).
- **patterns.json 은 항상 V1 시점에 만들어진 그것.** regenerate 는 Pass 1 을 안 돌린다.

---

## 2. Components

### 2.1. 신규

- `frontend/src/views/common/EditableText.tsx`
  - props: `value: string`, `onSave: (next: string) => void`, `multiline?: boolean`, `placeholder?: string`
  - 기본은 `<span>` 으로 렌더, click 시 `<textarea>` (multiline) 또는 `<input>` 로 전환
  - blur 또는 ⌘↵ → onSave; Esc → 취소 (원래 값 복원)
  - 변경 없으면 onSave 안 부름

- `frontend/src/views/common/useUndoStack.ts`
  - `useUndoStack<T>({ capacity = 5 })` → `{ push(entry: T), pop(): T | undefined, size(): number, clear() }`
  - LIFO. capacity 초과 시 oldest drop
  - 글로벌 ⌘Z 핸들러는 Stage1Canvas 가 `createEffect` 로 등록 (다른 stage 와 충돌 방지)

- `frontend/src/components/stage1/BriefVersionRail.tsx`
  - props: `versions: BriefVersion[]`, `activeId: number`, `onSelect: (id) => void`, `composeSlot: JSX.Element`
  - 좌측 60-80px 세로 column. composeSlot 이 맨 위, 그 아래 V{N} … V1 (최신이 위)
  - active 칩에 amber underline (현재 디자인 시스템과 통일)
  - 각 칩 hover 시 mini tooltip: 생성 시각 + (있으면) prompt 첫 줄

- `frontend/src/components/stage1/BriefVersionCompose.tsx`
  - props: `disabled: boolean`, `inflight: boolean`, `error: string | null`, `onSubmit: (instructions) => void`
  - state: `expanded: boolean`
  - collapsed: `+ 채팅으로 새 버전` placeholder card
  - expanded: textarea + Generate 버튼 + Cancel(접기)
  - inflight: textarea 자리에 "drafting V{N+1}…" + spinner + (옵션) cancel
  - error: 빨간 테두리 + 메시지 + Retry / Dismiss

### 2.2. 수정

- `frontend/src/components/stage1/BriefPanel.tsx`
  - 외곽을 2-col grid (`80px 1fr`) 로. 좌측은 `<BriefVersionRail/>`, 우측이 기존 content
  - 모든 텍스트 필드를 `<EditableText/>` 로 교체:
    - `video_proposal.title_primary` (multiline=false)
    - `video_proposal.title_alternatives[i]` (multiline=false, i 별 path)
    - `video_proposal.hook_first_5s` (multiline=true)
    - `structure[i].section`, `structure[i].content` (multiline=true for content)
    - `key_talking_points[i]` (multiline=true)
  - `onSave` 가 부모 (Stage1Canvas) 의 `saveBriefField(outputId, fieldPath, value)` 콜백 호출

- `frontend/src/components/stage1/Stage1Canvas.tsx`
  - resource 가 `briefVersions: BriefVersion[]` + `activeBrief: BriefVersion | null` 반환하도록 확장
  - 기존 `briefError` / `briefOutput` 은 active 기준으로 산출
  - `regenerateBrief(instructions)` / `selectBrief(outputId)` / `saveBriefField(outputId, fieldPath, value)` 콜백 추가
  - useUndoStack 인스턴스 보유 + ⌘Z 글로벌 핸들러
  - 진행 중 spawn 의 stage_run 은 폴링으로 감지 (기존 ActivityFeed 와 같은 메커니즘)

- `frontend/src/api/commands.ts` + `__tests__/commands.test.ts`
  - `regenerateBrief(args: { runId: number; instructions: string }): Promise<number>` (신규 stageRunId)
  - `setActiveBrief(args: { stageRunId: number; outputId: number }): Promise<void>`
  - `saveBriefEdits(args: { outputId: number; fieldPath: string; value: string }): Promise<void>`

- `src-tauri/src/commands.rs` + `lib.rs` invoke_handler
  - 위 3개 command 구현
  - `save_brief_edits`: 파일 read → `serde_json::Value` 로 path patch → write → DB UPDATE
  - `set_active_brief`: 단일 트랜잭션으로 inactive 일괄 + active 1개

- `src/yt_benchmarker/cli.py`
  - `--regenerate-instructions <text>` flag 추가 — `--skip-pass1` 자동 활성화 (단독으로 못 쓰면 에러)
  - `--brief-version-suffix <str>` flag 추가 — output 파일명 `brief_<suffix>.json` 으로 저장

- `src/yt_benchmarker/pass2_brief.py`
  - `generate_brief(..., instructions: str | None = None)` 인자 추가
  - `_build_prompt` 가 instructions 가 있을 때 prompt 끝에 `## 사용자 추가 지시사항\n\n<text>\n\n` block 주입

- `src/yt_benchmarker/output.py`
  - `save_results(..., brief_filename_suffix: str | None = None)` — 'brief.json' / 'brief.md' 의 stem 에 suffix 적용

- `src/yt_benchmarker/prompts/pass2_user.md.tmpl`
  - 변경 없음 — instructions 는 prompt 빌더에서 외부 append

---

## 3. Data Model

### 3.1. DB

```sql
-- 변경 없음. 기존 0001_init.sql 의 stage_outputs 를 그대로 사용.
-- status 컬럼의 enum 값에 'active' / 'inactive' 가 추가됨을 코드 주석으로 명시.
-- 기존 default 'ready' row 들은 fallback (1.7) 으로 처리.
```

| 컬럼 | 본 feature 에서의 의미 |
|---|---|
| `id` | brief 버전 식별자 (V1=가장 작은 id, Vn=가장 큰 id) |
| `stage_run_id` | 한 Stage 1 실행 (Pass 1 + 첫 Pass 2). regenerate 도 같은 stage_run_id 에 소속 |
| `output_type='brief'` | 필터링 키 |
| `original_data_json` | Claude 가 막 만든 JSON 원본 (편집 전) |
| `edited_data_json` | 사용자가 직접 편집한 결과 (NULL if 편집 안 함) |
| `user_edited` | 0 = 안 건드림, 1 = 직접 편집됨 |
| `file_path` | brief_v{N}.json (또는 V1 의 경우 brief.json) |
| `status` | `'active'` (정확히 1개) / `'inactive'` / `'ready'`(레거시) |
| `created_at` | 정렬용 |

### 3.2. 파일

```
~/.../<run_dir>/
├── patterns.json          # V1 시점에 1번만 만들어짐, 재생성 안 됨
├── brief.json             # V1 (기존 동작 유지)
├── brief.md               # V1 (기존 동작 유지)
├── brief_v2.json          # 자연어 재생성 결과
├── brief_v3.json
├── meta.json
└── inputs/
    ├── transcripts.json
    └── comments.json
```

### 3.3. fieldPath 컨벤션

`save_brief_edits` 의 `fieldPath` 는 dot-notation:

| UI 필드 | fieldPath |
|---|---|
| Title primary | `video_proposal.title_primary` |
| Hook | `video_proposal.hook_first_5s` |
| Alternative i | `video_proposal.title_alternatives[i]` |
| Structure i — section | `structure[i].section` |
| Structure i — content | `structure[i].content` |
| Talking point i | `key_talking_points[i]` |

Tauri 측은 가벼운 path 파서 (split on `.`, `[i]` 인덱스 추출) 로 patch.

---

## 4. UI / UX

### 4.1. 와이어프레임 (idle)

```
┌─ Stage 1 · "주식 초급자 실수" ────────────────────────────────────┐
│ patterns.json · 6 patterns · brief.json     [+ New Run] [↻ Pass 2]│
├─────────┬─────────────────────────────────────────────────────────┤
│ Patterns│ ┌──────┬───────────────────────────────────────────────┐│
│  ...    │ │      │ TITLE — PRIMARY                                ││
│  ...    │ │ [+]  │ "주식 초급자가 가장 먼저 사라지는 이유"        ││
│         │ │      │ ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔(amber)     ││
│         │ │  ·   │                                                ││
│         │ │ V3*  │ ALTERNATIVES (3)                               ││
│         │ │  ·   │  02 "투자 입문, 첫 한 달이 90% 를 결정한다"    ││
│         │ │ V2   │  03 "초보 투자자 실수 BEST 5"                  ││
│         │ │  ·   │  04 ...                                        ││
│         │ │ V1   │                                                ││
│         │ │      │ ▌ HOOK · FIRST 5s                              ││
│         │ │      │   "지금 당장 멈추세요. 주식 시작 전에..."      ││
│         │ │      │                                                ││
│         │ │      │ STRUCTURE                                      ││
│         │ │      │   01 Hook         5s   "지금 당장..."          ││
│         │ │      │   02 Setup       30s   "어떤 실수인지..."      ││
│         │ │      │   ...                                          ││
│         │ └──────┴───────────────────────────────────────────────┘│
│         │ [View patterns.json] [View brief.md]    [Adopt → ⌘↵]  │
└─────────┴─────────────────────────────────────────────────────────┘
```

### 4.2. compose 펼침 / drafting / 완료

```
[+] click          [+] expanded             generating              완료
┌──────┐           ┌──────┐                 ┌──────┐                ┌──────┐
│ [+]  │     →     │ ┌──┐ │                 │ ⏳   │      →         │ V4*  │
│      │           │ │  │ │                 │ V4   │                │  ·   │
│ ·    │           │ └──┘ │                 │ ...  │                │ V3   │
│ V3*  │           │ V3*  │                 │      │                │  ·   │
│ ·    │           │ ·    │                 │      │                │ V2   │
│ V2   │           │ V2   │                 │      │                │ ...  │
└──────┘           └──────┘                 └──────┘                └──────┘
                   ↓ Generate 클릭
                   spawn 시작
```

### 4.3. EditableText 동작 (title 예)

```
read     "주식 초급자가 가장 먼저 사라지는 이유"  ← 클릭 가능 hint (hover 시 amber dotted underline)
edit     ┌──────────────────────────────────────────┐
         │ 주식 초급자가 가장 먼저 사라지는 이유    │  ← input 또는 textarea
         └──────────────────────────────────────────┘
         ⌘↵ save · Esc cancel
saving   동일 input 옆에 (...) spinner
saved    원래 read 모드로 복귀
error    빨간 테두리 + tooltip
```

### 4.4. Undo affordance

- ⌘Z 만 — 메뉴/버튼 없음 (mac native pattern). 토스트 한 번 짧게: "Undo: title primary"
- 5단계 초과 시 ⌘Z 무반응 — 별도 안내 없음 (표준 동작)

### 4.5. Header / Footer 변경

- `+ New Run`, `↻ Re-run Pass 2` 는 그대로. (전자는 Pass 1 부터 처음부터, 후자는 instructions 없는 단순 Pass 2 재생성 — 본 feature 와는 다른 use case)
- `View brief.md` 는 active 버전의 .md 를 연다
- `Adopt & Run Stage 2` 는 active 버전의 file_path 를 사용

---

## 5. Errors / Edge Cases

| 상황 | 처리 |
|---|---|
| Regenerate spawn 실패 (CLI exit != 0) | compose 칸이 'failed' state, "Retry / Dismiss" |
| Regenerate 진행 중 사용자가 다른 V 로 active 토글 | 진행 중 spawn 은 그대로 완료. 완료 후 신규 V 는 timeline 에 합류하되 **status='inactive' 로 insert** (auto-active 안 함). 사용자 의도가 모호하므로 |
| Regenerate 진행 중 사용자가 또 Generate 누름 | 두 번째 호출 button disabled (compose 가 inflight) — 멀티 동시 spawn 막음 |
| 직접 편집 save 실패 | 이전 값으로 rollback + 토스트. undo stack 에는 push 안 됨 (apply 실패) |
| 직접 편집 후 save 진행 중 사용자가 다른 필드 또 편집 | 두 save 가 순차 fire. 같은 fieldPath 에 race 면 마지막 것이 winner. 다른 fieldPath 끼리는 독립 |
| 5단계 초과 undo | oldest drop, 별도 알림 X |
| ⌘Z 반복 → stack 비었음 | 무반응 |
| 직접 편집된 V 를 base 로 regenerate | 의도된 동작. compose 칸에 작은 hint: `현재 V3 (편집됨) 기반` |
| 기존 (마이그레이션 전) brief row → status='ready' | fallback `sort((a,b) => b.id - a.id)[0]` 가 최신 1개를 active 로 간주 |
| Pass 1 도 없는 상태 (run 자체가 없음) | 기존 동작 그대로 — `+ New Run` sheet 가 뜸 |
| 같은 fieldPath 에 빈 문자열 저장 | 허용. Stage 2 가 빈 hook 을 어떻게 처리할지는 Stage 2 의 책임 |
| 아주 긴 instructions (수천 자) | 막지 않음. CLI 의 prompt 빌더가 그대로 받음 |

---

## 6. Testing

### 6.1. CLI (pytest, `src/yt_benchmarker/`)

- `test_pass2_brief_with_instructions` — `generate_brief(..., instructions="x")` 가 prompt 끝에 "## 사용자 추가 지시사항" block + "x" 를 포함
- `test_cli_regenerate_instructions_requires_skip_pass1` — `--regenerate-instructions` 는 `--skip-pass1` 자동 ON 또는 명시적으로 같이 와야 함
- `test_cli_brief_version_suffix_filename` — `--brief-version-suffix v2` → `brief_v2.json` 생성
- `test_cli_regenerate_emits_output_saved` — output_saved event 에 `output_type=brief`, `file_path=...brief_v2.json`

### 6.2. Tauri (cargo test, `src-tauri/`)

- `test_save_brief_edits_patches_file_and_db` — 파일 + edited_data_json 동시 patch, user_edited=1
- `test_save_brief_edits_array_index_path` — `structure[1].content` 같은 인덱스 path 가 정확히 patch
- `test_set_active_brief_single_active_invariant` — 트랜잭션 후 active 정확히 1개
- `test_set_active_brief_unknown_id` — 존재하지 않는 outputId → 에러
- `test_regenerate_brief_invokes_spawn_with_instructions` — spawn args 검증

### 6.3. Frontend (vitest, `frontend/src/`)

- `EditableText.test.tsx` — click → edit, blur → onSave, Esc → cancel, ⌘↵ → onSave, 변경 없으면 onSave 안 부름
- `useUndoStack.test.ts` — push/pop/capacity=5/oldest drop
- `BriefVersionRail.test.tsx` — versions 렌더, active underline, click → onSelect
- `BriefVersionCompose.test.tsx` — collapsed → click expand → textarea, Generate → onSubmit, inflight disable, error retry
- `Stage1Canvas.test.tsx` 확장 — 다중 V outputs fetch, regenerate dispatch (mock api), saveBriefField dispatch, ⌘Z dispatch
- `commands.test.ts` 확장 — 3개 신규 command mock 호출 검증

### 6.4. 수동 검증 (사용자 sign-off 단계)

1. 기존 Stage 1 run 1개 열기 → V1 active, fallback 동작 확인
2. compose 펼쳐 "hook 좀 더 도발적으로" 입력 → V2 생성, V2 active
3. V1 클릭 → V1 active, BriefPanel 우측 swap
4. V2 클릭 → title 클릭 → 편집 → ⌘↵ → 파일 / DB 반영 확인
5. ⌘Z → 이전 title 로 복귀
6. Adopt → Stage 2 가 active V2 로 진행되는지 확인

---

## 7. Implementation Order (writing-plans 단계에서 더 분해)

1. **Backend CLI** — pass2_brief instructions, cli flags, output suffix, pytest
2. **Tauri commands** — save_brief_edits, set_active_brief, regenerate_brief, cargo test
3. **Frontend primitives** — EditableText, useUndoStack + 단위 테스트
4. **Stage1 UI 통합** — BriefVersionRail, BriefVersionCompose, BriefPanel 2-col 재구성, Stage1Canvas 확장
5. **End-to-end 수동 검증** + 메모리 / Stage 1 README 업데이트

---

## 8. Out of Scope (혹은 후속)

- duration_s / target_length_seconds 등 수치 필드 직접 편집
- structure / alternatives / talking_points 의 row 추가/삭제 (현재는 자연어 재생성으로만 가능)
- Cmd+Shift+Z (redo)
- 버전 간 diff view
- 버전별 prompt history 시각화 (현재는 hover tooltip 1줄만)
- patterns.json 직접 편집 (좌측 PatternsPanel 은 read-only 유지)
- streaming regenerate progress
- 같은 stage_run 안의 brief 버전 GC
- 다른 stage (Stage 2 script, Stage 4 storyboard 등) 로의 동일 패턴 확장 — 본 feature 가 정착하면 별도 plan 으로 검토
- `brief_v{N}.md` (사람이 읽기용 markdown) 자동 동시 생성 — V1 만 .md 가 존재. 필요 시 후속
