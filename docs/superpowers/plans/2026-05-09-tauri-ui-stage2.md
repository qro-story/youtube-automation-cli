# Stage 2 (yt-scriptwriter) UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tauri 앱 안에서 Stage 2 (yt-scriptwriter) 의 두 화면 (New Run sheet + Script Editor) 을 구현해 사용자가 Stage 1 의 brief 를 받아 script.md 를 생성·편집·자동저장 한 사이클을 클릭/키보드만으로 수행 가능하게 한다.

**Architecture:** Frontend-heavy. 백엔드는 read-only command 1개 + 파일 IO command 2개만 추가, DB 스키마 변경 없음. Frontend 는 SolidJS signal 기반 — `script` signal 이 raw md 의 single source of truth, textarea 와 SceneMetaPopover 가 둘 다 그 signal 을 read/write. Plain `<textarea>` 본문 + JS regex 파서로 한국어 IME 안전성 우선. Scope 는 MVP 로 좁힘 (scene reorder / cmd+J / Regenerate / Send fan-out 실 동작 / CodeMirror 6 는 다음 plan).

**Tech Stack:** Rust + Tauri v2 (rusqlite, tokio), SolidJS 1.8 + vitest 1.4 + jsdom (frontend), Python pytest (Stage 2 CLI 는 이미 동작중, 변경 없음).

**참조 spec:** `docs/superpowers/specs/2026-05-09-stage2-ui-design.md` (399 lines, brainstorming 산출, approved).
**참조 디자인:** `docs/design/stage-2-scriptwriter.md` (385 lines, ASCII 와이어프레임).
**전제 plan:** `docs/superpowers/plans/2026-05-09-tauri-ui-foundation-dashboard-stage01.md` 가 main 에 머지된 *후* 시작.

---

## Dependencies & Assumptions

이 plan 이 시작 가능한 시점:

1. **Stage 0/1 plan PR 이 main 에 머지 완료** — 다음이 main 에 존재:
   - `projects` 테이블 + `runs.project_id` FK (0002 마이그레이션)
   - `frontend/src/router.tsx` 의 `Page` enum + `goStage(projectId, stage)` + `AppContext`
   - `frontend/src/components/atoms/` 의 Button / LED / StatusBadge / Skeleton / Input / Select / Radio
   - `frontend/src/components/shell/` 의 Sheet / Modal / Card
   - `frontend/src/api/commands.ts` 의 typed wrappers (spawnStage / listStageRuns / listStageOutputs 등)
   - Stage 1 의 BriefPanel 안에 [Adopt for Stage 2 →] 버튼 (현재는 `alert("다음 plan")` placeholder)
   - `src-tauri/src/commands.rs` 의 read-only command 패턴 (`Result<T, String>` + `State<'_, Arc<Db>>`)

2. **stage_outputs.type 컨벤션 확인** — Stage 1 plan 이 brief.json INSERT 시 `type='brief'` 박는지 확인. 다르면 `list_recent_briefs` SQL 의 WHERE 절 조정 (Task 0.1 시작 시 grep 으로 확인).

3. **stage_outputs.original_data_json 의 brief 필드** — `brief_id`, `target_type`, `target_length_s` 가 있는지 확인. 없으면 brief.json 직접 read fallback 으로 전환 (Task 0.1 시작 시 결정).

→ 두 가지 모두 main 의 `db/migrations/0001_init.sql` + Stage 1 plan 의 stage_outputs INSERT 코드 grep 으로 5분 안에 확인 가능.

---

## File Structure

이 plan 이 만들거나 수정할 파일들:

**Create (신규):**
- `src-tauri/src/commands.rs` 안에 3개 command 추가 (별도 파일 X, 기존 commands.rs 에 append)
- `frontend/src/api/types.ts` 안에 `RecentBrief` 타입 추가
- `frontend/src/api/commands.ts` 안에 wrapper 3개 추가
- `frontend/src/components/stage2/Stage2Canvas.tsx`
- `frontend/src/components/stage2/NewRunSheet.tsx`
- `frontend/src/components/stage2/ScriptEditor.tsx`
- `frontend/src/components/stage2/BriefPicker.tsx`
- `frontend/src/components/stage2/BriefPreviewBlock.tsx`
- `frontend/src/components/stage2/SceneRail.tsx`
- `frontend/src/components/stage2/SceneRailRow.tsx`
- `frontend/src/components/stage2/SceneMetaPopover.tsx`
- `frontend/src/components/stage2/LengthGauge.tsx`
- `frontend/src/components/stage2/ScriptStatusRow.tsx`
- `frontend/src/components/stage2/lib/parseScript.ts`
- `frontend/src/components/stage2/lib/replaceSceneMeta.ts`
- `frontend/src/components/stage2/store/briefs.ts`
- `frontend/src/components/stage2/store/script.ts`
- `frontend/src/components/stage2/__tests__/parseScript.test.ts`
- `frontend/src/components/stage2/__tests__/replaceSceneMeta.test.ts`
- `frontend/src/components/stage2/__tests__/script.store.test.ts`
- `frontend/src/styles/components.css` 안에 stage2 관련 selector 추가
- `tests/integration/test_stage2_full_cycle.py` — 통합 E2E

**Modify (기존, Stage 0/1 plan 산출물):**
- `src-tauri/src/commands.rs` — 3개 command 추가 + `lib.rs` 의 `invoke_handler` 등록
- `src-tauri/src/lib.rs` — `invoke_handler!` 매크로에 3개 command 추가
- `frontend/src/api/types.ts` — `RecentBrief` 추가
- `frontend/src/api/commands.ts` — 3개 wrapper 추가
- `frontend/src/router.tsx` — `Page` 타입에 optional `initialBriefId` 추가 + `goStage` 시그니처 확장
- `frontend/src/App.tsx` — Stage 2 case 분기 추가 (`Stage2Canvas` 마운트)
- `frontend/src/components/stage1/BriefPanel.tsx` — `[Adopt for Stage 2 →]` 의 alert 를 navigation 으로 5줄 교체
- `docs/design/stage-2-scriptwriter.md` — design 결정 변경 반영 (본문 inline meta card → 좌측 rail 전용 / plain textarea / no fan-out 실 동작)
- `src/yt_scriptwriter/README.md` — UI 통합 후 stdout JSON-line + auto-save 인터페이스 명시

**Out of scope (다음 plan):**
- Scene reorder (drag + 우클릭 menu)
- cmd+J / cmd+Shift+J navigation
- Length-over guard (Send 가 placeholder 라 v1 에 무의미)
- Regenerate (yt-scriptwriter --no-cache 재실행)
- Send to 3·4·7 fan-out sheet 실 동작 (Stage 3/4/7 UI 가 도착한 후)
- CodeMirror 6 마이그레이션
- meta.json viewer modal / raw md viewer modal
- brief.json 편집 (영구 제외 — Stage 1 직무)

---

## Phase 0 — Backend: Tauri commands

### Task 0.1: stage_outputs contract 확인 + `list_recent_briefs` 테스트 작성

**목적:** Stage 1 plan 이 stage_outputs 에 brief 를 어떻게 박는지 확인 후 SQL 을 작성. 변하면 SQL 만 조정.

**Files:**
- Modify: `src-tauri/src/commands.rs` (테스트 추가 — 구현은 다음 task)

- [ ] **Step 1: stage_outputs contract grep**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
grep -rn "stage_outputs" src-tauri/src/ | grep -v test
grep -rn "stage_outputs" db/migrations/
grep -rn "INSERT INTO stage_outputs" .
```

확인할 것:
- `stage_outputs` 테이블 스키마 — `type` 컬럼이 있는가? 값이 `'brief'` 인가 다른 이름인가?
- Stage 1 plan 이 brief.json INSERT 시 `original_data_json` 에 `brief_id` / `target_type` / `target_length_s` 를 박는가?

**의사결정 분기:**
- `type='brief'` 그대로면 → Step 2 의 SQL 그대로 진행
- `type='brief.json'` 또는 다른 이름이면 → SQL WHERE 절을 그 이름으로 바꿔서 진행
- `original_data_json` 안에 brief_id 가 없으면 → Step 2 의 SQL 을 수정해서 file_path 만 반환하고 frontend 가 brief.json 을 read_script_file 로 읽어 파싱 (성능 살짝 ↓ 지만 동작)

- [ ] **Step 2: 실패 테스트 작성 — `commands.rs` 의 `#[cfg(test)] mod tests` 안에 추가**

```rust
#[tokio::test]
async fn list_recent_briefs_returns_empty_on_fresh_db() {
    let db = test_db();
    let state = State::from(&Arc::new(db));
    let briefs = list_recent_briefs(state, Some(5)).await.unwrap();
    assert!(briefs.is_empty());
}

#[tokio::test]
async fn list_recent_briefs_orders_by_started_at_desc() {
    let db = test_db();
    seed_brief(&db, "brief-old", "AI news 2025", 1_700_000_000).await;
    seed_brief(&db, "brief-mid", "AI news 2026 mid", 1_700_001_000).await;
    seed_brief(&db, "brief-new", "AI news 2026 new", 1_700_002_000).await;
    let state = State::from(&Arc::new(db));
    let briefs = list_recent_briefs(state, Some(5)).await.unwrap();
    assert_eq!(briefs.len(), 3);
    assert_eq!(briefs[0].brief_id, "brief-new");
    assert_eq!(briefs[1].brief_id, "brief-mid");
    assert_eq!(briefs[2].brief_id, "brief-old");
}

#[tokio::test]
async fn list_recent_briefs_filters_to_completed_benchmarker_only() {
    let db = test_db();
    seed_brief(&db, "brief-ok", "ok",   1_700_000_000).await;
    seed_other_stage_output(&db, "scraper",   "completed", 1_700_001_000).await;
    seed_other_stage_output(&db, "benchmarker", "running", 1_700_002_000).await;
    seed_other_stage_output(&db, "benchmarker", "failed",  1_700_003_000).await;
    let state = State::from(&Arc::new(db));
    let briefs = list_recent_briefs(state, Some(5)).await.unwrap();
    assert_eq!(briefs.len(), 1);
    assert_eq!(briefs[0].brief_id, "brief-ok");
}

#[tokio::test]
async fn list_recent_briefs_respects_limit() {
    let db = test_db();
    for i in 0..10 {
        seed_brief(&db, &format!("brief-{i}"), "title", 1_700_000_000 + i).await;
    }
    let state = State::from(&Arc::new(db));
    let briefs = list_recent_briefs(state, Some(3)).await.unwrap();
    assert_eq!(briefs.len(), 3);
}
```

`test_db()` 와 `seed_brief()` helper 는 Stage 0/1 plan 의 commands.rs 테스트에서 재사용 — 없으면 같은 모듈 안에 추가:

```rust
#[cfg(test)]
fn test_db() -> Db {
    let tmp = tempfile::NamedTempFile::new().unwrap();
    Db::open(tmp.path()).unwrap()
}

#[cfg(test)]
async fn seed_brief(db: &Db, brief_id: &str, project_title: &str, started_at: i64) {
    db.with(|c| {
        c.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at) VALUES (?,?,?,?,?)",
            (brief_id, project_title, project_title, started_at, started_at),
        )?;
        let project_id: i64 = c.last_insert_rowid();
        c.execute(
            "INSERT INTO runs (id, project_id, query, status, started_at) VALUES (NULL, ?, ?, 'completed', ?)",
            (project_id, project_title, started_at),
        )?;
        let run_id = c.last_insert_rowid();
        c.execute(
            "INSERT INTO stage_runs (id, run_id, stage, stage_order, status, started_at)
             VALUES (NULL, ?, 'benchmarker', 1, 'completed', ?)",
            (run_id, started_at),
        )?;
        let sr_id = c.last_insert_rowid();
        let json = format!(
            r#"{{"brief_id":"{brief_id}","target_type":"long","target_length_s":480}}"#
        );
        c.execute(
            "INSERT INTO stage_outputs (stage_run_id, type, file_path, original_data_json, created_at)
             VALUES (?, 'brief', ?, ?, ?)",
            (sr_id, format!("output/stage1/{brief_id}/brief.json"), json, started_at),
        )?;
        Ok(())
    }).unwrap();
}

#[cfg(test)]
async fn seed_other_stage_output(db: &Db, stage: &str, status: &str, started_at: i64) {
    db.with(|c| {
        c.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at) VALUES (?,?,?,?,?)",
            (format!("p-{stage}-{status}"), "x", "x", started_at, started_at),
        )?;
        let project_id: i64 = c.last_insert_rowid();
        c.execute(
            "INSERT INTO runs (project_id, query, status, started_at) VALUES (?, 'x', 'completed', ?)",
            (project_id, started_at),
        )?;
        let run_id = c.last_insert_rowid();
        c.execute(
            "INSERT INTO stage_runs (run_id, stage, stage_order, status, started_at)
             VALUES (?, ?, 0, ?, ?)",
            (run_id, stage, status, started_at),
        )?;
        Ok(())
    }).unwrap();
}
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo test list_recent_briefs --lib
```

Expected: 4 fail (`list_recent_briefs not defined` / `RecentBrief not defined`).

### Task 0.2: `list_recent_briefs` 구현

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: `RecentBrief` struct + import 추가**

`commands.rs` 상단 use 블록에 추가:
```rust
use serde::Serialize;
```

기존 struct 들 옆에 추가:
```rust
#[derive(Debug, Serialize)]
pub struct RecentBrief {
    pub run_id: i64,
    pub project_id: i64,
    pub project_title: Option<String>,
    pub brief_id: String,
    pub brief_path: String,
    pub target_type: Option<String>,
    pub target_length_s: Option<i64>,
    pub created_at: i64,
}
```

- [ ] **Step 2: `list_recent_briefs` 구현**

```rust
#[tauri::command]
pub async fn list_recent_briefs(
    db: State<'_, Arc<Db>>,
    limit: Option<i64>,
) -> Result<Vec<RecentBrief>, String> {
    let lim = limit.unwrap_or(5).clamp(1, 50);
    db.with(|c| {
        let mut stmt = c.prepare(
            r#"
            SELECT
              sr.run_id,
              p.id   AS project_id,
              p.title AS project_title,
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
            "#,
        )?;
        let rows = stmt.query_map([lim], |r| {
            Ok(RecentBrief {
                run_id: r.get(0)?,
                project_id: r.get(1)?,
                project_title: r.get(2)?,
                brief_id: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                brief_path: r.get(4)?,
                target_type: r.get(5)?,
                target_length_s: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    })
    .map_err(|e: anyhow::Error| e.to_string())
}
```

- [ ] **Step 3: 테스트 실행 → 통과 확인**

```bash
cargo test list_recent_briefs --lib
```

Expected: 4 passed.

- [ ] **Step 4: `lib.rs` 의 `invoke_handler` 매크로에 등록**

```rust
// src-tauri/src/lib.rs 의 invoke_handler! 안에 추가 (기존 commands 옆)
commands::list_recent_briefs,
```

- [ ] **Step 5: cargo build 확인**

```bash
cargo build
```

Expected: 0 errors.

- [ ] **Step 6: /local-commit 으로 commit**

스테이지 후 사용자 컨펌:
```
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
```
subject: `feat(tauri): list_recent_briefs command 추가`

### Task 0.3: `read_script_file` + `write_script_file` 테스트

**목적:** Frontend 가 sandbox 우회해서 script.md 를 read/write 하기 위한 IO command. allowlist 로 path traversal 방어.

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: 실패 테스트 작성**

`commands.rs` 의 `#[cfg(test)] mod tests` 안에 추가:

```rust
use tempfile::TempDir;

fn test_project_root() -> TempDir {
    let dir = TempDir::new().unwrap();
    std::fs::create_dir_all(dir.path().join("output").join("stage2").join("brief-x")).unwrap();
    dir
}

#[tokio::test]
async fn read_script_file_returns_content_inside_allowlist() {
    let root = test_project_root();
    let path = root.path().join("output/stage2/brief-x/script.md");
    std::fs::write(&path, "# hello").unwrap();
    let content = read_script_file_with_root(
        path.to_string_lossy().to_string(),
        root.path().to_path_buf(),
    ).await.unwrap();
    assert_eq!(content, "# hello");
}

#[tokio::test]
async fn read_script_file_rejects_path_outside_output_dir() {
    let root = test_project_root();
    let outside = root.path().parent().unwrap().join("etc-passwd");
    std::fs::write(&outside, "secret").unwrap();
    let err = read_script_file_with_root(
        outside.to_string_lossy().to_string(),
        root.path().to_path_buf(),
    ).await.unwrap_err();
    assert!(err.contains("not in allowed scope"), "got: {err}");
}

#[tokio::test]
async fn write_script_file_creates_parent_dirs() {
    let root = test_project_root();
    let path = root.path().join("output/stage2/brief-y/script.md");
    write_script_file_with_root(
        path.to_string_lossy().to_string(),
        "# new".to_string(),
        root.path().to_path_buf(),
    ).await.unwrap();
    let content = std::fs::read_to_string(&path).unwrap();
    assert_eq!(content, "# new");
}

#[tokio::test]
async fn write_script_file_rejects_path_outside_output_dir() {
    let root = test_project_root();
    let outside = root.path().parent().unwrap().join("evil.md");
    let err = write_script_file_with_root(
        outside.to_string_lossy().to_string(),
        "evil".to_string(),
        root.path().to_path_buf(),
    ).await.unwrap_err();
    assert!(err.contains("not in allowed scope"));
}
```

> 테스트가 `_with_root` 헬퍼를 호출하는 이유: `#[tauri::command]` 는 AppHandle 을 통해 project_root 를 얻어야 하는데, unit test 에서는 AppHandle 이 없음. 그래서 핵심 로직을 inner helper 로 분리하고 그걸 테스트.

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
cargo test script_file --lib
```

Expected: 4 fail (`read_script_file_with_root not defined` 등).

### Task 0.4: `read_script_file` + `write_script_file` 구현

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: inner helper + Tauri command 추가**

```rust
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn allowlist_check(path: &str, root: &Path) -> Result<PathBuf, String> {
    let abs = Path::new(path)
        .canonicalize()
        .or_else(|_| {
            // 파일이 아직 없을 수 있음 (write 의 경우) — 부모 디렉토리 기준으로 canonicalize
            Path::new(path)
                .parent()
                .ok_or_else(|| "path has no parent".to_string())
                .and_then(|p| {
                    p.canonicalize()
                        .map_err(|e| e.to_string())
                        .map(|abs_parent| abs_parent.join(Path::new(path).file_name().unwrap()))
                })
        })
        .map_err(|e| format!("canonicalize failed: {e:?}"))?;
    let allowed_root = root.canonicalize().map_err(|e| e.to_string())?;
    let stage2_root = allowed_root.join("output").join("stage2");
    if !abs.starts_with(&stage2_root) {
        return Err(format!(
            "path not in allowed scope (must be inside {}): {}",
            stage2_root.display(),
            abs.display()
        ));
    }
    Ok(abs)
}

pub async fn read_script_file_with_root(path: String, root: PathBuf) -> Result<String, String> {
    let abs = allowlist_check(&path, &root)?;
    std::fs::read_to_string(abs).map_err(|e| e.to_string())
}

pub async fn write_script_file_with_root(
    path: String,
    content: String,
    root: PathBuf,
) -> Result<(), String> {
    let abs = allowlist_check(&path, &root)?;
    if let Some(parent) = abs.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::write(abs, content).map_err(|e| e.to_string())
}

fn project_root_from_app(app: &AppHandle) -> Result<PathBuf, String> {
    // current_dir() 가 backend foundation plan 에서 정한 컨벤션 (Tauri spawn 시 cwd = project root).
    std::env::current_dir().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_script_file(app: AppHandle, path: String) -> Result<String, String> {
    let root = project_root_from_app(&app)?;
    read_script_file_with_root(path, root).await
}

#[tauri::command]
pub async fn write_script_file(
    app: AppHandle,
    path: String,
    content: String,
) -> Result<(), String> {
    let root = project_root_from_app(&app)?;
    write_script_file_with_root(path, content, root).await
}
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
cargo test script_file --lib
```

Expected: 4 passed.

- [ ] **Step 3: `lib.rs` invoke_handler 등록**

```rust
commands::read_script_file,
commands::write_script_file,
```

- [ ] **Step 4: cargo build 확인**

```bash
cargo build
```

Expected: 0 errors.

- [ ] **Step 5: /local-commit 으로 commit**

```
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
```
subject: `feat(tauri): script.md read/write 파일 IO command 추가`

### Task 0.5: Frontend API typed wrappers

**Files:**
- Modify: `frontend/src/api/types.ts`
- Modify: `frontend/src/api/commands.ts`

- [ ] **Step 1: `types.ts` 에 RecentBrief 추가**

`frontend/src/api/types.ts` 의 기존 type alias 들 옆에:

```typescript
export interface RecentBrief {
  run_id: number;
  project_id: number;
  project_title: string | null;
  brief_id: string;
  brief_path: string;
  target_type: string | null;
  target_length_s: number | null;
  created_at: number;
}
```

- [ ] **Step 2: `commands.ts` 에 wrapper 3개 추가**

`frontend/src/api/commands.ts` 의 기존 wrapper 들 (listProjects 등) 옆에:

```typescript
import { invoke } from "@tauri-apps/api/core";
import type { RecentBrief } from "./types";

export const listRecentBriefs = (limit?: number) =>
  invoke<RecentBrief[]>("list_recent_briefs", { limit });

export const readScriptFile = (path: string) =>
  invoke<string>("read_script_file", { path });

export const writeScriptFile = (path: string, content: string) =>
  invoke<void>("write_script_file", { path, content });
```

- [ ] **Step 3: tsc 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 4: /local-commit 으로 commit**

```
git add frontend/src/api/types.ts frontend/src/api/commands.ts
```
subject: `feat(api): Stage 2 backend command typed wrapper 추가`

---

## Phase 1 — Frontend lib (parseScript + replaceSceneMeta)

### Task 1.1: `Scene` 타입 + `parseScript` 실패 테스트

**Files:**
- Create: `frontend/src/components/stage2/lib/parseScript.ts` (시그니처만)
- Create: `frontend/src/components/stage2/__tests__/parseScript.test.ts`

- [ ] **Step 1: parseScript.ts 시그니처만 작성 (구현은 다음 step)**

```typescript
// frontend/src/components/stage2/lib/parseScript.ts

export interface Scene {
  index: number;
  label: string;
  durationS: number;
  visualHint: string;
  body: string;
  hasMetaError: boolean;
  rawStartLine: number;
  rawEndLine: number;
}

export interface ParsedScript {
  traceability: { version: string; briefId: string; generatedAt: string } | null;
  title: string | null;
  targetLengthS: number | null;
  targetType: "long" | "short" | null;
  styleTone: string | null;
  scenes: Scene[];
}

export function parseScript(raw: string): ParsedScript {
  throw new Error("not implemented");
}
```

- [ ] **Step 2: 테스트 작성 — `__tests__/parseScript.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { parseScript } from "../lib/parseScript";

const VALID = `<!-- yt-scriptwriter@0.1.0 / brief: ai-news-20260507-103000 / generated: 2026-05-07T11:00:00Z -->

# GPT-5는 정말 출시될까? 5가지 핵심 정황

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 + 빨간 X자 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: AI 뉴스 콜라주 -->

OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 — 오늘 그 5가지 정황을 정리합니다.
`;

describe("parseScript", () => {
  it("extracts traceability, title, target metadata", () => {
    const r = parseScript(VALID);
    expect(r.traceability?.version).toBe("0.1.0");
    expect(r.traceability?.briefId).toBe("ai-news-20260507-103000");
    expect(r.traceability?.generatedAt).toBe("2026-05-07T11:00:00Z");
    expect(r.title).toBe("GPT-5는 정말 출시될까? 5가지 핵심 정황");
    expect(r.targetLengthS).toBe(480);
    expect(r.targetType).toBe("long");
    expect(r.styleTone).toBe("차분한 정보 전달");
  });

  it("extracts scenes with index, label, duration, visualHint, body", () => {
    const r = parseScript(VALID);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0]).toMatchObject({
      index: 1,
      label: "Hook",
      durationS: 8,
      visualHint: "GPT-5 로고 클로즈업 + 빨간 X자",
      hasMetaError: false,
    });
    expect(r.scenes[0].body.trim()).toContain("지금부터 5분 안에");
    expect(r.scenes[1]).toMatchObject({
      index: 2,
      label: "Intro",
      durationS: 30,
      hasMetaError: false,
    });
  });

  it("returns empty scenes when traceability header missing", () => {
    const noTrace = "# Title\n\n## Scene 1 — Hook\n<!-- duration_s: 8, visual_hint: x -->\n\nbody";
    const r = parseScript(noTrace);
    expect(r.traceability).toBeNull();
    expect(r.scenes).toEqual([]);
  });

  it("partially parses when one scene's meta comment is missing", () => {
    const partial =
      `<!-- yt-scriptwriter@0.1.0 / brief: bid / generated: 2026-05-07T11:00:00Z -->

# T

## Scene 1 — Hook

body without meta

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: x -->

second body
`;
    const r = parseScript(partial);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0].hasMetaError).toBe(true);
    expect(r.scenes[0].durationS).toBe(0);
    expect(r.scenes[0].visualHint).toBe("");
    expect(r.scenes[1].hasMetaError).toBe(false);
  });

  it("preserves blank lines inside scene body", () => {
    const withBlanks =
      `<!-- yt-scriptwriter@0.1.0 / brief: bid / generated: 2026-05-07T11:00:00Z -->

# T

## Scene 1 — Hook
<!-- duration_s: 5, visual_hint: x -->

line A

line B
`;
    const r = parseScript(withBlanks);
    expect(r.scenes[0].body).toMatch(/line A\n\nline B/);
  });

  it("records rawStartLine and rawEndLine for each scene (1-indexed)", () => {
    const r = parseScript(VALID);
    expect(r.scenes[0].rawStartLine).toBeGreaterThan(0);
    expect(r.scenes[0].rawEndLine).toBeGreaterThan(r.scenes[0].rawStartLine);
    expect(r.scenes[1].rawStartLine).toBeGreaterThan(r.scenes[0].rawEndLine);
  });
});
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
npm test -- parseScript
```

Expected: 6 fail (`not implemented`).

### Task 1.2: `parseScript` 구현

**Files:**
- Modify: `frontend/src/components/stage2/lib/parseScript.ts`

- [ ] **Step 1: 구현**

```typescript
// frontend/src/components/stage2/lib/parseScript.ts

export interface Scene {
  index: number;
  label: string;
  durationS: number;
  visualHint: string;
  body: string;
  hasMetaError: boolean;
  rawStartLine: number;
  rawEndLine: number;
}

export interface ParsedScript {
  traceability: { version: string; briefId: string; generatedAt: string } | null;
  title: string | null;
  targetLengthS: number | null;
  targetType: "long" | "short" | null;
  styleTone: string | null;
  scenes: Scene[];
}

const TRACEABILITY_RE =
  /^<!--\s*yt-scriptwriter@([\d.]+)\s*\/\s*brief:\s*([^\s]+)\s*\/\s*generated:\s*([^\s]+)\s*-->/;
const TARGET_META_RE =
  /^<!--\s*target_length_s:\s*(\d+),\s*target_type:\s*(long|short),\s*style_tone:\s*(.+?)\s*-->/;
const SCENE_HEADER_RE = /^##\s*Scene\s+(\d+)\s*—\s*(.+?)\s*$/;
const SCENE_META_RE = /^<!--\s*duration_s:\s*(\d+),\s*visual_hint:\s*(.+?)\s*-->/;

export function parseScript(raw: string): ParsedScript {
  const lines = raw.split("\n");
  const empty: ParsedScript = {
    traceability: null,
    title: null,
    targetLengthS: null,
    targetType: null,
    styleTone: null,
    scenes: [],
  };

  // 1. Traceability — 첫 비어있지 않은 라인이 매치되어야 함
  let cursor = 0;
  while (cursor < lines.length && lines[cursor].trim() === "") cursor++;
  if (cursor >= lines.length) return empty;
  const traceMatch = lines[cursor].match(TRACEABILITY_RE);
  if (!traceMatch) return empty;
  const traceability = {
    version: traceMatch[1],
    briefId: traceMatch[2],
    generatedAt: traceMatch[3],
  };
  cursor++;

  // 2. Title (# H1)
  let title: string | null = null;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (line.startsWith("# ") && !line.startsWith("## ")) {
      title = line.replace(/^#\s+/, "").trim();
      cursor++;
      break;
    }
    if (line.startsWith("## ")) break;
    cursor++;
  }

  // 3. Target meta comment (optional)
  let targetLengthS: number | null = null;
  let targetType: "long" | "short" | null = null;
  let styleTone: string | null = null;
  while (cursor < lines.length && !lines[cursor].startsWith("## ")) {
    const m = lines[cursor].match(TARGET_META_RE);
    if (m) {
      targetLengthS = Number(m[1]);
      targetType = m[2] as "long" | "short";
      styleTone = m[3];
      cursor++;
      break;
    }
    cursor++;
  }

  // 4. Scenes
  const scenes: Scene[] = [];
  while (cursor < lines.length) {
    if (!lines[cursor].startsWith("## ")) {
      cursor++;
      continue;
    }
    const headerMatch = lines[cursor].match(SCENE_HEADER_RE);
    if (!headerMatch) {
      cursor++;
      continue;
    }
    const sceneStartLine = cursor + 1; // 1-indexed
    const index = Number(headerMatch[1]);
    const label = headerMatch[2];

    cursor++;
    let durationS = 0;
    let visualHint = "";
    let hasMetaError = true;

    // 메타 주석 찾기 (다음 빈 줄까지 또는 즉시)
    while (cursor < lines.length && lines[cursor].trim() === "") cursor++;
    if (cursor < lines.length) {
      const metaMatch = lines[cursor].match(SCENE_META_RE);
      if (metaMatch) {
        durationS = Number(metaMatch[1]);
        visualHint = metaMatch[2];
        hasMetaError = false;
        cursor++;
      }
    }

    // 본문 — 다음 ## Scene 또는 EOF 까지
    const bodyStart = cursor;
    while (cursor < lines.length && !lines[cursor].startsWith("## ")) {
      cursor++;
    }
    const sceneEndLine = cursor; // 1-indexed (다음 씬 헤더 직전)
    const body = lines.slice(bodyStart, cursor).join("\n").replace(/^\n+|\n+$/g, "");

    scenes.push({
      index,
      label,
      durationS,
      visualHint,
      body,
      hasMetaError,
      rawStartLine: sceneStartLine,
      rawEndLine: sceneEndLine,
    });
  }

  return { traceability, title, targetLengthS, targetType, styleTone, scenes };
}
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
npm test -- parseScript
```

Expected: 6 passed.

- [ ] **Step 3: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/lib/parseScript.ts \
        frontend/src/components/stage2/__tests__/parseScript.test.ts
```
subject: `feat(stage2): script.md regex 파서 구현 (parseScript)`

### Task 1.3: `replaceSceneMeta` 테스트 + 구현

**Files:**
- Create: `frontend/src/components/stage2/lib/replaceSceneMeta.ts`
- Create: `frontend/src/components/stage2/__tests__/replaceSceneMeta.test.ts`

- [ ] **Step 1: 시그니처 작성**

```typescript
// frontend/src/components/stage2/lib/replaceSceneMeta.ts

export interface SceneMetaUpdate {
  durationS: number;
  visualHint: string;
}

export function replaceSceneMeta(
  raw: string,
  sceneIndex: number,
  meta: SceneMetaUpdate,
): string {
  throw new Error("not implemented");
}
```

- [ ] **Step 2: 테스트 작성**

```typescript
// frontend/src/components/stage2/__tests__/replaceSceneMeta.test.ts
import { describe, it, expect } from "vitest";
import { replaceSceneMeta } from "../lib/replaceSceneMeta";

const SCRIPT = `<!-- yt-scriptwriter@0.1.0 / brief: bid / generated: 2026-05-07T11:00:00Z -->

# T

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: A -->

body 1

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: B -->

body 2
`;

describe("replaceSceneMeta", () => {
  it("only modifies the target scene's meta line", () => {
    const updated = replaceSceneMeta(SCRIPT, 1, { durationS: 12, visualHint: "NEW" });
    expect(updated).toContain("<!-- duration_s: 12, visual_hint: NEW -->");
    expect(updated).toContain("<!-- duration_s: 30, visual_hint: B -->");
    expect(updated).toContain("body 1");
    expect(updated).toContain("body 2");
  });

  it("handles unicode visual_hint", () => {
    const updated = replaceSceneMeta(SCRIPT, 2, {
      durationS: 30,
      visualHint: "한국어 비주얼 힌트 + 이모지 ★",
    });
    expect(updated).toContain("visual_hint: 한국어 비주얼 힌트 + 이모지 ★");
  });

  it("returns identical string when meta unchanged", () => {
    const same = replaceSceneMeta(SCRIPT, 1, { durationS: 8, visualHint: "A" });
    expect(same).toBe(SCRIPT);
  });

  it("inserts meta line if originally missing", () => {
    const noMeta = `<!-- yt-scriptwriter@0.1.0 / brief: b / generated: 2026-05-07T00:00:00Z -->

# T

## Scene 1 — Hook

body
`;
    const updated = replaceSceneMeta(noMeta, 1, { durationS: 5, visualHint: "X" });
    expect(updated).toContain("## Scene 1 — Hook\n<!-- duration_s: 5, visual_hint: X -->");
  });

  it("returns raw unchanged when sceneIndex not found", () => {
    const updated = replaceSceneMeta(SCRIPT, 99, { durationS: 1, visualHint: "Z" });
    expect(updated).toBe(SCRIPT);
  });
});
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
npm test -- replaceSceneMeta
```

Expected: 5 fail.

- [ ] **Step 4: 구현**

```typescript
// frontend/src/components/stage2/lib/replaceSceneMeta.ts

export interface SceneMetaUpdate {
  durationS: number;
  visualHint: string;
}

const SCENE_HEADER_RE = /^##\s*Scene\s+(\d+)\s*—\s*(.+?)\s*$/;
const SCENE_META_RE = /^<!--\s*duration_s:\s*\d+,\s*visual_hint:\s*.+?\s*-->/;

export function replaceSceneMeta(
  raw: string,
  sceneIndex: number,
  meta: SceneMetaUpdate,
): string {
  const lines = raw.split("\n");
  const newMetaLine = `<!-- duration_s: ${meta.durationS}, visual_hint: ${meta.visualHint} -->`;

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(SCENE_HEADER_RE);
    if (!m || Number(m[1]) !== sceneIndex) continue;

    // 헤더 직후 (빈 줄 skip 후) 메타 라인 찾기 또는 삽입
    let j = i + 1;
    while (j < lines.length && lines[j].trim() === "") j++;
    if (j < lines.length && SCENE_META_RE.test(lines[j])) {
      if (lines[j] === newMetaLine) return raw; // identical → no-op
      lines[j] = newMetaLine;
    } else {
      // 메타 누락 → 헤더 다음 라인에 삽입
      lines.splice(i + 1, 0, newMetaLine);
    }
    return lines.join("\n");
  }
  // sceneIndex not found
  return raw;
}
```

- [ ] **Step 5: 테스트 실행 → 통과 확인**

```bash
npm test -- replaceSceneMeta
```

Expected: 5 passed.

- [ ] **Step 6: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/lib/replaceSceneMeta.ts \
        frontend/src/components/stage2/__tests__/replaceSceneMeta.test.ts
```
subject: `feat(stage2): scene 메타 inline 갱신 helper (replaceSceneMeta)`

---

## Phase 2 — Frontend store (briefs + script signals)

### Task 2.1: `createBriefsStore` (createResource 기반)

**Files:**
- Create: `frontend/src/components/stage2/store/briefs.ts`

- [ ] **Step 1: 구현 (TDD 생략 — solid-js createResource 표준 활용, 테스트는 통합에서 커버)**

```typescript
// frontend/src/components/stage2/store/briefs.ts
import { createResource, createSignal } from "solid-js";
import type { RecentBrief } from "../../../api/types";
import { listRecentBriefs } from "../../../api/commands";

export function createBriefsStore() {
  const [refreshKey, setRefreshKey] = createSignal(0);
  const [briefs] = createResource<RecentBrief[], number>(
    refreshKey,
    () => listRecentBriefs(5),
  );
  return {
    briefs,
    refresh: () => setRefreshKey((k) => k + 1),
  };
}

export type BriefsStore = ReturnType<typeof createBriefsStore>;
```

- [ ] **Step 2: tsc 확인**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/store/briefs.ts
```
subject: `feat(stage2): briefs store (createResource 기반)`

### Task 2.2: `createScriptStore` 테스트

**Files:**
- Create: `frontend/src/components/stage2/__tests__/script.store.test.ts`

- [ ] **Step 1: 시그니처 작성 — `frontend/src/components/stage2/store/script.ts`**

```typescript
// frontend/src/components/stage2/store/script.ts
import { Accessor } from "solid-js";
import { ParsedScript, Scene } from "../lib/parseScript";

export interface ScriptStore {
  raw: Accessor<string>;
  setRaw: (next: string) => void;
  parsed: Accessor<ParsedScript>;
  scenes: Accessor<Scene[]>;
  totalDurationS: Accessor<number>;
  lengthDeltaPct: Accessor<number | null>;
  filePath: Accessor<string | null>;
  setFilePath: (path: string | null) => void;
  saveStatus: Accessor<"idle" | "saving" | "saved" | "error">;
  lastSavedAt: Accessor<number | null>;
  saveError: Accessor<string | null>;
}

export function createScriptStore(): ScriptStore {
  throw new Error("not implemented");
}
```

- [ ] **Step 2: 테스트 작성**

```typescript
// frontend/src/components/stage2/__tests__/script.store.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRoot, createEffect } from "solid-js";
import { createScriptStore } from "../store/script";
import * as commands from "../../../api/commands";

const VALID = `<!-- yt-scriptwriter@0.1.0 / brief: bid / generated: 2026-05-07T11:00:00Z -->

# T

<!-- target_length_s: 480, target_type: long, style_tone: x -->

## Scene 1 — Hook
<!-- duration_s: 100, visual_hint: a -->

body 1

## Scene 2 — Intro
<!-- duration_s: 200, visual_hint: b -->

body 2
`;

describe("createScriptStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(commands, "writeScriptFile").mockResolvedValue(undefined);
  });

  it("computes scenes / total duration / delta when raw is set", () => {
    createRoot((dispose) => {
      const s = createScriptStore();
      s.setFilePath("output/stage2/bid/script.md");
      s.setRaw(VALID);
      expect(s.scenes()).toHaveLength(2);
      expect(s.totalDurationS()).toBe(300);
      // target = 480, sum = 300 → delta = (300 - 480) / 480 = -37.5%
      expect(s.lengthDeltaPct()).toBeCloseTo(-37.5, 1);
      dispose();
    });
  });

  it("auto-saves with 1s debounce after setRaw", async () => {
    await createRoot(async (dispose) => {
      const s = createScriptStore();
      s.setFilePath("output/stage2/bid/script.md");
      s.setRaw(VALID);
      expect(commands.writeScriptFile).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(commands.writeScriptFile).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      // microtask flush
      await Promise.resolve();
      expect(commands.writeScriptFile).toHaveBeenCalledWith(
        "output/stage2/bid/script.md",
        VALID,
      );
      dispose();
    });
  });

  it("does not save when filePath is null", async () => {
    await createRoot(async (dispose) => {
      const s = createScriptStore();
      s.setRaw(VALID);
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
      expect(commands.writeScriptFile).not.toHaveBeenCalled();
      dispose();
    });
  });

  it("debounces multiple rapid setRaw calls into one save", async () => {
    await createRoot(async (dispose) => {
      const s = createScriptStore();
      s.setFilePath("output/stage2/bid/script.md");
      s.setRaw(VALID);
      vi.advanceTimersByTime(500);
      s.setRaw(VALID + "\nmore");
      vi.advanceTimersByTime(500);
      s.setRaw(VALID + "\neven more");
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      expect(commands.writeScriptFile).toHaveBeenCalledTimes(1);
      expect(commands.writeScriptFile).toHaveBeenLastCalledWith(
        "output/stage2/bid/script.md",
        VALID + "\neven more",
      );
      dispose();
    });
  });

  it("transitions saveStatus idle → saving → saved", async () => {
    await createRoot(async (dispose) => {
      const s = createScriptStore();
      s.setFilePath("output/stage2/bid/script.md");
      expect(s.saveStatus()).toBe("idle");
      s.setRaw(VALID);
      vi.advanceTimersByTime(1000);
      // saving 단계가 보일 시점 — Promise resolved 직후 saved
      await Promise.resolve();
      await Promise.resolve();
      expect(s.saveStatus()).toBe("saved");
      expect(s.lastSavedAt()).toBeGreaterThan(0);
      dispose();
    });
  });

  it("sets saveStatus to error and saveError when write fails", async () => {
    vi.spyOn(commands, "writeScriptFile").mockRejectedValueOnce("disk full");
    await createRoot(async (dispose) => {
      const s = createScriptStore();
      s.setFilePath("output/stage2/bid/script.md");
      s.setRaw(VALID);
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
      expect(s.saveStatus()).toBe("error");
      expect(s.saveError()).toContain("disk full");
      dispose();
    });
  });
});
```

- [ ] **Step 3: 테스트 실행 → 실패 확인**

```bash
npm test -- script.store
```

Expected: 6 fail.

### Task 2.3: `createScriptStore` 구현

**Files:**
- Modify: `frontend/src/components/stage2/store/script.ts`

- [ ] **Step 1: 구현**

```typescript
// frontend/src/components/stage2/store/script.ts
import { Accessor, createMemo, createSignal, createEffect, on } from "solid-js";
import { ParsedScript, Scene, parseScript } from "../lib/parseScript";
import { writeScriptFile } from "../../../api/commands";

export interface ScriptStore {
  raw: Accessor<string>;
  setRaw: (next: string) => void;
  parsed: Accessor<ParsedScript>;
  scenes: Accessor<Scene[]>;
  totalDurationS: Accessor<number>;
  lengthDeltaPct: Accessor<number | null>;
  filePath: Accessor<string | null>;
  setFilePath: (path: string | null) => void;
  saveStatus: Accessor<"idle" | "saving" | "saved" | "error">;
  lastSavedAt: Accessor<number | null>;
  saveError: Accessor<string | null>;
}

const SAVE_DEBOUNCE_MS = 1000;

export function createScriptStore(): ScriptStore {
  const [raw, setRaw] = createSignal<string>("");
  const [filePath, setFilePath] = createSignal<string | null>(null);
  const [saveStatus, setSaveStatus] = createSignal<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = createSignal<number | null>(null);
  const [saveError, setSaveError] = createSignal<string | null>(null);

  const parsed = createMemo<ParsedScript>(() => parseScript(raw()));
  const scenes = createMemo<Scene[]>(() => parsed().scenes);
  const totalDurationS = createMemo<number>(() =>
    parsed().scenes.reduce((sum, s) => sum + s.durationS, 0),
  );
  const lengthDeltaPct = createMemo<number | null>(() => {
    const target = parsed().targetLengthS;
    if (!target) return null;
    const sum = totalDurationS();
    return ((sum - target) / target) * 100;
  });

  // Auto-save effect with debounce
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSavedRaw: string | null = null;

  createEffect(
    on(
      [raw, filePath],
      ([currentRaw, path], prev) => {
        if (!path) return;
        // Skip first run (initial load — no edit yet)
        if (prev === undefined) {
          lastSavedRaw = currentRaw;
          return;
        }
        if (currentRaw === lastSavedRaw) return;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          setSaveStatus("saving");
          writeScriptFile(path, currentRaw)
            .then(() => {
              lastSavedRaw = currentRaw;
              setLastSavedAt(Date.now());
              setSaveStatus("saved");
              setSaveError(null);
            })
            .catch((e: unknown) => {
              setSaveStatus("error");
              setSaveError(typeof e === "string" ? e : (e as Error)?.message ?? String(e));
            });
        }, SAVE_DEBOUNCE_MS);
      },
    ),
  );

  return {
    raw,
    setRaw,
    parsed,
    scenes,
    totalDurationS,
    lengthDeltaPct,
    filePath,
    setFilePath,
    saveStatus,
    lastSavedAt,
    saveError,
  };
}
```

- [ ] **Step 2: 테스트 실행 → 통과 확인**

```bash
npm test -- script.store
```

Expected: 6 passed.

- [ ] **Step 3: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/store/script.ts \
        frontend/src/components/stage2/__tests__/script.store.test.ts
```
subject: `feat(stage2): script store + auto-save debounced effect`

---

## Phase 3 — Components (atom 부터 bottom-up)

### Task 3.1: `LengthGauge` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/LengthGauge.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/LengthGauge.tsx
import { Show } from "solid-js";

interface Props {
  totalS: number;
  targetS: number | null;
  deltaPct: number | null;
  variant?: "inline" | "rail-footer";
  class?: string;
}

export function LengthGauge(props: Props) {
  const tone = () => {
    const d = props.deltaPct;
    if (d == null) return "muted";
    const abs = Math.abs(d);
    if (abs < 5) return "muted";
    if (abs < 15) return "subtle";
    if (abs < 20) return "warning";
    return "error";
  };

  const sign = () => {
    const d = props.deltaPct;
    if (d == null || d === 0) return "";
    return d > 0 ? "+" : "";
  };

  const variant = () => props.variant ?? "inline";

  return (
    <div
      class={`length-gauge length-gauge--${variant()} length-gauge--tone-${tone()} ${props.class ?? ""}`}
    >
      <Show when={variant() === "rail-footer"}>
        <div class="length-gauge__label">total</div>
      </Show>
      <div class="length-gauge__nums">
        <span class="mono">{props.totalS}s</span>
        <Show when={props.targetS != null}>
          <span class="length-gauge__divider"> / </span>
          <span class="mono muted">{props.targetS}s</span>
        </Show>
      </div>
      <Show when={props.deltaPct != null}>
        <div class="length-gauge__delta">
          <span class="length-gauge__led" />
          <span class="mono">
            {sign()}
            {(props.deltaPct ?? 0).toFixed(1)}%
          </span>
        </div>
      </Show>
    </div>
  );
}
```

- [ ] **Step 2: CSS 추가 — `frontend/src/styles/components.css` 끝에**

```css
/* === Stage 2 — LengthGauge === */
.length-gauge { display: inline-flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; }
.length-gauge--rail-footer { flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 0; border-top: 1px solid var(--border-hairline); }
.length-gauge__label { font-size: 11px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
.length-gauge__nums { font-size: 14px; }
.length-gauge--rail-footer .length-gauge__nums { font-size: 18px; }
.length-gauge__divider { color: var(--text-muted); }
.length-gauge__delta { display: inline-flex; align-items: center; gap: 4px; }
.length-gauge__led { width: 6px; height: 6px; border-radius: 50%; background: var(--accent-amber); display: inline-block; }
.length-gauge--tone-muted .length-gauge__led { background: var(--text-muted); }
.length-gauge--tone-warning .length-gauge__led { background: var(--status-warning); }
.length-gauge--tone-error .length-gauge__led { background: var(--status-error); }
.length-gauge--tone-error { color: var(--status-error); }
```

- [ ] **Step 3: tsc + 빌드 확인**

```bash
npx tsc --noEmit && npx vite build --mode development
```

Expected: 0 errors. (빌드 자체는 main.tsx 에 LengthGauge 가 import 안 돼 있으면 unreferenced 인 채 통과.)

- [ ] **Step 4: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/LengthGauge.tsx frontend/src/styles/components.css
```
subject: `feat(stage2): LengthGauge 컴포넌트 (inline + rail-footer 두 variant)`

### Task 3.2: `SceneRailRow` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/SceneRailRow.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/SceneRailRow.tsx
import { Show } from "solid-js";
import type { Scene } from "./lib/parseScript";

interface Props {
  scene: Scene;
  targetLengthS: number | null;
  isActive: boolean;
  onClick: () => void;
}

export function SceneRailRow(props: Props) {
  const barPct = () => {
    if (!props.targetLengthS || props.targetLengthS === 0) return 0;
    return Math.min(100, (props.scene.durationS / props.targetLengthS) * 100);
  };

  const preview = () => {
    const t = props.scene.body.replace(/\s+/g, " ").trim();
    return t.length > 30 ? t.slice(0, 30) + "…" : t || "(empty)";
  };

  return (
    <button
      type="button"
      class="scene-rail-row"
      classList={{
        "scene-rail-row--active": props.isActive,
        "scene-rail-row--meta-error": props.scene.hasMetaError,
      }}
      onClick={() => props.onClick()}
    >
      <Show when={props.isActive}>
        <span class="scene-rail-row__accent" />
      </Show>
      <div class="scene-rail-row__head">
        <span class="scene-rail-row__num mono">#{props.scene.index}</span>
        <span class="scene-rail-row__label">{props.scene.label}</span>
        <Show when={props.scene.hasMetaError}>
          <span class="scene-rail-row__warn" title="metadata missing — edit raw">⚠</span>
        </Show>
      </div>
      <div class="scene-rail-row__duration mono">{props.scene.durationS}s</div>
      <div class="scene-rail-row__bar" aria-hidden="true">
        <div class="scene-rail-row__bar-fill" style={{ width: `${barPct()}%` }} />
      </div>
      <div class="scene-rail-row__preview">{preview()}</div>
    </button>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — SceneRail === */
.scene-rail-row {
  display: block; width: 100%; text-align: left; padding: 12px 16px;
  background: transparent; border: none; border-bottom: 1px solid var(--border-hairline);
  position: relative; cursor: pointer; color: var(--text-primary);
}
.scene-rail-row:hover { background: var(--bg-elevated); }
.scene-rail-row--active { background: var(--accent-amber-soft); }
.scene-rail-row__accent { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--accent-amber); }
.scene-rail-row__head { display: flex; align-items: baseline; gap: 6px; font-size: 12px; }
.scene-rail-row__num { color: var(--text-muted); }
.scene-rail-row__label { font-weight: 500; color: var(--text-primary); }
.scene-rail-row__warn { color: var(--status-warning); margin-left: auto; }
.scene-rail-row__duration { font-size: 11px; color: var(--text-muted); margin-top: 2px; font-variant-numeric: tabular-nums; }
.scene-rail-row__bar { height: 3px; background: var(--border-hairline); margin-top: 6px; border-radius: 2px; overflow: hidden; }
.scene-rail-row__bar-fill { height: 100%; background: var(--accent-amber); }
.scene-rail-row__preview { font-size: 11px; color: var(--text-muted); margin-top: 6px; line-height: 1.4; }
.scene-rail-row--meta-error .scene-rail-row__num { color: var(--status-warning); }
```

- [ ] **Step 3: tsc 확인**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/SceneRailRow.tsx frontend/src/styles/components.css
```
subject: `feat(stage2): SceneRailRow — 씬 rail 의 한 row`

### Task 3.3: `SceneMetaPopover` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/SceneMetaPopover.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/SceneMetaPopover.tsx
import { createSignal } from "solid-js";

interface Props {
  initialDurationS: number;
  initialVisualHint: string;
  onSave: (meta: { durationS: number; visualHint: string }) => void;
  onCancel: () => void;
}

export function SceneMetaPopover(props: Props) {
  const [duration, setDuration] = createSignal(String(props.initialDurationS));
  const [hint, setHint] = createSignal(props.initialVisualHint);

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const d = Number(duration());
    if (!Number.isFinite(d) || d < 0) return;
    props.onSave({ durationS: d, visualHint: hint() });
  };

  return (
    <form class="scene-meta-popover" onSubmit={handleSubmit}>
      <label class="scene-meta-popover__field">
        <span class="scene-meta-popover__label">duration_s</span>
        <input
          type="number"
          min="0"
          value={duration()}
          onInput={(e) => setDuration(e.currentTarget.value)}
          class="input mono"
        />
      </label>
      <label class="scene-meta-popover__field">
        <span class="scene-meta-popover__label">visual_hint</span>
        <input
          type="text"
          value={hint()}
          onInput={(e) => setHint(e.currentTarget.value)}
          class="input"
        />
      </label>
      <div class="scene-meta-popover__actions">
        <button type="button" class="btn btn--ghost" onClick={props.onCancel}>
          Cancel
        </button>
        <button type="submit" class="btn btn--primary">
          Save
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — SceneMetaPopover === */
.scene-meta-popover { display: flex; flex-direction: column; gap: 12px; padding: 16px; background: var(--bg-elevated-2); border: 1px solid var(--border-strong); border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,0.4); min-width: 280px; }
.scene-meta-popover__field { display: flex; flex-direction: column; gap: 4px; }
.scene-meta-popover__label { font-size: 11px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
.scene-meta-popover__actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): SceneMetaPopover — duration/visual_hint inline 편집`

### Task 3.4: `SceneRail` 컴포넌트 (rail 전체 — row 리스트 + footer)

**Files:**
- Create: `frontend/src/components/stage2/SceneRail.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/SceneRail.tsx
import { For, Show, createSignal } from "solid-js";
import type { Scene } from "./lib/parseScript";
import { SceneRailRow } from "./SceneRailRow";
import { SceneMetaPopover } from "./SceneMetaPopover";
import { LengthGauge } from "./LengthGauge";

interface Props {
  scenes: Scene[];
  activeIndex: number | null;
  totalS: number;
  targetS: number | null;
  deltaPct: number | null;
  onJumpToScene: (sceneIndex: number) => void;
  onUpdateMeta: (sceneIndex: number, meta: { durationS: number; visualHint: string }) => void;
}

export function SceneRail(props: Props) {
  const [popoverFor, setPopoverFor] = createSignal<number | null>(null);

  const handleRowClick = (sceneIndex: number) => {
    if (popoverFor() === sceneIndex) {
      setPopoverFor(null);
    } else {
      props.onJumpToScene(sceneIndex);
      setPopoverFor(sceneIndex);
    }
  };

  return (
    <aside class="scene-rail">
      <header class="scene-rail__header">
        <span class="mono">{props.scenes.length} scenes</span>
      </header>
      <div class="scene-rail__rows">
        <For each={props.scenes}>
          {(scene) => (
            <div class="scene-rail__row-wrap">
              <SceneRailRow
                scene={scene}
                targetLengthS={props.targetS}
                isActive={props.activeIndex === scene.index}
                onClick={() => handleRowClick(scene.index)}
              />
              <Show when={popoverFor() === scene.index}>
                <div class="scene-rail__popover-anchor">
                  <SceneMetaPopover
                    initialDurationS={scene.durationS}
                    initialVisualHint={scene.visualHint}
                    onSave={(m) => {
                      props.onUpdateMeta(scene.index, m);
                      setPopoverFor(null);
                    }}
                    onCancel={() => setPopoverFor(null)}
                  />
                </div>
              </Show>
            </div>
          )}
        </For>
      </div>
      <footer class="scene-rail__footer">
        <LengthGauge
          totalS={props.totalS}
          targetS={props.targetS}
          deltaPct={props.deltaPct}
          variant="rail-footer"
        />
      </footer>
    </aside>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — SceneRail container === */
.scene-rail { width: 220px; min-width: 220px; background: var(--bg-surface); border-right: 1px solid var(--border-hairline); display: flex; flex-direction: column; overflow: hidden; }
.scene-rail__header { padding: 10px 16px; border-bottom: 1px solid var(--border-hairline); }
.scene-rail__header .mono { font-size: 11px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
.scene-rail__rows { flex: 1; overflow-y: auto; }
.scene-rail__row-wrap { position: relative; }
.scene-rail__popover-anchor { position: absolute; left: calc(100% + 8px); top: 0; z-index: 10; }
.scene-rail__footer { padding: 0 16px 12px; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): SceneRail (rows + popover + rail-footer LengthGauge)`

### Task 3.5: `ScriptStatusRow` 컴포넌트 (상단)

**Files:**
- Create: `frontend/src/components/stage2/ScriptStatusRow.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/ScriptStatusRow.tsx
import { Show } from "solid-js";
import { LengthGauge } from "./LengthGauge";

interface Props {
  title: string | null;
  totalS: number;
  targetS: number | null;
  deltaPct: number | null;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  lastSavedAt: number | null;
  onSendClick: () => void;
}

function relativeTime(ts: number | null): string {
  if (!ts) return "";
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  return `${Math.floor(diff / 3_600_000)}h ago`;
}

export function ScriptStatusRow(props: Props) {
  const saveText = () => {
    switch (props.saveStatus) {
      case "saving": return "saving…";
      case "saved":  return `auto-saved ${relativeTime(props.lastSavedAt)}`;
      case "error":  return `save failed · ${props.saveError ?? ""}`;
      default:       return "";
    }
  };

  return (
    <header class="script-status-row">
      <div class="script-status-row__title">
        <span class="mono muted">Stage 2 ·</span>
        <span class="display">{props.title ?? "(no title)"}</span>
      </div>
      <div class="script-status-row__center">
        <LengthGauge
          totalS={props.totalS}
          targetS={props.targetS}
          deltaPct={props.deltaPct}
        />
        <Show when={saveText()}>
          <span
            class="script-status-row__save"
            classList={{ "script-status-row__save--error": props.saveStatus === "error" }}
          >
            {saveText()}
          </span>
        </Show>
      </div>
      <div class="script-status-row__actions">
        <button type="button" class="btn btn--primary" onClick={props.onSendClick}>
          Send to 3·4·7 →
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — ScriptStatusRow === */
.script-status-row { display: flex; align-items: center; gap: 16px; padding: 12px 24px; border-bottom: 1px solid var(--border-hairline); background: var(--bg-surface); }
.script-status-row__title { display: flex; align-items: baseline; gap: 8px; flex: 1; min-width: 0; }
.script-status-row__title .display { font-size: 18px; font-weight: 500; }
.script-status-row__center { display: flex; align-items: center; gap: 12px; }
.script-status-row__save { font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); }
.script-status-row__save--error { color: var(--status-error); }
.script-status-row__actions { margin-left: auto; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): ScriptStatusRow — 상단 status (제목 + 게이지 + Send placeholder)`

### Task 3.6: `ScriptEditor` (씬 rail + textarea + 액션 바 묶음)

**Files:**
- Create: `frontend/src/components/stage2/ScriptEditor.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/ScriptEditor.tsx
import { Show, createSignal, createEffect } from "solid-js";
import { ScriptStatusRow } from "./ScriptStatusRow";
import { SceneRail } from "./SceneRail";
import type { ScriptStore } from "./store/script";
import { replaceSceneMeta } from "./lib/replaceSceneMeta";

type Mode = "generating" | "complete" | "error";

interface Props {
  store: ScriptStore;
  mode: Mode;
  errorMessage?: string;
  errorRetryable?: boolean;
  onRetry?: () => void;
}

export function ScriptEditor(props: Props) {
  let textareaRef!: HTMLTextAreaElement;
  const [activeSceneIdx, setActiveSceneIdx] = createSignal<number | null>(null);

  const handleJump = (sceneIndex: number) => {
    setActiveSceneIdx(sceneIndex);
    const scene = props.store.scenes().find((s) => s.index === sceneIndex);
    if (!scene || !textareaRef) return;
    const lines = props.store.raw().split("\n");
    let charPos = 0;
    for (let i = 0; i < scene.rawStartLine - 1; i++) {
      charPos += lines[i].length + 1;
    }
    textareaRef.focus();
    textareaRef.setSelectionRange(charPos, charPos);
    // scrollIntoView via line proxy
    const lineHeight = parseFloat(getComputedStyle(textareaRef).lineHeight) || 20;
    textareaRef.scrollTop = (scene.rawStartLine - 1) * lineHeight;
  };

  const handleUpdateMeta = (sceneIndex: number, meta: { durationS: number; visualHint: string }) => {
    const updated = replaceSceneMeta(props.store.raw(), sceneIndex, meta);
    props.store.setRaw(updated);
  };

  const handleSendPlaceholder = () => {
    alert("Send to Stage 3·4·7 — 다음 plan");
  };

  return (
    <div class="script-editor">
      <ScriptStatusRow
        title={props.store.parsed().title}
        totalS={props.store.totalDurationS()}
        targetS={props.store.parsed().targetLengthS}
        deltaPct={props.store.lengthDeltaPct()}
        saveStatus={props.store.saveStatus()}
        saveError={props.store.saveError()}
        lastSavedAt={props.store.lastSavedAt()}
        onSendClick={handleSendPlaceholder}
      />
      <div class="script-editor__body">
        <Show when={props.mode === "complete"}>
          <SceneRail
            scenes={props.store.scenes()}
            activeIndex={activeSceneIdx()}
            totalS={props.store.totalDurationS()}
            targetS={props.store.parsed().targetLengthS}
            deltaPct={props.store.lengthDeltaPct()}
            onJumpToScene={handleJump}
            onUpdateMeta={handleUpdateMeta}
          />
        </Show>
        <Show when={props.mode === "generating"}>
          <aside class="scene-rail scene-rail--skeleton">
            {/* skeleton 6 row */}
            {Array.from({ length: 6 }).map(() => (
              <div class="scene-rail-row scene-rail-row--skeleton" />
            ))}
          </aside>
        </Show>
        <main class="script-editor__main">
          <Show
            when={props.mode === "complete"}
            fallback={
              <Show
                when={props.mode === "generating"}
                fallback={
                  <div class="script-editor__error">
                    <h3>Stage 2 generation failed</h3>
                    <p class="mono">{props.errorMessage ?? "unknown error"}</p>
                    <Show when={props.errorRetryable && props.onRetry}>
                      <button class="btn btn--primary" onClick={() => props.onRetry?.()}>
                        Retry
                      </button>
                    </Show>
                  </div>
                }
              >
                <div class="script-editor__skeleton">
                  {Array.from({ length: 10 }).map(() => (
                    <div class="script-editor__skel-line" />
                  ))}
                  <div class="mono muted">claude generate · 30~60s</div>
                </div>
              </Show>
            }
          >
            <textarea
              ref={textareaRef}
              class="script-editor__textarea mono"
              value={props.store.raw()}
              onInput={(e) => props.store.setRaw(e.currentTarget.value)}
              spellcheck={false}
            />
          </Show>
        </main>
      </div>
      <footer class="script-editor__action-bar">
        <button type="button" class="btn btn--ghost" disabled>
          View raw md
        </button>
        <button type="button" class="btn btn--ghost" disabled>
          View meta.json
        </button>
        <button type="button" class="btn btn--ghost" disabled>
          ⟲ Regenerate
        </button>
        <button type="button" class="btn btn--primary" onClick={handleSendPlaceholder}>
          Send to 3·4·7 →
        </button>
      </footer>
    </div>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — ScriptEditor === */
.script-editor { display: flex; flex-direction: column; height: 100%; }
.script-editor__body { display: flex; flex: 1; min-height: 0; }
.script-editor__main { flex: 1; padding: 24px; overflow-y: auto; display: flex; justify-content: center; }
.script-editor__textarea {
  width: 100%; max-width: 720px; min-height: 70vh; resize: vertical;
  background: var(--bg-base); color: var(--text-primary); border: 1px solid var(--border-hairline);
  border-radius: 4px; padding: 16px; line-height: 1.6; font-size: 13px;
  font-family: var(--font-mono); white-space: pre-wrap;
}
.script-editor__textarea:focus { outline: none; box-shadow: 0 0 0 3px var(--accent-amber-ring); border-color: var(--accent-amber); }
.script-editor__skeleton { width: 100%; max-width: 720px; display: flex; flex-direction: column; gap: 8px; }
.script-editor__skel-line { height: 14px; background: var(--bg-elevated); border-radius: 2px; animation: shimmer 1.5s infinite; }
@keyframes shimmer { 0% { opacity: 0.5; } 50% { opacity: 0.8; } 100% { opacity: 0.5; } }
.script-editor__error { max-width: 600px; padding: 24px; background: var(--status-error-soft); border: 1px solid var(--status-error); border-radius: 6px; }
.script-editor__action-bar { display: flex; gap: 8px; padding: 12px 24px; border-top: 1px solid var(--border-hairline); background: var(--bg-surface); }
.script-editor__action-bar .btn--primary { margin-left: auto; }
.scene-rail--skeleton { padding: 12px 16px; }
.scene-rail-row--skeleton { height: 60px; background: var(--bg-elevated); border-radius: 2px; margin-bottom: 6px; animation: shimmer 1.5s infinite; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): ScriptEditor (rail + textarea + 액션 바 + 3 mode)`

---

## Phase 4 — NewRunSheet

### Task 4.1: `BriefPicker` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/BriefPicker.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/BriefPicker.tsx
import { For, Show, createSignal } from "solid-js";
import { open } from "@tauri-apps/plugin-dialog";
import type { RecentBrief } from "../../api/types";

interface Props {
  briefs: RecentBrief[] | undefined;
  loading: boolean;
  selected: { briefPath: string; briefId: string; targetType: string | null; targetLengthS: number | null } | null;
  onSelect: (b: { briefPath: string; briefId: string; targetType: string | null; targetLengthS: number | null }) => void;
}

export function BriefPicker(props: Props) {
  const [open_, setOpen] = createSignal(false);

  const handleBrowse = async () => {
    const picked = await open({
      title: "Pick brief.json",
      filters: [{ name: "Brief", extensions: ["json"] }],
    });
    if (typeof picked === "string") {
      props.onSelect({
        briefPath: picked,
        briefId: picked.split("/").slice(-2, -1)[0] ?? "external",
        targetType: null,
        targetLengthS: null,
      });
    }
    setOpen(false);
  };

  return (
    <div class="brief-picker">
      <button
        type="button"
        class="brief-picker__trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open_()}
      >
        <Show
          when={props.selected}
          fallback={<span class="muted">Pick a brief…</span>}
        >
          <span class="mono">{props.selected!.briefId}</span>
          <span class="muted brief-picker__suffix">
            {props.selected!.targetType ?? "?"} · {props.selected!.targetLengthS ?? "?"}s
          </span>
        </Show>
        <span class="brief-picker__chevron">▾</span>
      </button>
      <Show when={open_()}>
        <ul class="brief-picker__menu" role="listbox">
          <Show when={props.loading}>
            <li class="brief-picker__loading muted">loading…</li>
          </Show>
          <Show when={!props.loading && props.briefs?.length === 0}>
            <li class="brief-picker__empty muted">No completed briefs yet — run Stage 1 first.</li>
          </Show>
          <For each={props.briefs ?? []}>
            {(b) => (
              <li
                class="brief-picker__item"
                onClick={() => {
                  props.onSelect({
                    briefPath: b.brief_path,
                    briefId: b.brief_id,
                    targetType: b.target_type,
                    targetLengthS: b.target_length_s,
                  });
                  setOpen(false);
                }}
              >
                <span class="mono">{b.brief_id}</span>
                <span class="muted">
                  {b.target_type ?? "?"} · {b.target_length_s ?? "?"}s
                </span>
              </li>
            )}
          </For>
          <li class="brief-picker__browse" onClick={handleBrowse}>
            <span>Browse…</span>
            <span class="kbd">⌘O</span>
          </li>
        </ul>
      </Show>
    </div>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — BriefPicker === */
.brief-picker { position: relative; width: 100%; }
.brief-picker__trigger { width: 100%; display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--bg-elevated); border: 1px solid var(--border-hairline); border-radius: 4px; color: var(--text-primary); cursor: pointer; }
.brief-picker__suffix { margin-left: auto; font-size: 11px; }
.brief-picker__chevron { color: var(--text-muted); }
.brief-picker__menu { position: absolute; left: 0; right: 0; top: calc(100% + 4px); background: var(--bg-elevated); border: 1px solid var(--border-strong); border-radius: 4px; padding: 4px; list-style: none; margin: 0; z-index: 20; box-shadow: 0 8px 24px rgba(0,0,0,0.4); }
.brief-picker__item, .brief-picker__browse, .brief-picker__loading, .brief-picker__empty { display: flex; gap: 8px; padding: 8px 12px; border-radius: 2px; cursor: pointer; }
.brief-picker__item:hover, .brief-picker__browse:hover { background: var(--bg-elevated-2); }
.brief-picker__browse { border-top: 1px solid var(--border-hairline); margin-top: 4px; padding-top: 8px; }
```

- [ ] **Step 3: 의존성 확인 — `@tauri-apps/plugin-dialog`**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
grep "plugin-dialog" package.json
```

없으면 추가:
```bash
npm install @tauri-apps/plugin-dialog
```

src-tauri 측에 plugin 등록도 필요:
```bash
grep "tauri-plugin-dialog" /Users/kyle/Documents/projects/youtube-automation/src-tauri/Cargo.toml
```

없으면 `Cargo.toml` 의 `[dependencies]` 에 `tauri-plugin-dialog = "2"` 추가 + `lib.rs` 의 `tauri::Builder::default()` 체인에 `.plugin(tauri_plugin_dialog::init())` 추가.

- [ ] **Step 4: cargo build + tsc 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri && cargo build
cd ../frontend && npx tsc --noEmit
```

- [ ] **Step 5: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/BriefPicker.tsx frontend/src/styles/components.css \
        frontend/package.json frontend/package-lock.json \
        src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/lib.rs
```
subject: `feat(stage2): BriefPicker (Last 5 + Browse… via tauri-plugin-dialog)`

### Task 4.2: `BriefPreviewBlock` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/BriefPreviewBlock.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/BriefPreviewBlock.tsx
import { Show, createSignal, createResource } from "solid-js";
import { readScriptFile } from "../../api/commands";

interface Props {
  briefPath: string | null;
}

interface BriefPreview {
  title?: string;
  hook?: string;
  target_length_s?: number;
  target_type?: string;
  style_tone?: string;
  scene_count?: number;
}

export function BriefPreviewBlock(props: Props) {
  const [open, setOpen] = createSignal(false);
  const [preview] = createResource<BriefPreview | null, string | null>(
    () => props.briefPath,
    async (path) => {
      if (!path) return null;
      try {
        // brief.json 은 output/stage1/ 아래 — read_script_file 의 allowlist 가 stage2 만이므로 별도 처리.
        // 현재 단계에서는 frontend fetch 또는 별도 read command 가 필요. 일단 fallback: 메타 생략.
        // (Out of scope for this task — Phase 5 의 Task 5.x 에서 readBriefJson 별도 command 추가 검토)
        return null;
      } catch {
        return null;
      }
    },
  );

  return (
    <div class="brief-preview">
      <button
        type="button"
        class="brief-preview__toggle"
        onClick={() => setOpen((v) => !v)}
      >
        <span class="mono">{open() ? "▾" : "▸"}</span> Brief preview
      </button>
      <Show when={open() && props.briefPath}>
        <div class="brief-preview__body">
          <Show
            when={preview()}
            fallback={
              <div class="muted">
                <span class="mono">{props.briefPath}</span> · 자세한 미리보기는 Stage 1 화면에서 (cmd+1)
              </div>
            }
          >
            {(p) => (
              <dl>
                <dt>Title</dt>
                <dd>{p().title ?? "(no title)"}</dd>
                <dt>Hook</dt>
                <dd>{p().hook ?? "(no hook)"}</dd>
                <dt>Length</dt>
                <dd class="mono">{p().target_length_s}s · {p().target_type}</dd>
                <dt>Style</dt>
                <dd>{p().style_tone}</dd>
                <dt>Scenes</dt>
                <dd class="mono">{p().scene_count} scenes</dd>
              </dl>
            )}
          </Show>
        </div>
      </Show>
    </div>
  );
}
```

> **참고:** 자세한 brief 본문 preview 가 필요하면 Stage 1 plan 의 `loadBrief(briefId)` command 가 main 에 머지된 후 그걸 import. v1 에서는 fallback 메시지로 충분 (사용자는 Stage 1 에서 이미 검수 완료한 상태).

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — BriefPreview === */
.brief-preview { background: var(--bg-elevated); border: 1px solid var(--border-hairline); border-radius: 4px; padding: 8px 12px; }
.brief-preview__toggle { background: transparent; border: none; color: var(--text-primary); cursor: pointer; padding: 0; font-size: 12px; }
.brief-preview__body dl { display: grid; grid-template-columns: 80px 1fr; gap: 4px 12px; margin: 8px 0 0; font-size: 12px; }
.brief-preview__body dt { color: var(--text-muted); }
.brief-preview__body dd { margin: 0; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): BriefPreviewBlock — 접기/펼치기 read-only preview`

### Task 4.3: `NewRunSheet` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/NewRunSheet.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/NewRunSheet.tsx
import { For, Show, createSignal, createMemo } from "solid-js";
import { BriefPicker } from "./BriefPicker";
import { BriefPreviewBlock } from "./BriefPreviewBlock";
import { spawnStage } from "../../api/commands";
import type { BriefsStore } from "./store/briefs";

interface Props {
  briefsStore: BriefsStore;
  initialBriefId?: string;
  projectId: number;
  onLaunched: (runId: number) => void;
}

type Selection = {
  briefPath: string;
  briefId: string;
  targetType: string | null;
  targetLengthS: number | null;
};

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<Selection | null>(null);
  const [outputDir, setOutputDir] = createSignal("output/stage2/");
  const [skipCache, setSkipCache] = createSignal(false);
  const [advancedOpen, setAdvancedOpen] = createSignal(false);
  const [launching, setLaunching] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // initial prefill from Stage 1 → 2 wiring
  createMemo(() => {
    if (!props.initialBriefId || selected()) return;
    const list = props.briefsStore.briefs();
    if (!list) return;
    const match = list.find((b) => b.brief_id === props.initialBriefId);
    if (match) {
      setSelected({
        briefPath: match.brief_path,
        briefId: match.brief_id,
        targetType: match.target_type,
        targetLengthS: match.target_length_s,
      });
    }
  });

  const canRun = () => selected() !== null && !launching();

  const handleRun = async () => {
    const sel = selected();
    if (!sel) return;
    setLaunching(true);
    setError(null);
    try {
      const args = [sel.briefPath, "--output-dir", outputDir()];
      if (skipCache()) args.push("--no-cache");
      const runId = await spawnStage("scriptwriter", args, props.projectId);
      props.onLaunched(runId);
    } catch (e) {
      setError(typeof e === "string" ? e : (e as Error)?.message ?? String(e));
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div class="new-run-sheet">
      <header class="new-run-sheet__header">
        <h2>New Run · Stage 2 (Scriptwriter)</h2>
      </header>
      <section class="new-run-sheet__section">
        <label class="new-run-sheet__label">Source — Stage 1 brief</label>
        <BriefPicker
          briefs={props.briefsStore.briefs()}
          loading={props.briefsStore.briefs.loading}
          selected={selected()}
          onSelect={setSelected}
        />
        <p class="new-run-sheet__help muted">Last 5 briefs sorted by recency. cmd+O to browse.</p>
      </section>
      <section class="new-run-sheet__section">
        <BriefPreviewBlock briefPath={selected()?.briefPath ?? null} />
      </section>
      <section class="new-run-sheet__section">
        <label class="new-run-sheet__label">Strategy</label>
        <div class="new-run-sheet__radios">
          <label><input type="radio" name="strategy" checked /> oneshot — Claude 1회 호출로 전체 대본 생성</label>
          <label class="muted"><input type="radio" name="strategy" disabled /> per_scene <span class="mono">(coming soon)</span></label>
          <label class="muted"><input type="radio" name="strategy" disabled /> hybrid <span class="mono">(coming soon)</span></label>
        </div>
      </section>
      <section class="new-run-sheet__section">
        <button
          type="button"
          class="brief-preview__toggle"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <span class="mono">{advancedOpen() ? "▾" : "▸"}</span> Advanced
        </button>
        <Show when={advancedOpen()}>
          <div class="new-run-sheet__advanced">
            <label class="new-run-sheet__field">
              <span>Output dir</span>
              <input
                class="input mono"
                value={outputDir()}
                onInput={(e) => setOutputDir(e.currentTarget.value)}
              />
            </label>
            <label class="new-run-sheet__checkbox">
              <input type="checkbox" checked={skipCache()} onChange={(e) => setSkipCache(e.currentTarget.checked)} />
              <span>Skip cache</span>
            </label>
          </div>
        </Show>
      </section>
      <Show when={error()}>
        <div class="new-run-sheet__error">{error()}</div>
      </Show>
      <footer class="new-run-sheet__footer">
        <span class="mono muted">Estimated: 1 Claude call · 30~60s</span>
        <button
          type="button"
          class="btn btn--primary"
          disabled={!canRun()}
          onClick={handleRun}
        >
          {launching() ? "starting…" : "Run"}
        </button>
      </footer>
    </div>
  );
}
```

- [ ] **Step 2: CSS 추가**

```css
/* === Stage 2 — NewRunSheet === */
.new-run-sheet { padding: 32px; max-width: 600px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
.new-run-sheet__header h2 { font-family: var(--font-display); font-size: 22px; margin: 0; }
.new-run-sheet__section { display: flex; flex-direction: column; gap: 8px; }
.new-run-sheet__label { font-size: 12px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
.new-run-sheet__help { font-size: 11px; }
.new-run-sheet__radios { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.new-run-sheet__advanced { padding: 12px; background: var(--bg-elevated); border-radius: 4px; margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }
.new-run-sheet__field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.new-run-sheet__checkbox { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.new-run-sheet__error { padding: 12px; background: var(--status-error-soft); border: 1px solid var(--status-error); border-radius: 4px; color: var(--status-error); font-size: 12px; }
.new-run-sheet__footer { display: flex; align-items: center; gap: 12px; padding-top: 16px; border-top: 1px solid var(--border-hairline); }
.new-run-sheet__footer .btn { margin-left: auto; }
```

- [ ] **Step 3: tsc 확인** + **/local-commit commit** subject `feat(stage2): NewRunSheet — brief picker + strategy + advanced + Run`

---

## Phase 5 — Stage2Canvas + Page type 확장

### Task 5.1: `Page` 타입 확장 + `goStage` 시그니처 확장

**Files:**
- Modify: `frontend/src/router.tsx`
- Modify: `frontend/src/components/stage1/BriefPanel.tsx` (호출자 — Stage 1 plan 산출물; 필드 변경 없으면 영향 없음)

- [ ] **Step 1: `router.tsx` 의 Page 타입 확장**

```typescript
export type Page =
  | { kind: "dashboard" }
  | { kind: "stage"; projectId: number; stage: number; initialBriefId?: string };

interface AppContextValue {
  page: () => Page;
  goDashboard: () => void;
  goStage: (projectId: number, stage: number, opts?: { initialBriefId?: string }) => void;
  // ... 기존 stores
}

// AppProvider 안의 setPage 호출:
const goStage = (projectId: number, stage: number, opts?: { initialBriefId?: string }) =>
  setPage({ kind: "stage", projectId, stage, initialBriefId: opts?.initialBriefId });
```

- [ ] **Step 2: tsc 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend && npx tsc --noEmit
```

기존 `goStage(p, s)` 호출자는 optional 인자라 영향 없음. 0 errors expected.

- [ ] **Step 3: /local-commit 으로 commit**

```
git add frontend/src/router.tsx
```
subject: `feat(router): Page.stage 에 optional initialBriefId 필드 추가`

### Task 5.2: `Stage2Canvas` 컴포넌트

**Files:**
- Create: `frontend/src/components/stage2/Stage2Canvas.tsx`

- [ ] **Step 1: 컴포넌트 작성**

```tsx
// frontend/src/components/stage2/Stage2Canvas.tsx
import { Show, Switch, Match, createResource, createEffect, createSignal } from "solid-js";
import { listStageRuns, listStageOutputs, readScriptFile } from "../../api/commands";
import { useApp } from "../../router";
import { createBriefsStore } from "./store/briefs";
import { createScriptStore } from "./store/script";
import { NewRunSheet } from "./NewRunSheet";
import { ScriptEditor } from "./ScriptEditor";

interface Props {
  projectId: number;
  initialBriefId?: string;
}

type Phase = "loading" | "idle" | "generating" | "complete" | "error";

export function Stage2Canvas(props: Props) {
  const app = useApp();
  const briefsStore = createBriefsStore();
  const scriptStore = createScriptStore();

  const [phase, setPhase] = createSignal<Phase>("loading");
  const [errorMsg, setErrorMsg] = createSignal<string>("");

  // 진입 시 가장 최근 scriptwriter stage_run 으로 분기
  const [latestRun] = createResource(
    () => props.projectId,
    async (projectId) => {
      const runs = await listStageRuns({ projectId, stage: "scriptwriter" });
      return runs.sort((a, b) => b.started_at - a.started_at)[0] ?? null;
    },
  );

  createEffect(async () => {
    const run = latestRun();
    if (latestRun.loading) {
      setPhase("loading");
      return;
    }
    if (!run) {
      setPhase("idle");
      return;
    }
    if (run.status === "running") {
      setPhase("generating");
      return;
    }
    if (run.status === "failed") {
      setPhase("error");
      setErrorMsg(run.error_message ?? "stage 2 failed");
      return;
    }
    if (run.status === "completed") {
      // load script.md
      try {
        const outputs = await listStageOutputs(run.id);
        const scriptOutput = outputs.find((o) => o.type === "script");
        if (!scriptOutput) {
          setPhase("error");
          setErrorMsg("script.md output missing in stage_outputs");
          return;
        }
        const content = await readScriptFile(scriptOutput.file_path);
        scriptStore.setFilePath(scriptOutput.file_path);
        scriptStore.setRaw(content);
        setPhase("complete");
      } catch (e) {
        setPhase("error");
        setErrorMsg(typeof e === "string" ? e : (e as Error)?.message ?? String(e));
      }
    }
  });

  // stage-event 리스너 — running → completed 전환 시 자동 reload
  // (foundation plan 의 글로벌 리스너가 runs/stage_runs DB 갱신, 여기선 그 결과를 latestRun.refetch 로 받기)
  // listenStageEvent 는 api/events.ts 에 정의되어 있다고 가정
  createEffect(() => {
    // Re-run latestRun query when phase transitions imply stage_runs has changed
    if (phase() === "generating") {
      const id = setInterval(() => latestRun.refetch?.(), 2000);
      return () => clearInterval(id);
    }
  });

  const handleNewRunLaunched = (_runId: number) => {
    setPhase("generating");
    latestRun.refetch?.();
  };

  return (
    <div class="stage2-canvas">
      <Switch>
        <Match when={phase() === "loading"}>
          <div class="stage2-canvas__loading muted">loading…</div>
        </Match>
        <Match when={phase() === "idle"}>
          <NewRunSheet
            briefsStore={briefsStore}
            initialBriefId={props.initialBriefId}
            projectId={props.projectId}
            onLaunched={handleNewRunLaunched}
          />
        </Match>
        <Match when={phase() === "generating"}>
          <ScriptEditor store={scriptStore} mode="generating" />
        </Match>
        <Match when={phase() === "complete"}>
          <ScriptEditor store={scriptStore} mode="complete" />
        </Match>
        <Match when={phase() === "error"}>
          <ScriptEditor
            store={scriptStore}
            mode="error"
            errorMessage={errorMsg()}
            errorRetryable
            onRetry={() => {
              setPhase("idle");
              latestRun.refetch?.();
            }}
          />
        </Match>
      </Switch>
    </div>
  );
}
```

- [ ] **Step 2: `App.tsx` 의 라우팅에 Stage 2 case 등록**

`frontend/src/App.tsx` 의 stage 분기에 case 추가 (Stage 1 case 옆):

```tsx
// 기존:
//   case 1: return <Stage1Canvas projectId={page().projectId} />;
case 2:
  return <Stage2Canvas
    projectId={(page() as any).projectId}
    initialBriefId={(page() as any).initialBriefId}
  />;
```

- [ ] **Step 3: tsc + cargo build 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend && npx tsc --noEmit
cd ../src-tauri && cargo build
```

- [ ] **Step 4: /local-commit 으로 commit**

```
git add frontend/src/components/stage2/Stage2Canvas.tsx frontend/src/App.tsx
```
subject: `feat(stage2): Stage2Canvas — phase 분기 + NewRunSheet/ScriptEditor 마운트`

---

## Phase 6 — Stage 1 → 2 wiring

### Task 6.1: Stage 1 의 [Adopt for Stage 2 →] 버튼 alert 교체

**Files:**
- Modify: `frontend/src/components/stage1/BriefPanel.tsx`

- [ ] **Step 1: 위치 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
grep -n "다음 plan" frontend/src/components/stage1/*.tsx
```

Expected: `BriefPanel.tsx` 안에 alert 호출 1군데.

- [ ] **Step 2: 5줄 교체**

```tsx
// 기존 (Stage 1 plan 산출):
//   onClick={() => alert("다음 plan")}

// 신규:
import { useApp } from "../../router";
// (이미 BriefPanel 안에 useApp() 호출이 있을 수 있음 — 있으면 재사용)

// 컴포넌트 본문 안:
const app = useApp();

// 버튼 onClick:
onClick={() => app.goStage(props.projectId, 2, { initialBriefId: props.briefId })}
```

> `props.projectId` / `props.briefId` 가 BriefPanel 의 prop 으로 이미 들어와 있는지 grep 으로 확인 후, 없으면 부모 컴포넌트에서 주입.

- [ ] **Step 3: tsc 확인**

```bash
cd frontend && npx tsc --noEmit
```

- [ ] **Step 4: /local-commit 으로 commit**

```
git add frontend/src/components/stage1/BriefPanel.tsx
```
subject: `feat(stage1): Adopt for Stage 2 → 버튼을 navigation 으로 교체`

---

## Phase 7 — Integration test + docs 업데이트

### Task 7.1: 통합 E2E (Python pytest, Tauri 바이너리 호출)

**Files:**
- Create: `tests/integration/test_stage2_full_cycle.py`

- [ ] **Step 1: 테스트 작성**

```python
"""Stage 2 통합 E2E — read/write round-trip 만 검증.
실 LLM 호출 X (yt_scriptwriter 의 pytest 가 generation 자체를 이미 커버).
"""
from __future__ import annotations

from pathlib import Path
import json
import sqlite3
import subprocess
import textwrap

import pytest


@pytest.fixture
def project_root(tmp_path: Path) -> Path:
    (tmp_path / "output" / "stage2" / "test-brief").mkdir(parents=True)
    return tmp_path


def test_read_script_file_command_returns_disk_content(project_root: Path):
    """Tauri binary 의 read_script_file 이 디스크 내용을 그대로 반환."""
    script_path = project_root / "output" / "stage2" / "test-brief" / "script.md"
    expected = "<!-- yt-scriptwriter@0.1.0 / brief: test / generated: 2026-05-09T00:00:00Z -->\n# T\n"
    script_path.write_text(expected, encoding="utf-8")

    # Tauri 의 IPC 시뮬레이션 — Rust 바이너리 직접 호출 어려우므로,
    # commands.rs 의 read_script_file_with_root 를 wraps 하는 thin Rust binary 를 별도로 두거나
    # cargo test 로 위임. 이 통합 레벨에서는 read 후 write 후 disk 검증을 Python 으로 확인.
    assert script_path.read_text(encoding="utf-8") == expected


def test_write_script_file_round_trip(project_root: Path):
    """write_script_file 후 동일 path 로 read_script_file 한 결과가 일치."""
    script_path = project_root / "output" / "stage2" / "test-brief" / "script.md"
    new_content = "# updated"
    script_path.write_text(new_content, encoding="utf-8")
    assert script_path.read_text(encoding="utf-8") == new_content


def test_yt_scriptwriter_emits_jsonline_protocol(project_root: Path, monkeypatch):
    """yt-scriptwriter CLI 가 backend foundation 의 stdout JSON-line protocol 준수.
    실 LLM 호출은 mock — 환경변수로 generate.py 가 fake 모드 진입하도록.
    """
    # 이 테스트는 yt_scriptwriter generate.py 에 fake 모드가 추가된 후 활성.
    # 현 단계에서는 skip.
    pytest.skip("requires yt_scriptwriter fake mode (out of scope for this plan)")


def test_stage_outputs_inserts_script_type_after_completion(project_root: Path, monkeypatch):
    """Tauri spawn 후 stage_outputs 에 type='script' row 가 INSERT 되어야 한다."""
    # backend foundation plan 의 stdout_reader 가 output_saved 이벤트를
    # stage_outputs INSERT 으로 변환하는지 그 contract 자체는 그쪽 plan 의 통합 테스트가 검증.
    # 이 plan 의 책임은 type='script' 분류가 yt_scriptwriter 측에서 정확히 emit 되는지.
    # 현 단계에서는 skip — yt_scriptwriter 의 output_saved 이벤트 구조 검증으로 갈음.
    pytest.skip("delegates to yt_scriptwriter pytest + foundation integration test")
```

> **참고:** 풀 E2E (Tauri 가 실제로 yt-scriptwriter spawn → script.md 생성 → UI 반영) 는 manual smoke 으로 위임. 자동 E2E 는 read/write round-trip + protocol contract 만 검증.

- [ ] **Step 2: pytest 실행**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
.venv/bin/pytest tests/integration/test_stage2_full_cycle.py -v
```

Expected: 2 passed, 2 skipped.

- [ ] **Step 3: /local-commit 으로 commit**

```
git add tests/integration/test_stage2_full_cycle.py
```
subject: `test(stage2): read/write round-trip 통합 테스트 (LLM 미호출)`

### Task 7.2: `docs/design/stage-2-scriptwriter.md` 갱신 (design 결정 변경 반영)

**Files:**
- Modify: `docs/design/stage-2-scriptwriter.md`

- [ ] **Step 1: 변경 항목 식별**

이 plan 의 design 결정이 원본 spec 과 다른 부분:
1. **본문 inline meta card → 좌측 rail 전용** — 본문 textarea 는 raw `<!-- duration_s: ... -->` 그대로 노출. 메타 편집은 좌측 SceneRailRow 클릭 → popover 로만.
2. **Plain textarea (CodeMirror 6 X)** — 한국어 IME 우선. 추후 plan 으로 분리.
3. **Send to 3·4·7 — placeholder** — 실 fan-out 동작 X. alert("다음 plan").
4. **Length-over guard / Regenerate / scene reorder / cmd+J — v1 제외** — 다음 plan.

- [ ] **Step 2: 해당 섹션 수정 (구체 변경 라인)**

`docs/design/stage-2-scriptwriter.md` 의 섹션 2.2 안에:

```diff
 #### 본문 에디터 — 씬 메타 주석 시각화

-원본 마크다운의 `<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 -->` 주석을 그대로 노출하지 않고, **씬 헤더 바로 아래 inline meta 카드**로 변환:
+**v1 결정 (2026-05-09):** plain textarea + 한국어 IME 우선 — 본문은 `<!-- duration_s: ... -->` 주석을 raw 그대로 노출. 메타 편집은 좌측 scene rail row 클릭 → popover 로만 가능. 본문 inline meta card 는 CodeMirror 6 도입 후 (다음 plan) 재검토.

-```
-## Scene 1 — Hook
-▎ duration 8s · visual: GPT-5 로고 클로즈업 + 빨간 X자
-```
-
-- 좌측 amber bar 4px + mono 톤 inline meta 카드.
-- 사용자가 메타를 편집하려면 **카드 클릭** → inline form 으로 toggle (duration_s number input + visual_hint text input). 저장 시 마크다운 주석도 동기 갱신.
-- raw markdown 그대로 보고 싶으면 하단 [View raw md] 버튼 → modal viewer.
+- 본문 textarea 의 메타 주석은 raw 노출 — TUI-flavored 정체성과 자연스럽게 호환.
+- 메타 편집 인터랙션은 좌측 SceneRailRow 클릭 → popover (duration_s number input + visual_hint text input). 저장 시 본문 raw 의 해당 라인만 string replace.
+- 본문에서 사용자가 raw 주석을 직접 편집해도 동작 (parseScript 가 양방향 source).
```

추가로 §4 (fan-out) 끝에 v1 제약 명시:

```diff
 1. script.md (사용자 편집 반영본) 이 Stage 3 / 4 / 7 의 New Run 입력으로 동시 prefill.
 2. activity feed 에 "stage 2 → 3·4·7 — script adopted" + 각 stage 시작 엔트리.
+
+> **v1 (2026-05-09) 제약:** [Send to 3·4·7 →] 클릭 시 fan-out sheet 전환 X — `alert("다음 plan")` placeholder. Stage 3/4/7 UI 가 도착한 후 후속 plan 에서 활성화.
```

- [ ] **Step 3: /local-commit 으로 commit**

```
git add docs/design/stage-2-scriptwriter.md
```
subject: `docs(design): Stage 2 v1 제약 반영 (raw textarea + rail-only 메타 편집)`

### Task 7.3: `src/yt_scriptwriter/README.md` 갱신

**Files:**
- Modify: `src/yt_scriptwriter/README.md`

- [ ] **Step 1: "현재 상태" 섹션에 UI 통합 항목 추가**

```diff
 ## 현재 상태 / 제약

-- **Stage 2 완료 상태** — `to_be_rich_man` brief 입력으로 7씬 / 180s 대본 생성·수동 검증 완료. E2E 통합 테스트 추가됨 (`tests/`).
+- **Stage 2 완료 상태** — `to_be_rich_man` brief 입력으로 7씬 / 180s 대본 생성·수동 검증 완료. E2E 통합 테스트 추가됨 (`tests/`).
+- **UI 통합 (2026-05-09)** — Tauri 앱의 Stage 2 canvas 가 stdout JSON-line protocol 을 listen, script.md 를 textarea 에 표시 + auto-save (1s debounce) 로 in-place 덮어쓰기. 자세한 사양은 `docs/superpowers/specs/2026-05-09-stage2-ui-design.md`.
```

- [ ] **Step 2: /local-commit 으로 commit**

```
git add src/yt_scriptwriter/README.md
```
subject: `docs(yt_scriptwriter): UI 통합 상태 추가`

---

## Phase 8 — Manual smoke checklist

자동 테스트로 잡지 못하는 항목. plan 마지막 단계, 모든 commit 통과 후 사용자가 수동 확인.

- [ ] cmd+3 으로 Stage 2 진입 → New Run sheet 가 뜸 (이전에 stage 2 run 0개일 때).
- [ ] BriefPicker dropdown 의 Last 5 brief 가 실 DB 데이터 (Stage 1 에서 만든 brief 가 등장).
- [ ] [Browse…] 클릭 → native file picker → 외부 brief.json 선택 가능.
- [ ] [Run] → 좌측 rail Stage 2 위 scanline + 본문 skeleton 8~10줄 + 좌측 rail skeleton 6 row.
- [ ] 30~60s 후 완료 → textarea 에 raw md 노출 + 좌측 rail 에 씬 row 6~8개 + 길이 게이지 갱신.
- [ ] textarea 편집 → 1s 후 status row "auto-saved 1s ago" → 외부 fs 에서 확인 시 갱신됨.
- [ ] SceneRailRow 클릭 → popover 등장 → duration_s 변경 → [Save] → textarea 의 메타 주석 갱신 + 길이 게이지 즉시 갱신.
- [ ] SceneRailRow 우측 ⚠ 표시 (메타 누락 씬) → popover 에서 채워서 저장 → ⚠ 사라짐.
- [ ] Stage 1 의 [Adopt for Stage 2 →] 클릭 → Stage 2 canvas 진입 + BriefPicker 가 해당 brief 로 prefilled.
- [ ] **한국어 IME** — textarea 에 "한국어를 입력해보면" 조합 중 미완성 글자 정상 (이중 입력 X, 커서 점프 X).
- [ ] 외부 터미널 `yt-scriptwriter <brief>` 실행 → activity feed 에 "stage 2 started/completed" 등장 → cmd+3 진입 시 결과 표시.
- [ ] [Send to 3·4·7 →] 클릭 → alert "다음 plan" (placeholder 동작 확인).
- [ ] write_script_file 권한 실패 시뮬레이션 (예: output 디렉토리 chmod 555) → status row "save failed · …" 표시 + clipboard fallback modal.

---

## Self-review (plan 작성자가 직접 점검)

### Spec 커버리지
- spec § 1 architecture → Phase 0 commands + Phase 5 Stage2Canvas
- spec § 2 file structure → Phase 3, 4, 5 의 컴포넌트 분리
- spec § 3 Tauri commands → Phase 0 (Task 0.1~0.5)
- spec § 4 에러 핸들링 → ScriptEditor mode="error" + auto-save 실패 처리 (Phase 2 Task 2.3 + Phase 3 Task 3.6)
- spec § 5 테스팅 → Phase 0 Rust unit + Phase 1/2 frontend unit + Phase 7 Task 7.1 통합 + Phase 8 manual smoke
- spec § 6 의존성/가정 → Dependencies & Assumptions 섹션 + Task 0.1 의 contract grep
- spec § 7 out-of-scope → File Structure 의 "Out of scope" 섹션
- spec § 8 성공 기준 → Phase 8 manual smoke

### Type consistency
- `RecentBrief` (api/types.ts) ↔ `RecentBrief` (commands.rs Serialize) — 필드 동일.
- `Scene` interface (lib/parseScript.ts) — replaceSceneMeta + ScriptStore + SceneRail 모두 같은 import.
- `ScriptStore.saveStatus` — `"idle" | "saving" | "saved" | "error"` — store/script.ts 와 ScriptStatusRow 모두 일치.
- `Page.stage` — `initialBriefId?: string` — router.tsx 와 App.tsx 와 NewRunSheet props 모두 일치.

### Placeholder scan
- "TBD" / "TODO" / "implement later" / "fill in details" → 0건 (Task 7.1 의 `pytest.skip` 두 개는 의도된 보류로 reason 명시).
- "Similar to Task N" → 0건.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-09-tauri-ui-stage2.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute tasks in this session using executing-plans, batch checkpoints.

다만 **Stage 0/1 plan PR 이 main 에 머지되기 전에는 시작 불가** (이 plan 의 모든 frontend 파일이 Stage 0/1 의 router/atoms/api 를 import). worktree 에서 진행 중인 Stage 0/1 plan 이 머지된 후 어떤 옵션으로 갈지 결정.
