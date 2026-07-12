//! Insert cost_events from stdout 'cost' protocol messages.
//!
//! Per design doc G1: CLI is storage-agnostic. Tauri owns the write.

use anyhow::Result;
use chrono::Utc;
use serde::Deserialize;

use crate::db::Db;

#[derive(Debug, Deserialize)]
pub struct CostEvent {
    pub provider: String,
    pub model: String,
    pub cents: i64,
    #[serde(default)]
    pub input_tokens: Option<i64>,
    #[serde(default)]
    pub output_tokens: Option<i64>,
}

pub fn insert(db: &Db, stage_run_id: i64, ev: &CostEvent) -> Result<()> {
    db.with(|conn| {
        conn.execute(
            "INSERT INTO cost_events
                 (stage_run_id, provider, model, input_tokens, output_tokens, cents, ts)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                stage_run_id,
                ev.provider,
                ev.model,
                ev.input_tokens,
                ev.output_tokens,
                ev.cents,
                Utc::now().timestamp(),
            ],
        )?;
        Ok(())
    })
}
