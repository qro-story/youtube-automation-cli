# Tauri UI · Foundation + Dashboard + Stage 0/1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** youtube-automation 의 Tauri 앱 UI 1차 범위 — DESIGN.md 가 정의한 "Foundation + Projects Dashboard + Stage 0 (yt-scraper) + Stage 1 (yt-benchmarker)" 까지를 구현해 사용자가 데스크톱 앱 안에서 키워드 입력 → Stage 0 후보 검수 → 일부 선택 → Stage 1 brief 검수 → Stage 2 입력 prefill 까지 한 사이클을 클릭/키보드만으로 수행 가능하게 한다.

**Architecture:** Tauri 백엔드 (`src-tauri/`) 가 dead_code 상태로 남아 있던 spawn/cancel/cost/stdout_reader 를 `#[tauri::command]` 으로 노출하는 commands 모듈을 새로 둔다. UI 가 이 typed command 를 invoke + Tauri event ("stage-event", "activity-snapshot") 를 listen 해서 reactive 하게 화면을 갱신한다. 프론트엔드는 SolidJS + Vite (`frontend/`), 단일 global stylesheet (`prototype/ver.1.0.0/app.css` 의 토큰 + 컴포넌트 룰을 채택, DESIGN.md 의 Korean fallback / text-wrap pretty 정정 포함). Dashboard 와 stage canvas 는 in-place swap 으로 전환 — modal 페이지 전환 X. SQLite 가 SSOT 이므로 frontend cache 는 store signal 만, persistent state 는 DB. 새 `projects` 테이블이 dashboard 의 1차 시민 데이터를 담는다.

**Tech Stack:** Rust + Tauri v2 (rusqlite, tokio, nix, libc), Python 3.10+ stage CLIs (이미 yt_common protocol 통해 stdout JSON-line emit 중), SolidJS 1.8 + Vite 5 + TypeScript (frontend), single global CSS w/ CSS variables, vitest + @solidjs/testing-library + jsdom (frontend tests).

**참조 문서:**
- 디자인 SSOT: `DESIGN.md` (1018 줄, 시스템 토큰 + 컴포넌트 인벤토리)
- 화면 사양: `docs/design/projects-dashboard.md`, `docs/design/stage-0-scraper.md`, `docs/design/stage-1-benchmarker.md`
- 시각 참조: `prototype/ver.1.0.0/{app.css,components.jsx,projects-dashboard.jsx,stage-0.jsx,stage-1.jsx,YT Auto TUI Hi-Fi.html}` — 디자이너가 검증한 hi-fi prototype
- Backend foundation 패턴: `docs/superpowers/plans/2026-05-09-macos-app-foundation.md`
- DB 현재 상태: `db/migrations/0001_init.sql` (runs / stage_runs / stage_outputs / cost_events / app_meta)

---

## File Structure

이 plan 이 만들거나 수정할 파일들. **Out of scope** 는 다음 plan (Stage 2~7 UI) 으로 미룬다.

### Create (신규)

**Backend (Rust):**
- `db/migrations/0002_projects.sql` — `projects` 테이블 + `runs.project_id` FK
- `src-tauri/src/commands.rs` — `#[tauri::command]` 모듈 (project / run / stage_run / cancel / spawn / quota CRUD)
- `src-tauri/src/run_manager.rs` — spawn → pump 비동기 attach + active pid 레지스트리
- `src-tauri/src/quota.rs` — youtube_quota / today_burn 집계 helper
- `src-tauri/tests/commands_smoke.rs` — Rust integration test (memory db + stub spawn)

**Frontend (SolidJS):**
- `frontend/src/api/types.ts` — `Project`, `Run`, `StageRun`, `StageOutput`, `CostEvent`, event payload 타입
- `frontend/src/api/commands.ts` — typed `invoke<T>(...)` wrapper
- `frontend/src/api/events.ts` — `listen` wrapper + 이벤트 dispatcher
- `frontend/src/store/projects.ts` — projects signal + filter / sort / focus
- `frontend/src/store/runs.ts` — active stage_runs signal + activity feed 누적
- `frontend/src/store/today.ts` — today_burn / quota signal
- `frontend/src/store/keyboard.ts` — 글로벌 단축키 등록
- `frontend/src/styles/tokens.css` — DESIGN.md 토큰 (color / type / space / radius)
- `frontend/src/styles/fonts.css` — Cabinet Grotesk + Instrument Sans + IBM Plex Mono + Pretendard fallback
- `frontend/src/styles/base.css` — element reset + text-wrap pretty 룰 + .mono / .display 유틸
- `frontend/src/styles/components.css` — atom 컴포넌트 클래스 (.btn, .input, .card, .sheet, .badge, .led, .chip, .checkbox, .radio, .scanline, .skel)
- `frontend/src/components/atoms/LED.tsx`
- `frontend/src/components/atoms/StatusBadge.tsx`
- `frontend/src/components/atoms/CostChip.tsx`
- `frontend/src/components/atoms/Kbd.tsx`
- `frontend/src/components/atoms/Button.tsx`
- `frontend/src/components/atoms/Input.tsx`
- `frontend/src/components/atoms/Select.tsx`
- `frontend/src/components/atoms/Checkbox.tsx`
- `frontend/src/components/atoms/Radio.tsx`
- `frontend/src/components/atoms/Chip.tsx`
- `frontend/src/components/atoms/FieldLabel.tsx`
- `frontend/src/components/atoms/Skeleton.tsx`
- `frontend/src/components/shell/Window.tsx` — titlebar + menubar
- `frontend/src/components/shell/Layout.tsx` — 3-pane shell (rail / main / feed) + resize
- `frontend/src/components/shell/BottomStatusBar.tsx`
- `frontend/src/components/shell/Sheet.tsx`
- `frontend/src/components/shell/Modal.tsx`
- `frontend/src/components/shell/PanelHeader.tsx`
- `frontend/src/components/shell/CommandPalette.tsx` — ⌘K
- `frontend/src/components/shell/ActivityFeed.tsx`
- `frontend/src/components/dashboard/HomeRail.tsx`
- `frontend/src/components/dashboard/HeroHeader.tsx`
- `frontend/src/components/dashboard/FilterRow.tsx`
- `frontend/src/components/dashboard/ProjectTable.tsx`
- `frontend/src/components/dashboard/ProjectRow.tsx`
- `frontend/src/components/dashboard/StageProgressBar.tsx`
- `frontend/src/components/dashboard/StatusDot.tsx`
- `frontend/src/components/dashboard/EmptyState.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `frontend/src/components/stage/StageRail.tsx`
- `frontend/src/components/stage/StageThumb.tsx`
- `frontend/src/components/stage0/Stage0Canvas.tsx`
- `frontend/src/components/stage0/NewSearchSheet.tsx`
- `frontend/src/components/stage0/CandidateGrid.tsx`
- `frontend/src/components/stage0/CandidateCard.tsx`
- `frontend/src/components/stage0/VideoThumb.tsx`
- `frontend/src/components/stage1/Stage1Canvas.tsx`
- `frontend/src/components/stage1/NewRunSheet.tsx`
- `frontend/src/components/stage1/PatternsPanel.tsx`
- `frontend/src/components/stage1/PatternCard.tsx`
- `frontend/src/components/stage1/InsightCard.tsx`
- `frontend/src/components/stage1/BriefPanel.tsx`
- `frontend/src/router.tsx` — page enum + active project signal
- `frontend/src/App.tsx` — 위 모든 것을 묶는 root
- `frontend/src/test-utils.tsx` — vitest + Solid testing 공통 helper
- `frontend/vitest.config.ts`
- 각 컴포넌트별 `*.test.tsx` (atoms 7개 + dashboard 핵심 + stage canvas 핵심 = 약 20개)

### Modify (기존)

- `src-tauri/src/lib.rs` — commands 등록 + run_manager state 관리 + caffeinate 결합
- `src-tauri/src/spawn.rs` — `#[allow(dead_code)]` 제거 + `spawn_stage` 시그니처 안정화
- `src-tauri/src/cancel.rs` — `#[allow(dead_code)]` 제거
- `src-tauri/src/stdout_reader.rs` — `#[allow(dead_code)]` 제거 + `pump` 호출 경로 정착
- `src-tauri/src/caffeinate.rs` — `#[allow(dead_code)]` 제거 + run_manager 와 결합
- `src-tauri/src/db.rs` — 0002 마이그레이션 embed
- `src-tauri/src/recovery.rs` — projects 테이블 추가 후 recovery 영향 범위 확인 (변경 거의 없음)
- `src-tauri/Cargo.toml` — `serde_json` features (이미 있음, 확인만), `uuid` 추가 (project slug 용)
- `db/migrate.py` — 0002 적용 (Python 측에서도 1회 검증)
- `frontend/package.json` — `solid-js` 유지, `@solid-primitives/keyboard` (단축키), `@kobalte/core` (a11y dialog/sheet), `vitest` + `@solidjs/testing-library` + `jsdom` 추가
- `frontend/vite.config.ts` — vitest 설정 + alias `@/`
- `frontend/tsconfig.json` — `paths` 추가
- `frontend/index.html` — title / meta / 폰트 preconnect
- `frontend/src/main.tsx` — placeholder 제거 + App.tsx 마운트
- `tauri.conf.json` — `productName` 한국어 / window 옵션 검토 (변경 없을 가능성 큼)
- `pyproject.toml` — 변경 없음 (CLI 들이 이미 yt_common 사용)
- `.gitignore` — `frontend/coverage/` 추가

### Out of scope (다음 plan)

- Stage 2~7 화면 (scriptwriter / tts / storyboarder / imager / editor / thumbnailer)
- Tweaks panel (`prototype/ver.1.0.0/tweaks-panel.jsx`) — accent variant 토글, density mode, 키보드 매핑 편집
- Settings sheet (API key 관리, output dir 변경)
- Notification UI (Tauri notification plugin 은 backend 에 install 됨)
- Distribution (codesign / notarize / dmg) — Phase 8 smoke 까지만
- Live YouTube quota 실측 — Phase 0 quota.rs 는 placeholder + cost 집계만, YouTube API 호출은 Stage 0 CLI 가 알아서

---

## Phase 0 — Backend: Tauri commands 노출 + projects 테이블

### Task 0.1: `projects` 테이블 마이그레이션 (0002)

**Files:**
- Create: `db/migrations/0002_projects.sql`
- Modify: `src-tauri/src/db.rs`
- Modify: `db/migrate.py`
- Create: `tests/db/test_migrate_0002.py`

`projects` 는 dashboard 의 1차 시민. `runs` 는 keyword 만 가지므로 user-facing title / slug / pinned / archived 가 별개 테이블에 산다. 한 project 가 여러 run 을 가질 수 있다 (재실행, 변주). "현재 stage" 는 runs/stage_runs 를 join 해서 derive — projects 자체에 상태 컬럼을 두지 않는다 (SSOT 가 stage_runs).

- [ ] **Step 1: 실패 테스트 작성 — `tests/db/test_migrate_0002.py`**

```python
"""Test 0002 projects migration."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from db.migrate import apply_all_migrations


def test_projects_table_created(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
    assert {"id", "slug", "title", "query", "created_at", "updated_at",
            "pinned", "archived"}.issubset(cols)


def test_runs_has_project_id(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    cols = {row[1] for row in conn.execute("PRAGMA table_info(runs)").fetchall()}
    assert "project_id" in cols


def test_idempotent(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)
    apply_all_migrations(db_path)  # second time should not raise

    conn = sqlite3.connect(db_path)
    rows = conn.execute("SELECT COUNT(*) FROM projects").fetchone()
    assert rows[0] == 0


def test_project_slug_unique(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO projects (slug, title, query, created_at, updated_at) "
        "VALUES ('ai-news-001', 'AI News', 'AI 뉴스', 1, 1)"
    )
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at) "
            "VALUES ('ai-news-001', 'dup', 'dup', 2, 2)"
        )
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
.venv/bin/pytest tests/db/test_migrate_0002.py -v
```

Expected: 4 fail (`projects` 테이블 없음 / `project_id` 컬럼 없음 등).

- [ ] **Step 3: 마이그레이션 SQL 작성 — `db/migrations/0002_projects.sql`**

```sql
-- youtube-automation app.db schema v2
-- Adds projects (UI 1차 시민) + runs.project_id FK

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  query TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_projects_pinned ON projects(pinned, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_archived ON projects(archived);

-- runs 에 project_id 추가 (NULL 허용 — 외부 CLI 직접 실행은 project 없음)
-- SQLite 는 ALTER TABLE ADD COLUMN 만 지원 (REFERENCES 직접 추가 불가),
-- 따라서 새 컬럼만 추가하고 외래키 제약은 향후 마이그레이션에서 새 테이블 swap 으로.
ALTER TABLE runs ADD COLUMN project_id INTEGER REFERENCES projects(id);
CREATE INDEX IF NOT EXISTS idx_runs_project_id ON runs(project_id);

UPDATE app_meta SET value='2' WHERE key='schema_version';
INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '2');
```

> **주의:** SQLite 의 `ALTER TABLE ADD COLUMN` 은 트랜잭션 안에서도 실행 가능하지만 컬럼이 이미 있으면 에러. `migrate.py` 가 멱등 호출되려면 `PRAGMA table_info(runs)` 를 미리 검사하거나 try/except 처리. 다음 step 에서 적용.

- [ ] **Step 4: `db/migrate.py` 가 0002 도 멱등 적용하도록 수정**

기존 `migrate.py` 가 어떻게 생겼는지 먼저 확인:

```bash
cat /Users/kyle/Documents/projects/youtube-automation/db/migrate.py
```

핵심: `apply_all_migrations(db_path)` 함수가 `migrations/` 폴더의 모든 `.sql` 파일을 정렬 순서대로 실행. `ALTER TABLE ADD COLUMN` 은 멱등이 아니므로 (`duplicate column name: project_id` 에러), 0002 적용 전에 컬럼 존재 여부 검사 필요.

`migrate.py` 안에 helper 추가 (Python 측에서만 — Rust 측은 다음 task 에서):

```python
def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(row[1] == column for row in rows)


def apply_all_migrations(db_path: pathlib.Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            sql = sql_file.read_text(encoding="utf-8")
            # 0002 멱등성: project_id 가 이미 있으면 ALTER 줄을 skip 해 statement 분기.
            if "ADD COLUMN project_id" in sql and _column_exists(conn, "runs", "project_id"):
                sql = "\n".join(
                    line for line in sql.splitlines()
                    if "ADD COLUMN project_id" not in line
                )
            conn.executescript(sql)
        conn.commit()
    finally:
        conn.close()
```

- [ ] **Step 5: 테스트 실행 → 통과 확인**

```bash
.venv/bin/pytest tests/db/test_migrate_0002.py -v
```

Expected: 4 passed.

- [ ] **Step 6: Rust 측 `db.rs` 가 0002 도 embed 하도록 수정**

`src-tauri/src/db.rs` 에서:

```rust
const MIGRATION_0001: &str = include_str!("../../db/migrations/0001_init.sql");
const MIGRATION_0002: &str = include_str!("../../db/migrations/0002_projects.sql");
```

`Db::open` 안 마이그레이션 적용 부분을 helper 로 추출:

```rust
impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("cannot create db parent {:?}", parent))?;
        }
        let conn = Connection::open(path)
            .with_context(|| format!("opening sqlite at {:?}", path))?;

        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        apply_migration(&conn, MIGRATION_0001, "0001_init.sql")?;
        apply_migration_0002(&conn)?;

        Ok(Self { conn: Mutex::new(conn) })
    }
}

fn apply_migration(conn: &Connection, sql: &str, name: &str) -> Result<()> {
    conn.execute_batch(sql).with_context(|| format!("applying {}", name))?;
    Ok(())
}

fn apply_migration_0002(conn: &Connection) -> Result<()> {
    // 멱등성: project_id 컬럼이 이미 있으면 ALTER 줄을 빼고 적용.
    let already_has_project_id: bool = {
        let mut stmt = conn.prepare("PRAGMA table_info(runs)")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        rows.iter().any(|c| c == "project_id")
    };
    let sql: String = if already_has_project_id {
        MIGRATION_0002
            .lines()
            .filter(|l| !l.contains("ADD COLUMN project_id"))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        MIGRATION_0002.to_string()
    };
    conn.execute_batch(&sql).context("applying 0002_projects.sql")?;
    Ok(())
}
```

- [ ] **Step 7: Rust 측 db unit test 추가 — `src-tauri/src/db.rs` 의 `#[cfg(test)] mod tests`**

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db_path() -> PathBuf {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let mut p = std::env::temp_dir();
        p.push(format!("yt_db_test_{}_{}.db", std::process::id(), nanos));
        p
    }

    #[test]
    fn migration_idempotent_on_repeated_open() {
        let path = temp_db_path();
        let _db1 = Db::open(&path).unwrap();
        let _db2 = Db::open(&path).unwrap();  // re-opening should not error.
    }

    #[test]
    fn projects_table_exists_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let count: i64 = db
            .with(|c| {
                Ok(c.query_row(
                    "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='projects'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn runs_has_project_id_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let cols: Vec<String> = db
            .with(|c| {
                let mut stmt = c.prepare("PRAGMA table_info(runs)")?;
                let rows = stmt
                    .query_map([], |r| r.get::<_, String>(1))?
                    .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
                Ok(rows)
            })
            .unwrap();
        assert!(cols.iter().any(|c| c == "project_id"));
    }
}
```

- [ ] **Step 8: Rust 측 cargo test**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo test db::tests
```

Expected: 3 passed (idempotent, projects_table_exists, runs_has_project_id).

- [ ] **Step 9: Commit (use /local-commit)**

`git add db/migrations/0002_projects.sql db/migrate.py tests/db/test_migrate_0002.py src-tauri/src/db.rs` 후 `/local-commit` 으로 subject:
`feat(db): 0002 projects table migration + runs.project_id FK`

### Task 0.2: dead_code 제거 + spawn / cancel / pump 시그니처 안정화

Backend foundation plan 종료 시점에 `spawn.rs`, `cancel.rs`, `stdout_reader.rs`, `caffeinate.rs`, `cost.rs` 가 `#[allow(dead_code)]` 였다. UI 가 이걸 호출하는 commands 모듈을 만들면서 attribute 를 모두 제거.

**Files:**
- Modify: `src-tauri/src/spawn.rs`
- Modify: `src-tauri/src/cancel.rs`
- Modify: `src-tauri/src/stdout_reader.rs`
- Modify: `src-tauri/src/caffeinate.rs`
- Modify: `src-tauri/src/cost.rs`

- [ ] **Step 1: spawn.rs 시그니처 검토**

기존 `spawn_stage(program, args, env)` 가 그대로 좋은지 확인:
- `program: &str` (예: `"yt-scraper"`)
- `args: &[&str]` (예: `["AI 뉴스", "--days", "30"]`)
- `env: Vec<(String, String)>` (예: `[("RUN_ID", "42"), ("YT_DB_PATH", "...")]`)

`SpawnResult { child, pid }` 에서 `child` 의 `stdout`/`stderr` 을 외부로 꺼내야 pump 호출 가능. 변경:

```rust
pub fn spawn_stage(
    program: &str,
    args: &[&str],
    env: Vec<(String, String)>,
) -> Result<SpawnResult> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    cmd.kill_on_drop(false);
    for (k, v) in env {
        cmd.env(k, v);
    }
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() == -1 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut child = cmd.spawn().context("failed to spawn stage subprocess")?;
    let pid = child.id().context("child has no pid")? as i32;
    let stdout = child.stdout.take().context("stdout pipe missing")?;
    let stderr = child.stderr.take().context("stderr pipe missing")?;

    Ok(SpawnResult { child, pid, stdout, stderr })
}

pub struct SpawnResult {
    pub child: Child,
    pub pid: i32,
    pub stdout: ChildStdout,
    pub stderr: ChildStderr,
}
```

`#[allow(dead_code)]` 제거.

- [ ] **Step 2: cancel.rs / stdout_reader.rs / caffeinate.rs / cost.rs 의 `#[allow(dead_code)]` 모두 제거**

각 파일에서 `grep -n "#\[allow(dead_code)\]"` 로 위치 찾고 attribute 줄을 삭제. `cargo check` 가 새 commands 모듈 도입 후 깔끔하게 통과해야 한다 (현재는 unused 라 경고 폭탄을 막던 것).

- [ ] **Step 3: cargo check 잠시 실행 (warning 만 발생, 다음 task 에서 commands 모듈 추가하면 사라질 것)**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo check
```

Expected: warning 으로만 (unused functions). 에러 없음.

- [ ] **Step 4: Commit (use /local-commit)**

`git add src-tauri/src/spawn.rs src-tauri/src/cancel.rs src-tauri/src/stdout_reader.rs src-tauri/src/caffeinate.rs src-tauri/src/cost.rs` 후 `/local-commit` 으로 subject:
`refactor(tauri): drop #[allow(dead_code)] now that commands consume them`

### Task 0.3: `commands.rs` — 읽기 전용 query commands

Dashboard 와 stage canvas 가 가장 자주 호출하는 command 군. 모두 short-running, no side-effects.

**Files:**
- Create: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`
- Create: `src-tauri/tests/commands_smoke.rs`

- [ ] **Step 1: `commands.rs` 의 첫 8개 read-only command 작성**

```rust
//! Tauri commands invoked from the SolidJS frontend.
//!
//! Read-only queries first; spawn/cancel are in run_manager.rs.

use crate::db::Db;
use anyhow::Context as _;
use serde::Serialize;
use std::sync::Arc;
use tauri::State;

#[derive(Serialize)]
pub struct ProjectRow {
    pub id: i64,
    pub slug: String,
    pub title: String,
    pub query: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned: bool,
    pub archived: bool,
    /// 가장 최근 stage_run 이 가리키는 stage 이름 ('scraper'/'benchmarker'/...). NULL 이면 아직 한 번도 안 돈 신생 project.
    pub current_stage: Option<String>,
    /// 가장 최근 stage_run 의 status (running/completed/failed/...).
    pub current_status: Option<String>,
    /// 같은 project 의 모든 stage_run cost_cents 합.
    pub total_cost_cents: i64,
    /// 같은 project 의 runs 수.
    pub runs_count: i64,
}

#[tauri::command]
pub async fn list_projects(db: State<'_, Arc<Db>>) -> Result<Vec<ProjectRow>, String> {
    db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                p.id, p.slug, p.title, p.query, p.created_at, p.updated_at, p.pinned, p.archived,
                (SELECT sr.stage FROM stage_runs sr
                   JOIN runs r ON r.id = sr.run_id
                  WHERE r.project_id = p.id
                  ORDER BY sr.started_at DESC LIMIT 1) AS current_stage,
                (SELECT sr.status FROM stage_runs sr
                   JOIN runs r ON r.id = sr.run_id
                  WHERE r.project_id = p.id
                  ORDER BY sr.started_at DESC LIMIT 1) AS current_status,
                COALESCE((SELECT SUM(sr.cost_cents) FROM stage_runs sr
                            JOIN runs r ON r.id = sr.run_id
                           WHERE r.project_id = p.id), 0) AS total_cost_cents,
                COALESCE((SELECT COUNT(*) FROM runs r WHERE r.project_id = p.id), 0) AS runs_count
             FROM projects p
             ORDER BY p.pinned DESC, p.updated_at DESC",
        )?;
        let rows: Vec<ProjectRow> = stmt
            .query_map([], |r| {
                Ok(ProjectRow {
                    id: r.get(0)?,
                    slug: r.get(1)?,
                    title: r.get(2)?,
                    query: r.get(3)?,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                    pinned: r.get::<_, i64>(6)? != 0,
                    archived: r.get::<_, i64>(7)? != 0,
                    current_stage: r.get(8)?,
                    current_status: r.get(9)?,
                    total_cost_cents: r.get(10)?,
                    runs_count: r.get(11)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_project(db: State<'_, Arc<Db>>, id: i64) -> Result<Option<ProjectRow>, String> {
    let mut all = list_projects(db).await?;
    Ok(all.drain(..).find(|p| p.id == id))
}
```

> 위 한 묶음에 read-only 쿼리들이 모이게 한 뒤 5~6개 command 더 (list_recent_runs, list_stage_runs, list_stage_outputs, today_burn, recent_activity, ...) 를 추가. 각 command 는 위 패턴을 따른다 — `Result<T, String>` 시그니처, `State<'_, Arc<Db>>` 첫 인자, `db.with(|conn| ...)` 바디.

- [ ] **Step 2: 나머지 read-only commands 작성** (`list_recent_runs`, `list_stage_runs`, `list_stage_outputs`, `today_burn`, `youtube_quota_used`, `pin_project`, `archive_project`, `update_project_title`)

```rust
#[derive(Serialize)]
pub struct RunRow {
    pub id: i64,
    pub keyword: String,
    pub status: String,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub total_cost_cents: i64,
    pub project_id: Option<i64>,
}

#[tauri::command]
pub async fn list_recent_runs(
    db: State<'_, Arc<Db>>,
    limit: u32,
) -> Result<Vec<RunRow>, String> {
    let limit = limit.clamp(1, 200);
    db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, keyword, status, started_at, ended_at, total_cost_cents, project_id
               FROM runs
              ORDER BY started_at DESC
              LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(rusqlite::params![limit as i64], |r| {
                Ok(RunRow {
                    id: r.get(0)?,
                    keyword: r.get(1)?,
                    status: r.get(2)?,
                    started_at: r.get(3)?,
                    ended_at: r.get(4)?,
                    total_cost_cents: r.get(5)?,
                    project_id: r.get(6)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct StageRunRow {
    pub id: i64,
    pub run_id: i64,
    pub stage: String,
    pub stage_order: i64,
    pub status: String,
    pub partial: bool,
    pub started_at: Option<i64>,
    pub ended_at: Option<i64>,
    pub cost_cents: i64,
    pub error_message: Option<String>,
}

#[tauri::command]
pub async fn list_stage_runs(
    db: State<'_, Arc<Db>>,
    run_id: i64,
) -> Result<Vec<StageRunRow>, String> {
    db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, run_id, stage, stage_order, status, partial,
                    started_at, ended_at, cost_cents, error_message
               FROM stage_runs
              WHERE run_id = ?1
              ORDER BY stage_order ASC",
        )?;
        let rows = stmt
            .query_map(rusqlite::params![run_id], |r| {
                Ok(StageRunRow {
                    id: r.get(0)?,
                    run_id: r.get(1)?,
                    stage: r.get(2)?,
                    stage_order: r.get(3)?,
                    status: r.get(4)?,
                    partial: r.get::<_, i64>(5)? != 0,
                    started_at: r.get(6)?,
                    ended_at: r.get(7)?,
                    cost_cents: r.get(8)?,
                    error_message: r.get(9)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct StageOutputRow {
    pub id: i64,
    pub stage_run_id: i64,
    pub output_type: String,
    pub original_data_json: String,
    pub edited_data_json: Option<String>,
    pub user_edited: bool,
    pub file_path: Option<String>,
    pub status: String,
    pub created_at: i64,
}

#[tauri::command]
pub async fn list_stage_outputs(
    db: State<'_, Arc<Db>>,
    stage_run_id: i64,
) -> Result<Vec<StageOutputRow>, String> {
    db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, stage_run_id, output_type, original_data_json, edited_data_json,
                    user_edited, file_path, status, created_at
               FROM stage_outputs
              WHERE stage_run_id = ?1
              ORDER BY created_at DESC",
        )?;
        let rows = stmt
            .query_map(rusqlite::params![stage_run_id], |r| {
                Ok(StageOutputRow {
                    id: r.get(0)?,
                    stage_run_id: r.get(1)?,
                    output_type: r.get(2)?,
                    original_data_json: r.get(3)?,
                    edited_data_json: r.get(4)?,
                    user_edited: r.get::<_, i64>(5)? != 0,
                    file_path: r.get(6)?,
                    status: r.get(7)?,
                    created_at: r.get(8)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn today_burn(db: State<'_, Arc<Db>>) -> Result<i64, String> {
    db.with(|conn| {
        Ok(conn.query_row(
            "SELECT COALESCE(SUM(cents), 0) FROM cost_events
              WHERE ts >= strftime('%s','now','start of day')",
            [],
            |r| r.get::<_, i64>(0),
        )?)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pin_project(
    db: State<'_, Arc<Db>>,
    id: i64,
    pinned: bool,
) -> Result<(), String> {
    db.with(|conn| {
        conn.execute(
            "UPDATE projects SET pinned = ?1, updated_at = strftime('%s','now') WHERE id = ?2",
            rusqlite::params![if pinned { 1 } else { 0 }, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn archive_project(
    db: State<'_, Arc<Db>>,
    id: i64,
    archived: bool,
) -> Result<(), String> {
    db.with(|conn| {
        conn.execute(
            "UPDATE projects SET archived = ?1, updated_at = strftime('%s','now') WHERE id = ?2",
            rusqlite::params![if archived { 1 } else { 0 }, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_project_title(
    db: State<'_, Arc<Db>>,
    id: i64,
    title: String,
) -> Result<(), String> {
    if title.trim().is_empty() {
        return Err("title cannot be empty".to_string());
    }
    db.with(|conn| {
        conn.execute(
            "UPDATE projects SET title = ?1, updated_at = strftime('%s','now') WHERE id = ?2",
            rusqlite::params![title, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}
```

- [ ] **Step 3: `lib.rs` 에 commands 모듈 등록 + `invoke_handler` 에 추가**

```rust
mod caffeinate;
mod cancel;
mod commands;
mod cost;
mod db;
mod poll;
mod recovery;
mod run_manager;  // 다음 task 에서 추가
mod spawn;
mod stdout_reader;
mod tray;

// ...

tauri::Builder::default()
    .manage(db_for_state)
    .plugin(tauri_plugin_notification::init())
    .invoke_handler(tauri::generate_handler![
        commands::list_projects,
        commands::get_project,
        commands::list_recent_runs,
        commands::list_stage_runs,
        commands::list_stage_outputs,
        commands::today_burn,
        commands::pin_project,
        commands::archive_project,
        commands::update_project_title,
        // create_project / spawn_stage_run / cancel_stage_run 은 다음 task
    ])
    // 나머지 setup ...
```

- [ ] **Step 4: cargo check 통과 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo check
```

Expected: warnings 가 줄고 에러 없음.

- [ ] **Step 5: 통합 테스트 — `src-tauri/tests/commands_smoke.rs`**

```rust
//! Smoke test: read-only commands roundtrip through Db without Tauri runtime.
//! Tauri commands take State<'_, Arc<Db>>, but at unit-test level we bypass and
//! call the underlying SQL queries directly via Db helpers.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use youtube_automation_lib::db::Db;

fn temp_db() -> Arc<Db> {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let mut p = std::env::temp_dir();
    p.push(format!("yt_smoke_{}_{}.db", std::process::id(), nanos));
    Arc::new(Db::open(&p).unwrap())
}

#[test]
fn list_projects_returns_empty_on_fresh_db() {
    let db = temp_db();
    let count: i64 = db
        .with(|c| Ok(c.query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(count, 0);
}

#[test]
fn pin_archive_round_trip() {
    let db = temp_db();
    db.with(|c| {
        c.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at)
             VALUES ('p1', 'T', 'q', 1, 1)",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    db.with(|c| {
        c.execute("UPDATE projects SET pinned=1 WHERE slug='p1'", [])?;
        Ok(())
    })
    .unwrap();
    let pinned: i64 = db
        .with(|c| Ok(c.query_row("SELECT pinned FROM projects WHERE slug='p1'", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(pinned, 1);
}

#[test]
fn today_burn_sums_today_only() {
    let db = temp_db();
    db.with(|c| {
        c.execute(
            "INSERT INTO runs (id, keyword, status, started_at) VALUES (1, 'k', 'running', 1)",
            [],
        )?;
        c.execute(
            "INSERT INTO stage_runs (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
             VALUES (10, 1, 'scraper', 1, 'completed', 0, 1, 0)",
            [],
        )?;
        let today = c.query_row("SELECT strftime('%s','now')", [], |r| r.get::<_, i64>(0))?;
        let yesterday = today - 86400;
        c.execute(
            "INSERT INTO cost_events (stage_run_id, provider, model, cents, ts) VALUES (10, 'openai', 'gpt', 5, ?)",
            [yesterday],
        )?;
        c.execute(
            "INSERT INTO cost_events (stage_run_id, provider, model, cents, ts) VALUES (10, 'openai', 'gpt', 7, ?)",
            [today],
        )?;
        Ok(())
    })
    .unwrap();
    let today_total: i64 = db
        .with(|c| {
            Ok(c.query_row(
                "SELECT COALESCE(SUM(cents),0) FROM cost_events WHERE ts >= strftime('%s','now','start of day')",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(today_total, 7);
}
```

- [ ] **Step 6: cargo test 실행**

```bash
cargo test --test commands_smoke
```

Expected: 3 passed.

- [ ] **Step 7: Commit (use /local-commit)**

`git add src-tauri/src/commands.rs src-tauri/src/lib.rs src-tauri/tests/commands_smoke.rs` 후 `/local-commit` 으로 subject:
`feat(tauri): read-only commands (list_projects, list_runs, today_burn, pin/archive)`

### Task 0.4: `run_manager.rs` — spawn / cancel / pump attach

stage CLI 를 백그라운드로 spawn 하면서 (1) DB 에 run + stage_run row 를 만들고 (2) child stdout 을 pump → app.emit("stage-event") 으로 흘리고 (3) pid 를 active map 에 저장해 cancel 시 SIGINT 가능하게 한다.

**Files:**
- Create: `src-tauri/src/run_manager.rs`
- Modify: `src-tauri/src/commands.rs` (3개 command 추가)
- Modify: `src-tauri/src/lib.rs` (manage RunManager state)

- [ ] **Step 1: `run_manager.rs` 작성**

```rust
//! Owns active stage_run pids (cancel target) + spawns CLI subprocesses
//! and attaches the stdout pump.

use crate::caffeinate::Caffeinate;
use crate::cancel::{send_sigint_group, send_sigkill_group, is_process_group_alive};
use crate::db::Db;
use crate::spawn::{spawn_stage, SpawnResult};
use crate::stdout_reader::pump;
use anyhow::{Context, Result};
use chrono::Utc;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::AppHandle;
use tokio::time::{sleep, Duration};

pub struct RunManager {
    /// stage_run_id -> pid (process group leader). 사라지면 끝났다는 뜻.
    active: Mutex<HashMap<i64, i32>>,
    caffeinate: Caffeinate,
}

impl RunManager {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(HashMap::new()),
            caffeinate: Caffeinate::new(),
        }
    }

    pub fn register(&self, stage_run_id: i64, pid: i32) -> Result<()> {
        self.active.lock().unwrap().insert(stage_run_id, pid);
        self.caffeinate.acquire()?;
        Ok(())
    }

    pub fn unregister(&self, stage_run_id: i64) -> Result<()> {
        let removed = self.active.lock().unwrap().remove(&stage_run_id).is_some();
        if removed {
            self.caffeinate.release()?;
        }
        Ok(())
    }

    pub fn cancel(&self, stage_run_id: i64) -> Result<bool> {
        let pid = match self.active.lock().unwrap().get(&stage_run_id).copied() {
            Some(p) => p,
            None => return Ok(false),
        };
        if !is_process_group_alive(pid) {
            return Ok(false);
        }
        send_sigint_group(pid)?;
        // 250ms grace, then SIGKILL escalation.
        std::thread::sleep(Duration::from_millis(250));
        if is_process_group_alive(pid) {
            send_sigkill_group(pid)?;
        }
        Ok(true)
    }
}

impl Default for RunManager {
    fn default() -> Self {
        Self::new()
    }
}

/// CLI 한 번 spawn → DB stage_run insert → pump 비동기 attach.
/// 반환값은 새로 만든 stage_run row 의 id.
pub async fn spawn_stage_run(
    app: AppHandle,
    db: Arc<Db>,
    manager: Arc<RunManager>,
    run_id: i64,
    stage: &str,
    stage_order: i64,
    program: &str,
    args: &[&str],
    env: Vec<(String, String)>,
) -> Result<i64> {
    let stage_run_id: i64 = db.with(|conn| {
        conn.execute(
            "INSERT INTO stage_runs
                 (run_id, stage, stage_order, status, partial, started_at)
             VALUES (?1, ?2, ?3, 'running', 0, ?4)",
            rusqlite::params![run_id, stage, stage_order, Utc::now().timestamp()],
        )?;
        Ok(conn.last_insert_rowid())
    })?;

    let SpawnResult { mut child, pid, stdout, stderr } = spawn_stage(program, args, env)?;

    // pid 를 DB 에 박아 recovery 가 다음 startup 에 이걸 청소할 수 있게.
    db.with(|conn| {
        conn.execute(
            "UPDATE stage_runs SET pid = ?1 WHERE id = ?2",
            rusqlite::params![pid as i64, stage_run_id],
        )?;
        Ok(())
    })?;

    manager.register(stage_run_id, pid)?;

    // pump 를 별도 task 로 띄움 — child + stdout/stderr ownership 이 옮겨감.
    let app_clone = app.clone();
    let db_clone = db.clone();
    let manager_clone = manager.clone();
    tauri::async_runtime::spawn(async move {
        let pump_outcome = pump(app_clone, db_clone, stage_run_id, stdout, stderr).await;
        // child 가 아직 살아있으면 wait — zombie 방지.
        let _ = child.wait().await;
        if let Err(e) = pump_outcome {
            eprintln!("[run_manager] pump error on stage_run_id={}: {:?}", stage_run_id, e);
        }
        if let Err(e) = manager_clone.unregister(stage_run_id) {
            eprintln!("[run_manager] unregister error: {:?}", e);
        }
    });

    Ok(stage_run_id)
}
```

- [ ] **Step 2: `commands.rs` 에 spawn / cancel / create_project 3개 command 추가**

```rust
use crate::run_manager::{spawn_stage_run as do_spawn, RunManager};
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(serde::Deserialize)]
pub struct CreateProjectInput {
    pub title: String,
    pub query: String,
}

#[derive(Serialize)]
pub struct CreateProjectOutput {
    pub project_id: i64,
    pub run_id: i64,
    pub stage_run_id: i64,
    pub slug: String,
}

#[tauri::command]
pub async fn create_project(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    input: CreateProjectInput,
) -> Result<CreateProjectOutput, String> {
    if input.title.trim().is_empty() {
        return Err("title required".to_string());
    }
    if input.query.trim().is_empty() {
        return Err("query required".to_string());
    }
    let now = chrono::Utc::now().timestamp();
    let slug = make_slug(&input.query, now);

    let (project_id, run_id) = db
        .with(|conn| {
            conn.execute(
                "INSERT INTO projects (slug, title, query, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?4)",
                rusqlite::params![slug, input.title.trim(), input.query.trim(), now],
            )?;
            let project_id = conn.last_insert_rowid();
            conn.execute(
                "INSERT INTO runs (keyword, status, started_at, project_id)
                 VALUES (?1, 'running', ?2, ?3)",
                rusqlite::params![input.query.trim(), now, project_id],
            )?;
            let run_id = conn.last_insert_rowid();
            Ok((project_id, run_id))
        })
        .map_err(|e| e.to_string())?;

    let args: Vec<&str> = vec![input.query.trim()];
    let env: Vec<(String, String)> = vec![
        ("YT_AUTOMATION_RUN_ID".to_string(), run_id.to_string()),
    ];

    let stage_run_id = do_spawn(
        app,
        db.inner().clone(),
        manager.inner().clone(),
        run_id,
        "scraper",
        1,
        "yt-scraper",
        &args,
        env,
    )
    .await
    .map_err(|e| e.to_string())?;

    Ok(CreateProjectOutput { project_id, run_id, stage_run_id, slug })
}

fn make_slug(query: &str, ts: i64) -> String {
    use chrono::{TimeZone, Utc};
    let safe: String = query
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else if c.is_whitespace() { '-' } else { '_' })
        .collect();
    let head: String = safe.chars().take(40).collect();
    let stamp = Utc.timestamp_opt(ts, 0).unwrap().format("%Y%m%d-%H%M%S");
    format!("{}-{}", head.trim_matches('-'), stamp)
}

#[derive(serde::Deserialize)]
pub struct SpawnStageRunInput {
    pub run_id: i64,
    pub stage: String,
    pub stage_order: i64,
    pub program: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

#[tauri::command]
pub async fn spawn_stage_run(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    input: SpawnStageRunInput,
) -> Result<i64, String> {
    let args_refs: Vec<&str> = input.args.iter().map(|s| s.as_str()).collect();
    do_spawn(
        app,
        db.inner().clone(),
        manager.inner().clone(),
        input.run_id,
        &input.stage,
        input.stage_order,
        &input.program,
        &args_refs,
        input.env,
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cancel_stage_run(
    manager: State<'_, Arc<RunManager>>,
    stage_run_id: i64,
) -> Result<bool, String> {
    manager.cancel(stage_run_id).map_err(|e| e.to_string())
}
```

- [ ] **Step 3: `lib.rs` 에 RunManager state 등록 + invoke_handler 확장**

```rust
let run_manager = Arc::new(run_manager::RunManager::new());

tauri::Builder::default()
    .manage(db_for_state)
    .manage(run_manager.clone())
    .plugin(tauri_plugin_notification::init())
    .invoke_handler(tauri::generate_handler![
        commands::list_projects,
        commands::get_project,
        commands::list_recent_runs,
        commands::list_stage_runs,
        commands::list_stage_outputs,
        commands::today_burn,
        commands::pin_project,
        commands::archive_project,
        commands::update_project_title,
        commands::create_project,
        commands::spawn_stage_run,
        commands::cancel_stage_run,
    ])
    // ... 나머지 setup
```

- [ ] **Step 4: slug 생성 단위 테스트 추가 — `commands.rs` 의 `#[cfg(test)] mod tests`**

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn make_slug_handles_korean_query() {
        // 한국어 글리프는 alphanumeric 이 아니라 '_' 로 치환되고 trailing '_' 가 남지 않음.
        let s = make_slug("AI 뉴스", 1715200000);
        assert!(s.starts_with("ai-_"));  // "AI" -> "ai", " " -> "-", "뉴" -> "_", "스" -> "_"
        assert!(s.contains("-2024") || s.contains("-2025") || s.contains("-2026"));
    }

    #[test]
    fn make_slug_strips_dashes_at_edges() {
        let s = make_slug("---abc---", 1715200000);
        assert!(s.starts_with("abc-"));
    }

    #[test]
    fn make_slug_truncates_long_query() {
        let q = "a".repeat(200);
        let s = make_slug(&q, 1715200000);
        // "aaaa...(40)" + "-yyyymmdd-hhmmss" (16) = 약 57.
        assert!(s.len() <= 60);
    }
}
```

- [ ] **Step 5: cargo test 실행**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo test
```

Expected: 모든 기존 + 새 테스트 통과.

- [ ] **Step 6: tauri dev 한 번 띄워 invoke 가 가능한지 smoke**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/src-tauri
cargo run --release 2>&1 | head -30
```

Expected: window 가 열리고 placeholder 페이지 출력. console 에러 없음.

- [ ] **Step 7: Commit (use /local-commit)**

`git add src-tauri/src/run_manager.rs src-tauri/src/commands.rs src-tauri/src/lib.rs` 후 `/local-commit` 으로 subject:
`feat(tauri): run_manager + create_project / spawn_stage_run / cancel_stage_run commands`

---

## Phase 1 — Frontend foundation: deps + tokens + shell

### Task 1.1: pnpm 의존성 추가 (vitest, kobalte, keyboard primitive)

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/vite.config.ts`
- Modify: `frontend/tsconfig.json`
- Create: `frontend/vitest.config.ts`

- [ ] **Step 1: package.json 에 새 의존성 등록**

```json
{
  "name": "youtube-automation-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:cov": "vitest run --coverage",
    "tauri:dev": "cd .. && tauri dev"
  },
  "dependencies": {
    "@tauri-apps/api": "^2.0.0",
    "@tauri-apps/plugin-notification": "^2.0.0",
    "@kobalte/core": "^0.13.7",
    "@solid-primitives/keyboard": "^1.3.0",
    "solid-js": "^1.8.0"
  },
  "devDependencies": {
    "@solidjs/testing-library": "^0.8.0",
    "@tauri-apps/cli": "^2.11.1",
    "@testing-library/jest-dom": "^6.4.0",
    "@vitest/coverage-v8": "^1.4.0",
    "jsdom": "^24.0.0",
    "typescript": "^5.4.0",
    "vite": "^5.0.0",
    "vite-plugin-solid": "^2.10.0",
    "vitest": "^1.4.0"
  }
}
```

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
pnpm install
```

Expected: 새 패키지 설치, lockfile 업데이트.

- [ ] **Step 2: `frontend/vitest.config.ts` 생성**

```typescript
import { defineConfig } from "vitest/config";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ["development", "browser"],
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    css: true,
  },
});
```

- [ ] **Step 3: `frontend/src/test-setup.ts` 생성**

```typescript
import "@testing-library/jest-dom/vitest";

// Tauri invoke / listen 을 jsdom 환경에서 mock — 각 test 가 직접 override 해도 됨.
import { vi } from "vitest";

(globalThis as any).__TAURI_INTERNALS__ = {
  invoke: vi.fn(async () => undefined),
  metadata: { plugins: {}, currentWindow: { label: "main" } },
};

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async () => {}),
}));
```

- [ ] **Step 4: `vite.config.ts` 에 alias 추가**

```typescript
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import path from "node:path";

export default defineConfig({
  plugins: [solid()],
  clearScreen: false,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "esnext",
  },
});
```

- [ ] **Step 5: `tsconfig.json` 에 paths 추가**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "preserve",
    "jsxImportSource": "solid-js",
    "types": ["vite/client", "vitest/globals", "@testing-library/jest-dom"],
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    },
    "noUnusedLocals": true,
    "noUnusedParameters": true
  },
  "include": ["src", "vitest.config.ts"]
}
```

- [ ] **Step 6: smoke — vitest 가 빈 시점에 통과하는지**

```bash
cd /Users/kyle/Documents/projects/youtube-automation/frontend
pnpm test
```

Expected: "No test files found, exiting with code 0" 또는 0 tests passed (vitest 1.x 기본). 둘 다 OK.

- [ ] **Step 7: `.gitignore` 에 frontend/coverage/ 추가**

기존 `.gitignore` 의 frontend 섹션에:

```
frontend/coverage/
```

- [ ] **Step 8: Commit (use /local-commit)**

`git add frontend/package.json frontend/pnpm-lock.yaml frontend/vite.config.ts frontend/vitest.config.ts frontend/src/test-setup.ts frontend/tsconfig.json .gitignore` 후 `/local-commit` 으로 subject:
`chore(frontend): add vitest + kobalte + keyboard primitives, alias @/`

### Task 1.2: Tauri API 타입 + invoke / listen wrapper

**Files:**
- Create: `frontend/src/api/types.ts`
- Create: `frontend/src/api/commands.ts`
- Create: `frontend/src/api/events.ts`
- Create: `frontend/src/api/__tests__/commands.test.ts`

- [ ] **Step 1: 타입 정의 — `frontend/src/api/types.ts`**

```typescript
// Tauri 백엔드에서 직렬화되는 row 들. Rust 의 ProjectRow / RunRow / StageRunRow / StageOutputRow 와 1:1.

export interface Project {
  id: number;
  slug: string;
  title: string;
  query: string;
  created_at: number;
  updated_at: number;
  pinned: boolean;
  archived: boolean;
  current_stage: string | null;
  current_status: string | null;
  total_cost_cents: number;
  runs_count: number;
}

export interface Run {
  id: number;
  keyword: string;
  status: string;
  started_at: number;
  ended_at: number | null;
  total_cost_cents: number;
  project_id: number | null;
}

export interface StageRun {
  id: number;
  run_id: number;
  stage: string;
  stage_order: number;
  status: string;
  partial: boolean;
  started_at: number | null;
  ended_at: number | null;
  cost_cents: number;
  error_message: string | null;
}

export interface StageOutput {
  id: number;
  stage_run_id: number;
  output_type: string;
  original_data_json: string;
  edited_data_json: string | null;
  user_edited: boolean;
  file_path: string | null;
  status: string;
  created_at: number;
}

export interface CreateProjectInput {
  title: string;
  query: string;
}

export interface CreateProjectOutput {
  project_id: number;
  run_id: number;
  stage_run_id: number;
  slug: string;
}

export interface SpawnStageRunInput {
  run_id: number;
  stage: string;
  stage_order: number;
  program: string;
  args: string[];
  env: Array<[string, string]>;
}

// Tauri 가 emit 하는 event payload. stdout_reader.rs 가 stdout JSON-line 위에 stage_run_id 를 합쳐서 그대로 전달.
export interface StageEvent {
  event: string;
  stage_run_id: number;
  schema_version?: number;
  stage?: string;
  run_id?: number;
  ts?: string;
  // event 별 페이로드 필드는 unknown 으로 두고 호출처가 narrow.
  [key: string]: unknown;
}

export interface ActivitySnapshot {
  id: number;
  run_id: number;
  stage: string;
  status: string;
  started_at: number | null;
  ended_at: number | null;
}

// 화면 상태 도우미.
export type ProjectStatus =
  | "running"
  | "success"
  | "error"
  | "queued"
  | "cached"
  | "idle"
  | "archived";

export const STAGE_NAMES = [
  "Scraper",
  "Benchmarker",
  "Scriptwriter",
  "TTS",
  "Storyboarder",
  "Imager",
  "Editor",
  "Thumbnailer",
] as const;

export const STAGE_PACKAGES = [
  "yt_scraper",
  "yt_benchmarker",
  "yt_scriptwriter",
  "yt_tts",
  "yt_storyboarder",
  "yt_imager",
  "yt_editor",
  "yt_thumbnailer",
] as const;
```

- [ ] **Step 2: invoke wrapper — `frontend/src/api/commands.ts`**

```typescript
import { invoke } from "@tauri-apps/api/core";

import type {
  CreateProjectInput,
  CreateProjectOutput,
  Project,
  Run,
  SpawnStageRunInput,
  StageOutput,
  StageRun,
} from "./types";

export const api = {
  listProjects: () => invoke<Project[]>("list_projects"),
  getProject: (id: number) => invoke<Project | null>("get_project", { id }),
  listRecentRuns: (limit = 50) => invoke<Run[]>("list_recent_runs", { limit }),
  listStageRuns: (runId: number) =>
    invoke<StageRun[]>("list_stage_runs", { runId }),
  listStageOutputs: (stageRunId: number) =>
    invoke<StageOutput[]>("list_stage_outputs", { stageRunId }),
  todayBurn: () => invoke<number>("today_burn"),
  pinProject: (id: number, pinned: boolean) =>
    invoke<void>("pin_project", { id, pinned }),
  archiveProject: (id: number, archived: boolean) =>
    invoke<void>("archive_project", { id, archived }),
  updateProjectTitle: (id: number, title: string) =>
    invoke<void>("update_project_title", { id, title }),
  createProject: (input: CreateProjectInput) =>
    invoke<CreateProjectOutput>("create_project", { input }),
  spawnStageRun: (input: SpawnStageRunInput) =>
    invoke<number>("spawn_stage_run", { input }),
  cancelStageRun: (stageRunId: number) =>
    invoke<boolean>("cancel_stage_run", { stageRunId }),
};
```

- [ ] **Step 3: listen wrapper — `frontend/src/api/events.ts`**

```typescript
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { ActivitySnapshot, StageEvent } from "./types";

/** stage CLI 한 줄을 받았을 때. payload 는 stdout_reader 가 stdin 한 줄을 그대로 전달 + stage_run_id 합쳐줌. */
export function onStageEvent(handler: (ev: StageEvent) => void): Promise<UnlistenFn> {
  return listen<StageEvent>("stage-event", (e) => handler(e.payload));
}

/** 7s 폴링이 보내주는 최근 stage_runs 스냅샷. external CLI 실행 반영용. */
export function onActivitySnapshot(
  handler: (snapshot: ActivitySnapshot[]) => void,
): Promise<UnlistenFn> {
  return listen<ActivitySnapshot[]>("activity-snapshot", (e) => handler(e.payload));
}
```

- [ ] **Step 4: 실패 테스트 — `frontend/src/api/__tests__/commands.test.ts`**

```typescript
import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../commands";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api wrappers", () => {
  it("listProjects passes through", async () => {
    const invoke = vi.fn(async () => [{ id: 1, slug: "s", title: "t" }]);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    const out = await api.listProjects();
    expect(invoke).toHaveBeenCalledWith("list_projects", {});
    expect(out[0].id).toBe(1);
  });

  it("createProject sends nested input", async () => {
    const invoke = vi.fn(async () => ({ project_id: 7, run_id: 8, stage_run_id: 9, slug: "s" }));
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.createProject({ title: "T", query: "q" });
    expect(invoke).toHaveBeenCalledWith("create_project", {
      input: { title: "T", query: "q" },
    });
  });

  it("cancelStageRun returns boolean", async () => {
    const invoke = vi.fn(async () => true);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    const ok = await api.cancelStageRun(42);
    expect(invoke).toHaveBeenCalledWith("cancel_stage_run", { stageRunId: 42 });
    expect(ok).toBe(true);
  });
});
```

- [ ] **Step 5: vitest 실행 → 통과**

```bash
pnpm test
```

Expected: 3 passed.

- [ ] **Step 6: Commit (use /local-commit)**

`git add frontend/src/api/` 후 `/local-commit` 으로 subject:
`feat(frontend): typed Tauri command + event wrappers`

### Task 1.3: 디자인 토큰 / 폰트 / base CSS

DESIGN.md §3-§7 토큰을 1:1 로 옮긴다. prototype/app.css 에서 검증된 패턴을 따르되 (1) 한국어 fallback Pretendard / Apple SD Gothic Neo, (2) `text-wrap: pretty`, (3) D2Coding mono fallback 을 포함.

**Files:**
- Create: `frontend/src/styles/tokens.css`
- Create: `frontend/src/styles/fonts.css`
- Create: `frontend/src/styles/base.css`
- Modify: `frontend/index.html`
- Modify: `frontend/src/main.tsx`

- [ ] **Step 1: `tokens.css` — DESIGN.md §3-§7 그대로**

```css
:root {
  /* Color · DESIGN.md §4 */
  --bg-base: #0E0F12;
  --bg-surface: #16181D;
  --bg-elevated: #1F2229;
  --bg-elevated-2: #262A33;

  --text-primary: #E8E5DC;
  --text-secondary: #B6B0A4;
  --text-muted: #8C8478;

  --accent-amber: #E8A341;
  --accent-amber-dim: #8A6326;
  --accent-amber-soft: rgba(232, 163, 65, 0.16);
  --accent-amber-ring: rgba(232, 163, 65, 0.32);

  --data-blueprint: #5C7E96;
  --data-blueprint-soft: rgba(92, 126, 150, 0.18);

  --status-success: #7BAA5C;
  --status-warning: #D49443;
  --status-error: #C9605E;
  --status-error-soft: rgba(201, 96, 94, 0.14);
  --status-queued: #5C7E96;
  --status-cached: #8C8478;

  --border-hairline: #2A2D34;
  --border-strong: #3D414A;

  /* Type · DESIGN.md §3 */
  --font-display: 'Cabinet Grotesk', 'Pretendard', 'Apple SD Gothic Neo', system-ui, sans-serif;
  --font-body:    'Instrument Sans', 'Pretendard', 'Apple SD Gothic Neo', system-ui, sans-serif;
  --font-mono:    'IBM Plex Mono', 'D2Coding', ui-monospace, 'SF Mono', Menlo, monospace;

  --text-xs: 11px;
  --text-sm: 12px;
  --text-base: 14px;
  --text-md: 15px;
  --text-lg: 18px;
  --text-xl: 22px;
  --text-2xl: 28px;
  --text-3xl: 36px;
  --text-display: 48px;

  --lh-xs: 14px;
  --lh-sm: 16px;
  --lh-base: 20px;
  --lh-md: 22px;
  --lh-lg: 24px;
  --lh-xl: 28px;
  --lh-2xl: 34px;
  --lh-3xl: 42px;

  /* Space · DESIGN.md §5 */
  --s1: 2px;
  --s2: 4px;
  --s3: 6px;
  --s4: 8px;
  --s6: 12px;
  --s8: 16px;
  --s12: 24px;
  --s16: 32px;
  --s24: 48px;

  /* Radius · DESIGN.md §6. 12px+ bubble 금지. */
  --r-xs: 2px;
  --r-sm: 4px;
  --r-md: 6px;
  --r-pill: 9999px;

  /* Layout */
  --rail-width: 240px;
  --feed-width: 320px;
  --reading-column: 720px;
  --dense-canvas: 980px;
  --titlebar-h: 36px;
  --menubar-h: 28px;
  --bottombar-h: 36px;
}

/* Accent variants — DESIGN.md §4 */
:root[data-accent="copper"] {
  --accent-amber: #D88454;
  --accent-amber-dim: #7A4A2E;
  --accent-amber-soft: rgba(216, 132, 84, 0.16);
  --accent-amber-ring: rgba(216, 132, 84, 0.32);
}
:root[data-accent="sodium"] {
  --accent-amber: #F2C744;
  --accent-amber-dim: #8C7220;
  --accent-amber-soft: rgba(242, 199, 68, 0.16);
  --accent-amber-ring: rgba(242, 199, 68, 0.32);
}
:root[data-accent="ember"] {
  --accent-amber: #E07744;
  --accent-amber-dim: #7E3F22;
  --accent-amber-soft: rgba(224, 119, 68, 0.16);
  --accent-amber-ring: rgba(224, 119, 68, 0.32);
}
```

- [ ] **Step 2: `fonts.css` — Cabinet Grotesk + Instrument Sans + IBM Plex Mono + Pretendard**

```css
/* Latin display + body + mono — DESIGN.md §3 */
@import url('https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
@import url('https://api.fontshare.com/v2/css?f[]=cabinet-grotesk@500,700&display=swap');

/* Korean fallback — Pretendard via cdn-jsdelivr (subset variant) */
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard-subset.css');
```

> CDN 이 production 빌드에서는 offline 우려. **임시: CDN 으로 시작**, `frontend/public/fonts/` 자체 호스팅은 후속 task (1.7) 에서 옵션. 현재 development 단계는 CDN 으로 충분.

- [ ] **Step 3: `base.css` — element reset + 유틸 클래스**

```css
*, *::before, *::after { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg-base);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--lh-base);
  font-feature-settings: 'ss01', 'cv11';
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

#root {
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

/* DESIGN.md §3 — 한국어 줄바꿈 표준 */
body, p, h1, h2, h3, h4,
.display, .display-bold,
.panel-title, .sheet-title, .field-help,
.text-pretty {
  text-wrap: pretty;
}

/* Type utilities — prototype/app.css:121-123 */
.mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.display { font-family: var(--font-display); font-weight: 500; letter-spacing: -0.01em; }
.display-bold { font-family: var(--font-display); font-weight: 700; letter-spacing: -0.015em; }
.tabnum { font-variant-numeric: tabular-nums; }

/* Color utilities */
.muted { color: var(--text-muted); }
.secondary { color: var(--text-secondary); }
.amber { color: var(--accent-amber); }
.warning-c { color: var(--status-warning); }
.error-c { color: var(--status-error); }
.success-c { color: var(--status-success); }
.blueprint-c { color: var(--data-blueprint); }

/* Spacing utilities */
.spacer { flex: 1; }
.gap-2 { gap: var(--s2); } .gap-3 { gap: var(--s3); }
.gap-4 { gap: var(--s4); } .gap-6 { gap: var(--s6); }
.gap-8 { gap: var(--s8); } .gap-12 { gap: var(--s12); }

.row { display: flex; align-items: center; }
.col { display: flex; flex-direction: column; }

.divider {
  height: 1px;
  background: var(--border-hairline);
  margin: 0;
  border: 0;
}

/* Scrollbar — macOS native 톤이지만 dark 에 맞게 살짝 조정 */
::-webkit-scrollbar { width: 12px; height: 12px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: var(--bg-elevated);
  border-radius: var(--r-sm);
  border: 3px solid var(--bg-base);
}
::-webkit-scrollbar-thumb:hover { background: var(--border-strong); }
```

- [ ] **Step 4: `index.html` 업데이트 — preconnect + meta**

```html
<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="preconnect" href="https://api.fontshare.com" />
    <link rel="preconnect" href="https://cdn.jsdelivr.net" />
    <title>youtube-automation</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: `main.tsx` 에서 css 로드**

```typescript
import { render } from "solid-js/web";

import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";

import { App } from "./App";

const root = document.getElementById("root");
if (root) render(() => <App />, root);
```

> `App.tsx` / `components.css` 는 다음 task. main.tsx 가 그것들을 import 하지만 아직 없으므로 다음 step 에서 해소.

- [ ] **Step 6: 우선 빈 placeholder 로 컴파일 통과시키기**

`frontend/src/App.tsx`:
```typescript
export const App = () => (
  <div style={{ padding: "2rem", color: "var(--text-secondary)" }}>
    Foundation in progress.
  </div>
);
```

`frontend/src/styles/components.css`:
```css
/* atoms 의 클래스가 들어갈 자리 — Phase 2 에서 채움 */
```

- [ ] **Step 7: Vite dev 띄워 토큰 살아 있는지 확인**

```bash
pnpm dev
```

브라우저에서 localhost:1420 열어 글자가 따뜻한 off-white (`#E8E5DC`) 으로 보이고 background 가 warm charcoal (`#0E0F12`) 인지 확인.

- [ ] **Step 8: Commit (use /local-commit)**

`git add frontend/src/styles/ frontend/src/App.tsx frontend/src/main.tsx frontend/index.html` 후 `/local-commit` 으로 subject:
`feat(frontend): design tokens + Korean fallback fonts + base utilities`

### Task 1.4: Reactive store (projects / runs / today)

Solid signal 기반의 글로벌 store. invoke 로 데이터 가져오고 listen 으로 변화 반영.

**Files:**
- Create: `frontend/src/store/projects.ts`
- Create: `frontend/src/store/runs.ts`
- Create: `frontend/src/store/today.ts`
- Create: `frontend/src/store/__tests__/projects.test.ts`

- [ ] **Step 1: 실패 테스트 — `frontend/src/store/__tests__/projects.test.ts`**

```typescript
import { describe, expect, it, vi, beforeEach } from "vitest";

import { createProjectsStore } from "../projects";
import type { Project } from "@/api/types";

const sample: Project = {
  id: 1,
  slug: "ai-news-001",
  title: "AI News",
  query: "AI 뉴스",
  created_at: 1715200000,
  updated_at: 1715200000,
  pinned: false,
  archived: false,
  current_stage: "scraper",
  current_status: "completed",
  total_cost_cents: 12,
  runs_count: 1,
};

describe("projects store", () => {
  beforeEach(() => {
    (globalThis as any).__TAURI_INTERNALS__ = { invoke: vi.fn(async () => [sample]) };
  });

  it("refresh() loads list_projects", async () => {
    const store = createProjectsStore();
    await store.refresh();
    expect(store.projects()).toHaveLength(1);
    expect(store.projects()[0].slug).toBe("ai-news-001");
  });

  it("setFilter narrows", async () => {
    (globalThis as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => [
        sample,
        { ...sample, id: 2, slug: "x", current_status: "running" },
      ]),
    };
    const store = createProjectsStore();
    await store.refresh();
    store.setFilter("running");
    expect(store.filtered()).toHaveLength(1);
    expect(store.filtered()[0].current_status).toBe("running");
  });

  it("focus j/k navigation wraps", async () => {
    (globalThis as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => [
        sample,
        { ...sample, id: 2 },
        { ...sample, id: 3 },
      ]),
    };
    const store = createProjectsStore();
    await store.refresh();
    expect(store.focusIndex()).toBe(0);
    store.focusNext();
    expect(store.focusIndex()).toBe(1);
    store.focusPrev();
    store.focusPrev();
    expect(store.focusIndex()).toBe(2);  // wrapped to last
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
pnpm test src/store/__tests__/projects.test.ts
```

Expected: import error or 3 fail.

- [ ] **Step 3: store 구현 — `frontend/src/store/projects.ts`**

```typescript
import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { Project, ProjectStatus } from "@/api/types";

export type DashboardFilter =
  | "all"
  | "running"
  | "review"
  | "error"
  | "queued"
  | "published"
  | "archived";

export function deriveStatus(p: Project): ProjectStatus {
  if (p.archived) return "archived";
  if (p.current_status === "running") return "running";
  if (p.current_status === "failed") return "error";
  if (p.current_status === "cached") return "cached";
  if (p.current_status === "completed" && p.current_stage === "thumbnailer") return "success";
  if (p.current_status === "completed") return "queued"; // 다음 stage 대기 톤
  return "idle";
}

export function createProjectsStore() {
  const [projects, setProjects] = createSignal<Project[]>([]);
  const [filter, setFilter] = createSignal<DashboardFilter>("all");
  const [searchTerm, setSearchTerm] = createSignal<string>("");
  const [focusIndex, setFocusIndex] = createSignal<number>(0);

  const filtered = createMemo<Project[]>(() => {
    const all = projects();
    const f = filter();
    const q = searchTerm().trim().toLowerCase();

    return all.filter((p) => {
      if (q && !(p.title.toLowerCase().includes(q) ||
                 p.slug.toLowerCase().includes(q) ||
                 p.query.toLowerCase().includes(q))) {
        return false;
      }
      const status = deriveStatus(p);
      switch (f) {
        case "all": return true;
        case "running": return status === "running";
        case "error": return status === "error";
        case "queued": return status === "queued";
        case "published": return status === "success";
        case "archived": return status === "archived";
        case "review": return p.current_status === "completed" && p.current_stage !== "thumbnailer";
      }
    });
  });

  async function refresh() {
    const next = await api.listProjects();
    setProjects(next);
    if (focusIndex() >= next.length) {
      setFocusIndex(Math.max(0, next.length - 1));
    }
  }

  function focusNext() {
    const len = filtered().length;
    if (len === 0) return;
    setFocusIndex((i) => (i + 1) % len);
  }
  function focusPrev() {
    const len = filtered().length;
    if (len === 0) return;
    setFocusIndex((i) => (i - 1 + len) % len);
  }

  async function pin(id: number, pinned: boolean) {
    await api.pinProject(id, pinned);
    await refresh();
  }
  async function archive(id: number, archived: boolean) {
    await api.archiveProject(id, archived);
    await refresh();
  }

  return {
    projects,
    filtered,
    filter,
    setFilter,
    searchTerm,
    setSearchTerm,
    focusIndex,
    setFocusIndex,
    focusNext,
    focusPrev,
    refresh,
    pin,
    archive,
  };
}

export type ProjectsStore = ReturnType<typeof createProjectsStore>;
```

- [ ] **Step 4: runs / today store**

`frontend/src/store/runs.ts`:

```typescript
import { createSignal, onCleanup } from "solid-js";

import { api } from "@/api/commands";
import { onActivitySnapshot, onStageEvent } from "@/api/events";
import type { ActivitySnapshot, Run, StageEvent, StageRun } from "@/api/types";

export interface ActivityEntry {
  ts: number;
  stage: string;
  status: string;
  payload: StageEvent | ActivitySnapshot;
  source: "event" | "snapshot";
}

export function createRunsStore() {
  const [recentRuns, setRecentRuns] = createSignal<Run[]>([]);
  const [activeStageRuns, setActiveStageRuns] = createSignal<StageRun[]>([]);
  const [activity, setActivity] = createSignal<ActivityEntry[]>([]);

  async function refresh() {
    setRecentRuns(await api.listRecentRuns(50));
  }

  async function loadStageRuns(runId: number) {
    setActiveStageRuns(await api.listStageRuns(runId));
  }

  function pushActivity(e: ActivityEntry) {
    setActivity((prev) => [e, ...prev].slice(0, 200));
  }

  let unlistenStage: (() => void) | null = null;
  let unlistenSnap: (() => void) | null = null;

  async function attach() {
    unlistenStage = await onStageEvent((ev) => {
      pushActivity({
        ts: Date.now(),
        stage: (ev.stage as string) ?? "?",
        status: (ev.event as string) ?? "?",
        payload: ev,
        source: "event",
      });
    });
    unlistenSnap = await onActivitySnapshot((snap) => {
      for (const s of snap) {
        pushActivity({
          ts: (s.ended_at ?? s.started_at ?? Math.floor(Date.now() / 1000)) * 1000,
          stage: s.stage,
          status: s.status,
          payload: s,
          source: "snapshot",
        });
      }
    });
  }

  function detach() {
    unlistenStage?.();
    unlistenSnap?.();
  }

  onCleanup(detach);

  return {
    recentRuns,
    activeStageRuns,
    activity,
    refresh,
    loadStageRuns,
    attach,
    detach,
  };
}

export type RunsStore = ReturnType<typeof createRunsStore>;
```

`frontend/src/store/today.ts`:

```typescript
import { createSignal } from "solid-js";

import { api } from "@/api/commands";

const DAILY_CAP_USD = 20;
const QUOTA_DAILY_CAP = 10000;  // YouTube data API 자유티어 v3

export function createTodayStore() {
  const [burnCents, setBurnCents] = createSignal<number>(0);
  // 현재는 stage_outputs 의 quota_used 를 합산. live API 호출 X.
  const [quotaUsed, setQuotaUsed] = createSignal<number>(0);

  async function refresh() {
    setBurnCents(await api.todayBurn());
    // quota 는 일단 placeholder 0. 다음 plan 에서 stage_outputs.original_data_json
    // 의 quota_used 합산으로 채움.
    setQuotaUsed(0);
  }

  function burnUSD() {
    return burnCents() / 100;
  }
  function burnPercent() {
    return Math.min(100, (burnUSD() / DAILY_CAP_USD) * 100);
  }
  function quotaPercent() {
    return Math.min(100, (quotaUsed() / QUOTA_DAILY_CAP) * 100);
  }

  return {
    burnCents,
    quotaUsed,
    burnUSD,
    burnPercent,
    quotaPercent,
    DAILY_CAP_USD,
    QUOTA_DAILY_CAP,
    refresh,
  };
}

export type TodayStore = ReturnType<typeof createTodayStore>;
```

- [ ] **Step 5: 테스트 실행 → 통과 확인**

```bash
pnpm test src/store/
```

Expected: 3 passed (projects).

- [ ] **Step 6: Commit (use /local-commit)**

`git add frontend/src/store/` 후 `/local-commit` 으로 subject:
`feat(frontend): reactive stores (projects/runs/today)`

### Task 1.5: 키보드 매핑 + Router page enum

**Files:**
- Create: `frontend/src/store/keyboard.ts`
- Create: `frontend/src/router.tsx`

- [ ] **Step 1: `keyboard.ts` — 글로벌 단축키 helper**

```typescript
import { onCleanup, onMount } from "solid-js";

type Handler = (e: KeyboardEvent) => void;

interface Binding {
  key: string;       // 'k' / 'Enter' / 'ArrowDown' ...
  ctrl?: boolean;    // ⌃
  meta?: boolean;    // ⌘
  shift?: boolean;
  handler: Handler;
}

export function bindKeys(bindings: Binding[]) {
  function onKey(e: KeyboardEvent) {
    // input 안에서는 단축키 발동 X (예외: ⌘K).
    const tag = (e.target as HTMLElement | null)?.tagName;
    const inField = tag === "INPUT" || tag === "TEXTAREA";

    for (const b of bindings) {
      if (b.key !== e.key) continue;
      if (!!b.meta !== e.metaKey) continue;
      if (!!b.ctrl !== e.ctrlKey) continue;
      if (!!b.shift !== e.shiftKey) continue;
      // ⌘ 가 붙어 있으면 input 안에서도 발동.
      if (inField && !b.meta && !b.ctrl) continue;
      b.handler(e);
    }
  }

  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));
}
```

- [ ] **Step 2: `router.tsx` — page enum + active project signal**

```typescript
import { createContext, createSignal, useContext, type ParentComponent } from "solid-js";

import { createProjectsStore, type ProjectsStore } from "./store/projects";
import { createRunsStore, type RunsStore } from "./store/runs";
import { createTodayStore, type TodayStore } from "./store/today";

export type Page =
  | { kind: "dashboard" }
  | { kind: "stage"; projectId: number; stage: number };

interface AppContextValue {
  page: () => Page;
  goDashboard: () => void;
  goStage: (projectId: number, stage: number) => void;
  projects: ProjectsStore;
  runs: RunsStore;
  today: TodayStore;
}

const Ctx = createContext<AppContextValue>();

export const AppProvider: ParentComponent = (props) => {
  const [page, setPage] = createSignal<Page>({ kind: "dashboard" });

  const projects = createProjectsStore();
  const runs = createRunsStore();
  const today = createTodayStore();

  const value: AppContextValue = {
    page,
    goDashboard: () => setPage({ kind: "dashboard" }),
    goStage: (projectId, stage) => setPage({ kind: "stage", projectId, stage }),
    projects,
    runs,
    today,
  };

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
};

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppProvider not mounted");
  return v;
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/store/keyboard.ts frontend/src/router.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): keyboard helper + page router context`

---

## Phase 2 — Atom components (LED, Badge, Button, Input, ...)

### Task 2.1: LED + StatusBadge + CostChip + Kbd + Skeleton

prototype/components.jsx 의 atom 들을 SolidJS + classlist 패턴으로 옮긴다. 모든 컴포넌트는 className prop 을 추가로 받아 외부에서 override 가능.

**Files:**
- Create: `frontend/src/components/atoms/LED.tsx`
- Create: `frontend/src/components/atoms/StatusBadge.tsx`
- Create: `frontend/src/components/atoms/CostChip.tsx`
- Create: `frontend/src/components/atoms/Kbd.tsx`
- Create: `frontend/src/components/atoms/Skeleton.tsx`
- Create: `frontend/src/components/atoms/__tests__/atoms.test.tsx`
- Modify: `frontend/src/styles/components.css` (LED / badge / kbd / skel CSS 추가)

- [ ] **Step 1: LED CSS 부터 — `components.css` 끝에 append (prototype/app.css:377-399 그대로)**

```css
/* LED — prototype/app.css:377-399 */
.led {
  width: 8px; height: 8px;
  border-radius: var(--r-xs);
  flex-shrink: 0;
  display: inline-block;
}
.led.amber { background: var(--accent-amber); box-shadow: 0 0 6px rgba(232,163,65,0.5); animation: led-pulse 1.2s ease-in-out infinite; }
.led.amber-still { background: var(--accent-amber); }
.led.success { background: var(--status-success); }
.led.warning { background: var(--status-warning); }
.led.error { background: var(--status-error); }
.led.queued { background: var(--status-queued); opacity: 0.7; }
.led.muted { background: var(--text-muted); opacity: 0.5; }
.led.blueprint { background: var(--data-blueprint); }
.led.dim { background: var(--accent-amber-dim); opacity: 0.5; }
.led.sm { width: 6px; height: 6px; }

@keyframes led-pulse {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}

/* Status badge — prototype/app.css:401-420 */
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--s3);
  padding: 2px var(--s4);
  border-radius: var(--r-pill);
  font-size: var(--text-xs);
  font-family: var(--font-body);
  font-weight: 500;
  border: 1px solid transparent;
  letter-spacing: 0.02em;
}
.badge.running { color: var(--accent-amber); background: var(--accent-amber-soft); border-color: rgba(232,163,65,0.25); }
.badge.success { color: var(--status-success); background: rgba(123,170,92,0.1); border-color: rgba(123,170,92,0.25); }
.badge.warning { color: var(--status-warning); background: rgba(212,148,67,0.1); border-color: rgba(212,148,67,0.25); }
.badge.error { color: var(--status-error); background: var(--status-error-soft); border-color: rgba(201,96,94,0.25); }
.badge.queued { color: var(--data-blueprint); background: var(--data-blueprint-soft); border-color: rgba(92,126,150,0.25); }
.badge.cached { color: var(--text-muted); background: rgba(140,132,120,0.1); border-color: rgba(140,132,120,0.2); }
.badge.idle { color: var(--text-muted); border-color: var(--border-hairline); }

/* Cost chip — prototype/app.css:422-435 */
.cost-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--s2);
  font-family: var(--font-mono);
  font-size: 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  padding: 1px 6px;
  border-radius: var(--r-xs);
  color: var(--text-secondary);
}
.cost-chip .label { color: var(--text-muted); font-size: 9px; }

/* Kbd — prototype/app.css:488-498 */
.kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  color: rgba(27, 20, 8, 0.65);
  background: rgba(27, 20, 8, 0.12);
  padding: 0 4px;
  border-radius: 2px;
  margin-left: 4px;
}
.btn.ghost .kbd { color: var(--text-muted); background: rgba(255,255,255,0.04); }

/* Scanline + skeleton — prototype/app.css:719-754 */
.scanline { position: relative; overflow: hidden; }
.scanline::after {
  content: '';
  position: absolute; inset: 0;
  background: linear-gradient(90deg,
    transparent 0%, rgba(232,163,65,0) 30%, rgba(232,163,65,0.18) 50%,
    rgba(232,163,65,0) 70%, transparent 100%);
  animation: scan 1.5s linear infinite;
  pointer-events: none;
}
@keyframes scan { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }

.skel {
  background: linear-gradient(90deg,
    var(--bg-surface) 0%, var(--bg-elevated) 50%, var(--bg-surface) 100%);
  background-size: 200% 100%;
  animation: skel 1.5s linear infinite;
  border-radius: var(--r-xs);
}
@keyframes skel {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

- [ ] **Step 2: `LED.tsx`**

```tsx
import type { JSX } from "solid-js";

export type LedTone =
  | "amber"
  | "success"
  | "warning"
  | "error"
  | "queued"
  | "cached"
  | "muted"
  | "blueprint"
  | "dim";

interface Props {
  tone?: LedTone;
  size?: "sm" | "md";
  still?: boolean;       // amber 만 펄스 — still 이면 정적 amber 표시
  class?: string;
  style?: JSX.CSSProperties;
}

export function LED(props: Props) {
  const tone = () => props.tone ?? "amber";
  const cls = () => {
    const t = tone();
    const baseTone = t === "amber" && props.still ? "amber-still" : t;
    return [
      "led",
      baseTone,
      props.size === "sm" ? "sm" : "",
      props.class ?? "",
    ].filter(Boolean).join(" ");
  };
  return <span class={cls()} style={props.style} />;
}
```

- [ ] **Step 3: `StatusBadge.tsx`**

```tsx
import { Show, type JSX } from "solid-js";
import { LED, type LedTone } from "./LED";

export type BadgeStatus = "running" | "success" | "warning" | "error" | "queued" | "cached" | "idle";

interface Props {
  status: BadgeStatus;
  children?: JSX.Element;
  class?: string;
}

const TONE: Record<BadgeStatus, LedTone | null> = {
  running: "amber",
  success: "success",
  warning: "warning",
  error: "error",
  queued: "queued",
  cached: "muted",
  idle: null,
};

export function StatusBadge(props: Props) {
  const tone = () => TONE[props.status];
  return (
    <span class={`badge ${props.status} ${props.class ?? ""}`}>
      <Show when={tone()}>
        <LED tone={tone()!} size="sm" still={props.status !== "running"} />
      </Show>
      {props.children ?? props.status}
    </span>
  );
}
```

- [ ] **Step 4: `CostChip.tsx` + `Kbd.tsx` + `Skeleton.tsx`**

```tsx
// CostChip.tsx
interface CostChipProps { amount: string; label?: string; }
export function CostChip(props: CostChipProps) {
  return (
    <span class="cost-chip">
      <span class="label">{props.label ?? "$"}</span>
      <span class="mono">{props.amount}</span>
    </span>
  );
}
```

```tsx
// Kbd.tsx
import type { JSX } from "solid-js";
interface Props { children: JSX.Element; class?: string; }
export function Kbd(props: Props) {
  return <span class={`kbd ${props.class ?? ""}`}>{props.children}</span>;
}
```

```tsx
// Skeleton.tsx
import type { JSX } from "solid-js";

interface Props {
  width?: string;
  height?: string;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Skeleton(props: Props) {
  return (
    <div
      class={`skel ${props.class ?? ""}`}
      style={{
        width: props.width ?? "100%",
        height: props.height ?? "12px",
        ...props.style,
      }}
    />
  );
}
```

- [ ] **Step 5: 테스트 — `frontend/src/components/atoms/__tests__/atoms.test.tsx`**

```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@solidjs/testing-library";

import { LED } from "../LED";
import { StatusBadge } from "../StatusBadge";
import { CostChip } from "../CostChip";
import { Kbd } from "../Kbd";

describe("atoms", () => {
  it("LED renders amber pulsing by default", () => {
    const { container } = render(() => <LED />);
    const el = container.querySelector(".led");
    expect(el).toBeTruthy();
    expect(el!.className).toContain("amber");
    expect(el!.className).not.toContain("amber-still");
  });

  it("LED still=true uses amber-still", () => {
    const { container } = render(() => <LED tone="amber" still />);
    const el = container.querySelector(".led");
    expect(el!.className).toContain("amber-still");
  });

  it("StatusBadge renders text + LED for running", () => {
    render(() => <StatusBadge status="running">runs</StatusBadge>);
    expect(screen.getByText("runs")).toBeInTheDocument();
  });

  it("StatusBadge.idle has no LED", () => {
    const { container } = render(() => <StatusBadge status="idle" />);
    expect(container.querySelector(".led")).toBeNull();
  });

  it("CostChip shows label + amount", () => {
    render(() => <CostChip amount="0.32" />);
    expect(screen.getByText("0.32")).toBeInTheDocument();
    expect(screen.getByText("$")).toBeInTheDocument();
  });

  it("Kbd wraps children", () => {
    const { container } = render(() => <Kbd>⌘K</Kbd>);
    const el = container.querySelector(".kbd");
    expect(el?.textContent).toBe("⌘K");
  });
});
```

- [ ] **Step 6: 실행 → 통과**

```bash
pnpm test src/components/atoms/
```

Expected: 6 passed.

- [ ] **Step 7: Commit (use /local-commit)**

`git add frontend/src/components/atoms/LED.tsx frontend/src/components/atoms/StatusBadge.tsx frontend/src/components/atoms/CostChip.tsx frontend/src/components/atoms/Kbd.tsx frontend/src/components/atoms/Skeleton.tsx frontend/src/components/atoms/__tests__/atoms.test.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): LED + StatusBadge + CostChip + Kbd + Skeleton atoms`

### Task 2.2: Button + Input + Select + Checkbox + Radio + Chip + FieldLabel

**Files:**
- Create: `frontend/src/components/atoms/Button.tsx`
- Create: `frontend/src/components/atoms/Input.tsx`
- Create: `frontend/src/components/atoms/Select.tsx`
- Create: `frontend/src/components/atoms/Checkbox.tsx`
- Create: `frontend/src/components/atoms/Radio.tsx`
- Create: `frontend/src/components/atoms/Chip.tsx`
- Create: `frontend/src/components/atoms/FieldLabel.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: components.css 에 button / input / select / chip / checkbox / radio / field-label 룰 추가 (prototype/app.css:437-617)**

```css
/* Buttons */
.btn {
  font-family: var(--font-body);
  font-weight: 500;
  font-size: var(--text-base);
  height: 32px;
  padding: 0 14px;
  border-radius: var(--r-sm);
  border: 1px solid transparent;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: default;
  transition: background 150ms ease-out, border-color 150ms ease-out;
  white-space: nowrap;
  user-select: none;
}
.btn.sm { height: 26px; font-size: var(--text-sm); padding: 0 10px; }
.btn.lg { height: 36px; padding: 0 18px; }
.btn.primary {
  background: var(--accent-amber);
  color: #1B1408;
  font-weight: 600;
}
.btn.primary:hover { background: #F0B057; }
.btn.primary:disabled,
.btn.primary[aria-disabled="true"] {
  background: var(--accent-amber-dim);
  color: rgba(255,255,255,0.4);
  cursor: not-allowed;
}
.btn.ghost {
  background: transparent;
  color: var(--text-primary);
  border-color: var(--border-hairline);
}
.btn.ghost:hover { border-color: var(--border-strong); background: rgba(255,255,255,0.02); }
.btn.destructive {
  background: var(--status-error);
  color: #2a0e0d;
  font-weight: 600;
}
.btn.icon {
  width: 28px; height: 28px;
  padding: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-secondary);
  justify-content: center;
}
.btn.icon:hover { background: var(--bg-elevated); color: var(--text-primary); }

/* Inputs */
.input {
  width: 100%;
  height: 32px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-sm);
  padding: 0 10px;
  font-family: var(--font-body);
  font-size: var(--text-base);
  color: var(--text-primary);
  outline: none;
  transition: border-color 150ms ease-out, box-shadow 150ms ease-out;
}
.input:focus,
.input.focused {
  border-color: var(--accent-amber);
  box-shadow: 0 0 0 3px var(--accent-amber-ring);
}
.input.warning { border-bottom-color: var(--status-warning); }
.input::placeholder { color: var(--text-muted); }

.select {
  position: relative;
  height: 32px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-sm);
  padding: 0 28px 0 10px;
  display: inline-flex;
  align-items: center;
  font-size: var(--text-base);
  color: var(--text-primary);
  cursor: default;
  white-space: nowrap;
}
.select::after {
  content: '';
  position: absolute;
  right: 10px;
  top: 50%;
  width: 6px; height: 6px;
  border-right: 1.5px solid var(--text-muted);
  border-bottom: 1.5px solid var(--text-muted);
  transform: translateY(-70%) rotate(45deg);
}

/* Field label */
.field-label {
  display: block;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-secondary);
  margin-bottom: 6px;
  letter-spacing: 0.01em;
}
.field-label .cli {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  margin-left: 8px;
  font-weight: 400;
}
.field-help {
  font-size: var(--text-xs);
  color: var(--text-muted);
  margin-top: 4px;
}

/* Chip */
.chip {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: var(--r-xs);
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  color: var(--text-secondary);
  cursor: default;
}
.chip.on {
  background: var(--accent-amber-soft);
  border-color: rgba(232,163,65,0.4);
  color: var(--accent-amber);
}
.chip.add { color: var(--text-muted); border-style: dashed; }

/* Checkbox / Radio */
.checkbox, .radio {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--text-secondary);
  cursor: default;
  user-select: none;
}
.checkbox .box {
  width: 14px; height: 14px;
  border: 1px solid var(--border-strong);
  border-radius: 2px;
  background: var(--bg-elevated);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.checkbox.on .box {
  background: var(--accent-amber);
  border-color: var(--accent-amber);
}
.checkbox.on .box::after {
  content: '';
  width: 6px; height: 3px;
  border-left: 1.5px solid #1B1408;
  border-bottom: 1.5px solid #1B1408;
  transform: rotate(-45deg) translateY(-1px);
}
.radio .dot {
  width: 14px; height: 14px;
  border: 1px solid var(--border-strong);
  border-radius: 50%;
  background: var(--bg-elevated);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.radio.on .dot { border-color: var(--accent-amber); }
.radio.on .dot::after {
  content: '';
  width: 6px; height: 6px; border-radius: 50%;
  background: var(--accent-amber);
}
.radio.disabled { opacity: 0.4; }
```

- [ ] **Step 2: `Button.tsx`**

```tsx
import type { JSX } from "solid-js";
import { Show } from "solid-js";

type Variant = "primary" | "ghost" | "destructive" | "icon";
type Size = "sm" | "md" | "lg";

interface Props {
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  onClick?: (e: MouseEvent) => void;
  type?: "button" | "submit";
  class?: string;
  children: JSX.Element;
  ariaLabel?: string;
  title?: string;
}

export function Button(props: Props) {
  const v = () => props.variant ?? "ghost";
  const s = () => props.size ?? "md";
  const cls = () => [
    "btn",
    v(),
    s() === "sm" ? "sm" : s() === "lg" ? "lg" : "",
    props.class ?? "",
  ].filter(Boolean).join(" ");

  return (
    <button
      type={props.type ?? "button"}
      class={cls()}
      aria-disabled={props.disabled}
      aria-label={props.ariaLabel}
      title={props.title}
      onClick={(e) => {
        if (props.disabled) return;
        props.onClick?.(e);
      }}
    >
      {props.children}
    </button>
  );
}
```

- [ ] **Step 3: `Input.tsx`**

```tsx
import type { JSX } from "solid-js";

interface Props {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  onInput?: (v: string) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  warning?: boolean;
  autofocus?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
  ariaLabel?: string;
}

export function Input(props: Props) {
  return (
    <input
      class={`input ${props.warning ? "warning" : ""} ${props.class ?? ""}`}
      style={props.style}
      placeholder={props.placeholder}
      value={props.value ?? props.defaultValue ?? ""}
      autofocus={props.autofocus}
      aria-label={props.ariaLabel}
      onInput={(e) => props.onInput?.(e.currentTarget.value)}
      onKeyDown={(e) => props.onKeyDown?.(e)}
    />
  );
}
```

- [ ] **Step 4: `Select.tsx` (display-only — kobalte 가 풀 popover 처리)**

> 1차 plan 에서는 simple `<select>` 가 아니라 prototype 처럼 wrapper div + label + chevron 의 정적 표시. 실 dropdown 은 kobalte popover 로 다음 plan 에서 — 1차 단계에서는 native `<select>` 도 허용한다.

```tsx
import type { JSX } from "solid-js";

interface Option { value: string; label: string; }

interface Props {
  value: string;
  options: Option[];
  onChange?: (v: string) => void;
  class?: string;
  ariaLabel?: string;
}

export function Select(props: Props) {
  return (
    <select
      class={`select ${props.class ?? ""}`}
      value={props.value}
      aria-label={props.ariaLabel}
      onChange={(e) => props.onChange?.(e.currentTarget.value)}
      style={{
        appearance: "none",
        "background-image": "none",
        "padding-right": "28px",
      }}
    >
      {props.options.map((o) => <option value={o.value}>{o.label}</option>)}
    </select>
  );
}
```

- [ ] **Step 5: `Checkbox.tsx` + `Radio.tsx` + `Chip.tsx` + `FieldLabel.tsx`**

```tsx
// Checkbox.tsx
import type { JSX } from "solid-js";
interface Props {
  checked: boolean;
  onChange?: (v: boolean) => void;
  children: JSX.Element;
  class?: string;
}
export function Checkbox(props: Props) {
  return (
    <label
      class={`checkbox ${props.checked ? "on" : ""} ${props.class ?? ""}`}
      onClick={() => props.onChange?.(!props.checked)}
    >
      <span class="box" aria-hidden="true" />
      <span>{props.children}</span>
    </label>
  );
}
```

```tsx
// Radio.tsx
import type { JSX } from "solid-js";
interface Props {
  checked: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  children: JSX.Element;
  class?: string;
}
export function Radio(props: Props) {
  return (
    <label
      class={`radio ${props.checked ? "on" : ""} ${props.disabled ? "disabled" : ""} ${props.class ?? ""}`}
      onClick={() => !props.disabled && props.onSelect?.()}
    >
      <span class="dot" aria-hidden="true" />
      <span>{props.children}</span>
    </label>
  );
}
```

```tsx
// Chip.tsx
import { Show, type JSX } from "solid-js";
interface Props {
  on?: boolean;
  add?: boolean;
  onClick?: () => void;
  children: JSX.Element;
  class?: string;
}
export function Chip(props: Props) {
  const cls = () => [
    "chip",
    props.on ? "on" : "",
    props.add ? "add" : "",
    props.class ?? "",
  ].filter(Boolean).join(" ");
  return <span class={cls()} onClick={props.onClick}>{props.children}</span>;
}
```

```tsx
// FieldLabel.tsx
import { Show, type JSX } from "solid-js";

interface Props {
  children: JSX.Element;
  cli?: string;       // "--days" 같은 플래그 — DESIGN.md §9.7
  class?: string;
}

export function FieldLabel(props: Props) {
  return (
    <label class={`field-label ${props.class ?? ""}`}>
      {props.children}
      <Show when={props.cli}>
        <span class="cli">{props.cli}</span>
      </Show>
    </label>
  );
}
```

- [ ] **Step 6: 컴포넌트 테스트 — `frontend/src/components/atoms/__tests__/forms.test.tsx`**

```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@solidjs/testing-library";

import { Button } from "../Button";
import { Checkbox } from "../Checkbox";
import { Chip } from "../Chip";
import { FieldLabel } from "../FieldLabel";
import { Input } from "../Input";
import { Radio } from "../Radio";

describe("form atoms", () => {
  it("Button respects disabled — onClick suppressed", () => {
    const onClick = vi.fn();
    render(() => (
      <Button variant="primary" disabled onClick={onClick}>Run</Button>
    ));
    fireEvent.click(screen.getByText("Run"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("Input warning class applied", () => {
    const { container } = render(() => <Input warning />);
    expect(container.querySelector(".input.warning")).toBeTruthy();
  });

  it("Checkbox toggles", () => {
    const onChange = vi.fn();
    render(() => <Checkbox checked={false} onChange={onChange}>x</Checkbox>);
    fireEvent.click(screen.getByText("x"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("Radio fires onSelect", () => {
    const onSelect = vi.fn();
    render(() => <Radio checked={false} onSelect={onSelect}>r</Radio>);
    fireEvent.click(screen.getByText("r"));
    expect(onSelect).toHaveBeenCalled();
  });

  it("Chip on/off classes", () => {
    const { container } = render(() => <Chip on>KR</Chip>);
    expect(container.querySelector(".chip.on")).toBeTruthy();
  });

  it("FieldLabel renders cli hint", () => {
    render(() => <FieldLabel cli="--days">Lookback</FieldLabel>);
    expect(screen.getByText("--days")).toBeInTheDocument();
  });
});
```

- [ ] **Step 7: 실행 → 통과**

```bash
pnpm test src/components/atoms/
```

Expected: 12 passed (6 atoms.test + 6 forms.test).

- [ ] **Step 8: Commit (use /local-commit)**

`git add frontend/src/components/atoms/Button.tsx frontend/src/components/atoms/Input.tsx frontend/src/components/atoms/Select.tsx frontend/src/components/atoms/Checkbox.tsx frontend/src/components/atoms/Radio.tsx frontend/src/components/atoms/Chip.tsx frontend/src/components/atoms/FieldLabel.tsx frontend/src/components/atoms/__tests__/forms.test.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): form atoms (Button/Input/Select/Checkbox/Radio/Chip/FieldLabel)`

### Task 2.3: Window chrome (Titlebar + Menubar) + 3-pane shell + BottomStatusBar

**Files:**
- Create: `frontend/src/components/shell/Window.tsx`
- Create: `frontend/src/components/shell/Layout.tsx`
- Create: `frontend/src/components/shell/BottomStatusBar.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Shell CSS 추가 (prototype/app.css:139-345 + bottom status bar 신규)**

```css
/* Window chrome — DESIGN.md §5 */
.titlebar {
  height: var(--titlebar-h);
  background: linear-gradient(180deg, #1A1C22 0%, #15171C 100%);
  border-bottom: 1px solid var(--border-hairline);
  display: flex;
  align-items: center;
  padding: 0 12px;
  gap: 12px;
  user-select: none;
  flex-shrink: 0;
  -webkit-app-region: drag;  /* Tauri titlebar drag */
}
.traffic-lights { display: flex; gap: 8px; -webkit-app-region: no-drag; }
.tl { width: 12px; height: 12px; border-radius: 50%; }
.tl.red { background: #ED6A5E; }
.tl.yellow { background: #F4BE4F; }
.tl.green { background: #61C455; }

.titlebar-center {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  font-size: var(--text-sm);
  color: var(--text-muted);
}
.titlebar-app {
  font-family: var(--font-display);
  font-weight: 500;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  letter-spacing: 0.02em;
}
.titlebar-sep { color: var(--border-strong); }
.titlebar-right { display: flex; gap: 4px; align-items: center; -webkit-app-region: no-drag; }

.cmdk-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  padding: 1px 6px;
  border-radius: var(--r-xs);
}

.menubar {
  height: var(--menubar-h);
  background: var(--bg-base);
  border-bottom: 1px solid var(--border-hairline);
  display: flex;
  align-items: center;
  padding: 0 12px;
  gap: 2px;
  font-size: var(--text-xs);
  color: var(--text-secondary);
  flex-shrink: 0;
}
.menubar-item {
  padding: 3px 8px;
  border-radius: var(--r-xs);
  cursor: default;
}
.menubar-item:hover { background: var(--bg-elevated); }
.menubar-spacer { flex: 1; }
.menubar-status {
  font-family: var(--font-mono);
  font-size: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-pill);
  color: var(--text-secondary);
}

/* 3-pane shell */
.shell {
  flex: 1;
  display: grid;
  grid-template-columns: var(--rail-width) minmax(0, 1fr) var(--feed-width);
  min-height: 0;
}
.shell.no-feed {
  grid-template-columns: var(--rail-width) minmax(0, 1fr);
}

/* Window root */
.window {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  background: var(--bg-base);
  overflow: hidden;
  font-size: var(--text-base);
}

/* Bottom status bar */
.bottombar {
  height: var(--bottombar-h);
  background: var(--bg-surface);
  border-top: 1px solid var(--border-hairline);
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.bottombar .freshness { font-family: var(--font-mono); }
.bottombar .hints {
  display: flex;
  gap: 12px;
  align-items: center;
}
.bottombar .hint { display: inline-flex; gap: 4px; align-items: center; }
```

- [ ] **Step 2: `Window.tsx`**

```tsx
import { Show, type JSX } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { Kbd } from "@/components/atoms/Kbd";

interface Props {
  projectName?: string;
  runningLabel?: string;
  runningPct?: number;
  children: JSX.Element;
  onSettings?: () => void;
}

export function Window(props: Props) {
  return (
    <div class="window">
      <div class="titlebar">
        <div class="traffic-lights" aria-hidden="true">
          <span class="tl red" />
          <span class="tl yellow" />
          <span class="tl green" />
        </div>
        <div class="titlebar-center">
          <span class="titlebar-app">yt-automation</span>
          <span class="titlebar-sep">·</span>
          <span class="mono" style={{ "font-size": "11px" }}>
            {props.projectName ?? "~/projects"}
          </span>
          <Show when={props.runningLabel}>
            <span class="titlebar-sep">·</span>
            <span class="menubar-status">
              <LED tone="amber" size="sm" />
              <span>{props.runningLabel}</span>
              <Show when={props.runningPct != null}>
                <span class="muted">· {props.runningPct}%</span>
              </Show>
            </span>
          </Show>
        </div>
        <div class="titlebar-right">
          <span class="cmdk-hint">
            <span style={{ "font-size": "11px" }}>⌘</span>K
          </span>
          <button
            class="btn icon"
            aria-label="settings"
            onClick={props.onSettings}
          >
            ⚙
          </button>
        </div>
      </div>
      <div class="menubar">
        <span class="menubar-item">File</span>
        <span class="menubar-item">Edit</span>
        <span class="menubar-item">Stage</span>
        <span class="menubar-item">Run</span>
        <span class="menubar-item">View</span>
        <span class="menubar-item">Window</span>
        <span class="menubar-item">Help</span>
        <span class="menubar-spacer" />
        <span class="mono" style={{ "font-size": "10px", color: "var(--text-muted)" }}>
          sqlite · ~/Library/Application Support/youtube-automation/db/app.db
        </span>
      </div>
      {props.children}
    </div>
  );
}
```

- [ ] **Step 3: `Layout.tsx` — 3-pane shell with optional feed**

```tsx
import { Show, type JSX } from "solid-js";

interface Props {
  rail: JSX.Element;
  main: JSX.Element;
  feed?: JSX.Element;
}

export function Layout(props: Props) {
  return (
    <div class={`shell ${props.feed ? "" : "no-feed"}`}>
      {props.rail}
      {props.main}
      <Show when={props.feed}>{props.feed}</Show>
    </div>
  );
}
```

- [ ] **Step 4: `BottomStatusBar.tsx` — DESIGN.md §5 의 하단 키보드 hint**

```tsx
import { Kbd } from "@/components/atoms/Kbd";

interface Hint { keys: string[]; label: string; }

interface Props {
  freshness?: string;     // "10 candidates · live · refreshed 12s ago"
  hints: Hint[];
  class?: string;
}

export function BottomStatusBar(props: Props) {
  return (
    <div class={`bottombar ${props.class ?? ""}`}>
      <div class="freshness">{props.freshness ?? ""}</div>
      <div class="hints">
        {props.hints.map((h) => (
          <span class="hint">
            {h.keys.map((k) => <Kbd>{k}</Kbd>)}
            <span style={{ "margin-left": "4px" }}>{h.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: smoke 테스트 — `frontend/src/components/shell/__tests__/shell.test.tsx`**

```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@solidjs/testing-library";

import { BottomStatusBar } from "../BottomStatusBar";
import { Window } from "../Window";

describe("shell", () => {
  it("Window shows project name", () => {
    render(() => <Window projectName="ai-news-001"><div /></Window>);
    expect(screen.getByText("ai-news-001")).toBeInTheDocument();
  });

  it("Window shows running pill when label given", () => {
    render(() => (
      <Window projectName="x" runningLabel="thumbnailer" runningPct={42}>
        <div />
      </Window>
    ));
    expect(screen.getByText("thumbnailer")).toBeInTheDocument();
    expect(screen.getByText("· 42%")).toBeInTheDocument();
  });

  it("BottomStatusBar shows hints + freshness", () => {
    render(() => (
      <BottomStatusBar
        freshness="10 of 30"
        hints={[
          { keys: ["↑↓"], label: "navigate" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />
    ));
    expect(screen.getByText("10 of 30")).toBeInTheDocument();
    expect(screen.getByText("navigate")).toBeInTheDocument();
    expect(screen.getByText("commands")).toBeInTheDocument();
  });
});
```

- [ ] **Step 6: 실행 → 통과**

```bash
pnpm test src/components/shell/
```

Expected: 3 passed.

- [ ] **Step 7: Commit (use /local-commit)**

`git add frontend/src/components/shell/Window.tsx frontend/src/components/shell/Layout.tsx frontend/src/components/shell/BottomStatusBar.tsx frontend/src/components/shell/__tests__/shell.test.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): Window chrome + 3-pane Layout + BottomStatusBar`

### Task 2.4: Sheet + Modal + PanelHeader + Card

**Files:**
- Create: `frontend/src/components/shell/Sheet.tsx`
- Create: `frontend/src/components/shell/Modal.tsx`
- Create: `frontend/src/components/shell/PanelHeader.tsx`
- Create: `frontend/src/components/shell/Card.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: 추가 CSS — Card / Panel / Sheet (prototype/app.css:639-717)**

```css
/* Card / panel */
.card {
  background: var(--bg-surface);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-sm);
  padding: 16px;
}
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border-hairline);
  flex-shrink: 0;
}
.panel-title {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: var(--text-lg);
  color: var(--text-primary);
  letter-spacing: -0.01em;
}
.panel-meta {
  display: flex;
  gap: 12px;
  align-items: center;
  font-size: var(--text-sm);
  color: var(--text-muted);
  font-family: var(--font-mono);
}

/* Sheet */
.sheet-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  justify-content: flex-end;
  align-items: stretch;
  padding: 24px;
  z-index: 1000;
  animation: sheetFadeIn 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.sheet {
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-md);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
  width: 540px;
  max-height: calc(100vh - 48px);
  animation: sheetSlideIn 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.sheet-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-hairline);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.sheet-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-display);
  font-weight: 500;
  font-size: var(--text-lg);
  color: var(--text-primary);
}
.sheet-title .crumb {
  color: var(--text-muted);
  font-size: var(--text-sm);
  font-family: var(--font-body);
}
.sheet-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow: auto;
  flex: 1;
}
.sheet-footer {
  padding: 12px 20px;
  border-top: 1px solid var(--border-hairline);
  background: rgba(0, 0, 0, 0.18);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--text-xs);
  color: var(--text-muted);
  font-family: var(--font-mono);
  flex-shrink: 0;
}

@keyframes sheetFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sheetSlideIn {
  from { transform: translateX(40px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  padding: 24px;
}
.modal {
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-md);
  max-width: 600px;
  width: 100%;
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}
```

- [ ] **Step 2: `Sheet.tsx` (kobalte 의 Dialog 베이스)**

```tsx
import { Dialog } from "@kobalte/core/dialog";
import type { JSX } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: JSX.Element;
  crumb?: JSX.Element;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  onPrimary?: () => void;
  footer?: JSX.Element;
  width?: number;
  children: JSX.Element;
}

export function Sheet(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay class="sheet-overlay">
          <Dialog.Content class="sheet" style={{ width: `${props.width ?? 540}px` }}>
            <div class="sheet-header">
              <div class="sheet-title">
                <Button variant="icon" onClick={() => props.onOpenChange(false)} ariaLabel="back">←</Button>
                <span>{props.title}</span>
                {props.crumb && <span class="crumb mono">· {props.crumb}</span>}
              </div>
              {props.primaryLabel && (
                <Button
                  variant="primary"
                  disabled={props.primaryDisabled}
                  onClick={props.onPrimary}
                >
                  {props.primaryLabel}
                  <Kbd>⌘↵</Kbd>
                </Button>
              )}
            </div>
            <div class="sheet-body">{props.children}</div>
            {props.footer && <div class="sheet-footer">{props.footer}</div>}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
```

- [ ] **Step 3: `Modal.tsx` — 일반적인 center modal**

```tsx
import { Dialog } from "@kobalte/core/dialog";
import type { JSX } from "solid-js";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  children: JSX.Element;
  ariaLabel?: string;
  width?: number;
}

export function Modal(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay class="modal-overlay">
          <Dialog.Content
            class="modal"
            style={{ "max-width": `${props.width ?? 600}px` }}
            aria-label={props.ariaLabel}
          >
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
```

- [ ] **Step 4: `PanelHeader.tsx` + `Card.tsx`**

```tsx
// PanelHeader.tsx
import type { JSX } from "solid-js";

interface Props {
  title: JSX.Element;
  meta?: JSX.Element;
  actions?: JSX.Element;
  class?: string;
}

export function PanelHeader(props: Props) {
  return (
    <div class={`panel-header ${props.class ?? ""}`}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
        <div class="panel-title">{props.title}</div>
        {props.meta && <div class="panel-meta">{props.meta}</div>}
      </div>
      {props.actions && <div style={{ display: "flex", gap: "8px" }}>{props.actions}</div>}
    </div>
  );
}
```

```tsx
// Card.tsx
import type { JSX } from "solid-js";

interface Props {
  children: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Card(props: Props) {
  return (
    <div class={`card ${props.class ?? ""}`} style={props.style}>
      {props.children}
    </div>
  );
}
```

- [ ] **Step 5: 테스트 — `frontend/src/components/shell/__tests__/sheet.test.tsx`**

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@solidjs/testing-library";

import { Sheet } from "../Sheet";
import { Card } from "../Card";

describe("Sheet", () => {
  it("renders title + crumb when open", () => {
    render(() => (
      <Sheet open onOpenChange={() => {}} title="New Search" crumb="Stage 0">
        body
      </Sheet>
    ));
    expect(screen.getByText("New Search")).toBeInTheDocument();
    expect(screen.getByText("· Stage 0")).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("primaryLabel triggers onPrimary", () => {
    const onPrimary = vi.fn();
    render(() => (
      <Sheet
        open
        onOpenChange={() => {}}
        title="t"
        primaryLabel="Run"
        onPrimary={onPrimary}
      >
        x
      </Sheet>
    ));
    fireEvent.click(screen.getByText("Run"));
    expect(onPrimary).toHaveBeenCalled();
  });

  it("Card applies class", () => {
    const { container } = render(() => <Card class="extra">content</Card>);
    expect(container.querySelector(".card.extra")).toBeTruthy();
  });
});
```

- [ ] **Step 6: 실행 → 통과**

```bash
pnpm test src/components/shell/__tests__/sheet.test.tsx
```

Expected: 3 passed.

- [ ] **Step 7: Commit (use /local-commit)**

`git add frontend/src/components/shell/Sheet.tsx frontend/src/components/shell/Modal.tsx frontend/src/components/shell/PanelHeader.tsx frontend/src/components/shell/Card.tsx frontend/src/components/shell/__tests__/sheet.test.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): Sheet + Modal + PanelHeader + Card`

---

## Phase 3 — Dashboard (Home)

`docs/design/projects-dashboard.md` 와 `prototype/ver.1.0.0/projects-dashboard.jsx` 가 1:1 참조. 4개 stat card + filter row + project table + bottom status bar + HomeRail.

### Task 3.1: HomeRail (좌측 240px workspace + quick actions + today's burn)

**Files:**
- Create: `frontend/src/components/dashboard/HomeRail.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: rail CSS 추가 (prototype/app.css:232-320)**

```css
.rail {
  background: var(--bg-surface);
  border-right: 1px solid var(--border-hairline);
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: var(--rail-width);
}
.rail-header {
  padding: 16px 16px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.rail-title {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: var(--text-xs);
  color: var(--text-muted);
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.rail-list {
  padding: 4px 8px;
  flex: 1;
  overflow: auto;
}
.rail-item {
  position: relative;
  display: grid;
  grid-template-columns: 16px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  cursor: default;
  margin-bottom: 2px;
}
.rail-item:hover { background: rgba(255, 255, 255, 0.03); }
.rail-item.active { background: var(--accent-amber-soft); }
.rail-item.active::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 6px; bottom: 6px;
  width: 2px;
  background: var(--accent-amber);
  border-radius: 1px;
}
.rail-footer {
  border-top: 1px solid var(--border-hairline);
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
```

- [ ] **Step 2: `HomeRail.tsx`**

```tsx
import { For, Show } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { Kbd } from "@/components/atoms/Kbd";
import type { LedTone } from "@/components/atoms/LED";
import { useApp } from "@/router";
import type { DashboardFilter } from "@/store/projects";

interface RailItem {
  id: DashboardFilter;
  label: string;
  count: () => number;
  kbd: string;
  tone?: LedTone;
}

interface Props {
  onNewProject: () => void;
}

export function HomeRail(props: Props) {
  const { projects, today } = useApp();

  const items = (): RailItem[] => {
    const all = projects.projects();
    return [
      { id: "all", label: "All projects", count: () => all.length, kbd: "⌘1" },
      { id: "running", label: "Running",
        count: () => all.filter((p) => p.current_status === "running").length,
        kbd: "⌘2", tone: "amber" },
      { id: "review", label: "Needs review",
        count: () => all.filter((p) =>
          p.current_status === "completed" && p.current_stage !== "thumbnailer").length,
        kbd: "⌘3", tone: "amber" },
      { id: "error", label: "Errors",
        count: () => all.filter((p) => p.current_status === "failed").length,
        kbd: "⌘4", tone: "error" },
      { id: "published", label: "Published",
        count: () => all.filter((p) =>
          p.current_status === "completed" && p.current_stage === "thumbnailer").length,
        kbd: "⌘5", tone: "success" },
      { id: "archived", label: "Archived",
        count: () => all.filter((p) => p.archived).length,
        kbd: "⌘6" },
    ];
  };

  const burnTone = () => {
    const pct = today.burnPercent();
    if (pct >= 95) return "var(--status-error)";
    if (pct >= 70) return "var(--status-warning)";
    return "var(--accent-amber)";
  };

  return (
    <aside class="rail">
      <div class="rail-header">
        <div class="rail-title">Workspace</div>
        <span class="mono muted" style={{ "font-size": "10px" }}>main</span>
      </div>

      <div class="rail-list">
        <For each={items()}>
          {(it) => (
            <div
              class={`rail-item ${projects.filter() === it.id ? "active" : ""}`}
              onClick={() => projects.setFilter(it.id)}
            >
              {it.tone ? <LED tone={it.tone} size="sm" still={it.tone !== "amber"} /> : <span style={{ width: "6px" }} />}
              <span style={{
                "font-family": "var(--font-display)",
                "font-size": "12px",
                color: projects.filter() === it.id ? "var(--text-primary)" : "var(--text-secondary)",
              }}>
                {it.label}
              </span>
              <span class="mono tabnum" style={{ "font-size": "10px", color: "var(--text-muted)" }}>
                {it.count()}
              </span>
            </div>
          )}
        </For>
      </div>

      <div style={{ padding: "12px", "border-top": "1px solid var(--border-hairline)" }}>
        <div class="rail-title">Quick actions</div>
        <div style={{ "margin-top": "8px", display: "flex", "flex-direction": "column", gap: "4px" }}>
          <button class="btn ghost sm" style={{ "justify-content": "flex-start" }} onClick={props.onNewProject}>
            + New project <Kbd>⌘N</Kbd>
          </button>
          <button class="btn ghost sm" style={{ "justify-content": "flex-start" }} aria-disabled="true">
            Import RSS feed <span class="mono muted" style={{ "margin-left": "auto", "font-size": "9px" }}>soon</span>
          </button>
          <button class="btn ghost sm" style={{ "justify-content": "flex-start" }} aria-disabled="true">
            Schedule run <span class="mono muted" style={{ "margin-left": "auto", "font-size": "9px" }}>soon</span>
          </button>
        </div>
      </div>

      <div style={{ "margin-top": "auto", padding: "12px", "border-top": "1px solid var(--border-hairline)" }}>
        <div class="rail-title">Today's burn</div>
        <div class="display" style={{ "font-size": "18px", "margin-top": "6px" }}>
          ${today.burnUSD().toFixed(2)}
        </div>
        <div style={{ "margin-top": "4px", height: "3px", background: "var(--bg-elevated)", "border-radius": "1.5px", overflow: "hidden" }}>
          <div style={{ width: `${today.burnPercent()}%`, height: "100%", background: burnTone() }} />
        </div>
        <div class="mono muted" style={{ "font-size": "10px", "margin-top": "4px" }}>
          {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} daily cap
        </div>
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/dashboard/HomeRail.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): HomeRail with workspace filters + quick actions + burn footer`

### Task 3.2: HeroHeader (4 stat cards) + FilterRow

**Files:**
- Create: `frontend/src/components/dashboard/HeroHeader.tsx`
- Create: `frontend/src/components/dashboard/FilterRow.tsx`

- [ ] **Step 1: `HeroHeader.tsx`**

```tsx
import { For, Show } from "solid-js";

import { Card } from "@/components/shell/Card";
import { Kbd } from "@/components/atoms/Kbd";
import { LED } from "@/components/atoms/LED";
import { Button } from "@/components/atoms/Button";
import { useApp } from "@/router";

interface Props {
  onNewProject: () => void;
  onRefresh: () => void;
}

export function HeroHeader(props: Props) {
  const { projects, today } = useApp();

  const totals = () => {
    const all = projects.projects();
    return {
      total: all.length,
      running: all.filter((p) => p.current_status === "running").length,
      published: all.filter((p) => p.current_status === "completed" && p.current_stage === "thumbnailer").length,
      errored: all.filter((p) => p.current_status === "failed").length,
      totalSpend: all.reduce((s, p) => s + p.total_cost_cents, 0) / 100,
      activeRunningStage: all.find((p) => p.current_status === "running")?.current_stage ?? null,
      activeRunningSlug: all.find((p) => p.current_status === "running")?.slug ?? null,
    };
  };

  const StatCard = (p: { label: string; children: any }) => (
    <Card style={{ padding: "14px" }}>
      <div class="mono" style={{
        "font-size": "10px",
        color: "var(--text-muted)",
        "text-transform": "uppercase",
        "letter-spacing": "0.08em",
      }}>{p.label}</div>
      {p.children}
    </Card>
  );

  return (
    <div style={{ padding: "24px 28px 18px", "border-bottom": "1px solid var(--border-hairline)" }}>
      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "flex-start", gap: "18px" }}>
        <div>
          <div class="mono" style={{
            "font-size": "11px",
            color: "var(--text-muted)",
            "text-transform": "uppercase",
            "letter-spacing": "0.1em",
          }}>~/projects</div>
          <h1 class="display" style={{
            margin: "6px 0 0",
            "font-size": "26px",
            "letter-spacing": "-0.02em",
          }}>All projects</h1>
          <div style={{ "margin-top": "6px", "font-size": "13px", color: "var(--text-secondary)" }}>
            {totals().total} projects · <span class="mono">{totals().running} running</span> · <span class="mono">{totals().published} published</span>
            <Show when={totals().errored > 0}>
              <> · <span class="mono error-c">{totals().errored} error</span></>
            </Show>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm" onClick={props.onRefresh}>
            Refresh
          </Button>
          <Button variant="primary" onClick={props.onNewProject}>
            + New project <Kbd>⌘N</Kbd>
          </Button>
        </div>
      </div>

      <div style={{
        display: "grid",
        "grid-template-columns": "repeat(4, 1fr)",
        gap: "12px",
        "margin-top": "22px",
      }}>
        <StatCard label="Spend · today">
          <div class="display" style={{ "font-size": "24px", "margin-top": "6px" }}>
            ${today.burnUSD().toFixed(2)}
          </div>
          <div class="mono muted" style={{ "font-size": "10px", "margin-top": "4px" }}>
            {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} cap
          </div>
        </StatCard>

        <StatCard label="Spend · all-time">
          <div class="display" style={{ "font-size": "24px", "margin-top": "6px" }}>
            ${totals().totalSpend.toFixed(2)}
          </div>
          <div class="mono muted" style={{ "font-size": "10px", "margin-top": "4px" }}>
            across {totals().total} projects
          </div>
        </StatCard>

        <StatCard label="YouTube quota">
          <div class="display" style={{ "font-size": "24px", "margin-top": "6px" }}>
            {today.quotaUsed().toLocaleString()}
            <span class="mono" style={{ "font-size": "14px", color: "var(--text-muted)" }}>
              {" / 10k"}
            </span>
          </div>
          <div style={{
            "margin-top": "6px",
            height: "3px",
            background: "var(--bg-elevated)",
            "border-radius": "1.5px",
            overflow: "hidden",
          }}>
            <div style={{ width: `${today.quotaPercent()}%`, height: "100%", background: "var(--accent-amber)" }} />
          </div>
        </StatCard>

        <StatCard label="Active runs">
          <div style={{ display: "flex", "align-items": "baseline", gap: "8px", "margin-top": "6px" }}>
            <span class="display" style={{ "font-size": "24px" }}>{totals().running}</span>
            <Show when={totals().running > 0}>
              <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>active</span>
            </Show>
          </div>
          <Show when={totals().activeRunningSlug}>
            <div style={{ display: "flex", gap: "4px", "margin-top": "8px", "align-items": "center" }}>
              <LED tone="amber" size="sm" />
              <span class="mono" style={{ "font-size": "10px", color: "var(--accent-amber)" }}>
                {totals().activeRunningStage} · {totals().activeRunningSlug}
              </span>
            </div>
          </Show>
        </StatCard>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: `FilterRow.tsx`**

```tsx
import { For } from "solid-js";

import { Input } from "@/components/atoms/Input";
import { Kbd } from "@/components/atoms/Kbd";
import { useApp } from "@/router";
import type { DashboardFilter } from "@/store/projects";

const FILTERS: DashboardFilter[] = [
  "all", "running", "error", "queued", "published", "archived",
];

export function FilterRow() {
  const { projects } = useApp();

  const counts = (f: DashboardFilter) => {
    const all = projects.projects();
    switch (f) {
      case "all": return all.length;
      case "running": return all.filter((p) => p.current_status === "running").length;
      case "error": return all.filter((p) => p.current_status === "failed").length;
      case "queued": return all.filter((p) =>
        p.current_status === "completed" && p.current_stage !== "thumbnailer").length;
      case "published": return all.filter((p) =>
        p.current_status === "completed" && p.current_stage === "thumbnailer").length;
      case "archived": return all.filter((p) => p.archived).length;
      case "review": return 0;
    }
  };

  return (
    <div style={{
      display: "flex",
      "align-items": "center",
      gap: "12px",
      padding: "10px 28px",
      "border-bottom": "1px solid var(--border-hairline)",
      background: "var(--bg-surface)",
    }}>
      <div style={{
        flex: 1,
        "max-width": "380px",
        height: "30px",
        display: "flex",
        "align-items": "center",
        gap: "8px",
        background: "var(--bg-elevated)",
        border: "1px solid var(--border-hairline)",
        "border-radius": "var(--r-sm)",
        padding: "0 10px",
      }}>
        <span style={{ color: "var(--text-muted)", "font-family": "var(--font-mono)" }}>›</span>
        <input
          type="text"
          placeholder="search projects, queries, slugs…"
          value={projects.searchTerm()}
          onInput={(e) => projects.setSearchTerm(e.currentTarget.value)}
          style={{
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-primary)",
            flex: 1,
            "font-size": "12px",
          }}
        />
        <Kbd>/</Kbd>
      </div>
      <div style={{ display: "flex", gap: "4px" }}>
        <For each={FILTERS}>
          {(f) => (
            <button
              class="btn ghost sm"
              style={{
                padding: "4px 10px",
                "font-size": "11px",
                background: projects.filter() === f ? "var(--bg-elevated)" : "transparent",
                "border-color": projects.filter() === f ? "var(--border-strong)" : "transparent",
                color: projects.filter() === f ? "var(--text-primary)" : "var(--text-secondary)",
              }}
              onClick={() => projects.setFilter(f)}
            >
              {f}
              <span class="mono muted" style={{ "font-size": "10px", "margin-left": "4px" }}>
                {counts(f)}
              </span>
            </button>
          )}
        </For>
      </div>
      <span style={{ flex: 1 }} />
      <span class="mono muted" style={{ "font-size": "10px" }}>sort: updated ↓</span>
    </div>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/dashboard/HeroHeader.tsx frontend/src/components/dashboard/FilterRow.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): HeroHeader 4 stat cards + FilterRow`

### Task 3.3: StageProgressBar + StatusDot + ProjectRow + ProjectTable

**Files:**
- Create: `frontend/src/components/dashboard/StageProgressBar.tsx`
- Create: `frontend/src/components/dashboard/StatusDot.tsx`
- Create: `frontend/src/components/dashboard/ProjectRow.tsx`
- Create: `frontend/src/components/dashboard/ProjectTable.tsx`
- Create: `frontend/src/components/dashboard/EmptyState.tsx`

- [ ] **Step 1: `StageProgressBar.tsx` (8 segment, prototype/projects-dashboard.jsx:100-126)**

```tsx
const STAGE_TOTAL = 8;

interface Props {
  stage: number;        // 0..7 (현재 도달한 stage index)
  status: string;       // 'running' | 'completed' | 'failed' | ...
}

export function StageProgressBar(props: Props) {
  const tone = () => {
    switch (props.status) {
      case "running": return "var(--accent-amber)";
      case "completed": return "var(--status-success)";
      case "failed": return "var(--status-error)";
      default: return "var(--text-muted)";
    }
  };
  return (
    <div style={{ display: "flex", gap: "2px", height: "4px", width: "100%" }}>
      {Array.from({ length: STAGE_TOTAL }).map((_, i) => {
        const filled = i < props.stage;
        const current = i === props.stage && props.status === "running";
        return (
          <div style={{
            flex: 1,
            height: "100%",
            "border-radius": "1px",
            background: filled || current ? tone() : "var(--bg-elevated)",
            opacity: current ? 1 : (filled ? 1 : 0.4),
            animation: current ? "led-pulse 1.4s ease-in-out infinite" : "none",
          }} />
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: `StatusDot.tsx`**

```tsx
import { LED, type LedTone } from "@/components/atoms/LED";

const MAP: Record<string, { tone: LedTone; label: string; still: boolean }> = {
  running: { tone: "amber", label: "running", still: false },
  completed: { tone: "success", label: "ok", still: true },
  failed: { tone: "error", label: "error", still: true },
  queued: { tone: "muted", label: "queued", still: true },
  cached: { tone: "muted", label: "cached", still: true },
  idle: { tone: "dim", label: "idle", still: true },
  archived: { tone: "dim", label: "archived", still: true },
};

interface Props { status: string | null; archived?: boolean; }

export function StatusDot(props: Props) {
  const item = () => {
    if (props.archived) return MAP.archived;
    return MAP[props.status ?? "idle"] ?? MAP.idle;
  };
  return (
    <span style={{
      display: "inline-flex",
      "align-items": "center",
      gap: "6px",
      "font-family": "var(--font-mono)",
      "font-size": "11px",
      color: "var(--text-secondary)",
    }}>
      <LED tone={item().tone} size="sm" still={item().still} />
      {item().label}
    </span>
  );
}
```

- [ ] **Step 3: `ProjectRow.tsx`**

```tsx
import { Show } from "solid-js";

import { StageProgressBar } from "./StageProgressBar";
import { StatusDot } from "./StatusDot";
import { Button } from "@/components/atoms/Button";
import { STAGE_NAMES } from "@/api/types";
import type { Project } from "@/api/types";

interface Props {
  p: Project;
  focused: boolean;
  onOpen: (id: number) => void;
  onContextAction?: (action: "pin" | "unpin" | "archive" | "unarchive" | "open" | "rename", id: number) => void;
}

const COLUMNS = "24px 1.6fr 1.2fr 110px 80px 60px 110px 90px";

function timeAgo(epochSec: number): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, now - epochSec);
  if (diff < 60) return "방금";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h 전`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}일 전`;
  return `${Math.floor(diff / 86400 / 7)}주 전`;
}

const STAGE_INDEX: Record<string, number> = {
  scraper: 0, benchmarker: 1, scriptwriter: 2, tts: 3,
  storyboarder: 4, imager: 5, editor: 6, thumbnailer: 7,
};

export function ProjectRow(props: Props) {
  const stageIdx = () => {
    const s = props.p.current_stage;
    return s ? (STAGE_INDEX[s] ?? 0) : 0;
  };
  const status = () => props.p.current_status ?? "idle";

  return (
    <div
      role="row"
      aria-selected={props.focused}
      style={{
        display: "grid",
        "grid-template-columns": COLUMNS,
        gap: "14px",
        "align-items": "center",
        padding: "12px 16px",
        "border-bottom": "1px solid var(--border-hairline)",
        background: props.focused ? "var(--accent-amber-soft)" : "transparent",
        "border-left": props.focused ? "2px solid var(--accent-amber)" : "2px solid transparent",
        cursor: "default",
        opacity: props.p.archived ? 0.55 : 1,
      }}
      onDblClick={() => props.onOpen(props.p.id)}
    >
      <span style={{ color: props.p.pinned ? "var(--accent-amber)" : "var(--text-muted)", "font-size": "11px" }}>
        {props.p.pinned ? "★" : ""}
      </span>

      <div style={{ "min-width": 0 }}>
        <div class="display" style={{
          "font-weight": 500, "font-size": "13px",
          color: "var(--text-primary)",
          overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap",
        }}>{props.p.title}</div>
        <div class="mono" style={{
          "font-size": "10px",
          color: "var(--text-muted)",
          "margin-top": "2px",
          overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap",
        }}>~/projects/{props.p.slug}</div>
      </div>

      <div style={{ "min-width": 0 }}>
        <div style={{ display: "flex", gap: "6px", "align-items": "center", "margin-bottom": "6px" }}>
          <span class="mono" style={{ "font-size": "10px", color: "var(--text-muted)" }}>
            {String(stageIdx()).padStart(2, "0")}
          </span>
          <span class="display" style={{ "font-size": "12px", color: "var(--text-secondary)" }}>
            {STAGE_NAMES[stageIdx()]}
          </span>
        </div>
        <StageProgressBar stage={stageIdx()} status={status()} />
        <Show when={props.p.current_status}>
          <div style={{
            "font-size": "10px", color: "var(--text-muted)", "margin-top": "6px",
            overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap",
          }}>
            {props.p.current_stage} · {props.p.current_status}
          </div>
        </Show>
      </div>

      <StatusDot status={props.p.current_status} archived={props.p.archived} />

      <span class="mono tabnum" style={{
        "font-size": "12px", color: "var(--text-secondary)", "text-align": "right",
      }}>${(props.p.total_cost_cents / 100).toFixed(2)}</span>

      <span class="mono tabnum" style={{
        "font-size": "11px", color: "var(--text-muted)", "text-align": "right",
      }}>{props.p.runs_count}</span>

      <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>
        {timeAgo(props.p.updated_at)}
      </span>

      <div style={{ display: "flex", gap: "4px", "justify-content": "flex-end" }}>
        <Button variant="ghost" size="sm" onClick={() => props.onOpen(props.p.id)}>Open</Button>
        <button
          class="btn icon"
          style={{ width: "22px", height: "22px", "font-size": "11px" }}
          onClick={(e) => {
            e.stopPropagation();
            props.onContextAction?.(props.p.pinned ? "unpin" : "pin", props.p.id);
          }}
          aria-label="actions"
        >⋯</button>
      </div>
    </div>
  );
}

export const PROJECT_ROW_COLUMNS = COLUMNS;
```

- [ ] **Step 4: `ProjectTable.tsx`**

```tsx
import { For, Show } from "solid-js";

import { ProjectRow, PROJECT_ROW_COLUMNS } from "./ProjectRow";
import { EmptyState } from "./EmptyState";
import { useApp } from "@/router";

interface Props {
  onOpen: (id: number) => void;
  onNewProject: () => void;
}

export function ProjectTable(props: Props) {
  const { projects } = useApp();

  return (
    <>
      <div role="row" style={{
        display: "grid",
        "grid-template-columns": PROJECT_ROW_COLUMNS,
        gap: "14px",
        padding: "8px 16px",
        "border-bottom": "1px solid var(--border-hairline)",
        background: "var(--bg-surface)",
        "font-family": "var(--font-mono)",
        "font-size": "10px",
        color: "var(--text-muted)",
        "text-transform": "uppercase",
        "letter-spacing": "0.08em",
      }}>
        <span />
        <span>project</span>
        <span>stage · progress</span>
        <span>status</span>
        <span style={{ "text-align": "right" }}>cost</span>
        <span style={{ "text-align": "right" }}>runs</span>
        <span>updated</span>
        <span />
      </div>

      <div style={{ flex: 1, overflow: "auto" }} role="rowgroup">
        <Show
          when={projects.filtered().length > 0}
          fallback={<EmptyState
            isFiltered={projects.projects().length > 0}
            onNewProject={props.onNewProject}
            onClearFilter={() => projects.setFilter("all")}
          />}
        >
          <For each={projects.filtered()}>
            {(p, i) => (
              <ProjectRow
                p={p}
                focused={i() === projects.focusIndex()}
                onOpen={props.onOpen}
                onContextAction={(action, id) => {
                  if (action === "pin") projects.pin(id, true);
                  if (action === "unpin") projects.pin(id, false);
                  if (action === "archive") projects.archive(id, true);
                  if (action === "unarchive") projects.archive(id, false);
                }}
              />
            )}
          </For>
        </Show>
      </div>
    </>
  );
}
```

- [ ] **Step 5: `EmptyState.tsx`**

```tsx
import { Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";

interface Props {
  isFiltered: boolean;
  onNewProject: () => void;
  onClearFilter: () => void;
}

export function EmptyState(props: Props) {
  return (
    <div style={{
      padding: "80px",
      "text-align": "center",
      color: "var(--text-muted)",
    }}>
      <Show
        when={props.isFiltered}
        fallback={
          <>
            <div class="display" style={{ "font-size": "18px", color: "var(--text-secondary)" }}>
              No projects yet
            </div>
            <div style={{ "margin-top": "8px", "font-size": "13px" }}>
              Press <Kbd>⌘N</Kbd> or run <span class="mono">yt-auto new</span> to start.
            </div>
            <Button variant="primary" class="" onClick={props.onNewProject}>
              + New project <Kbd>⌘N</Kbd>
            </Button>
          </>
        }
      >
        <div class="display" style={{ "font-size": "16px", color: "var(--text-secondary)" }}>
          No matching projects.
        </div>
        <Button variant="ghost" size="sm" onClick={props.onClearFilter}>
          Clear filter
        </Button>
      </Show>
    </div>
  );
}
```

- [ ] **Step 6: 테스트 — `frontend/src/components/dashboard/__tests__/ProjectRow.test.tsx`**

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@solidjs/testing-library";

import { ProjectRow } from "../ProjectRow";
import type { Project } from "@/api/types";

const sample: Project = {
  id: 1, slug: "ai-news-001", title: "AI 뉴스",
  query: "AI 뉴스",
  created_at: 1715000000, updated_at: Math.floor(Date.now() / 1000) - 30,
  pinned: true, archived: false,
  current_stage: "thumbnailer", current_status: "running",
  total_cost_cents: 482, runs_count: 14,
};

describe("ProjectRow", () => {
  it("renders title and slug", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("AI 뉴스")).toBeInTheDocument();
    expect(screen.getByText(/~\/projects\/ai-news-001/)).toBeInTheDocument();
  });

  it("shows ★ for pinned", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("★")).toBeInTheDocument();
  });

  it("formats cost with two decimals", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("$4.82")).toBeInTheDocument();
  });

  it("calls onOpen on Open button click", () => {
    const onOpen = vi.fn();
    render(() => <ProjectRow p={sample} focused={false} onOpen={onOpen} />);
    fireEvent.click(screen.getByText("Open"));
    expect(onOpen).toHaveBeenCalledWith(1);
  });
});
```

```bash
pnpm test src/components/dashboard/
```

Expected: 4 passed.

- [ ] **Step 7: Commit (use /local-commit)**

`git add frontend/src/components/dashboard/StageProgressBar.tsx frontend/src/components/dashboard/StatusDot.tsx frontend/src/components/dashboard/ProjectRow.tsx frontend/src/components/dashboard/ProjectTable.tsx frontend/src/components/dashboard/EmptyState.tsx frontend/src/components/dashboard/__tests__/ProjectRow.test.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): ProjectTable + ProjectRow + StageProgressBar + EmptyState`

### Task 3.4: Dashboard 통합 + 키보드 + bottom status bar

**Files:**
- Create: `frontend/src/components/dashboard/Dashboard.tsx`

- [ ] **Step 1: `Dashboard.tsx`**

```tsx
import { Show, createEffect, createSignal, onMount } from "solid-js";

import { BottomStatusBar } from "@/components/shell/BottomStatusBar";
import { FilterRow } from "./FilterRow";
import { HeroHeader } from "./HeroHeader";
import { ProjectTable } from "./ProjectTable";
import { useApp } from "@/router";
import { bindKeys } from "@/store/keyboard";

interface Props {
  onNewProject: () => void;
  onOpenCommandPalette: () => void;
}

export function Dashboard(props: Props) {
  const { projects, today, runs, goStage } = useApp();

  const [refreshedAt, setRefreshedAt] = createSignal(Date.now());

  async function refreshAll() {
    await Promise.all([projects.refresh(), today.refresh(), runs.refresh()]);
    setRefreshedAt(Date.now());
  }

  onMount(async () => {
    await refreshAll();
    await runs.attach();
    // 30s interval auto-refresh — listen 으로 충분하지 않은 derived field (timeAgo, total cost) 보정
    setInterval(refreshAll, 30_000);
  });

  // 키보드: j / k / ↓ / ↑ / Enter / / / ⌘N / ⌘K / ⌘1~6
  bindKeys([
    { key: "j", handler: () => projects.focusNext() },
    { key: "ArrowDown", handler: () => projects.focusNext() },
    { key: "k", handler: () => projects.focusPrev() },
    { key: "ArrowUp", handler: () => projects.focusPrev() },
    { key: "Enter", handler: () => {
      const focused = projects.filtered()[projects.focusIndex()];
      if (focused) {
        const stageIdx = focused.current_stage === "scraper" ? 0
          : focused.current_stage === "benchmarker" ? 1
          : 0;
        goStage(focused.id, stageIdx);
      }
    }},
    { key: "n", meta: true, handler: () => props.onNewProject() },
    { key: "k", meta: true, handler: () => props.onOpenCommandPalette() },
    { key: "/", handler: () => {
      const inp = document.querySelector(".bottombar input, .filterrow input") as HTMLInputElement | null;
      inp?.focus();
    }},
    { key: "1", meta: true, handler: () => projects.setFilter("all") },
    { key: "2", meta: true, handler: () => projects.setFilter("running") },
    { key: "3", meta: true, handler: () => projects.setFilter("review") },
    { key: "4", meta: true, handler: () => projects.setFilter("error") },
    { key: "5", meta: true, handler: () => projects.setFilter("published") },
    { key: "6", meta: true, handler: () => projects.setFilter("archived") },
  ]);

  function freshness() {
    const sec = Math.floor((Date.now() - refreshedAt()) / 1000);
    return `${projects.filtered().length} of ${projects.projects().length} · live · refreshed ${sec}s ago`;
  }

  return (
    <main class="col" style={{ flex: 1, "min-width": 0, background: "var(--bg-base)" }}>
      <HeroHeader onNewProject={props.onNewProject} onRefresh={refreshAll} />
      <FilterRow />
      <ProjectTable
        onOpen={(id) => {
          const p = projects.projects().find((x) => x.id === id);
          if (!p) return;
          const stageIdx = p.current_stage === "benchmarker" ? 1 : 0;
          goStage(id, stageIdx);
        }}
        onNewProject={props.onNewProject}
      />
      <BottomStatusBar
        freshness={freshness()}
        hints={[
          { keys: ["↑↓"], label: "navigate" },
          { keys: ["↵"], label: "open" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />
    </main>
  );
}
```

- [ ] **Step 2: Commit (use /local-commit)**

`git add frontend/src/components/dashboard/Dashboard.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Dashboard composes Hero + Filter + Table + BottomBar + keyboard`

---

## Phase 4 — Command Palette + New Project sheet + App root

### Task 4.1: CommandPalette (⌘K)

**Files:**
- Create: `frontend/src/components/shell/CommandPalette.tsx`
- Modify: `frontend/src/styles/components.css`

`docs/design/projects-dashboard.md §7` 가 ⌘K 를 dashboard 에서 가장 자주 호출하는 entry point 로 명시. 1차 plan 에서는 minimal 6개 command + 모든 project 의 fuzzy match (jump-to-project) 를 지원.

- [ ] **Step 1: CommandPalette CSS**

```css
.cmd-palette {
  width: 560px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--r-md);
  display: flex;
  flex-direction: column;
  max-height: 60vh;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
}
.cmd-palette .input-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-hairline);
}
.cmd-palette input {
  flex: 1;
  background: transparent;
  border: 0;
  outline: 0;
  color: var(--text-primary);
  font-size: var(--text-md);
  font-family: var(--font-body);
}
.cmd-palette .results {
  flex: 1;
  overflow: auto;
  padding: 6px 0;
}
.cmd-palette .result {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  cursor: default;
  border-left: 2px solid transparent;
}
.cmd-palette .result.active {
  background: var(--accent-amber-soft);
  border-left-color: var(--accent-amber);
}
.cmd-palette .result .group {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  width: 70px;
}
```

- [ ] **Step 2: `CommandPalette.tsx`**

```tsx
import { Dialog } from "@kobalte/core/dialog";
import { For, Show, createMemo, createSignal } from "solid-js";

import { Kbd } from "@/components/atoms/Kbd";
import { useApp } from "@/router";

interface Command {
  id: string;
  group: "action" | "filter" | "project";
  label: string;
  hint?: string;
  run: () => void;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onNewProject: () => void;
}

export function CommandPalette(props: Props) {
  const { projects, goDashboard, goStage } = useApp();
  const [q, setQ] = createSignal("");
  const [active, setActive] = createSignal(0);

  const allCommands = createMemo<Command[]>(() => {
    const baseline: Command[] = [
      { id: "new-project", group: "action", label: "New project", hint: "⌘N", run: () => { props.onNewProject(); props.onOpenChange(false); } },
      { id: "go-dashboard", group: "action", label: "Open dashboard", run: () => { goDashboard(); props.onOpenChange(false); } },
      { id: "filter-running", group: "filter", label: "Show running", hint: "⌘2", run: () => { projects.setFilter("running"); goDashboard(); props.onOpenChange(false); } },
      { id: "filter-error", group: "filter", label: "Show errors", hint: "⌘4", run: () => { projects.setFilter("error"); goDashboard(); props.onOpenChange(false); } },
      { id: "filter-published", group: "filter", label: "Show published", hint: "⌘5", run: () => { projects.setFilter("published"); goDashboard(); props.onOpenChange(false); } },
      { id: "filter-archived", group: "filter", label: "Show archived", hint: "⌘6", run: () => { projects.setFilter("archived"); goDashboard(); props.onOpenChange(false); } },
    ];
    const projectJumps: Command[] = projects.projects().map((p) => ({
      id: `project-${p.id}`,
      group: "project",
      label: `${p.title} · ${p.slug}`,
      run: () => {
        const stageIdx = p.current_stage === "benchmarker" ? 1 : 0;
        goStage(p.id, stageIdx);
        props.onOpenChange(false);
      },
    }));
    return [...baseline, ...projectJumps];
  });

  const filtered = createMemo<Command[]>(() => {
    const term = q().trim().toLowerCase();
    if (!term) return allCommands();
    return allCommands().filter((c) =>
      c.label.toLowerCase().includes(term)
    );
  });

  function execActive() {
    const c = filtered()[active()];
    c?.run();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered().length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); execActive(); }
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay class="modal-overlay" style={{ "align-items": "flex-start", "padding-top": "100px" }}>
          <Dialog.Content class="cmd-palette">
            <div class="input-wrap">
              <span class="mono muted">›</span>
              <input
                autofocus
                placeholder="Run a command, jump to a project…"
                value={q()}
                onInput={(e) => { setQ(e.currentTarget.value); setActive(0); }}
                onKeyDown={onKey}
              />
              <Kbd>esc</Kbd>
            </div>
            <div class="results">
              <Show when={filtered().length > 0} fallback={<div style={{ padding: "16px", color: "var(--text-muted)" }}>No matches.</div>}>
                <For each={filtered()}>
                  {(c, i) => (
                    <div
                      class={`result ${i() === active() ? "active" : ""}`}
                      onMouseEnter={() => setActive(i())}
                      onClick={() => c.run()}
                    >
                      <span class="group">{c.group}</span>
                      <span style={{ flex: 1, "font-size": "13px" }}>{c.label}</span>
                      {c.hint && <span class="mono muted" style={{ "font-size": "10px" }}>{c.hint}</span>}
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/shell/CommandPalette.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): CommandPalette ⌘K with project jump`

### Task 4.2: New Project sheet (= Stage 0 New Search 의 dashboard 변종)

**Files:**
- Create: `frontend/src/components/dashboard/NewProjectSheet.tsx`

`docs/design/projects-dashboard.md §7` 가 명시: "1차 디자인에서는 Stage 0 sheet 그대로 호출". 그러나 "title" 입력이 dashboard 측에서만 필요 (project 의 user-facing name). Stage 0 의 New Search sheet 에 title input 한 줄 추가한 변종으로 구현.

- [ ] **Step 1: `NewProjectSheet.tsx`**

```tsx
import { Show, createSignal } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import { Input } from "@/components/atoms/Input";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Kbd } from "@/components/atoms/Kbd";
import { api } from "@/api/commands";
import { useApp } from "@/router";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function NewProjectSheet(props: Props) {
  const { projects, goStage, today } = useApp();

  const [title, setTitle] = createSignal("");
  const [query, setQuery] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  function reset() {
    setTitle("");
    setQuery("");
    setError(null);
  }

  function valid() {
    return title().trim().length > 0 && query().trim().length > 0;
  }

  async function submit() {
    if (!valid()) {
      setError("title 과 query 모두 입력해야 함");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const out = await api.createProject({ title: title().trim(), query: query().trim() });
      await projects.refresh();
      await today.refresh();
      props.onOpenChange(false);
      reset();
      // 새로 만든 project 의 Stage 0 canvas 로 점프.
      goStage(out.project_id, 0);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={(v) => { props.onOpenChange(v); if (!v) reset(); }}
      title="New project"
      crumb="dashboard → Stage 0"
      primaryLabel={submitting() ? "Starting…" : "Run"}
      primaryDisabled={!valid() || submitting()}
      onPrimary={submit}
      footer={
        <>
          <span>Estimated quota: ~480 units · ~$0.00</span>
          <span class="row gap-3">
            <span>Today used</span>
            <span style={{ color: "var(--text-secondary)" }}>
              {today.quotaUsed().toLocaleString()} / 10,000
            </span>
          </span>
        </>
      }
    >
      <div>
        <FieldLabel>Title</FieldLabel>
        <Input
          value={title()}
          onInput={setTitle}
          placeholder="이 영상을 한 줄로"
          autofocus
        />
        <div class="field-help">대시보드 표시용. 슬러그는 query 로 자동 생성됨.</div>
      </div>

      <div>
        <FieldLabel cli="--query">Keyword</FieldLabel>
        <Input
          value={query()}
          onInput={setQuery}
          placeholder="검색어 한 개 (예: AI 뉴스)"
          warning={!query().trim() && !!title().trim()}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div class="field-help">한국어 또는 영문. 1개만.</div>
      </div>

      <Show when={error()}>
        <div class="field-help error-c">{error()}</div>
      </Show>
    </Sheet>
  );
}
```

- [ ] **Step 2: Commit (use /local-commit)**

`git add frontend/src/components/dashboard/NewProjectSheet.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): NewProjectSheet (title + query → create_project + spawn Stage 0)`

### Task 4.3: App root (Window + Layout + Dashboard + sheets/palette)

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: `App.tsx` 전면 재작성**

```tsx
import { Show, createSignal } from "solid-js";

import { AppProvider, useApp } from "./router";
import { Window } from "./components/shell/Window";
import { Layout } from "./components/shell/Layout";
import { Dashboard } from "./components/dashboard/Dashboard";
import { HomeRail } from "./components/dashboard/HomeRail";
import { NewProjectSheet } from "./components/dashboard/NewProjectSheet";
import { CommandPalette } from "./components/shell/CommandPalette";
// Stage canvas 들은 Phase 5/6/7 에서 추가

function AppShell() {
  const { page, projects, today, runs } = useApp();
  const [newProjectOpen, setNewProjectOpen] = createSignal(false);
  const [paletteOpen, setPaletteOpen] = createSignal(false);

  // 활성 running run 정보 (titlebar 에 표시)
  const runningProject = () => projects.projects().find((p) => p.current_status === "running");

  return (
    <Window
      projectName={page().kind === "stage" ? `~/projects/${runningProject()?.slug ?? "..."}` : "~/projects"}
      runningLabel={runningProject()?.current_stage ?? undefined}
    >
      <Show when={page().kind === "dashboard"}>
        <Layout
          rail={<HomeRail onNewProject={() => setNewProjectOpen(true)} />}
          main={
            <Dashboard
              onNewProject={() => setNewProjectOpen(true)}
              onOpenCommandPalette={() => setPaletteOpen(true)}
            />
          }
        />
      </Show>
      <Show when={page().kind === "stage"}>
        {/* Stage canvas 는 Phase 5/6/7 에서 마운트. 임시 placeholder */}
        <div style={{ flex: 1, padding: "24px", color: "var(--text-muted)" }}>
          Stage canvas (Phase 5+ 에서 구현)
        </div>
      </Show>

      <NewProjectSheet open={newProjectOpen()} onOpenChange={setNewProjectOpen} />
      <CommandPalette
        open={paletteOpen()}
        onOpenChange={setPaletteOpen}
        onNewProject={() => setNewProjectOpen(true)}
      />
    </Window>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
```

- [ ] **Step 2: tauri dev 띄워 dashboard 실 동작 확인**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
cargo run --manifest-path src-tauri/Cargo.toml
```

수동 검수:
- 윈도우가 1440×900 으로 열리고 traffic light 위치 정상.
- Hero header 4 stat card 가 렌더링 (모두 0/$0.00 — 빈 DB).
- empty state "No projects yet" + "+ New project ⌘N" 버튼.
- ⌘N 누르면 sheet 열림. title + query 입력 → Run 클릭 → backend `create_project` → DB insert → spawn 시도.
- ⌘K 누르면 command palette 열림. esc 로 닫힘.

**예상 실패 케이스:** `yt-scraper` 가 PATH 에 없으면 spawn 후 즉시 실패. `which yt-scraper` 로 확인 — 부재 시 다음 step.

- [ ] **Step 3: yt-scraper PATH 확인**

```bash
which yt-scraper
```

`yt-scraper` 가 `/Users/kyle/Documents/projects/youtube-automation/.venv/bin/yt-scraper` 에 있다면 OK. 만약 PATH 미반영이면 다음 옵션 중 하나:
- `.venv/bin` 을 `~/.zshrc` 의 PATH 에 추가
- `commands.rs` 의 `program: "yt-scraper"` 를 `program: ".venv/bin/yt-scraper"` (project-relative) 로 바꾸고 `cwd` 를 project root 로 강제

1차 plan 은 PATH 가 들어 있다고 가정. 부재 시 후속 task (8.2) 에서 fallback 처리.

- [ ] **Step 4: Commit (use /local-commit)**

`git add frontend/src/App.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): App root composes Window + Dashboard + NewProject + CommandPalette`

---

## Phase 5 — Stage canvas shell: StageRail + ActivityFeed

Stage 0 / 1 화면을 그리기 전에, 두 stage 가 공통으로 쓰는 좌측 StageRail (8개 stage item) 과 우측 ActivityFeed 를 만든다.

### Task 5.1: StageRail (좌측 240px) + StageThumb (8 mini-icon)

**Files:**
- Create: `frontend/src/components/stage/StageThumb.tsx`
- Create: `frontend/src/components/stage/StageRail.tsx`

`prototype/components.jsx:113-178` + `DESIGN.md §9.6` 1:1.

- [ ] **Step 1: `StageThumb.tsx` (8개 stage 의 mini-icon)**

```tsx
import type { JSX } from "solid-js";

type Kind =
  | "scraper" | "brief" | "script" | "wave"
  | "board" | "img" | "video" | "thumb";

const BASE: JSX.CSSProperties = {
  width: "24px",
  height: "24px",
  "border-radius": "var(--r-xs)",
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-hairline)",
  overflow: "hidden",
  position: "relative",
};

export function StageThumb(props: { kind: Kind }) {
  switch (props.kind) {
    case "scraper":
      return (
        <div style={{ ...BASE, background: "#1a2330", "border-color": "var(--data-blueprint)" }}>
          <div style={{ position: "absolute", inset: "3px", border: "1px solid #2d4256" }} />
          <div style={{ position: "absolute", top: "4px", left: "5px", right: "5px", height: "1px", background: "var(--data-blueprint)" }} />
          <div style={{ position: "absolute", top: "8px", left: "5px", width: "8px", height: "1px", background: "var(--data-blueprint)" }} />
          <div style={{ position: "absolute", top: "12px", left: "5px", right: "7px", height: "1px", background: "var(--text-muted)" }} />
        </div>
      );
    case "brief":
      return (
        <div style={BASE}>
          <div style={{ padding: "3px" }}>
            <div style={{ height: "2px", background: "var(--text-muted)", "margin-bottom": "2px" }} />
            <div style={{ height: "1px", background: "var(--text-muted)", opacity: 0.6, "margin-bottom": "1px" }} />
            <div style={{ height: "1px", background: "var(--text-muted)", opacity: 0.6, "margin-bottom": "1px" }} />
            <div style={{ height: "1px", background: "var(--text-muted)", opacity: 0.4, width: "60%" }} />
          </div>
        </div>
      );
    case "script":
      return (
        <div style={BASE}>
          <div style={{
            padding: "2px 3px",
            "font-family": "var(--font-mono)",
            "font-size": "7px",
            color: "var(--text-muted)",
            "line-height": "8px",
          }}>##<br/>##<br/>##</div>
        </div>
      );
    case "wave":
      return (
        <div style={BASE}>
          <div style={{ display: "flex", "align-items": "center", "justify-content": "space-around", height: "100%", padding: "0 3px" }}>
            {[3, 7, 5, 9, 4, 6, 3].map((h) => (
              <div style={{ width: "1.5px", height: `${h}px`, background: "var(--data-blueprint)" }} />
            ))}
          </div>
        </div>
      );
    case "board":
      return (
        <div style={BASE}>
          <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", "grid-template-rows": "1fr 1fr", gap: "1px", padding: "2px", height: "100%" }}>
            {[0, 1, 2, 3].map((i) => (
              <div style={{ background: i < 2 ? "#2a3340" : "#1f2229", "border-radius": "1px" }} />
            ))}
          </div>
        </div>
      );
    case "img":
      return (
        <div style={{ ...BASE, background: "linear-gradient(135deg, #2a3a52, #4a3625)" }}>
          <div style={{ position: "absolute", bottom: "2px", right: "2px", width: "6px", height: "6px", "border-radius": "50%", background: "var(--accent-amber)", opacity: 0.6 }} />
        </div>
      );
    case "video":
      return (
        <div style={BASE}>
          <div style={{ position: "absolute", inset: "2px", background: "#1a2230", display: "flex", "align-items": "center", "justify-content": "center" }}>
            <div style={{ width: 0, height: 0, "border-left": "5px solid var(--text-secondary)", "border-top": "3px solid transparent", "border-bottom": "3px solid transparent", "margin-left": "1px" }} />
          </div>
        </div>
      );
    case "thumb":
      return (
        <div style={{ ...BASE, background: "#3a1f1c" }}>
          <div style={{
            padding: "2px",
            "font-family": "var(--font-display)",
            "font-weight": 700,
            "font-size": "10px",
            color: "var(--accent-amber)",
            "text-align": "center",
            "line-height": "20px",
          }}>99%</div>
        </div>
      );
  }
}
```

- [ ] **Step 2: `StageRail.tsx`**

```tsx
import { For, Show } from "solid-js";

import { LED, type LedTone } from "@/components/atoms/LED";
import { StageThumb } from "./StageThumb";
import { STAGE_NAMES, STAGE_PACKAGES } from "@/api/types";
import { useApp } from "@/router";

const STAGE_THUMBS = [
  "scraper", "brief", "script", "wave",
  "board", "img", "video", "thumb",
] as const;

interface Props {
  /** 활성 stage 0~7 */
  activeStage: number;
  onSelect: (stage: number) => void;
  /** stage_runs 에서 derived: stage idx -> 'running' | 'completed' | 'failed' | 'idle' */
  statuses: Record<number, string>;
}

const TONE_OF: Record<string, LedTone> = {
  running: "amber",
  completed: "success",
  failed: "error",
  queued: "queued",
  cached: "muted",
  idle: "dim",
};

export function StageRail(props: Props) {
  const { today } = useApp();

  return (
    <aside class="rail">
      <div class="rail-header">
        <span class="rail-title">Pipeline</span>
        <button class="btn icon" aria-label="new run" title="cmd+N">+</button>
      </div>
      <div class="rail-list">
        <For each={STAGE_NAMES}>
          {(name, i) => {
            const status = () => props.statuses[i()] ?? "idle";
            const tone = () => TONE_OF[status()] ?? "dim";
            const active = () => props.activeStage === i();
            return (
              <div
                class={`rail-item ${active() ? "active" : ""}`}
                onClick={() => props.onSelect(i())}
              >
                <span class="mono" style={{
                  "font-size": "10px",
                  color: active() ? "var(--accent-amber)" : "var(--text-muted)",
                }}>0{i()}</span>
                <div class="display" style={{
                  "font-weight": 500,
                  "font-size": "var(--text-sm)",
                  color: active() ? "var(--text-primary)" : "var(--text-secondary)",
                }}>
                  <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                    <span>{name}</span>
                    <Show when={status() !== "idle"}>
                      <LED tone={tone()} size="sm" still={status() !== "running"} />
                    </Show>
                  </div>
                  <span class="mono muted" style={{ display: "block", "font-size": "10px", "margin-top": "1px" }}>
                    {STAGE_PACKAGES[i()]}
                  </span>
                </div>
                <StageThumb kind={STAGE_THUMBS[i()]} />
              </div>
            );
          }}
        </For>
      </div>
      <div class="rail-footer">
        <div style={{ display: "flex", "justify-content": "space-between" }}>
          <span>Today's burn</span>
          <span class="mono secondary">${today.burnUSD().toFixed(2)}</span>
        </div>
        <div style={{ height: "3px", background: "var(--bg-elevated)", "border-radius": "1.5px", overflow: "hidden" }}>
          <div style={{ width: `${today.burnPercent()}%`, height: "100%", background: "var(--accent-amber)" }} />
        </div>
        <div class="mono muted" style={{ "font-size": "10px" }}>
          {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} daily cap
        </div>
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/stage/StageThumb.tsx frontend/src/components/stage/StageRail.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): StageRail + 8 StageThumb mini icons`

### Task 5.2: ActivityFeed (우측 320px)

**Files:**
- Create: `frontend/src/components/shell/ActivityFeed.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: feed CSS (prototype/app.css:323-376)**

```css
.feed {
  background: var(--bg-surface);
  border-left: 1px solid var(--border-hairline);
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: var(--feed-width);
}
.feed-header {
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-hairline);
}
.feed-title {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: var(--text-xs);
  color: var(--text-muted);
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.feed-list { flex: 1; overflow: auto; padding: 8px 0; }
.feed-entry {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 8px;
  padding: 8px 16px;
  align-items: flex-start;
  border-bottom: 1px solid rgba(42, 45, 52, 0.5);
}
.feed-entry .ts {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-muted);
  padding-top: 2px;
}
.feed-entry .body {
  font-size: var(--text-xs);
  color: var(--text-secondary);
  line-height: 16px;
}
.feed-entry .body strong {
  color: var(--text-primary);
  font-weight: 500;
}
.feed-entry .meta {
  margin-top: 4px;
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
```

- [ ] **Step 2: `ActivityFeed.tsx`**

```tsx
import { For } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { useApp } from "@/router";

function tsLabel(ms: number): string {
  const d = new Date(ms);
  return d.toTimeString().slice(0, 8);
}

export function ActivityFeed() {
  const { runs } = useApp();

  return (
    <aside class="feed">
      <div class="feed-header">
        <span class="feed-title">Activity</span>
        <button class="btn icon" aria-label="refresh">↻</button>
      </div>
      <div class="feed-list">
        <For each={runs.activity()}>
          {(e) => (
            <div class="feed-entry">
              <span class="ts">{tsLabel(e.ts)}</span>
              <div>
                <div class="body">
                  <strong>stage {e.stage}</strong> · {e.status}
                  {e.status === "running" && <> <LED tone="amber" size="sm" /></>}
                </div>
                <div class="meta">
                  <span class="mono muted" style={{ "font-size": "10px" }}>{e.source}</span>
                </div>
              </div>
            </div>
          )}
        </For>
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/shell/ActivityFeed.tsx frontend/src/styles/components.css` 후 `/local-commit` 으로 subject:
`feat(frontend): ActivityFeed listens to stage-event + activity-snapshot`

---

## Phase 6 — Stage 0 (yt-scraper) canvas

`docs/design/stage-0-scraper.md` 1:1. 화면 2종: New Search sheet + Candidate grid.

### Task 6.1: VideoThumb + CandidateCard + SkeletonCard

**Files:**
- Create: `frontend/src/components/stage0/VideoThumb.tsx`
- Create: `frontend/src/components/stage0/CandidateCard.tsx`
- Modify: `frontend/src/styles/components.css` (skel card)

- [ ] **Step 1: `VideoThumb.tsx` (prototype/stage-0.jsx:18-68)**

```tsx
import type { JSX } from "solid-js";

interface Props {
  rank: number;
  duration: string;       // "0:34"
  region: string;
  type: "long" | "short";
  videoId: string;
  thumbnailUrl?: string;  // YouTube 원본. 없으면 fallback gradient.
  ratio?: string;
}

const PALETTES = [
  ["#3a2f25", "#1f1816"],
  ["#1c2733", "#0f1820"],
  ["#2a3326", "#1a1f17"],
  ["#332229", "#1f161c"],
  ["#2d2a35", "#1c1922"],
  ["#332e1c", "#1f1c10"],
];

export function VideoThumb(props: Props) {
  const fallback = () => {
    const [c1, c2] = PALETTES[(props.rank - 1) % PALETTES.length];
    return `linear-gradient(135deg, ${c1}, ${c2})`;
  };

  return (
    <div style={{
      "aspect-ratio": props.ratio ?? "16/9",
      background: props.thumbnailUrl ? `url(${props.thumbnailUrl}) center/cover` : fallback(),
      "border-radius": "2px",
      position: "relative",
      overflow: "hidden",
      border: "1px solid var(--border-hairline)",
    }}>
      <div style={{
        position: "absolute", inset: 0,
        "background-image":
          "repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 4px)",
      }} />
      <div style={{
        position: "absolute", top: "6px", left: "6px",
        "font-family": "var(--font-display)",
        "font-weight": 700, "font-size": "18px",
        color: "var(--accent-amber)",
        "text-shadow": "0 1px 4px rgba(0,0,0,0.6)",
        "line-height": 1,
      }}>#{props.rank}</div>
      <div style={{
        position: "absolute", top: "6px", right: "6px",
        "font-family": "var(--font-mono)",
        "font-size": "9px", color: "rgba(255,255,255,0.6)",
        background: "rgba(0,0,0,0.4)",
        padding: "1px 5px", "border-radius": "2px",
      }}>{props.type}</div>
      <div style={{
        position: "absolute", bottom: "5px", right: "6px",
        "font-family": "var(--font-mono)",
        "font-size": "10px", color: "rgba(255,255,255,0.85)",
        background: "rgba(0,0,0,0.55)",
        padding: "1px 5px", "border-radius": "2px",
      }}>{props.duration} · {props.region}</div>
    </div>
  );
}
```

- [ ] **Step 2: `CandidateCard.tsx`**

```tsx
import { Show } from "solid-js";

import { Card } from "@/components/shell/Card";
import { Checkbox } from "@/components/atoms/Checkbox";
import { LED } from "@/components/atoms/LED";
import { VideoThumb } from "./VideoThumb";

export interface Candidate {
  rank: number;
  video_id: string;
  title: string;
  channel_title: string;
  subscriber_count: number;
  duration_seconds: number;
  type: "long" | "short";
  region: string;
  stats: { views: number; likes: number; comments: number };
  scores: {
    outlier_score: number;
    score_method: string;       // 'fallback_performance_index' | 'channel_recent_avg'
    engagement_rate: number;
  };
  thumbnail_url?: string;
}

interface Props {
  c: Candidate;
  selected: boolean;
  onToggle: () => void;
}

function abbrev(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function durationLabel(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CandidateCard(props: Props) {
  const fallback = () => props.c.scores.score_method === "fallback_performance_index";

  return (
    <Card
      class={props.selected ? "selected" : ""}
      style={{
        padding: 0,
        "border-color": props.selected ? "var(--accent-amber)" : "var(--border-hairline)",
        "box-shadow": props.selected ? "0 0 0 1px var(--accent-amber-soft)" : "none",
        display: "flex",
        "flex-direction": "column",
      }}
    >
      <div style={{ padding: "6px" }}>
        <VideoThumb
          rank={props.c.rank}
          duration={durationLabel(props.c.duration_seconds)}
          region={props.c.region}
          type={props.c.type}
          videoId={props.c.video_id}
          thumbnailUrl={props.c.thumbnail_url}
        />
      </div>
      <div style={{
        padding: "4px 12px 12px",
        display: "flex", "flex-direction": "column", gap: "8px", flex: 1,
      }}>
        <div class="display text-pretty" style={{
          "font-size": "14px",
          "line-height": "18px",
          color: "var(--text-primary)",
          display: "-webkit-box",
          "-webkit-line-clamp": 2,
          "-webkit-box-orient": "vertical",
          overflow: "hidden",
          "min-height": "36px",
        }}>{props.c.title}</div>

        <div style={{ "font-size": "11px", color: "var(--text-secondary)" }}>
          {props.c.channel_title}
          <span class="muted"> · </span>
          <span class="mono tabnum">{abbrev(props.c.subscriber_count)}</span>
          <span class="muted"> subs</span>
        </div>

        <div style={{
          display: "grid",
          "grid-template-columns": "1fr 1fr",
          "border-top": "1px solid var(--border-hairline)",
          "padding-top": "8px",
          "margin-top": "auto",
        }}>
          <div>
            <div class="mono tabnum" style={{ "font-size": "13px", color: "var(--text-primary)" }}>
              {abbrev(props.c.stats.views)}
            </div>
            <div style={{ "font-size": "9px", color: "var(--text-muted)", "text-transform": "uppercase", "letter-spacing": "1px" }}>views</div>
          </div>
          <div>
            <div class="mono tabnum" style={{ "font-size": "13px", color: "var(--text-secondary)" }}>
              {abbrev(props.c.stats.likes)}
            </div>
            <div style={{ "font-size": "9px", color: "var(--text-muted)", "text-transform": "uppercase", "letter-spacing": "1px" }}>likes</div>
          </div>
        </div>

        <div style={{ display: "flex", "align-items": "center", gap: "8px", "padding-top": "4px" }}>
          <LED tone={fallback() ? "blueprint" : "amber"} size="sm" still />
          <div class="display-bold tabnum" style={{
            "font-size": "22px",
            color: fallback() ? "var(--data-blueprint)" : "var(--accent-amber)",
            "line-height": 1,
          }}>{props.c.scores.outlier_score.toFixed(1)}</div>
          <div style={{ "font-size": "10px", color: "var(--text-muted)", "text-transform": "uppercase", "letter-spacing": "1px" }}>outlier</div>
          <div style={{ flex: 1 }} />
          <div class="mono tabnum" style={{ "font-size": "11px", color: "var(--text-secondary)" }}>
            {(props.c.scores.engagement_rate * 100).toFixed(1)}%
          </div>
        </div>

        <Show when={fallback()}>
          <div class="mono blueprint-c" style={{ "font-size": "10px", "margin-top": "-4px" }}>
            via fallback_performance_index
          </div>
        </Show>

        <div style={{ "border-top": "1px solid var(--border-hairline)", "padding-top": "6px" }}>
          <Checkbox checked={props.selected} onChange={() => props.onToggle()}>
            <span style={{ "font-size": "11px" }}>Select for Stage 1</span>
          </Checkbox>
        </div>
      </div>
    </Card>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/stage0/VideoThumb.tsx frontend/src/components/stage0/CandidateCard.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 0 VideoThumb + CandidateCard`

### Task 6.2: NewSearchSheet (Stage 0 입력 — full)

**Files:**
- Create: `frontend/src/components/stage0/NewSearchSheet.tsx`

`docs/design/stage-0-scraper.md §2.1` 그대로. CLI 매핑: `--days / --type / --region / --top / --min-views / --min-likes / --output / --no-cache`.

- [ ] **Step 1: `NewSearchSheet.tsx`**

```tsx
import { For, Show, createMemo, createSignal } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Chip } from "@/components/atoms/Chip";
import { Checkbox } from "@/components/atoms/Checkbox";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { api } from "@/api/commands";
import { useApp } from "@/router";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 새로 만든 project 의 id 가 있으면 prefill — Stage 0 rail 에서 직접 진입 시. */
  existingRunId?: number;
  initialQuery?: string;
}

const LOOKBACK_OPTS = [
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
  { value: "60", label: "60 days" },
  { value: "90", label: "90 days" },
];

const TYPE_OPTS = [
  { value: "all", label: "Long + Short" },
  { value: "long", label: "Long only" },
  { value: "short", label: "Short only" },
];

export function NewSearchSheet(props: Props) {
  const { runs, today } = useApp();

  const [query, setQuery] = createSignal(props.initialQuery ?? "");
  const [days, setDays] = createSignal("30");
  const [type, setType] = createSignal("all");
  const [regions, setRegions] = createSignal<string[]>(["KR", "US"]);
  const [topN, setTopN] = createSignal(30);
  const [advancedOpen, setAdvancedOpen] = createSignal(false);
  const [minViews, setMinViews] = createSignal<string>("");
  const [minLikes, setMinLikes] = createSignal<string>("");
  const [outputDir, setOutputDir] = createSignal("output/");
  const [skipCache, setSkipCache] = createSignal(false);

  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const valid = createMemo(() => query().trim().length > 0 && regions().length > 0);

  function toggleRegion(r: string) {
    setRegions((rs) => rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]);
  }
  function addRegion() {
    const r = prompt("Region code (예: JP, GB)");
    if (r) {
      const up = r.trim().toUpperCase();
      if (up.length === 2 && !regions().includes(up)) {
        setRegions((rs) => [...rs, up]);
      }
    }
  }

  async function submit() {
    if (!valid() || props.existingRunId == null) {
      setError(props.existingRunId == null ? "run_id 가 없음 — dashboard 의 +New project 로 진입해야 함" : "입력값을 확인");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const args: string[] = [
        query().trim(),
        "--days", days(),
        "--type", type(),
        "--region", regions().join(","),
        "--top", String(topN()),
        "--output", outputDir(),
      ];
      if (skipCache()) args.push("--no-cache");
      if (minViews()) { args.push("--min-views", minViews()); }
      if (minLikes()) { args.push("--min-likes", minLikes()); }

      await api.spawnStageRun({
        run_id: props.existingRunId,
        stage: "scraper",
        stage_order: 1,
        program: "yt-scraper",
        args,
        env: [],
      });
      await runs.refresh();
      props.onOpenChange(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  // 예상 quota: --top * 16 (대략) + region 수 * 8.
  function estimatedQuota() {
    return topN() * 16 + regions().length * 8;
  }

  const quotaPct = () => today.quotaPercent();
  const warnQuota = () => quotaPct() >= 80;

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="New Search"
      crumb="Stage 0 · scraper"
      primaryLabel={submitting() ? "Starting…" : "Run"}
      primaryDisabled={!valid() || submitting() || quotaPct() >= 95}
      onPrimary={submit}
      footer={
        <>
          <Show when={error()}><span class="error-c">{error()}</span></Show>
          <Show when={!error()}>
            <span>Estimated quota: ~{estimatedQuota()} units · ~$0.00</span>
          </Show>
          <span class="row gap-3">
            <span>Today used</span>
            <span style={{ color: warnQuota() ? "var(--status-warning)" : "var(--text-secondary)" }}>
              {today.quotaUsed().toLocaleString()} / 10,000
            </span>
            <span style={{ width: "60px", height: "3px", background: "var(--bg-base)", "border-radius": "1.5px", overflow: "hidden" }}>
              <span style={{
                display: "block",
                width: `${quotaPct()}%`, height: "100%",
                background: warnQuota() ? "var(--status-warning)" : "var(--accent-amber)",
              }} />
            </span>
          </span>
        </>
      }
    >
      <div>
        <FieldLabel cli="--query (positional)">Keyword</FieldLabel>
        <Input
          value={query()}
          onInput={setQuery}
          placeholder="검색어 한 개"
          autofocus
          warning={!query().trim()}
        />
        <div class="field-help">한국어 또는 영문. 1개만.</div>
      </div>

      <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "12px" }}>
        <div>
          <FieldLabel cli="--days">Lookback</FieldLabel>
          <Select value={days()} onChange={setDays} options={LOOKBACK_OPTS} />
        </div>
        <div>
          <FieldLabel cli="--type">Type</FieldLabel>
          <Select value={type()} onChange={setType} options={TYPE_OPTS} />
        </div>
      </div>

      <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "12px" }}>
        <div>
          <FieldLabel cli="--region">Regions</FieldLabel>
          <div style={{
            display: "flex", gap: "6px", "align-items": "center",
            height: "32px", padding: "0 8px",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-hairline)",
            "border-radius": "var(--r-sm)",
          }}>
            <For each={regions()}>
              {(r) => (
                <Chip on onClick={() => toggleRegion(r)}>{r}</Chip>
              )}
            </For>
            <Chip add onClick={addRegion}>+</Chip>
          </div>
        </div>
        <div>
          <FieldLabel cli="--top">Top N</FieldLabel>
          <div style={{
            display: "flex", height: "32px",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-hairline)",
            "border-radius": "var(--r-sm)",
          }}>
            <input
              class="mono tabnum"
              type="number"
              min="5" max="50" value={topN()}
              onInput={(e) => setTopN(Math.max(5, Math.min(50, parseInt(e.currentTarget.value) || 30)))}
              style={{ flex: 1, background: "transparent", border: 0, padding: "0 10px", color: "var(--text-primary)", "font-size": "14px" }}
            />
            <button class="btn icon" style={{ height: "30px", width: "22px", color: "var(--text-muted)" }} onClick={() => setTopN((n) => Math.max(5, n - 1))}>◄</button>
            <button class="btn icon" style={{ height: "30px", width: "22px", color: "var(--text-muted)" }} onClick={() => setTopN((n) => Math.min(50, n + 1))}>►</button>
          </div>
        </div>
      </div>

      <details open={advancedOpen()} onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}>
        <summary style={{
          cursor: "default", "font-size": "12px",
          color: "var(--text-secondary)",
          "user-select": "none", "list-style": "none",
          display: "flex", "align-items": "center", gap: "6px",
        }}>
          <span style={{ "font-size": "9px", color: "var(--text-muted)" }}>{advancedOpen() ? "▾" : "▸"}</span>
          Advanced
          <span class="mono muted" style={{ "font-size": "10px" }}>--min-views · --min-likes · --output · --no-cache</span>
        </summary>
        <div style={{ "margin-top": "10px", display: "flex", "flex-direction": "column", gap: "10px" }}>
          <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "12px" }}>
            <div>
              <FieldLabel cli="--min-views">Min views</FieldLabel>
              <Input value={minViews()} onInput={setMinViews} placeholder="auto" />
            </div>
            <div>
              <FieldLabel cli="--min-likes">Min likes</FieldLabel>
              <Input value={minLikes()} onInput={setMinLikes} placeholder="auto" />
            </div>
          </div>
          <div>
            <FieldLabel cli="--output">Output dir</FieldLabel>
            <Input value={outputDir()} onInput={setOutputDir} />
          </div>
          <Checkbox checked={skipCache()} onChange={setSkipCache}>
            Skip cache <span class="mono muted" style={{ "font-size": "10px" }}>--no-cache</span>
          </Checkbox>
        </div>
      </details>
    </Sheet>
  );
}
```

- [ ] **Step 2: Commit (use /local-commit)**

`git add frontend/src/components/stage0/NewSearchSheet.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 0 NewSearchSheet (full CLI mapping)`

### Task 6.3: CandidateGrid + Stage0Canvas

**Files:**
- Create: `frontend/src/components/stage0/CandidateGrid.tsx`
- Create: `frontend/src/components/stage0/Stage0Canvas.tsx`

- [ ] **Step 1: `CandidateGrid.tsx`**

```tsx
import { For, Show, createMemo, createSignal } from "solid-js";

import { CandidateCard } from "./CandidateCard";
import type { Candidate } from "./CandidateCard";
import { Skeleton } from "@/components/atoms/Skeleton";

export type GridState = "loading" | "results" | "cache" | "empty" | "error" | "stale";

interface Props {
  candidates: Candidate[];
  state: GridState;
  selected: Set<number>;
  onToggle: (rank: number) => void;
}

export function CandidateGrid(props: Props) {
  return (
    <div style={{ flex: 1, padding: "20px", overflow: "auto", "min-height": 0 }}>
      <Show when={props.state === "loading"}>
        <div style={{ display: "grid", "grid-template-columns": "repeat(4, 1fr)", gap: "16px" }}>
          {Array.from({ length: 8 }).map(() => (
            <div class="card scanline" style={{ padding: "6px" }}>
              <Skeleton height="100%" style={{ "aspect-ratio": "16/9" }} />
              <div style={{ padding: "4px 6px", display: "flex", "flex-direction": "column", gap: "6px" }}>
                <Skeleton height="14px" width="90%" />
                <Skeleton height="10px" width="60%" />
                <Skeleton height="24px" width="50%" style={{ "margin-top": "8px" }} />
              </div>
            </div>
          ))}
        </div>
      </Show>

      <Show when={props.state === "results" || props.state === "cache" || props.state === "stale"}>
        <div style={{ display: "grid", "grid-template-columns": "repeat(4, 1fr)", gap: "16px" }}>
          <For each={props.candidates}>
            {(c) => (
              <CandidateCard
                c={c}
                selected={props.selected.has(c.rank)}
                onToggle={() => props.onToggle(c.rank)}
              />
            )}
          </For>
        </div>
      </Show>

      <Show when={props.state === "empty"}>
        <div style={{
          display: "flex", "flex-direction": "column",
          "align-items": "center", "justify-content": "center",
          height: "100%", gap: "16px", padding: "40px",
        }}>
          <div class="display" style={{
            "font-size": "28px", color: "var(--text-secondary)",
            "text-align": "center", "max-width": "480px",
          }}>No outliers above the threshold.</div>
          <div style={{ "font-size": "13px", color: "var(--text-muted)", "max-width": "420px", "text-align": "center", "line-height": 1.5 }}>
            현재 임계값으로는 후보 영상이 0건입니다. min-views / min-likes 를 낮추거나 lookback 을 늘려 다시 시도해 보세요.
          </div>
        </div>
      </Show>

      <Show when={props.state === "error"}>
        <div style={{ display: "flex", "justify-content": "center", "padding-top": "40px" }}>
          <div class="card" style={{
            "max-width": "540px",
            "border-color": "var(--status-error)",
            background: "var(--status-error-soft)",
            padding: "20px",
          }}>
            <div class="display" style={{ "font-size": "16px", "margin-bottom": "6px" }}>YouTube API unreachable</div>
            <div style={{ "font-size": "12px", color: "var(--text-secondary)", "line-height": 1.6 }}>
              CLI 도 같은 에러를 받습니다. 네트워크 또는 GCP 상태를 확인하세요.
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
```

- [ ] **Step 2: `Stage0Canvas.tsx`**

```tsx
import { For, Show, createEffect, createMemo, createResource, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";
import { LED } from "@/components/atoms/LED";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { PanelHeader } from "@/components/shell/PanelHeader";
import { BottomStatusBar } from "@/components/shell/BottomStatusBar";
import { CandidateGrid, type GridState } from "./CandidateGrid";
import type { Candidate } from "./CandidateCard";
import { NewSearchSheet } from "./NewSearchSheet";
import { api } from "@/api/commands";
import { useApp } from "@/router";

interface Props {
  projectId: number;
  onSendToStage1: (selectedRanks: number[]) => void;
}

export function Stage0Canvas(props: Props) {
  const { projects, runs } = useApp();
  const [selected, setSelected] = createSignal<Set<number>>(new Set());
  const [newSearchOpen, setNewSearchOpen] = createSignal(false);

  const project = createMemo(() => projects.projects().find((p) => p.id === props.projectId));

  // Stage 0 의 가장 최근 stage_run 을 찾고, 그 stage_run 의 stage_outputs 에서 candidates 를 꺼냄.
  const [stageData] = createResource(
    () => project(),
    async (p) => {
      if (!p) return { state: "loading" as GridState, candidates: [] as Candidate[], stageRun: null };
      const recent = await api.listRecentRuns(50);
      const myRun = recent.find((r) => r.project_id === p.id);
      if (!myRun) return { state: "loading", candidates: [], stageRun: null };
      const sruns = await api.listStageRuns(myRun.id);
      const scraperRun = sruns.find((s) => s.stage === "scraper");
      if (!scraperRun) return { state: "loading", candidates: [], stageRun: null };
      if (scraperRun.status === "running") return { state: "loading", candidates: [], stageRun: scraperRun };
      if (scraperRun.status === "failed") return { state: "error", candidates: [], stageRun: scraperRun };
      // completed → stage_outputs 의 첫 번째 row 에서 file_path 의 JSON 을 frontend 가 직접 읽을 수 없음 (sandbox).
      // 대신 stage_outputs.original_data_json 안에 candidates 가 들어 있다면 그것을 사용.
      const outs = await api.listStageOutputs(scraperRun.id);
      const top = outs.find((o) => o.output_type === "scraper_result");
      if (!top) return { state: "empty", candidates: [], stageRun: scraperRun };
      try {
        const parsed = JSON.parse(top.original_data_json);
        const cs: Candidate[] = parsed.candidates ?? [];
        return { state: cs.length > 0 ? "results" : "empty", candidates: cs, stageRun: scraperRun };
      } catch {
        return { state: "error", candidates: [], stageRun: scraperRun };
      }
    },
  );

  function toggle(rank: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rank)) next.delete(rank);
      else next.add(rank);
      return next;
    });
  }

  return (
    <main class="col" style={{ flex: 1, "min-width": 0, background: "var(--bg-base)" }}>
      <PanelHeader
        title={
          <>Stage 0 <span class="muted">·</span>{" "}
            <span class="mono amber" style={{ "font-size": "16px" }}>"{project()?.query}"</span>
          </>
        }
        meta={
          <>
            <Show when={stageData()?.state === "loading"}>
              <StatusBadge status="running">scraping</StatusBadge>
            </Show>
            <Show when={stageData()?.state === "results"}>
              <span class="mono">{stageData()?.candidates.length} candidates</span>
            </Show>
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setNewSearchOpen(true)}>+ New Search</Button>
            <Button
              variant="primary"
              disabled={selected().size === 0}
              onClick={() => props.onSendToStage1([...selected()])}
            >
              Send selected → <Kbd>⌘↵</Kbd>
            </Button>
          </>
        }
      />

      <CandidateGrid
        candidates={stageData()?.candidates ?? []}
        state={stageData()?.state ?? "loading"}
        selected={selected()}
        onToggle={toggle}
      />

      <BottomStatusBar
        freshness={`${stageData()?.candidates.length ?? 0} candidates · selected ${selected().size}`}
        hints={[
          { keys: ["space"], label: "select" },
          { keys: ["⌘↵"], label: "send" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />

      <NewSearchSheet
        open={newSearchOpen()}
        onOpenChange={setNewSearchOpen}
        existingRunId={stageData()?.stageRun?.run_id}
        initialQuery={project()?.query}
      />
    </main>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/stage0/CandidateGrid.tsx frontend/src/components/stage0/Stage0Canvas.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 0 canvas (CandidateGrid + select + Send to Stage 1)`

---

## Phase 7 — Stage 1 (yt-benchmarker) canvas

`docs/design/stage-1-benchmarker.md` 1:1. 화면 3종: New Run sheet + Patterns/Brief split + Adopt for Stage 2 footer.

### Task 7.1: PatternCard + InsightCard

**Files:**
- Create: `frontend/src/components/stage1/PatternCard.tsx`
- Create: `frontend/src/components/stage1/InsightCard.tsx`

- [ ] **Step 1: `PatternCard.tsx` (prototype/stage-1.jsx:42-62)**

```tsx
import { Card } from "@/components/shell/Card";

export interface Pattern {
  pattern: string;
  evidence: string[];     // video_id list
}

interface Props { p: Pattern; idx: number; }

export function PatternCard(props: Props) {
  return (
    <Card style={{ padding: "12px", "padding-left": "16px", position: "relative" }}>
      <div style={{
        position: "absolute", left: 0, top: "8px", bottom: "8px", width: "3px",
        background: "var(--accent-amber)", "border-radius": "1px",
      }} />
      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline", "margin-bottom": "6px" }}>
        <span class="display-bold" style={{
          "font-size": "11px",
          color: "var(--accent-amber)",
          "letter-spacing": "0.05em",
        }}>PATTERN #{props.idx + 1}</span>
        <span class="mono muted" style={{ "font-size": "10px" }}>evidence · {props.p.evidence.length}</span>
      </div>
      <div class="display text-pretty" style={{
        "font-size": "13px",
        "line-height": "18px",
        color: "var(--text-primary)",
        display: "-webkit-box",
        "-webkit-line-clamp": 3,
        "-webkit-box-orient": "vertical",
        overflow: "hidden",
      }}>{props.p.pattern}</div>
      <div style={{ display: "flex", gap: "4px", "margin-top": "8px" }}>
        {props.p.evidence.map((vid, i) => (
          <div title={vid} style={{
            width: "38px", height: "22px", "border-radius": "2px",
            background: `linear-gradient(135deg, hsl(${(props.idx * 47 + i * 31) % 360}, 18%, 18%), hsl(${(props.idx * 47 + i * 31 + 40) % 360}, 14%, 12%))`,
            border: "1px solid var(--border-hairline)",
          }} />
        ))}
      </div>
    </Card>
  );
}
```

- [ ] **Step 2: `InsightCard.tsx` (prototype/stage-1.jsx:64-84)**

```tsx
import { Card } from "@/components/shell/Card";

export interface Insight {
  video_id: string;
  title: string;
  why_it_worked: string;
  outlier_score?: number;
}

interface Props { ins: Insight; }

export function InsightCard(props: Props) {
  return (
    <Card style={{ padding: "12px" }}>
      <div style={{ display: "flex", gap: "10px" }}>
        <div style={{
          width: "56px", height: "32px",
          background: "linear-gradient(135deg, #2a3340, #1a2230)",
          border: "1px solid var(--border-hairline)",
          "border-radius": "2px",
          "flex-shrink": 0,
        }} />
        <div style={{ flex: 1, "min-width": 0 }}>
          <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline", gap: "8px" }}>
            <span class="mono amber" style={{ "font-size": "10px" }}>{props.ins.video_id}</span>
            {props.ins.outlier_score != null && (
              <span style={{ display: "flex", "align-items": "center", gap: "4px" }}>
                <span style={{ "font-size": "9px", color: "var(--text-muted)", "text-transform": "uppercase", "letter-spacing": "1px" }}>outlier</span>
                <span class="display-bold tabnum amber" style={{ "font-size": "16px" }}>{props.ins.outlier_score.toFixed(1)}</span>
              </span>
            )}
          </div>
          <div class="display" style={{
            "font-size": "12px",
            "line-height": "16px",
            color: "var(--text-primary)",
            "margin-top": "4px",
            display: "-webkit-box",
            "-webkit-line-clamp": 2,
            "-webkit-box-orient": "vertical",
            overflow: "hidden",
          }}>{props.ins.title}</div>
        </div>
      </div>
      <div style={{ "font-size": "11px", color: "var(--text-muted)", "margin-top": "10px", "margin-bottom": "4px" }}>Why it worked</div>
      <div class="text-pretty" style={{ "font-size": "12px", color: "var(--text-secondary)", "line-height": "17px" }}>
        {props.ins.why_it_worked}
      </div>
    </Card>
  );
}
```

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/components/stage1/PatternCard.tsx frontend/src/components/stage1/InsightCard.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 1 PatternCard + InsightCard`

### Task 7.2: NewRunSheet (Stage 1) — Source picker + Subset slider + Pass 1 / Comments

**Files:**
- Create: `frontend/src/components/stage1/NewRunSheet.tsx`

- [ ] **Step 1: `NewRunSheet.tsx`**

```tsx
import { For, Show, createMemo, createResource, createSignal } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Radio } from "@/components/atoms/Radio";
import { Checkbox } from "@/components/atoms/Checkbox";
import { Kbd } from "@/components/atoms/Kbd";
import { api } from "@/api/commands";
import type { StageOutput } from "@/api/types";
import { useApp } from "@/router";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Stage 0 에서 Send selected → 일 때 prefill 되는 source. */
  preselectedStage0Output?: StageOutput;
  preselectedRanks?: number[];
  /** Stage 1 의 stage_run 이 진행될 run_id (= project 의 runs[0]). */
  runId: number;
}

export function NewRunSheet(props: Props) {
  const { runs } = useApp();
  const [pass1Mode, setPass1Mode] = createSignal<"fresh" | "reuse">("fresh");
  const [withComments, setWithComments] = createSignal(false);
  const [topN, setTopN] = createSignal(props.preselectedRanks?.length ?? 5);
  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const [recentStage0Outputs] = createResource(async () => {
    const recent = await api.listRecentRuns(20);
    // 각 run 의 scraper stage_run → stage_outputs 에서 type=scraper_result 만 모으기
    const all: StageOutput[] = [];
    for (const r of recent) {
      const sruns = await api.listStageRuns(r.id);
      const scraper = sruns.find((s) => s.stage === "scraper" && s.status === "completed");
      if (!scraper) continue;
      const outs = await api.listStageOutputs(scraper.id);
      for (const o of outs) {
        if (o.output_type === "scraper_result") all.push(o);
      }
    }
    return all.slice(0, 5);
  });

  const sourceLabel = createMemo(() => {
    const so = props.preselectedStage0Output;
    if (so) {
      try {
        const parsed = JSON.parse(so.original_data_json);
        return `${parsed.query} (${parsed.candidates?.length ?? 0} candidates)`;
      } catch {
        return so.file_path ?? `output #${so.id}`;
      }
    }
    return "(none — Stage 0 에서 Send selected 후 자동 채움)";
  });

  async function submit() {
    if (props.preselectedStage0Output == null) {
      setError("source 가 없음 — Stage 0 에서 보내거나 Last 5 dropdown 으로 선택");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const sourcePath = props.preselectedStage0Output.file_path ?? "";
      if (!sourcePath) throw new Error("stage 0 output 의 file_path 가 비어 있음");

      const args: string[] = [sourcePath, "--top", String(topN())];
      if (pass1Mode() === "reuse") args.push("--skip-pass1");
      if (withComments()) args.push("--with-comments");

      await api.spawnStageRun({
        run_id: props.runId,
        stage: "benchmarker",
        stage_order: 2,
        program: "yt-benchmarker",
        args,
        env: [],
      });
      await runs.refresh();
      props.onOpenChange(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="New Run"
      crumb="Stage 1 · benchmarker"
      primaryLabel={submitting() ? "Starting…" : "Run"}
      primaryDisabled={submitting() || !props.preselectedStage0Output}
      onPrimary={submit}
      footer={
        <>
          <Show when={error()}><span class="error-c">{error()}</span></Show>
          <Show when={!error()}>
            <span>Estimated: 2 Claude calls · ~$0.08 · 1~2 min</span>
          </Show>
        </>
      }
    >
      <div>
        <FieldLabel cli="stage0_json (positional)">Source — Stage 0 result</FieldLabel>
        <div class="select" style={{ width: "100%", "justify-content": "space-between", display: "flex" }}>
          <span class="mono" style={{ "font-size": "12px" }}>{sourceLabel()}</span>
        </div>
        <div class="field-help">Last 5 runs sorted by recency. <span class="mono">⌘O</span> to browse.</div>
      </div>

      <div>
        <FieldLabel cli="--top">Subset</FieldLabel>
        <div style={{ display: "flex", "align-items": "center", gap: "14px" }}>
          <span style={{ "font-size": "13px", color: "var(--text-primary)" }}>
            Top <span class="mono amber">{topN()}</span> candidates
          </span>
        </div>
        <div style={{ display: "flex", "align-items": "center", gap: "8px", "margin-top": "10px" }}>
          <span class="mono muted" style={{ "font-size": "10px" }}>1</span>
          <input
            type="range" min="1" max="30" value={topN()}
            onInput={(e) => setTopN(parseInt(e.currentTarget.value))}
            style={{ flex: 1 }}
          />
          <span class="mono muted" style={{ "font-size": "10px" }}>30</span>
        </div>
        <Show when={props.preselectedRanks?.length}>
          <div class="field-help">또는 Stage 0 에서 선택한 {props.preselectedRanks!.length}개 그대로 사용 ✓</div>
        </Show>
      </div>

      <div>
        <FieldLabel cli="--skip-pass1">Pass 1</FieldLabel>
        <div style={{ display: "flex", "flex-direction": "column", gap: "8px", "margin-top": "4px" }}>
          <Radio checked={pass1Mode() === "fresh"} onSelect={() => setPass1Mode("fresh")}>
            Run Pass 1 fresh
          </Radio>
          <Radio checked={pass1Mode() === "reuse"} onSelect={() => setPass1Mode("reuse")}>
            Reuse existing <span class="mono muted" style={{ "font-size": "11px" }}>patterns.json (skip-pass1)</span>
          </Radio>
        </div>
      </div>

      <div>
        <FieldLabel cli="--with-comments">Comments</FieldLabel>
        <Checkbox checked={withComments()} onChange={setWithComments}>
          Include top comments <span class="mono muted" style={{ "font-size": "11px" }}>(max 15 per video)</span>
        </Checkbox>
        <div class="field-help">Adds ~30 quota units</div>
      </div>
    </Sheet>
  );
}
```

- [ ] **Step 2: Commit (use /local-commit)**

`git add frontend/src/components/stage1/NewRunSheet.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 1 NewRunSheet (Source picker + Subset + Pass 1 + Comments)`

### Task 7.3: PatternsPanel + BriefPanel + Stage1Canvas

**Files:**
- Create: `frontend/src/components/stage1/PatternsPanel.tsx`
- Create: `frontend/src/components/stage1/BriefPanel.tsx`
- Create: `frontend/src/components/stage1/Stage1Canvas.tsx`

- [ ] **Step 1: `PatternsPanel.tsx`**

```tsx
import { For, Show } from "solid-js";

import { PatternCard, type Pattern } from "./PatternCard";
import { InsightCard, type Insight } from "./InsightCard";
import { Skeleton } from "@/components/atoms/Skeleton";

interface Props {
  loading: boolean;
  patterns: Pattern[];
  insights: Insight[];
}

export function PatternsPanel(props: Props) {
  return (
    <section style={{
      overflow: "auto", padding: "16px",
      "border-right": "1px solid var(--border-hairline)",
      display: "flex", "flex-direction": "column", gap: "10px",
    }}>
      <div class="display-bold" style={{
        "font-size": "11px",
        color: "var(--text-muted)",
        "letter-spacing": "0.18em",
        "text-transform": "uppercase",
        "margin-bottom": "4px",
      }}>
        Patterns observed
        <span class="mono" style={{ "margin-left": "6px", color: "var(--text-secondary)" }}>
          ({props.patterns.length})
        </span>
      </div>

      <Show
        when={!props.loading}
        fallback={
          <For each={[1, 2, 3, 4]}>
            {() => (
              <div class="card scanline" style={{ padding: "12px", "padding-left": "16px", position: "relative" }}>
                <div style={{
                  position: "absolute", left: 0, top: "8px", bottom: "8px", width: "3px",
                  background: "var(--accent-amber-dim)", "border-radius": "1px",
                }} />
                <Skeleton height="10px" width="40%" style={{ "margin-bottom": "8px" }} />
                <Skeleton height="12px" style={{ "margin-bottom": "4px" }} />
                <Skeleton height="12px" width="70%" />
              </div>
            )}
          </For>
        }
      >
        <For each={props.patterns}>{(p, i) => <PatternCard p={p} idx={i()} />}</For>
      </Show>

      <Show when={!props.loading && props.insights.length > 0}>
        <div class="display-bold" style={{
          "font-size": "11px", color: "var(--text-muted)",
          "letter-spacing": "0.18em", "text-transform": "uppercase",
          "margin-top": "12px", "margin-bottom": "4px",
        }}>
          Top outlier insights
          <span class="mono" style={{ "margin-left": "6px", color: "var(--text-secondary)" }}>
            ({props.insights.length})
          </span>
        </div>
        <For each={props.insights}>{(ins) => <InsightCard ins={ins} />}</For>
      </Show>
    </section>
  );
}
```

- [ ] **Step 2: `BriefPanel.tsx`**

```tsx
import { For, Show } from "solid-js";

import { Skeleton } from "@/components/atoms/Skeleton";

export interface Brief {
  video_proposal: {
    title_primary: string;
    title_alternatives: string[];
    hook_first_5s: string;
    topic_angle?: string;
    target_length_seconds: number;
    target_type: "long" | "short";
    style_tone?: string;
    thumbnail_concept?: string;
    cta?: string;
  };
  structure: Array<{ section: string; duration_s: number; content: string }>;
  key_talking_points: string[];
  analysis?: {
    patterns_observed?: string[];
    top_outlier_insights?: Array<{ video_id: string; title: string; why_it_worked: string }>;
    what_to_avoid?: string[];
  };
}

interface Props {
  loading: boolean;
  error: string | null;
  brief: Brief | null;
}

export function BriefPanel(props: Props) {
  return (
    <section style={{
      overflow: "auto", padding: "24px",
      display: "flex", "flex-direction": "column", gap: "18px",
      position: "relative",
    }}>
      <Show when={props.loading && !props.error}>
        <div class="scanline" style={{ position: "absolute", inset: 0, "pointer-events": "none", "z-index": 1 }} />
        <Skeleton height="32px" width="85%" />
        <Skeleton height="14px" width="70%" />
        <Skeleton height="14px" width="60%" />
        <Skeleton height="60px" style={{ "margin-top": "6px" }} />
      </Show>

      <Show when={props.error}>
        <div class="card" style={{ "border-color": "var(--status-error)", background: "var(--status-error-soft)", padding: "20px" }}>
          <div class="display" style={{ "font-size": "16px", "margin-bottom": "8px" }}>
            ClaudeOutputParseError · Pass 2
          </div>
          <div class="mono error-c" style={{ "font-size": "11px", "margin-bottom": "4px" }}>
            {props.error}
          </div>
          <div style={{ "font-size": "12px", color: "var(--text-secondary)", "line-height": 1.6 }}>
            Pass 1 patterns.json 은 ✓ 보존되어 있습니다. Pass 2 만 재시도하면 Claude 호출 1회만 추가로 발생합니다.
          </div>
        </div>
      </Show>

      <Show when={!props.loading && !props.error && props.brief}>
        {/* Title primary */}
        <div>
          <div class="display-bold" style={{
            "font-size": "11px", color: "var(--text-muted)",
            "text-transform": "uppercase", "letter-spacing": "0.14em",
            "margin-bottom": "8px",
          }}>Title — primary</div>
          <div class="display text-pretty" style={{
            "font-size": "24px", "font-weight": 500, "line-height": "32px",
            color: "var(--text-primary)",
            "border-bottom": "2px solid var(--accent-amber)",
            "padding-bottom": "6px", display: "inline-block",
          }}>{props.brief!.video_proposal.title_primary}</div>
        </div>

        {/* Alternatives */}
        <Show when={props.brief!.video_proposal.title_alternatives.length > 0}>
          <div>
            <div class="display-bold" style={{
              "font-size": "11px", color: "var(--text-muted)",
              "text-transform": "uppercase", "letter-spacing": "0.14em",
              "margin-bottom": "8px",
            }}>Alternatives <span class="mono" style={{ color: "var(--text-secondary)" }}>({props.brief!.video_proposal.title_alternatives.length})</span></div>
            <ul style={{ "list-style": "none", margin: 0, padding: 0, display: "flex", "flex-direction": "column", gap: "6px" }}>
              <For each={props.brief!.video_proposal.title_alternatives}>
                {(alt, i) => (
                  <li style={{ display: "flex", gap: "10px", "align-items": "flex-start", padding: "6px 0" }}>
                    <span class="mono muted" style={{ "font-size": "10px", "margin-top": "2px" }}>0{i() + 2}</span>
                    <span class="text-pretty" style={{ flex: 1, "font-size": "14px", color: "var(--text-secondary)" }}>{alt}</span>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Show>

        {/* Hook */}
        <div style={{
          position: "relative",
          background: "var(--bg-elevated)",
          padding: "14px 14px 14px 20px",
          "border-radius": "var(--r-sm)",
        }}>
          <div style={{
            position: "absolute", left: 0, top: "6px", bottom: "6px",
            width: "4px", background: "var(--accent-amber)", "border-radius": "1px",
          }} />
          <div class="display-bold" style={{
            "font-size": "10px", color: "var(--text-muted)",
            "text-transform": "uppercase", "letter-spacing": "0.14em",
            "margin-bottom": "6px",
          }}>Hook · first 5s</div>
          <div style={{ "font-size": "15px", color: "var(--text-primary)", "font-style": "italic", "line-height": 1.5 }}>
            "{props.brief!.video_proposal.hook_first_5s}"
          </div>
        </div>

        {/* Target spec */}
        <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
          <span class="cost-chip"><span class="label">length</span><span>{props.brief!.video_proposal.target_length_seconds}s</span></span>
          <span class="cost-chip"><span class="label">type</span><span>{props.brief!.video_proposal.target_type}</span></span>
        </div>

        {/* Structure */}
        <Show when={props.brief!.structure.length > 0}>
          <div>
            <div class="display-bold" style={{
              "font-size": "11px", color: "var(--text-muted)",
              "text-transform": "uppercase", "letter-spacing": "0.14em",
              "margin-bottom": "8px",
            }}>Structure</div>
            <div style={{ display: "flex", "flex-direction": "column" }}>
              <For each={props.brief!.structure}>
                {(s, i) => (
                  <div style={{
                    display: "grid",
                    "grid-template-columns": "4px 24px 180px 1fr",
                    gap: "12px",
                    padding: "8px 0",
                    "border-bottom": "1px solid var(--border-hairline)",
                    "align-items": "baseline",
                  }}>
                    <div style={{ width: "3px", background: "var(--accent-amber-dim)", "align-self": "stretch", "border-radius": "1px" }} />
                    <span class="mono muted" style={{ "font-size": "10px" }}>0{i() + 1}</span>
                    <span style={{ "font-size": "13px", color: "var(--text-primary)" }}>{s.section}</span>
                    <div style={{ display: "flex", gap: "12px", "align-items": "baseline" }}>
                      <span class="mono tabnum amber" style={{ "font-size": "12px" }}>{s.duration_s}s</span>
                      <span style={{ "font-size": "12px", color: "var(--text-secondary)", flex: 1, overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}>{s.content}</span>
                    </div>
                  </div>
                )}
              </For>
              {/* Total vs target */}
              {(() => {
                const total = props.brief!.structure.reduce((s, x) => s + x.duration_s, 0);
                const target = props.brief!.video_proposal.target_length_seconds;
                const matches = total === target;
                return (
                  <div style={{ display: "flex", "justify-content": "flex-end", padding: "8px 0", gap: "8px" }}>
                    <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>total</span>
                    <span class={`mono tabnum ${matches ? "amber" : "warning-c"}`} style={{ "font-size": "13px" }}>{total}s</span>
                    <span style={{ "font-size": "11px", color: matches ? "var(--text-muted)" : "var(--status-warning)" }}>
                      {matches ? `= target ${target}s` : `≠ target ${target}s`}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>
        </Show>

        {/* Key talking points */}
        <Show when={props.brief!.key_talking_points.length > 0}>
          <div>
            <div class="display-bold" style={{
              "font-size": "11px", color: "var(--text-muted)",
              "text-transform": "uppercase", "letter-spacing": "0.14em",
              "margin-bottom": "8px",
            }}>Key talking points <span class="mono" style={{ color: "var(--text-secondary)" }}>({props.brief!.key_talking_points.length})</span></div>
            <ol style={{ "list-style": "none", margin: 0, padding: 0, display: "flex", "flex-direction": "column", gap: "6px" }}>
              <For each={props.brief!.key_talking_points}>
                {(tp, i) => (
                  <li style={{ display: "flex", gap: "10px", "align-items": "flex-start" }}>
                    <span class="mono muted" style={{ "font-size": "10px", "margin-top": "4px" }}>0{i() + 1}</span>
                    <span style={{ flex: 1, "font-size": "13px", color: "var(--text-secondary)", "line-height": 1.6 }}>{tp}</span>
                  </li>
                )}
              </For>
            </ol>
          </div>
        </Show>

        {/* Analysis (collapsed) */}
        <Show when={props.brief!.analysis}>
          <details>
            <summary style={{ cursor: "default", "user-select": "none", "list-style": "none", display: "flex", "align-items": "center", gap: "10px" }}>
              <span style={{ "font-size": "9px", color: "var(--text-muted)" }}>▸</span>
              <span class="display" style={{ "font-weight": 500 }}>Analysis</span>
              <span class="mono muted" style={{ "font-size": "11px" }}>
                patterns({props.brief!.analysis?.patterns_observed?.length ?? 0}) ·
                insights({props.brief!.analysis?.top_outlier_insights?.length ?? 0}) ·
                what_to_avoid({props.brief!.analysis?.what_to_avoid?.length ?? 0})
              </span>
            </summary>
          </details>
        </Show>
      </Show>
    </section>
  );
}
```

- [ ] **Step 3: `Stage1Canvas.tsx`**

```tsx
import { Show, createMemo, createResource, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { PanelHeader } from "@/components/shell/PanelHeader";
import { BottomStatusBar } from "@/components/shell/BottomStatusBar";
import { PatternsPanel } from "./PatternsPanel";
import { BriefPanel } from "./BriefPanel";
import { NewRunSheet } from "./NewRunSheet";
import { api } from "@/api/commands";
import type { Pattern } from "./PatternCard";
import type { Insight } from "./InsightCard";
import type { Brief } from "./BriefPanel";
import type { StageOutput, StageRun } from "@/api/types";
import { useApp } from "@/router";

interface Props {
  projectId: number;
  preselectedRanks?: number[];
}

interface Stage1Data {
  pass1: StageRun | null;
  pass2: StageRun | null;
  patterns: Pattern[];
  insights: Insight[];
  brief: Brief | null;
  stage0Output: StageOutput | null;
  briefError: string | null;
  runId: number | null;
}

export function Stage1Canvas(props: Props) {
  const { projects } = useApp();
  const [newRunOpen, setNewRunOpen] = createSignal(false);
  const project = createMemo(() => projects.projects().find((p) => p.id === props.projectId));

  const [data] = createResource<Stage1Data, number>(
    () => props.projectId,
    async (): Promise<Stage1Data> => {
      const empty: Stage1Data = {
        pass1: null, pass2: null,
        patterns: [], insights: [], brief: null,
        stage0Output: null, briefError: null, runId: null,
      };
      const recent = await api.listRecentRuns(20);
      const myRun = recent.find((r) => r.project_id === props.projectId);
      if (!myRun) return empty;

      const sruns = await api.listStageRuns(myRun.id);
      const scraperRun = sruns.find((s) => s.stage === "scraper" && s.status === "completed");
      const benchmarkerRun = sruns.find((s) => s.stage === "benchmarker");

      let stage0Output: StageOutput | null = null;
      if (scraperRun) {
        const outs = await api.listStageOutputs(scraperRun.id);
        stage0Output = outs.find((o) => o.output_type === "scraper_result") ?? null;
      }

      if (!benchmarkerRun) return { ...empty, runId: myRun.id, stage0Output };

      const outs = await api.listStageOutputs(benchmarkerRun.id);
      const patternsOut = outs.find((o) => o.output_type === "patterns");
      const briefOut = outs.find((o) => o.output_type === "brief");

      let patterns: Pattern[] = [];
      let insights: Insight[] = [];
      if (patternsOut) {
        try {
          const p = JSON.parse(patternsOut.original_data_json);
          patterns = p.patterns_observed ?? [];
          insights = p.top_outlier_insights ?? [];
        } catch (e) { /* ignore */ }
      }

      let brief: Brief | null = null;
      let briefError: string | null = null;
      if (briefOut) {
        try {
          brief = JSON.parse(briefOut.original_data_json) as Brief;
        } catch (e) {
          briefError = String(e);
        }
      }
      if (benchmarkerRun.status === "failed" && benchmarkerRun.error_message) {
        briefError = benchmarkerRun.error_message;
      }

      return {
        pass1: patternsOut ? benchmarkerRun : null,
        pass2: briefOut ? benchmarkerRun : null,
        patterns,
        insights,
        brief,
        stage0Output,
        briefError,
        runId: myRun.id,
      };
    },
  );

  const pass1Loading = () => (data()?.pass1 ?? null) === null;
  const pass2Loading = () => (data()?.pass2 ?? null) === null;

  async function rerunPass2() {
    if (!data()?.runId || !data()?.stage0Output?.file_path) return;
    await api.spawnStageRun({
      run_id: data()!.runId!,
      stage: "benchmarker",
      stage_order: 2,
      program: "yt-benchmarker",
      args: [data()!.stage0Output!.file_path!, "--skip-pass1"],
      env: [],
    });
  }

  function adoptForStage2() {
    // Stage 2 화면은 다음 plan. 현재 plan 에서는 toast 알림만.
    alert("Stage 2 화면은 다음 plan 에서 구현됩니다 — brief 가 채택된 상태로 보존됨.");
  }

  return (
    <main class="col" style={{ flex: 1, "min-width": 0, background: "var(--bg-base)" }}>
      <PanelHeader
        title={
          <>Stage 1 <span class="muted">·</span>{" "}
            <span class="mono amber" style={{ "font-size": "16px" }}>"{project()?.query}"</span>
          </>
        }
        meta={
          <>
            <span class="mono">patterns.json · {data()?.patterns.length ?? 0} patterns</span>
            <span style={{ color: "var(--border-strong)" }}>·</span>
            <span class="mono">brief.json</span>
            <Show when={pass2Loading() && !pass1Loading()}>
              <StatusBadge status="running">drafting brief</StatusBadge>
            </Show>
            <Show when={pass1Loading()}>
              <StatusBadge status="running">extracting patterns</StatusBadge>
            </Show>
          </>
        }
        actions={
          <Button variant="ghost" size="sm" onClick={rerunPass2}>↻ Re-run Pass 2</Button>
        }
      />

      <div style={{ flex: 1, display: "grid", "grid-template-columns": "380px 1fr", "min-height": 0 }}>
        <PatternsPanel
          loading={pass1Loading()}
          patterns={data()?.patterns ?? []}
          insights={data()?.insights ?? []}
        />
        <BriefPanel
          loading={pass2Loading()}
          error={data()?.briefError ?? null}
          brief={data()?.brief ?? null}
        />
      </div>

      <div style={{
        padding: "12px 20px",
        "border-top": "1px solid var(--border-hairline)",
        background: "var(--bg-surface)",
        display: "flex", "justify-content": "space-between", "align-items": "center",
      }}>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm">View patterns.json</Button>
          <Button variant="ghost" size="sm">View brief.md</Button>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm" onClick={rerunPass2}>↻ Re-run Pass 2</Button>
          <Button
            variant="primary"
            disabled={pass2Loading() || !!data()?.briefError}
            onClick={adoptForStage2}
          >
            Adopt for Stage 2 → <Kbd>⌘↵</Kbd>
          </Button>
        </div>
      </div>

      <Show when={data()?.runId}>
        <NewRunSheet
          open={newRunOpen()}
          onOpenChange={setNewRunOpen}
          preselectedStage0Output={data()?.stage0Output ?? undefined}
          preselectedRanks={props.preselectedRanks}
          runId={data()!.runId!}
        />
      </Show>
    </main>
  );
}
```

- [ ] **Step 4: Commit (use /local-commit)**

`git add frontend/src/components/stage1/PatternsPanel.tsx frontend/src/components/stage1/BriefPanel.tsx frontend/src/components/stage1/Stage1Canvas.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): Stage 1 canvas (Patterns + Brief split + Adopt)`

### Task 7.4: Stage canvas integration in App.tsx + StageRail

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: `App.tsx` 갱신 — Stage 0/1 canvas 마운트 + StageRail + ActivityFeed**

```tsx
import { Show, createMemo, createSignal } from "solid-js";

import { AppProvider, useApp, type Page } from "./router";
import { Window } from "./components/shell/Window";
import { Layout } from "./components/shell/Layout";
import { Dashboard } from "./components/dashboard/Dashboard";
import { HomeRail } from "./components/dashboard/HomeRail";
import { NewProjectSheet } from "./components/dashboard/NewProjectSheet";
import { CommandPalette } from "./components/shell/CommandPalette";
import { StageRail } from "./components/stage/StageRail";
import { ActivityFeed } from "./components/shell/ActivityFeed";
import { Stage0Canvas } from "./components/stage0/Stage0Canvas";
import { Stage1Canvas } from "./components/stage1/Stage1Canvas";

function StageView(props: { projectId: number; stage: number; onSendToStage1: (ranks: number[]) => void; preselectedRanks: number[] }) {
  const { goStage } = useApp();
  // 현재 plan 범위는 Stage 0/1.
  return (
    <>
      <Show when={props.stage === 0}>
        <Stage0Canvas projectId={props.projectId} onSendToStage1={props.onSendToStage1} />
      </Show>
      <Show when={props.stage === 1}>
        <Stage1Canvas projectId={props.projectId} preselectedRanks={props.preselectedRanks} />
      </Show>
      <Show when={props.stage > 1}>
        <main class="col" style={{ flex: 1, padding: "24px", color: "var(--text-muted)" }}>
          Stage {props.stage} — 다음 plan 에서 구현됩니다.
        </main>
      </Show>
    </>
  );
}

function AppShell() {
  const { page, projects, today, runs, goStage, goDashboard } = useApp();
  const [newProjectOpen, setNewProjectOpen] = createSignal(false);
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [stage1Preselect, setStage1Preselect] = createSignal<number[]>([]);

  const runningProject = () => projects.projects().find((p) => p.current_status === "running");

  const stageStatuses = createMemo(() => {
    // Stage 0/1 만 우선 status 매핑. 나머지는 idle.
    const p = page();
    if (p.kind !== "stage") return {} as Record<number, string>;
    const proj = projects.projects().find((x) => x.id === p.projectId);
    if (!proj) return {};
    const map: Record<number, string> = {};
    if (proj.current_stage === "scraper") map[0] = proj.current_status ?? "idle";
    if (proj.current_stage === "benchmarker") {
      map[0] = "completed";
      map[1] = proj.current_status ?? "idle";
    }
    return map;
  });

  return (
    <Window
      projectName={page().kind === "stage" ? `~/projects/${runningProject()?.slug ?? "..."}` : "~/projects"}
      runningLabel={runningProject()?.current_stage ?? undefined}
    >
      <Show when={page().kind === "dashboard"}>
        <Layout
          rail={<HomeRail onNewProject={() => setNewProjectOpen(true)} />}
          main={
            <Dashboard
              onNewProject={() => setNewProjectOpen(true)}
              onOpenCommandPalette={() => setPaletteOpen(true)}
            />
          }
        />
      </Show>

      <Show when={page().kind === "stage"}>
        {(() => {
          const p = page() as Extract<Page, { kind: "stage" }>;
          return (
            <Layout
              rail={
                <StageRail
                  activeStage={p.stage}
                  onSelect={(s) => goStage(p.projectId, s)}
                  statuses={stageStatuses()}
                />
              }
              main={
                <StageView
                  projectId={p.projectId}
                  stage={p.stage}
                  preselectedRanks={stage1Preselect()}
                  onSendToStage1={(ranks) => {
                    setStage1Preselect(ranks);
                    goStage(p.projectId, 1);
                  }}
                />
              }
              feed={<ActivityFeed />}
            />
          );
        })()}
      </Show>

      <NewProjectSheet open={newProjectOpen()} onOpenChange={setNewProjectOpen} />
      <CommandPalette
        open={paletteOpen()}
        onOpenChange={setPaletteOpen}
        onNewProject={() => setNewProjectOpen(true)}
      />
    </Window>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
```

- [ ] **Step 2: tauri dev 띄워 Stage 0 / 1 canvas 진입 가능한지 smoke**

```bash
cargo run --manifest-path src-tauri/Cargo.toml
```

수동:
- 프로젝트 행 더블클릭 → Stage canvas 진입
- 좌측 stage rail 의 Stage 0 / 1 클릭 시 in-place swap
- ActivityFeed 가 우측 320px 으로 살아 있고 Stage 0 시작 시 새 entry 가 등장

- [ ] **Step 3: Commit (use /local-commit)**

`git add frontend/src/App.tsx` 후 `/local-commit` 으로 subject:
`feat(frontend): App composes Stage 0/1 canvas + StageRail + ActivityFeed`

---

## Phase 8 — End-to-end smoke

UI 와 backend 를 묶어 한 사이클 실 테스트. 각 task 는 통과 여부를 사람 눈으로 확인.

### Task 8.1: 빈 DB 부터 Stage 0 완주

**Goal:** 새 DB 로 시작 → 앱 켜고 → +New Project → Stage 0 한 번 돌고 → candidates 30개 그리드.

- [ ] **Step 1: 깨끗한 DB 로 시작**

```bash
rm -rf "$HOME/Library/Application Support/youtube-automation/db"
```

- [ ] **Step 2: 앱 띄우기**

```bash
cd /Users/kyle/Documents/projects/youtube-automation
cargo run --manifest-path src-tauri/Cargo.toml
```

확인:
- "No projects yet" empty state.
- ⌘N → 새 sheet → title="GPT-5 출시일", query="GPT-5" → Run.
- Sheet 닫히고 dashboard 가 새 project 한 행 표시 (status=running, stage=scraper).
- 좌측 HomeRail 의 "Today's burn" 이 cost 누적되는지 (CLI 가 stdout 으로 cost event emit 하면 30s 안에 반영).
- 더블클릭 → Stage 0 canvas, scanline shimmer + skeleton 카드.
- CLI 완료 (~30~60s) 후 candidate 카드 그리드 등장.

**예상 실패:** `yt-scraper` 가 .env 의 `YOUTUBE_API_KEY` 를 못 찾으면 status=failed. fix 후 재시도.

- [ ] **Step 3: Activity feed 가 stage 0 시작 / completed 등 entry 를 보여주는지 확인**

우측 ActivityFeed 에 "stage scraper · started" / "stage scraper · cost" / "stage scraper · completed" 같은 항목이 누적되어야 함.

- [ ] **Step 4: 발견된 버그 fix + 재현 테스트 작성**

이 단계에서 발견되는 bug 는 case-by-case. 발견 시 task 단위 commit 으로 fix.

- [ ] **Step 5: Commit (use /local-commit)** — 발견된 fix 가 있을 때만.

### Task 8.2: Stage 0 → Stage 1 자동 흐름

**Goal:** Stage 0 candidate 5개 선택 → Send selected → Stage 1 New Run sheet auto-prefill → Run → patterns + brief 등장.

- [ ] **Step 1: candidate 5개 클릭으로 select**

각 카드의 Select 체크박스 또는 카드 클릭. 우상단 [Send selected →] 가 amber primary 로 활성.

- [ ] **Step 2: Send selected → 클릭 → Stage 1 canvas + NewRunSheet 자동 open**

`App.tsx` 의 `onSendToStage1` 가 `stage1Preselect` 에 ranks 저장 + `goStage(projectId, 1)`. Stage1Canvas mount 시 `data.stage0Output` 이 prefill 됨.

- [ ] **Step 3: NewRunSheet 의 Run → Stage 1 spawn → patterns 패널 ◐ 진행 → 1~2분 후 patterns 카드 등장 → brief 패널 채워짐**

Pass 1 / Pass 2 가 동시 진행 시 양쪽 다 skeleton, 한쪽 끝나면 그 쪽만 채워짐.

- [ ] **Step 4: Adopt for Stage 2 → 임시 alert "다음 plan"**

이 plan 의 Stage 2 진입은 placeholder. 정상.

### Task 8.3: 외부 CLI 실행 ↔ UI 동기화

**Goal:** 터미널에서 직접 `yt-scraper "주식 폭락"` 실행 → UI 의 ActivityFeed / Dashboard 에 7s 안에 반영.

- [ ] **Step 1: 터미널에서 직접 실행 (앱은 켜둔 상태)**

```bash
.venv/bin/yt-scraper "주식 폭락" --top 20
```

- [ ] **Step 2: UI 확인**

ActivityFeed 에 7s 안에 새 entry "stage scraper · ..." (snapshot 출처). Dashboard 의 stat card 의 "Active runs" 가 1 증가 (단, project 없는 stand-alone run 은 dashboard 의 project 행으로는 안 보임 — runs.project_id NULL).

> **Note:** project 행에 안 보이는 건 의도적 — UI 가 만든 project 만 dashboard 의 1차 시민. 외부 CLI 도 일반적으로 같은 project 안에서 돌리려면 `yt-scraper --run-id N` (Phase 0 backend foundation 의 contract) 으로 호출.

### Task 8.4: Cancel propagation

**Goal:** 진행 중인 Stage 0 / 1 의 cancel 이 SIGINT → CLI 정리 → status='failed', partial=1 까지 도달.

- [ ] **Step 1: Stage 0 진행 중에 cancel 버튼 (현재 stage canvas 의 cancel 버튼은 1차 plan 에 없음 — command palette 또는 stage rail 의 ⋯ menu 에 향후 추가)**

1차 plan 은 cancel UI 가 minimal — backend command 만 노출. 다음 plan 에서 stage canvas header 에 [Cancel] 버튼 추가. 현재 plan 의 검증은 command 직접 호출:

```bash
# 다른 터미널
osascript -e 'tell app "youtube-automation" to activate'
# DevTools 콘솔 (option+cmd+I) 에서:
# await window.__TAURI_INTERNALS__.invoke("cancel_stage_run", { stageRunId: <id> })
```

stage_runs 의 그 row 가 status='failed', partial=1, error_message='process exited before completed event' 로 변경되는지 확인.

### Task 8.5: 앱 강제 종료 후 재기동 — 고아 정리

**Goal:** Stage 1 진행 중에 앱을 강제 종료 → 재기동 → orphan 1건 정리, "running" 행이 'failed (orphaned)' 로 변경.

- [ ] **Step 1: Stage 0 또는 1 진행 중에 ⌘Q 로 앱 종료 (tray hide 가 아닌 진짜 quit)**

현재 lib.rs 의 close handler 는 hide 만 함. 진짜 quit 은 `app.exit(0)` 또는 macOS `Cmd+Option+Esc`. tray 의 Quit 메뉴 클릭으로 진행.

- [ ] **Step 2: 앱 재기동**

```bash
cargo run --manifest-path src-tauri/Cargo.toml
```

콘솔에 `recovered N orphaned stage_runs` 출력. dashboard 의 그 project 가 status=failed (error) 로 표시됨.

### Task 8.6: 통합 테스트 결과 정리

- [ ] **Step 1: 발견된 모든 fix 가 commit 되었는지 `git log` 확인**

```bash
git log --oneline main..HEAD
```

UI plan 시작점부터 모든 task 의 commit 이 보여야 함.

- [ ] **Step 2: 최종 cargo test + pnpm test 한 번 더**

```bash
cd src-tauri && cargo test
cd ../frontend && pnpm test
```

모두 통과.

- [ ] **Step 3: 수동 smoke checklist (이 plan 이 충족해야 하는 것)**

- [ ] 빈 DB → +New project → Stage 0 → Stage 1 → Adopt 까지 한 사이클 가능
- [ ] dashboard table 의 행이 30s 안에 갱신
- [ ] HomeRail 의 Today's burn 이 cost event 마다 누적
- [ ] ActivityFeed 가 stage-event + activity-snapshot 두 채널 모두 보여줌
- [ ] ⌘K command palette 에서 project jump
- [ ] ⌘N → New Project sheet, ⌘1~6 → filter swap, j/k → 행 이동
- [ ] 앱 강제종료 후 재기동 시 orphan 1건이 'failed (orphaned)' 로 자동 마감

- [ ] **Step 4: 최종 PR 본문 / merge 본문 (CLAUDE.md 규칙 3 준수)**

PR 본문은 `/ship` skill 또는 `gh pr create` 로 생성. squash merge 시 제목은:
`feat(ui): foundation + dashboard + Stage 0/1 (#PR번호)` ← title 70자 이하.

본문 5블록:
1. 한 문단 요약
2. 주요 구성 (modules / 영역 단위)
3. 검증 (cargo test 결과 / vitest 결과 / 수동 smoke 7항목 모두 통과)
4. Carry-over (P2: cancel button UI, P2: stage 2~7 canvas)
5. Refs

---

## Self-Review Notes (writing-plans skill)

### Spec coverage 검증

DESIGN.md / projects-dashboard.md / stage-0-scraper.md / stage-1-benchmarker.md 의 각 절을 task 로 매핑:

| Spec 절 | Task |
|---|---|
| DESIGN.md §3 타이포 (3종 폰트 + 한국어 fallback + text-wrap pretty) | 1.3 fonts.css + base.css |
| DESIGN.md §4 색 토큰 + alpha 변종 + accent variants | 1.3 tokens.css |
| DESIGN.md §5 레이아웃 (3-pane + rail-footer + bottom status bar) | 2.3 (Layout/Window/BottomStatusBar) + 3.1 HomeRail rail-footer |
| DESIGN.md §6 radius + §7 motion (scanline / led-pulse / skel) | 2.1 LED + Skeleton + components.css |
| DESIGN.md §9.1 글로벌 atom (Window chrome, Stage rail item, Activity feed entry, Cost chip, Status LED, Status badge 7종, Stage thumb 8종) | 2.1 + 2.3 + 5.1 (StageThumb) + 5.2 (ActivityFeed) |
| DESIGN.md §9.2 액션 (Primary/Secondary/Destructive/Icon) | 2.2 Button |
| DESIGN.md §9.3 입력 (text/number/select/toggle/slider) | 2.2 Input/Select/Checkbox + 6.2/7.2 (slider in NewRunSheet) |
| DESIGN.md §9.4 컨테이너 (Card/Sheet/Modal/Panel header) | 2.4 |
| DESIGN.md §9.5 데이터 표시 (table / progress bar / json viewer) | 3.3 ProjectTable + StageProgressBar (json viewer는 1차 범위 외 — `View patterns.json` 버튼은 placeholder) |
| DESIGN.md §9.7 field-label `.cli` hint | 2.2 FieldLabel |
| DESIGN.md §9.8 Scanline + Skeleton | 2.1 + components.css |
| DESIGN.md §10 안티-패턴 (12px+ radius, violet 등) | 토큰만 따르면 자연 준수 |
| projects-dashboard §2.1 Hero header 4 stat card | 3.2 HeroHeader |
| projects-dashboard §2.2 Filter row | 3.2 FilterRow |
| projects-dashboard §2.3 Project table grid + 8 segment progress | 3.3 ProjectTable + StageProgressBar |
| projects-dashboard §2.4 HomeRail | 3.1 |
| projects-dashboard §2.5 Empty state | 3.3 EmptyState |
| projects-dashboard §2.6 Bottom status bar | 2.3 BottomStatusBar |
| projects-dashboard §3 키보드 (j/k/↵/⌘N/⌘K/⌘1~6) | 3.4 Dashboard bindKeys |
| projects-dashboard §6 edge cases (filter 0개, quota 90% 등) | 3.3 EmptyState (filter 0개) — quota 톤은 1.4 today.ts + 3.1/3.2 의 burnTone() 분기 |
| stage-0 §2.1 New Search sheet | 6.2 NewSearchSheet |
| stage-0 §2.2 Candidate grid 4종 상태 (loading/results/empty/error) | 6.3 CandidateGrid |
| stage-0 §2.2 Candidate card anatomy | 6.1 CandidateCard + VideoThumb |
| stage-0 §3 데이터 schema | 6.1 Candidate interface |
| stage-0 §4 Stage 0 → Stage 1 전환 | 7.4 App `onSendToStage1` |
| stage-0 §5 edge cases (quota / API down / cache hit / null channel_recent_avg_views) | 6.1 fallback LED + 6.3 error/empty/cache states |
| stage-1 §2.1 New Run sheet (Source picker + Subset slider + Pass 1 radio + Comments) | 7.2 NewRunSheet |
| stage-1 §2.2 Patterns panel | 7.3 PatternsPanel |
| stage-1 §2.3 Brief panel sections (title / alts / hook / target spec / structure / talking points / analysis collapse) | 7.3 BriefPanel |
| stage-1 §3 alias 필드 (proposed_title / hook) | BriefPanel 은 title_primary / hook_first_5s 만 그림. alias 무시 |
| stage-1 §4 4종 상태 (Pass 1 진행 / Pass 2 진행 / 완료 / caption 없음 / Claude error / 빈 patterns) | 7.3 PatternsPanel + BriefPanel 의 loading/error 분기 |
| stage-1 §5 Stage 1 → Stage 2 전환 | 7.3 adoptForStage2 — Stage 2 placeholder alert (다음 plan) |
| stage-1 §6 edge cases (Pass 1 reuse 인데 patterns.json 없음, Claude PATH X, 자막 0/N, structure 합계 ≠ target) | 7.2 reuse radio 비활성 처리는 1차 simplified (다음 plan에서 정교화), 7.3 BriefPanel 의 Total vs target 일치 시각화 ✓ |

### Placeholder scan

- "TODO" / "TBD" / "implement later" 검색 → 결과 없음 (의도). 다음 plan 으로 넘어가는 항목은 `Out of scope` 섹션 또는 Adopt for Stage 2 의 alert 처럼 명시적으로 표시.
- "fill in details" / "appropriate error handling" / "handle edge cases" 패턴 → 없음.

### Type consistency

- Backend `ProjectRow` ↔ frontend `Project` (api/types.ts) — 필드 1:1.
- Backend `StageRunRow` ↔ frontend `StageRun` — 필드 1:1.
- Stage event payload — `StageEvent` 인터페이스가 unknown 으로 열려 있음 (CLI 가 emit 하는 schema 가 stage 별로 다름).
- `Pattern` / `Insight` 인터페이스는 patterns.json 과 brief.json.analysis.top_outlier_insights 의 스키마와 1:1.

---

## Execution Handoff

Plan 완성, 저장 위치: `docs/superpowers/plans/2026-05-09-tauri-ui-foundation-dashboard-stage01.md`.

두 가지 실행 옵션:

**1. Subagent-Driven (recommended)** — 매 task 마다 fresh subagent 가 동작, 두 단계 review (engineer + reviewer). superpowers:subagent-driven-development sub-skill 호출.

**2. Inline Execution** — 이 세션에서 batch execution + 사용자 checkpoint. superpowers:executing-plans sub-skill 호출.

다음에 어느 방식으로 진행할까요?





