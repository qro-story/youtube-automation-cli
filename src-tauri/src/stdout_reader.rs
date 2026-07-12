//! Read stage stdout line-by-line, parse JSON, dispatch.
//!
//! Non-JSON lines are warned + skipped (CLI bug detection).
//! 'cost' events are also persisted to cost_events table.
//! 'completed' events update stage_runs status + ended_at.
//!
//! stderr is drained in a sibling task to prevent pipe-fill deadlock when the
//! stage CLI writes large amounts of Korean prose / tracebacks (64 KB buffer).

use anyhow::Result;
use chrono::Utc;
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{ChildStderr, ChildStdout};

use crate::cost::{insert as insert_cost, CostEvent};
use crate::db::Db;

pub struct PumpOutcome {
    pub completed_persisted: bool,
}

pub async fn pump(
    app: AppHandle,
    db: Arc<Db>,
    stage_run_id: i64,
    stdout: ChildStdout,
    stderr: ChildStderr,
) -> Result<PumpOutcome> {
    // Drain stderr in parallel — prevents pipe-fill deadlock when the stage CLI
    // writes a lot to stderr (Korean logs, tracebacks, etc.).
    let stderr_task = tokio::spawn(drain_stderr(stage_run_id, stderr));

    let mut reader = BufReader::new(stdout).lines();
    let mut completed_persisted = false;

    loop {
        let line = match reader.next_line().await {
            Ok(Some(line)) => line,
            Ok(None) => break,
            Err(e) => {
                if let Err(mark_err) = handle_stdout_read_error(&db, stage_run_id) {
                    eprintln!(
                        "[stage_runs stdout read] failed to mark incomplete run: {:?}",
                        mark_err
                    );
                }
                let _ = stderr_task.await;
                return Err(e.into());
            }
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(trimmed) {
            Ok(mut v) => {
                if let Value::Object(ref mut map) = v {
                    map.insert("stage_run_id".into(), Value::from(stage_run_id));

                    // Side-effect: cost events go to cost_events table.
                    if map.get("event").and_then(Value::as_str) == Some("cost") {
                        match serde_json::from_value::<CostEvent>(Value::Object(map.clone())) {
                            Ok(ev) => {
                                if let Err(e) = insert_cost(&db, stage_run_id, &ev) {
                                    eprintln!("[cost] insert failed: {:?}", e);
                                }
                            }
                            Err(e) => {
                                eprintln!("[cost] parse failed: {:?}", e);
                            }
                        }
                    }

                    // Side-effect: output_saved events go to stage_outputs table.
                    if map.get("event").and_then(Value::as_str) == Some("output_saved") {
                        if let Err(e) = persist_output_saved_event(
                            &db,
                            stage_run_id,
                            &Value::Object(map.clone()),
                        ) {
                            eprintln!("[stage_outputs] insert failed: {:?}", e);
                        }
                    }

                    // Side-effect: completed events update stage_runs row.
                    if map.get("event").and_then(Value::as_str) == Some("completed") {
                        match persist_completed_event(
                            &db,
                            stage_run_id,
                            &Value::Object(map.clone()),
                        ) {
                            Ok(true) => completed_persisted = true,
                            Ok(false) => {
                                eprintln!(
                                    "[stage_runs UPDATE] completed event did not update stage_run_id={}",
                                    stage_run_id
                                );
                            }
                            Err(e) => {
                                eprintln!("[stage_runs UPDATE] failed: {:?}", e);
                            }
                        }
                    }
                }
                let _ = app.emit("stage-event", v);
            }
            Err(e) => {
                eprintln!(
                    "[stdout_reader] non-JSON line on stage_run_id={} ({}): {:?}",
                    stage_run_id, e, trimmed
                );
            }
        }
    }

    if let Err(e) = handle_stdout_eof(&db, stage_run_id, completed_persisted) {
        eprintln!("[stage_runs EOF] failed to mark incomplete run: {:?}", e);
    }
    let _ = stderr_task.await;
    Ok(PumpOutcome {
        completed_persisted,
    })
}

/// Drain stderr line-by-line and echo to parent's stderr so terminal users see logs.
async fn drain_stderr(stage_run_id: i64, stderr: ChildStderr) {
    let mut reader = BufReader::new(stderr).lines();
    while let Ok(Some(line)) = reader.next_line().await {
        eprintln!("[stage-run:{}] {}", stage_run_id, line);
    }
}

fn persist_output_saved_event(db: &Db, stage_run_id: i64, event: &Value) -> Result<bool> {
    let Some(map) = event.as_object() else {
        eprintln!("[stage_outputs] malformed output_saved event: not an object");
        return Ok(false);
    };

    let Some(output_type) = map.get("output_type").and_then(Value::as_str) else {
        eprintln!("[stage_outputs] malformed output_saved event: missing output_type");
        return Ok(false);
    };
    let Some(file_path) = map.get("file_path").and_then(Value::as_str) else {
        eprintln!("[stage_outputs] malformed output_saved event: missing file_path");
        return Ok(false);
    };
    let created_at = match map.get("created_at") {
        Some(v) => match v.as_i64() {
            Some(ts) => ts,
            None => {
                eprintln!("[stage_outputs] malformed output_saved event: invalid created_at");
                return Ok(false);
            }
        },
        None => Utc::now().timestamp(),
    };

    let original_data_json = artifact_snapshot_or_event(db, map, stage_run_id, file_path)?;
    let original_data_json = accumulate_scraper_output_if_needed(
        db,
        stage_run_id,
        output_type,
        file_path,
        &original_data_json,
    )?;

    // 같은 stage_run 안에 정확히 1개만 active 가 되어야 하는 output_type 집합.
    // Stage 1 (brief) + Stage 2 (scriptwriter_script) + Stage 4 (storyboard). 후속 stage 가 같은 정책을
    // 따르면 여기에 추가만 하면 된다.
    const VERSIONED_OUTPUT_TYPES: &[&str] = &["brief", "scriptwriter_script", "storyboard"];
    let is_versioned = VERSIONED_OUTPUT_TYPES.contains(&output_type);
    db.with_mut(|conn| {
        let tx = conn.transaction()?;
        if is_versioned {
            tx.execute(
                "UPDATE stage_outputs SET status='inactive'
                  WHERE stage_run_id=?1 AND output_type=?2",
                rusqlite::params![stage_run_id, output_type],
            )?;
        }
        let status = if is_versioned { "active" } else { "ready" };
        tx.execute(
            "INSERT INTO stage_outputs
                 (stage_run_id, output_type, original_data_json, file_path, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![
                stage_run_id,
                output_type,
                original_data_json,
                file_path,
                status,
                created_at
            ],
        )?;
        tx.commit()?;
        Ok(())
    })?;
    Ok(true)
}

fn artifact_snapshot_or_event(
    db: &Db,
    map: &Map<String, Value>,
    stage_run_id: i64,
    file_path: &str,
) -> Result<String> {
    let stage = map
        .get("stage")
        .and_then(Value::as_str)
        .map(String::from)
        .or_else(|| stage_for_stage_run(db, stage_run_id).ok().flatten());
    if let Some(snapshot) = read_text_artifact_snapshot(file_path, stage.as_deref()) {
        return Ok(snapshot);
    }

    let mut original = Map::clone(map);
    original.insert("stage_run_id".into(), Value::from(stage_run_id));
    Ok(serde_json::to_string(&Value::Object(original))?)
}

fn accumulate_scraper_output_if_needed(
    db: &Db,
    stage_run_id: i64,
    output_type: &str,
    file_path: &str,
    original_data_json: &str,
) -> Result<String> {
    if !matches!(output_type, "scraper_candidates" | "scraper_result") {
        return Ok(original_data_json.to_string());
    }

    let current: Value = match serde_json::from_str(original_data_json) {
        Ok(value) => value,
        Err(_) => return Ok(original_data_json.to_string()),
    };
    if is_accumulated_scraper_payload(&current) || take_candidates(&current).is_none() {
        return Ok(original_data_json.to_string());
    }

    let Some(mut merged) = accumulated_previous_scraper_payload(db, stage_run_id)? else {
        return Ok(original_data_json.to_string());
    };
    let Some(mut candidates) = take_candidates(&merged) else {
        return Ok(original_data_json.to_string());
    };
    let appended = append_unique_candidates(&mut candidates, &current);
    renumber_candidates(&mut candidates);
    write_candidates(&mut merged, candidates);
    update_scraper_accumulation_metadata(&mut merged, &current, appended);

    let merged_json = serde_json::to_string_pretty(&merged)?;
    if let Err(e) = write_text_artifact_snapshot(file_path, Some("scraper"), &merged_json) {
        eprintln!("[stage_outputs] failed to rewrite appended scraper artifact: {e}");
    }
    Ok(merged_json)
}

pub(crate) fn repair_direct_scraper_outputs_for_stage_run(
    db: &Db,
    stage_run_id: i64,
) -> Result<()> {
    let rows = db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, output_type, file_path, original_data_json
               FROM stage_outputs
              WHERE stage_run_id = ?1
                AND output_type IN ('scraper_candidates', 'scraper_result')",
        )?;
        let rows = stmt
            .query_map([stage_run_id], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    })?;

    for (output_id, output_type, file_path, original_data_json) in rows {
        let Some(file_path) = file_path else {
            continue;
        };
        let repaired = accumulate_scraper_output_if_needed(
            db,
            stage_run_id,
            &output_type,
            &file_path,
            &original_data_json,
        )?;
        if repaired == original_data_json {
            continue;
        }
        db.with(|conn| {
            conn.execute(
                "UPDATE stage_outputs SET original_data_json = ?1 WHERE id = ?2",
                rusqlite::params![repaired, output_id],
            )?;
            Ok(())
        })?;
    }
    Ok(())
}

fn accumulated_previous_scraper_payload(db: &Db, stage_run_id: i64) -> Result<Option<Value>> {
    let previous_jsons = db.with(|conn| {
        let run_id: i64 = conn.query_row(
            "SELECT run_id FROM stage_runs WHERE id = ?1",
            [stage_run_id],
            |r| r.get(0),
        )?;
        let mut stmt = conn.prepare(
            "SELECT COALESCE(so.edited_data_json, so.original_data_json)
               FROM stage_outputs so
               JOIN stage_runs sr ON sr.id = so.stage_run_id
              WHERE sr.run_id = ?1
                AND sr.stage = 'scraper'
                AND so.stage_run_id != ?2
                AND so.output_type IN ('scraper_candidates', 'scraper_result')
              ORDER BY so.id ASC",
        )?;
        let rows = stmt
            .query_map(rusqlite::params![run_id, stage_run_id], |r| {
                r.get::<_, String>(0)
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    })?;

    let mut base: Option<Value> = None;
    for raw in previous_jsons {
        let Ok(value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        if is_accumulated_scraper_payload(&value) {
            base = Some(value);
            continue;
        }
        if let Some(accumulated) = base.as_mut() {
            if let Some(mut candidates) = take_candidates(accumulated) {
                let appended = append_unique_candidates(&mut candidates, &value);
                if appended > 0 {
                    renumber_candidates(&mut candidates);
                    write_candidates(accumulated, candidates);
                    update_scraper_accumulation_metadata(accumulated, &value, appended);
                }
            }
            continue;
        }
        base = Some(value);
    }
    Ok(base)
}

fn is_accumulated_scraper_payload(payload: &Value) -> bool {
    payload
        .pointer("/diagnostics/append_mode")
        .and_then(Value::as_str)
        .is_some()
}

fn take_candidates(payload: &Value) -> Option<Vec<Value>> {
    payload.get("candidates")?.as_array().cloned()
}

fn write_candidates(payload: &mut Value, candidates: Vec<Value>) {
    if let Some(map) = payload.as_object_mut() {
        map.insert("candidates".to_string(), Value::Array(candidates));
    }
}

fn append_unique_candidates(target: &mut Vec<Value>, incoming_payload: &Value) -> usize {
    let mut seen: HashSet<String> = target
        .iter()
        .filter_map(candidate_video_id)
        .map(str::to_string)
        .collect();
    let mut appended = 0;
    let Some(incoming) = incoming_payload.get("candidates").and_then(Value::as_array) else {
        return 0;
    };
    for candidate in incoming {
        let Some(video_id) = candidate_video_id(candidate) else {
            continue;
        };
        if seen.insert(video_id.to_string()) {
            target.push(candidate.clone());
            appended += 1;
        }
    }
    appended
}

fn candidate_video_id(candidate: &Value) -> Option<&str> {
    candidate.get("video_id").and_then(Value::as_str)
}

fn renumber_candidates(candidates: &mut [Value]) {
    for (idx, candidate) in candidates.iter_mut().enumerate() {
        if let Some(map) = candidate.as_object_mut() {
            map.insert("rank".to_string(), Value::from((idx + 1) as i64));
        }
    }
}

fn update_scraper_accumulation_metadata(base: &mut Value, current: &Value, appended: usize) {
    let base_quota = base.get("quota_used").and_then(Value::as_i64).unwrap_or(0);
    let current_quota = current
        .get("quota_used")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let candidate_count = base
        .get("candidates")
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or(0);

    let has_manual = base
        .pointer("/params/manual_urls")
        .and_then(Value::as_array)
        .is_some_and(|urls| !urls.is_empty())
        || current
            .pointer("/params/manual_urls")
            .and_then(Value::as_array)
            .is_some_and(|urls| !urls.is_empty())
        || matches!(
            current
                .pointer("/params/source_mode")
                .and_then(Value::as_str),
            Some("direct_url" | "search_plus_manual")
        );
    let current_manual_requested = if has_manual {
        current
            .pointer("/diagnostics/manual_requested")
            .and_then(Value::as_i64)
            .unwrap_or(appended as i64)
    } else {
        0
    };
    let base_manual_requested = base
        .pointer("/diagnostics/manual_requested")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let current_manual_added = if has_manual && appended > 0 {
        current
            .pointer("/diagnostics/manual_added")
            .and_then(Value::as_i64)
            .unwrap_or(appended as i64)
            .min(appended as i64)
    } else {
        0
    };
    let base_manual_added = base
        .pointer("/diagnostics/manual_added")
        .and_then(Value::as_i64)
        .unwrap_or(0);

    if let Some(map) = base.as_object_mut() {
        if let Some(fetched_at) = current.get("fetched_at").cloned() {
            map.insert("fetched_at".to_string(), fetched_at);
        }
        map.insert(
            "quota_used".to_string(),
            Value::from(base_quota + current_quota),
        );

        let params = map
            .entry("params".to_string())
            .or_insert_with(|| Value::Object(Map::new()));
        if let Some(params) = params.as_object_mut() {
            params.insert(
                "source_mode".to_string(),
                Value::from(if has_manual {
                    "search_plus_manual"
                } else {
                    "search_accumulated"
                }),
            );
            merge_manual_urls_param(params, current);
        }

        let diagnostics = map
            .entry("diagnostics".to_string())
            .or_insert_with(|| Value::Object(Map::new()));
        if let Some(diagnostics) = diagnostics.as_object_mut() {
            diagnostics.insert(
                "manual_requested".to_string(),
                Value::from(base_manual_requested + current_manual_requested),
            );
            diagnostics.insert(
                "manual_added".to_string(),
                Value::from(base_manual_added + current_manual_added),
            );
            diagnostics.insert("saved".to_string(), Value::from(candidate_count as i64));
            diagnostics.insert("append_mode".to_string(), Value::from("scraper_add"));
        }
    }
}

fn merge_manual_urls_param(params: &mut Map<String, Value>, current: &Value) {
    let mut urls = params
        .get("manual_urls")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let mut seen: HashSet<String> = urls.iter().cloned().collect();
    if let Some(current_urls) = current
        .pointer("/params/manual_urls")
        .and_then(Value::as_array)
    {
        for value in current_urls {
            let Some(url) = value.as_str() else {
                continue;
            };
            if seen.insert(url.to_string()) {
                urls.push(url.to_string());
            }
        }
    }
    if !urls.is_empty() {
        params.insert(
            "manual_urls".to_string(),
            Value::Array(urls.into_iter().map(Value::from).collect()),
        );
    }
}

fn stage_for_stage_run(db: &Db, stage_run_id: i64) -> Result<Option<String>> {
    db.with(|conn| {
        let mut stmt = conn.prepare("SELECT stage FROM stage_runs WHERE id = ?1")?;
        let mut rows = stmt.query([stage_run_id])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    })
}

fn read_text_artifact_snapshot(file_path: &str, stage: Option<&str>) -> Option<String> {
    let stage = stage?;
    let path = Path::new(file_path);
    let ext = path.extension().and_then(|s| s.to_str())?;
    if !matches!(ext, "json" | "md" | "srt" | "txt") {
        return None;
    }
    let path = match allowlisted_artifact_path(file_path, stage) {
        Ok(path) => path,
        Err(e) => {
            eprintln!("[stage_outputs] refused artifact snapshot path: {e}");
            return None;
        }
    };
    std::fs::read_to_string(path).ok()
}

fn write_text_artifact_snapshot(
    file_path: &str,
    stage: Option<&str>,
    contents: &str,
) -> Result<()> {
    let Some(stage) = stage else {
        anyhow::bail!("missing stage for artifact rewrite");
    };
    let path = allowlisted_artifact_path(file_path, stage)?;
    std::fs::write(path, contents)?;
    Ok(())
}

fn allowlisted_artifact_path(path: &str, stage: &str) -> Result<PathBuf> {
    let root = repo_root()?;
    let base = match stage_output_dir(stage) {
        Some("") => root.join("output"),
        Some(stage_dir) => root.join("output").join(stage_dir),
        None => anyhow::bail!("unknown stage for artifact snapshot: {stage}"),
    }
    .canonicalize()?;
    let candidate = absolutize_path(&root, path).canonicalize()?;
    if candidate.starts_with(&base) {
        Ok(candidate)
    } else {
        anyhow::bail!("path outside output boundary for {stage}")
    }
}

fn stage_output_dir(stage: &str) -> Option<&'static str> {
    match stage {
        "scraper" => Some(""),
        "benchmarker" => Some("stage1"),
        "scriptwriter" => Some("stage2"),
        "tts" => Some("stage3"),
        "storyboarder" => Some("stage4"),
        "imager" => Some("stage5"),
        "editor" => Some("stage6"),
        "thumbnailer" => Some("stage7"),
        _ => None,
    }
}

fn absolutize_path(root: &Path, path: &str) -> PathBuf {
    let p = PathBuf::from(path);
    if p.is_absolute() {
        p
    } else {
        root.join(p)
    }
}

fn repo_root() -> Result<PathBuf> {
    let current = std::env::current_dir()?;
    for dir in current.ancestors() {
        if dir.join("pyproject.toml").exists() && dir.join("src-tauri").exists() {
            return Ok(dir.to_path_buf());
        }
    }
    Ok(current)
}

fn mark_stage_run_failed(db: &Db, stage_run_id: i64, error_message: &str) -> Result<bool> {
    db.with(|conn| {
        let changed = conn.execute(
            "UPDATE stage_runs
                SET status = 'failed',
                    ended_at = ?1,
                    partial = 1,
                    error_message = ?2
              WHERE id = ?3
                AND status = 'running'",
            rusqlite::params![Utc::now().timestamp(), error_message, stage_run_id],
        )?;
        Ok(changed > 0)
    })
}

fn mark_stage_run_failed_on_incomplete_eof(db: &Db, stage_run_id: i64) -> Result<bool> {
    mark_stage_run_failed(db, stage_run_id, "process exited before completed event")
}

fn handle_stdout_eof(db: &Db, stage_run_id: i64, completed_persisted: bool) -> Result<bool> {
    if completed_persisted {
        return Ok(false);
    }
    mark_stage_run_failed_on_incomplete_eof(db, stage_run_id)
}

fn handle_stdout_read_error(db: &Db, stage_run_id: i64) -> Result<bool> {
    mark_stage_run_failed(
        db,
        stage_run_id,
        "process stdout read failed before completed event",
    )
}

fn persist_completed_event(db: &Db, stage_run_id: i64, event: &Value) -> Result<bool> {
    let Some(map) = event.as_object() else {
        eprintln!("[stage_runs UPDATE] malformed completed event: not an object");
        return Ok(false);
    };

    let status = map
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string();
    let total_cost_cents = map
        .get("total_cost_cents")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let partial = map.get("partial").and_then(Value::as_bool).unwrap_or(false);
    let error_message = map.get("error").and_then(Value::as_str).map(String::from);

    update_stage_run_completed(
        db,
        stage_run_id,
        &status,
        total_cost_cents,
        partial,
        error_message,
    )
}

fn update_stage_run_completed(
    db: &Db,
    stage_run_id: i64,
    status: &str,
    total_cost_cents: i64,
    partial: bool,
    error_message: Option<String>,
) -> Result<bool> {
    db.with_mut(|conn| {
        let tx = conn.transaction()?;
        let rolled_up_cost: i64 = tx.query_row(
            "SELECT COALESCE(SUM(cents), 0)
               FROM cost_events
              WHERE stage_run_id = ?1",
            [stage_run_id],
            |r| r.get(0),
        )?;
        let cost_cents = if rolled_up_cost > 0 {
            rolled_up_cost
        } else {
            total_cost_cents
        };

        let changed = tx.execute(
            "UPDATE stage_runs
                SET status = ?1,
                    ended_at = ?2,
                    cost_cents = ?3,
                    partial = ?4,
                    error_message = ?5
              WHERE id = ?6",
            rusqlite::params![
                status,
                Utc::now().timestamp(),
                cost_cents,
                if partial { 1 } else { 0 },
                error_message,
                stage_run_id,
            ],
        )?;
        tx.execute(
            "UPDATE runs
                SET total_cost_cents = COALESCE((
                    SELECT SUM(cost_cents)
                      FROM stage_runs
                     WHERE run_id = runs.id
                ), 0)
              WHERE id = (
                    SELECT run_id
                      FROM stage_runs
                     WHERE id = ?1
              )",
            [stage_run_id],
        )?;
        tx.commit()?;
        Ok(changed > 0)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db(test_name: &str) -> Db {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let mut path = std::env::temp_dir();
        path.push(format!(
            "youtube_automation_{}_{}_{}.db",
            test_name,
            std::process::id(),
            nanos
        ));
        Db::open(&path).unwrap()
    }

    fn seed_run_and_stage(db: &Db, run_id: i64, stage_run_id: i64) {
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at)
                 VALUES (?1, 'keyword', 'running', 100)",
                rusqlite::params![run_id],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, pid, started_at, cost_cents)
                 VALUES (?1, ?2, 'scraper', 1, 'running', 0, 4242, 101, 0)",
                rusqlite::params![stage_run_id, run_id],
            )?;
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn completed_uses_cost_event_rollup_and_updates_parent_run_total() {
        let db = temp_db("completed_rollup");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (11, 1, 'scriptwriter', 2, 'completed', 0, 102, 7)",
                [],
            )?;
            conn.execute(
                "INSERT INTO cost_events
                    (stage_run_id, provider, model, input_tokens, output_tokens, cents, ts)
                 VALUES (10, 'openai', 'gpt', 10, 20, 5, 111)",
                [],
            )?;
            conn.execute(
                "INSERT INTO cost_events
                    (stage_run_id, provider, model, input_tokens, output_tokens, cents, ts)
                 VALUES (10, 'openai', 'gpt', 11, 21, 9, 112)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        update_stage_run_completed(&db, 10, "completed", 0, false, None).unwrap();

        let (status, cost, partial, error_message, ended_at): (
            String,
            i64,
            i64,
            Option<String>,
            Option<i64>,
        ) = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT status, cost_cents, partial, error_message, ended_at
                       FROM stage_runs WHERE id = 10",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )?)
            })
            .unwrap();
        let run_total: i64 = db
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT total_cost_cents FROM runs WHERE id = 1", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .unwrap();

        assert_eq!(status, "completed");
        assert_eq!(cost, 14);
        assert_eq!(partial, 0);
        assert_eq!(error_message, None);
        assert!(ended_at.is_some());
        assert_eq!(run_total, 21);
    }

    #[test]
    fn completed_falls_back_to_event_total_when_no_cost_events_exist() {
        let db = temp_db("completed_total_fallback");
        seed_run_and_stage(&db, 1, 10);

        update_stage_run_completed(&db, 10, "completed", 42, false, None).unwrap();

        let (stage_cost, run_total): (i64, i64) = db
            .with(|conn| {
                let stage_cost =
                    conn.query_row("SELECT cost_cents FROM stage_runs WHERE id = 10", [], |r| {
                        r.get(0)
                    })?;
                let run_total =
                    conn.query_row("SELECT total_cost_cents FROM runs WHERE id = 1", [], |r| {
                        r.get(0)
                    })?;
                Ok((stage_cost, run_total))
            })
            .unwrap();

        assert_eq!(stage_cost, 42);
        assert_eq!(run_total, 42);
    }

    #[test]
    fn output_saved_persistence_snapshots_json_artifact_content() {
        let db = temp_db("output_saved");
        seed_run_and_stage(&db, 1, 10);
        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_output_saved_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(
            &artifact,
            r#"{"query":"AI 뉴스","candidates":[{"rank":1,"title":"first"}]}"#,
        )
        .unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scraper",
            "stage_run_id": 999,
            "output_id": 123,
            "output_type": "scraper_candidates",
            "file_path": artifact.to_string_lossy(),
            "created_at": 321
        });

        let inserted = persist_output_saved_event(&db, 10, &event).unwrap();

        assert!(inserted);
        let (stage_run_id, output_type, file_path, created_at, original_json): (
            i64,
            String,
            String,
            i64,
            String,
        ) = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT stage_run_id, output_type, file_path, created_at, original_data_json
                       FROM stage_outputs",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )?)
            })
            .unwrap();
        let stored_event: Value = serde_json::from_str(&original_json).unwrap();

        assert_eq!(stage_run_id, 10);
        assert_eq!(output_type, "scraper_candidates");
        assert_eq!(file_path, artifact.to_string_lossy());
        assert_eq!(created_at, 321);
        assert_eq!(stored_event["query"], json!("AI 뉴스"));
        assert_eq!(stored_event["candidates"][0]["rank"], json!(1));

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn direct_url_scraper_output_appends_to_previous_candidates() {
        let db = temp_db("output_saved_direct_append");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (9, 1, 'scraper', 1, 'completed', 0, 90, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (9, 'scraper_candidates', ?1, 'output/base.json', 'ready', 91)",
                [json!({
                    "query": "AI 뉴스",
                    "fetched_at": "2026-05-17T00:00:00Z",
                    "params": {
                        "source_mode": "search",
                        "days": 30,
                        "type": "all",
                        "regions": ["KR"],
                        "top": 5
                    },
                    "quota_used": 100,
                    "diagnostics": {
                        "searched": 10,
                        "manual_requested": 0,
                        "manual_added": 0,
                        "saved": 1
                    },
                    "candidates": [
                        {"rank": 1, "video_id": "oldVID00001", "title": "old"}
                    ]
                })
                .to_string()],
            )?;
            Ok(())
        })
        .unwrap();

        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_direct_append_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(
            &artifact,
            json!({
                "query": "https://www.youtube.com/watch?v=newVID00001",
                "fetched_at": "2026-05-17T01:00:00Z",
                "params": {
                    "source_mode": "direct_url",
                    "manual_urls": ["https://www.youtube.com/watch?v=newVID00001"],
                    "days": 30,
                    "type": "all",
                    "regions": ["KR"],
                    "top": 5
                },
                "quota_used": 4,
                "diagnostics": {
                    "manual_requested": 1,
                    "manual_added": 1,
                    "saved": 1
                },
                "candidates": [
                    {
                        "rank": 1,
                        "video_id": "newVID00001",
                        "title": "new",
                        "source": "manual_url"
                    }
                ]
            })
            .to_string(),
        )
        .unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scraper",
            "output_type": "scraper_candidates",
            "file_path": artifact.to_string_lossy(),
            "created_at": 123
        });

        let inserted = persist_output_saved_event(&db, 10, &event).unwrap();

        assert!(inserted);
        let original_json: String = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT original_data_json
                       FROM stage_outputs
                      WHERE stage_run_id = 10",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        let stored: Value = serde_json::from_str(&original_json).unwrap();
        assert_eq!(stored["query"], json!("AI 뉴스"));
        assert_eq!(stored["params"]["source_mode"], json!("search_plus_manual"));
        assert_eq!(stored["quota_used"], json!(104));
        assert_eq!(stored["diagnostics"]["manual_added"], json!(1));
        assert_eq!(stored["diagnostics"]["saved"], json!(2));
        assert_eq!(stored["candidates"][0]["video_id"], json!("oldVID00001"));
        assert_eq!(stored["candidates"][0]["rank"], json!(1));
        assert_eq!(stored["candidates"][1]["video_id"], json!("newVID00001"));
        assert_eq!(stored["candidates"][1]["rank"], json!(2));

        let rewritten: Value =
            serde_json::from_str(&std::fs::read_to_string(&artifact).unwrap()).unwrap();
        assert_eq!(rewritten["candidates"].as_array().unwrap().len(), 2);

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn search_scraper_output_appends_to_previous_candidates() {
        let db = temp_db("output_saved_search_append");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (9, 1, 'scraper', 1, 'completed', 0, 90, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (9, 'scraper_candidates', ?1, 'output/base.json', 'ready', 91)",
                [json!({
                    "query": "AI 뉴스",
                    "params": {"source_mode": "search", "top": 1},
                    "quota_used": 100,
                    "diagnostics": {"searched": 10, "saved": 1},
                    "candidates": [
                        {"rank": 1, "video_id": "oldVID00001", "title": "old"}
                    ]
                })
                .to_string()],
            )?;
            Ok(())
        })
        .unwrap();

        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_search_append_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(
            &artifact,
            json!({
                "query": "AI 뉴스",
                "params": {"source_mode": "search", "top": 1},
                "quota_used": 30,
                "diagnostics": {"searched": 10, "saved": 1},
                "candidates": [
                    {"rank": 1, "video_id": "newVID00001", "title": "new search"}
                ]
            })
            .to_string(),
        )
        .unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scraper",
            "output_type": "scraper_candidates",
            "file_path": artifact.to_string_lossy(),
            "created_at": 123
        });

        persist_output_saved_event(&db, 10, &event).unwrap();

        let original_json: String = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT original_data_json
                       FROM stage_outputs
                      WHERE stage_run_id = 10",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        let stored: Value = serde_json::from_str(&original_json).unwrap();
        assert_eq!(stored["query"], json!("AI 뉴스"));
        assert_eq!(stored["params"]["source_mode"], json!("search_accumulated"));
        assert_eq!(stored["quota_used"], json!(130));
        assert_eq!(stored["diagnostics"]["append_mode"], json!("scraper_add"));
        assert_eq!(stored["diagnostics"]["manual_added"], json!(0));
        assert_eq!(stored["diagnostics"]["saved"], json!(2));
        assert_eq!(stored["candidates"][0]["video_id"], json!("oldVID00001"));
        assert_eq!(stored["candidates"][1]["video_id"], json!("newVID00001"));
        assert_eq!(stored["candidates"][1]["rank"], json!(2));

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn search_plus_manual_scraper_output_appends_to_previous_candidates() {
        let db = temp_db("output_saved_search_manual_append");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (9, 1, 'scraper', 1, 'completed', 0, 90, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (9, 'scraper_candidates', ?1, 'output/base.json', 'ready', 91)",
                [json!({
                    "query": "AI 뉴스",
                    "params": {"source_mode": "search"},
                    "quota_used": 100,
                    "diagnostics": {"manual_requested": 0, "manual_added": 0, "saved": 1},
                    "candidates": [
                        {"rank": 1, "video_id": "oldVID00001", "title": "old"}
                    ]
                })
                .to_string()],
            )?;
            Ok(())
        })
        .unwrap();

        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_search_manual_append_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(
            &artifact,
            json!({
                "query": "AI 뉴스",
                "params": {
                    "source_mode": "search_plus_manual",
                    "manual_urls": ["https://www.youtube.com/watch?v=manual00001"]
                },
                "quota_used": 24,
                "diagnostics": {"manual_requested": 1, "manual_added": 1, "saved": 2},
                "candidates": [
                    {"rank": 1, "video_id": "search00001", "title": "new search"},
                    {
                        "rank": 2,
                        "video_id": "manual00001",
                        "title": "new manual",
                        "source": "manual_url"
                    }
                ]
            })
            .to_string(),
        )
        .unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scraper",
            "output_type": "scraper_candidates",
            "file_path": artifact.to_string_lossy(),
            "created_at": 123
        });

        persist_output_saved_event(&db, 10, &event).unwrap();

        let original_json: String = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT original_data_json
                       FROM stage_outputs
                      WHERE stage_run_id = 10",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        let stored: Value = serde_json::from_str(&original_json).unwrap();
        assert_eq!(stored["query"], json!("AI 뉴스"));
        assert_eq!(stored["params"]["source_mode"], json!("search_plus_manual"));
        assert_eq!(stored["diagnostics"]["saved"], json!(3));
        assert_eq!(stored["candidates"][0]["video_id"], json!("oldVID00001"));
        assert_eq!(stored["candidates"][1]["video_id"], json!("search00001"));
        assert_eq!(stored["candidates"][2]["video_id"], json!("manual00001"));
        assert_eq!(stored["candidates"][2]["rank"], json!(3));

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn duplicate_direct_url_keeps_previous_candidate_array() {
        let db = temp_db("output_saved_direct_duplicate");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (8, 1, 'scraper', 1, 'completed', 0, 80, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (8, 'scraper_candidates', ?1, 'output/base.json', 'ready', 81)",
                [json!({
                    "query": "AI 뉴스",
                    "params": {"source_mode": "search"},
                    "quota_used": 100,
                    "diagnostics": {"manual_requested": 0, "manual_added": 0, "saved": 1},
                    "candidates": [
                        {"rank": 1, "video_id": "oldVID00001", "title": "old"}
                    ]
                })
                .to_string()],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (9, 1, 'scraper', 1, 'completed', 0, 90, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (9, 'scraper_candidates', ?1, 'output/direct.json', 'ready', 91)",
                [json!({
                    "query": "https://www.youtube.com/watch?v=newVID00001",
                    "params": {
                        "source_mode": "direct_url",
                        "manual_urls": ["https://www.youtube.com/watch?v=newVID00001"]
                    },
                    "quota_used": 4,
                    "diagnostics": {"manual_requested": 1, "manual_added": 1, "saved": 1},
                    "candidates": [
                        {"rank": 1, "video_id": "newVID00001", "title": "new"}
                    ]
                })
                .to_string()],
            )?;
            Ok(())
        })
        .unwrap();

        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_direct_duplicate_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(
            &artifact,
            json!({
                "query": "https://www.youtube.com/watch?v=newVID00001",
                "params": {
                    "source_mode": "direct_url",
                    "manual_urls": ["https://www.youtube.com/watch?v=newVID00001"]
                },
                "quota_used": 4,
                "diagnostics": {"manual_requested": 1, "manual_added": 1, "saved": 1},
                "candidates": [
                    {"rank": 1, "video_id": "newVID00001", "title": "new"}
                ]
            })
            .to_string(),
        )
        .unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scraper",
            "output_type": "scraper_candidates",
            "file_path": artifact.to_string_lossy(),
        });

        persist_output_saved_event(&db, 10, &event).unwrap();

        let original_json: String = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT original_data_json
                       FROM stage_outputs
                      WHERE stage_run_id = 10",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        let stored: Value = serde_json::from_str(&original_json).unwrap();
        assert_eq!(stored["candidates"].as_array().unwrap().len(), 2);
        assert_eq!(stored["candidates"][0]["video_id"], json!("oldVID00001"));
        assert_eq!(stored["candidates"][1]["video_id"], json!("newVID00001"));

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn repair_direct_url_output_updates_existing_broken_row() {
        let db = temp_db("repair_direct_output");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (9, 1, 'scraper', 1, 'completed', 0, 90, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (9, 'scraper_candidates', ?1, 'output/base.json', 'ready', 91)",
                [json!({
                    "query": "AI 뉴스",
                    "params": {"source_mode": "search"},
                    "candidates": [
                        {"rank": 1, "video_id": "oldVID00001", "title": "old"}
                    ]
                })
                .to_string()],
            )?;
            Ok(())
        })
        .unwrap();

        let artifact = repo_root().unwrap().join("output").join(format!(
            "yt_direct_repair_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let broken_json = json!({
            "query": "https://www.youtube.com/watch?v=newVID00001",
            "params": {
                "source_mode": "direct_url",
                "manual_urls": ["https://www.youtube.com/watch?v=newVID00001"]
            },
            "candidates": [
                {"rank": 1, "video_id": "newVID00001", "title": "new"}
            ]
        })
        .to_string();
        std::fs::write(&artifact, &broken_json).unwrap();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO stage_outputs
                    (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (10, 'scraper_candidates', ?1, ?2, 'ready', 101)",
                rusqlite::params![broken_json, artifact.to_string_lossy()],
            )?;
            Ok(())
        })
        .unwrap();

        repair_direct_scraper_outputs_for_stage_run(&db, 10).unwrap();

        let repaired_json: String = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT original_data_json
                       FROM stage_outputs
                      WHERE stage_run_id = 10",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        let repaired: Value = serde_json::from_str(&repaired_json).unwrap();
        assert_eq!(repaired["query"], json!("AI 뉴스"));
        assert_eq!(
            repaired["params"]["source_mode"],
            json!("search_plus_manual")
        );
        assert_eq!(repaired["candidates"].as_array().unwrap().len(), 2);

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn output_saved_outside_output_falls_back_to_event_json() {
        let db = temp_db("output_saved_outside");
        seed_run_and_stage(&db, 1, 10);
        let artifact = std::env::temp_dir().join(format!(
            "yt_output_saved_outside_{}_{}.json",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(&artifact, r#"{"secret":"outside output"}"#).unwrap();
        let event = json!({
            "event": "output_saved",
            "stage": "scriptwriter",
            "output_id": 123,
            "output_type": "scriptwriter_script",
            "file_path": artifact.to_string_lossy(),
            "created_at": 321
        });

        let inserted = persist_output_saved_event(&db, 10, &event).unwrap();
        assert!(inserted);
        let original_json: String = db
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT original_data_json FROM stage_outputs", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .unwrap();
        let stored_event: Value = serde_json::from_str(&original_json).unwrap();

        assert_eq!(stored_event["event"], json!("output_saved"));
        assert_eq!(stored_event["output_type"], json!("scriptwriter_script"));
        assert!(stored_event.get("secret").is_none());

        let _ = std::fs::remove_file(artifact);
    }

    #[test]
    fn output_saved_brief_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_brief");

        // 사전: V1 brief 가 active 로 이미 존재
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'brief', '{}', '/x/brief.json', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "brief",
            "file_path": "/x/brief_v2.json",
            "created_at": 2_i64,
        });
        let inserted = persist_output_saved_event(&db, 1, &event).unwrap();
        assert!(inserted);

        let rows: Vec<(String, String)> = db
            .with(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT file_path, status FROM stage_outputs
                  WHERE stage_run_id=1 AND output_type='brief' ORDER BY id",
                )?;
                let rows = stmt
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .unwrap();
        assert_eq!(
            rows,
            vec![
                ("/x/brief.json".into(), "inactive".into()),
                ("/x/brief_v2.json".into(), "active".into()),
            ]
        );
    }

    #[test]
    fn output_saved_script_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_script");

        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'scriptwriter_script', '{}', '/x/script.md', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "scriptwriter_script",
            "file_path": "/x/script_v2.md",
            "created_at": 2_i64,
        });
        let inserted = persist_output_saved_event(&db, 1, &event).unwrap();
        assert!(inserted);

        let rows: Vec<(String, String)> = db
            .with(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT file_path, status FROM stage_outputs
                  WHERE stage_run_id=1 AND output_type='scriptwriter_script' ORDER BY id",
                )?;
                let rows = stmt
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .unwrap();
        assert_eq!(
            rows,
            vec![
                ("/x/script.md".into(), "inactive".into()),
                ("/x/script_v2.md".into(), "active".into()),
            ]
        );
    }

    #[test]
    fn output_saved_storyboard_inserts_active_and_demotes_previous() {
        let db = temp_db("output_saved_storyboard");

        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'storyboarder',4,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'storyboard', '{}', '/x/storyboard_v1.json', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();

        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "storyboard",
            "file_path": "/x/storyboard_v2.json",
            "created_at": 2_i64,
        });
        let inserted = persist_output_saved_event(&db, 1, &event).unwrap();
        assert!(inserted);

        let rows: Vec<(String, String)> = db
            .with(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT file_path, status FROM stage_outputs
                  WHERE stage_run_id=1 AND output_type='storyboard' ORDER BY id",
                )?;
                let rows = stmt
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .unwrap();
        assert_eq!(
            rows,
            vec![
                ("/x/storyboard_v1.json".into(), "inactive".into()),
                ("/x/storyboard_v2.json".into(), "active".into()),
            ]
        );
    }

    #[test]
    fn output_saved_non_versioned_type_gets_ready_status() {
        let db = temp_db("output_saved_non_versioned");
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scraper',1,'completed')",
                [],
            )?;
            Ok(())
        }).unwrap();
        let event = json!({
            "event": "output_saved",
            "stage_run_id": 1,
            "output_type": "scraper_candidates",
            "file_path": "/x/candidates.json",
        });
        persist_output_saved_event(&db, 1, &event).unwrap();
        let status: String = db
            .with(|conn| {
                conn.query_row(
                    "SELECT status FROM stage_outputs WHERE stage_run_id=1",
                    [],
                    |r| Ok(r.get(0)?),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert_eq!(status, "ready"); // 비-versioned 타입은 항상 ready
    }

    #[test]
    fn malformed_output_saved_event_is_ignored() {
        let db = temp_db("output_saved_malformed");
        seed_run_and_stage(&db, 1, 10);
        let event = json!({
            "event": "output_saved",
            "file_path": "output/run-1/image.png"
        });

        let inserted = persist_output_saved_event(&db, 10, &event).unwrap();
        let output_count: i64 = db
            .with(
                |conn| Ok(conn.query_row("SELECT COUNT(*) FROM stage_outputs", [], |r| r.get(0))?),
            )
            .unwrap();

        assert!(!inserted);
        assert_eq!(output_count, 0);
    }

    #[test]
    fn incomplete_eof_marks_running_stage_run_failed() {
        let db = temp_db("incomplete_eof");
        seed_run_and_stage(&db, 1, 10);

        let changed = mark_stage_run_failed_on_incomplete_eof(&db, 10).unwrap();

        assert!(changed);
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
            Some("process exited before completed event")
        );
        assert!(ended_at.is_some());
    }

    #[test]
    fn stdout_eof_handler_marks_failed_without_stderr_completion() {
        let db = temp_db("stdout_eof_without_stderr");
        seed_run_and_stage(&db, 1, 10);

        let changed = handle_stdout_eof(&db, 10, false).unwrap();

        assert!(changed);
        let status: String = db
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT status FROM stage_runs WHERE id = 10", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .unwrap();

        assert_eq!(status, "failed");
    }

    #[test]
    fn completed_handler_reports_not_persisted_when_stage_update_does_not_land() {
        let db = temp_db("completed_not_persisted");
        seed_run_and_stage(&db, 1, 10);
        let event = json!({
            "event": "completed",
            "status": "completed",
            "total_cost_cents": 0
        });

        let persisted = persist_completed_event(&db, 999, &event).unwrap();

        assert!(!persisted);
        let changed = handle_stdout_eof(&db, 10, persisted).unwrap();
        assert!(changed);
    }

    #[test]
    fn stdout_read_error_handler_marks_running_stage_run_failed() {
        let db = temp_db("stdout_read_error");
        seed_run_and_stage(&db, 1, 10);

        let changed = handle_stdout_read_error(&db, 10).unwrap();

        assert!(changed);
        let (status, error_message): (String, Option<String>) = db
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT status, error_message FROM stage_runs WHERE id = 10",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?)
            })
            .unwrap();

        assert_eq!(status, "failed");
        assert_eq!(
            error_message.as_deref(),
            Some("process stdout read failed before completed event")
        );
    }

    #[test]
    fn completed_update_rolls_back_stage_update_when_parent_total_update_fails() {
        let db = temp_db("completed_atomicity");
        seed_run_and_stage(&db, 1, 10);
        db.with(|conn| {
            conn.execute(
                "CREATE TRIGGER fail_runs_total_update
                 BEFORE UPDATE OF total_cost_cents ON runs
                 BEGIN
                   SELECT RAISE(ABORT, 'forced run total failure');
                 END",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let result = update_stage_run_completed(&db, 10, "completed", 42, false, None);

        assert!(result.is_err());
        let status: String = db
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT status FROM stage_runs WHERE id = 10", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .unwrap();
        assert_eq!(status, "running");
    }
}
