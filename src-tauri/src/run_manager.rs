//! Owns active stage_run pids (cancel target) + spawns CLI subprocesses
//! and attaches the stdout pump.

use crate::caffeinate::Caffeinate;
use crate::cancel::{is_process_group_alive, send_sigint_group, send_sigkill_group};
use crate::db::Db;
use crate::spawn::{spawn_stage, SpawnResult};
use crate::stdout_reader::pump;
use anyhow::Result;
use chrono::Utc;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::AppHandle;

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
        let was_new = self
            .active
            .lock()
            .unwrap()
            .insert(stage_run_id, pid)
            .is_none();
        if was_new {
            self.caffeinate.acquire()?;
        }
        Ok(())
    }

    pub fn unregister(&self, stage_run_id: i64) -> Result<()> {
        let removed = self.active.lock().unwrap().remove(&stage_run_id).is_some();
        if removed {
            // best-effort: caffeinate kill failure shouldn't crash the run lifecycle
            let _ = self.caffeinate.release();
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

    let mut child_env = env;
    child_env.push(("YT_STAGE_RUN_ID".to_string(), stage_run_id.to_string()));
    child_env.push(("YT_AUTOMATION_RUN_ID".to_string(), run_id.to_string()));

    let SpawnResult {
        mut child,
        pid,
        stdout,
        stderr,
    } = match spawn_stage(program, args, child_env) {
        Ok(spawned) => spawned,
        Err(e) => {
            let _ = mark_stage_run_spawn_failed(&db, stage_run_id, &e.to_string());
            return Err(e);
        }
    };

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
            eprintln!(
                "[run_manager] pump error on stage_run_id={}: {:?}",
                stage_run_id, e
            );
        }
        if let Err(e) = manager_clone.unregister(stage_run_id) {
            eprintln!("[run_manager] unregister error: {:?}", e);
        }
    });

    Ok(stage_run_id)
}

fn mark_stage_run_spawn_failed(db: &Db, stage_run_id: i64, error_message: &str) -> Result<bool> {
    db.with(|conn| {
        let changed = conn.execute(
            "UPDATE stage_runs
                SET status = 'failed',
                    ended_at = strftime('%s','now'),
                    partial = 1,
                    error_message = ?1
              WHERE id = ?2
                AND status = 'running'",
            rusqlite::params![error_message, stage_run_id],
        )?;
        Ok(changed > 0)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db(test_name: &str) -> Db {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let mut path = std::env::temp_dir();
        path.push(format!(
            "youtube_automation_run_manager_{}_{}_{}.db",
            test_name,
            std::process::id(),
            nanos
        ));
        Db::open(&path).unwrap()
    }

    #[test]
    fn spawn_failure_marks_stage_run_failed() {
        let db = temp_db("spawn_failure");
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at)
                 VALUES (1, 'keyword', 'running', 100)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at)
                 VALUES (10, 1, 'scraper', 1, 'running', 0, 101)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        mark_stage_run_spawn_failed(&db, 10, "failed to spawn stage subprocess").unwrap();

        let (status, partial, error_message, ended_at): (String, i64, Option<String>, Option<i64>) =
            db.with(|conn| {
                Ok(conn.query_row(
                    "SELECT status, partial, error_message, ended_at
                       FROM stage_runs WHERE id = 10",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )?)
            })
            .unwrap();

        assert_eq!(status, "failed");
        assert_eq!(partial, 1);
        assert_eq!(
            error_message.as_deref(),
            Some("failed to spawn stage subprocess")
        );
        assert!(ended_at.is_some());
    }
}
