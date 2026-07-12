//! Reconciliation polling for external CLI runs.
//!
//! Stage CLI invoked from terminal writes to app.db directly (future:
//! via --app-db flag). Tauri polls stage_runs every 7s to surface those
//! runs in the activity feed. Lag 5–10s is acceptable per design doc A5.

use anyhow::Result;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

use crate::db::Db;

pub fn spawn(app: AppHandle, db: Arc<Db>) {
    tauri::async_runtime::spawn(async move {
        loop {
            if let Err(e) = poll_once(&app, &db).await {
                eprintln!("[poll] error: {:?}", e);
            }
            sleep(Duration::from_secs(7)).await;
        }
    });
}

async fn poll_once(app: &AppHandle, db: &Db) -> Result<()> {
    let recent = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, run_id, stage, status, started_at, ended_at
               FROM stage_runs
              WHERE started_at > strftime('%s','now','-1 hour')
              ORDER BY started_at DESC LIMIT 50",
        )?;
        let rows: Vec<serde_json::Value> = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, i64>(0)?,
                    "run_id": r.get::<_, i64>(1)?,
                    "stage": r.get::<_, String>(2)?,
                    "status": r.get::<_, String>(3)?,
                    "started_at": r.get::<_, Option<i64>>(4)?,
                    "ended_at": r.get::<_, Option<i64>>(5)?,
                }))
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })?;

    let _ = app.emit("activity-snapshot", recent);
    Ok(())
}
