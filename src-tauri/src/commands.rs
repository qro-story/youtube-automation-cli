//! Tauri commands invoked from the SolidJS frontend.
//!
//! Read-only queries first; spawn/cancel are in run_manager.rs.

use crate::db::Db;
use crate::run_manager::{spawn_stage_run as do_spawn, RunManager};
use crate::stdout_reader::repair_direct_scraper_outputs_for_stage_run;
use rusqlite::OptionalExtension;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs::OpenOptions;
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use tauri::{AppHandle, State};

const DEFAULT_CHANNEL_SLUG: &str = "maeumchapter";
const CHANNEL_CONTEXT_STAGES: &[&str] = &["benchmarker", "scriptwriter", "thumbnailer"];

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
    pub channel_slug: Option<String>,
    pub channel_display_name: Option<String>,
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
                COALESCE((SELECT COUNT(*) FROM runs r WHERE r.project_id = p.id), 0) AS runs_count,
                c.slug AS channel_slug,
                c.display_name AS channel_display_name
             FROM projects p
             LEFT JOIN channels c ON c.id = p.channel_id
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
                    channel_slug: r.get(12)?,
                    channel_display_name: r.get(13)?,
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
    let result = all.drain(..).find(|p| p.id == id);
    Ok(result)
}

#[derive(Serialize)]
pub struct ChannelRow {
    pub id: i64,
    pub slug: String,
    pub display_name: String,
    pub platform: String,
    pub platform_channel_id: Option<String>,
    pub project_count: i64,
    pub updated_at: i64,
}

#[derive(Serialize)]
pub struct ChannelProfileRow {
    pub id: i64,
    pub slug: String,
    pub display_name: String,
    pub platform: String,
    pub platform_channel_id: Option<String>,
    pub audience: Vec<String>,
    pub voice_tone: String,
    pub voice_avoid: Vec<String>,
    pub content_pillars: Vec<String>,
    pub avoid_patterns: Vec<String>,
    pub title_role: String,
    pub thumbnail_role: String,
    pub intro_policy: String,
    pub retention_goal_avg_percentage: i64,
    pub updated_at: i64,
}

#[tauri::command]
pub async fn list_channels(db: State<'_, Arc<Db>>) -> Result<Vec<ChannelRow>, String> {
    db.with(|conn| {
        let mut stmt = conn.prepare(
            "SELECT
                c.id, c.slug, c.display_name, c.platform, c.platform_channel_id,
                COALESCE((SELECT COUNT(*) FROM projects p WHERE p.channel_id = c.id), 0) AS project_count,
                c.updated_at
             FROM channels c
             ORDER BY c.updated_at DESC, c.display_name ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(ChannelRow {
                    id: r.get(0)?,
                    slug: r.get(1)?,
                    display_name: r.get(2)?,
                    platform: r.get(3)?,
                    platform_channel_id: r.get(4)?,
                    project_count: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_channel_profile(
    db: State<'_, Arc<Db>>,
    channel_slug: String,
) -> Result<ChannelProfileRow, String> {
    let slug = channel_slug.trim().to_lowercase();
    validate_channel_slug(&slug)?;
    db.with(|conn| load_channel_profile(conn, &slug))
        .map_err(|e| e.to_string())
}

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
pub async fn list_recent_runs(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RunRow>, String> {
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
    repair_direct_scraper_outputs_for_stage_run(db.inner().as_ref(), stage_run_id)
        .map_err(|e| e.to_string())?;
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

#[derive(Debug, Serialize)]
pub struct RecentStageAsset {
    pub id: i64,
    pub run_id: i64,
    pub stage_run_id: i64,
    pub stage: String,
    pub title: String,
    pub brief_id: Option<String>,
    pub file_path: String,
    pub created_at: i64,
    pub meta_json: String,
}

#[derive(Debug, Serialize)]
pub struct DependencyStatus {
    pub node: bool,
    pub npx: bool,
    pub ffprobe: bool,
}

// Canonical output_type values are the ones currently emitted by the stage CLIs.
// Legacy aliases stay here only so old app.db rows remain visible during the
// migration window.
const BRIEF_OUTPUT_TYPES: &[&str] = &["brief", "benchmarker_brief"];
const SCRIPT_OUTPUT_TYPES: &[&str] = &["scriptwriter_script", "script"];
const AUDIO_OUTPUT_TYPES: &[&str] = &["audio", "audio_pack"];
const IMAGE_OUTPUT_TYPES: &[&str] = &["image", "image_pack"];
const VIDEO_OUTPUT_TYPES: &[&str] = &["video", "final"];
const THUMBNAIL_OUTPUT_TYPES: &[&str] = &["thumbnail", "thumbnail_pack"];

#[tauri::command]
pub async fn list_recent_briefs(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "benchmarker",
        BRIEF_OUTPUT_TYPES,
        limit,
        "stage1",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn list_recent_scripts(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "scriptwriter",
        SCRIPT_OUTPUT_TYPES,
        limit,
        "stage2",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn list_recent_audio_packs(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "tts", AUDIO_OUTPUT_TYPES, limit, "stage3", project_id).await
}

#[tauri::command]
pub async fn list_recent_storyboards(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "storyboarder",
        &["storyboard"],
        limit,
        "stage4",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn list_recent_image_packs(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "imager",
        IMAGE_OUTPUT_TYPES,
        limit,
        "stage5",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn list_recent_finals(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "editor",
        VIDEO_OUTPUT_TYPES,
        limit,
        "stage6",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn list_recent_thumbnail_packs(
    db: State<'_, Arc<Db>>,
    limit: u32,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(
        db,
        "thumbnailer",
        THUMBNAIL_OUTPUT_TYPES,
        limit,
        "stage7",
        project_id,
    )
    .await
}

#[tauri::command]
pub async fn read_script_file(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage2")
}

#[tauri::command]
pub async fn write_script_file(path: String, content: String) -> Result<(), String> {
    let path = allowlisted_output_path_for_write(&path, "stage2")?;
    write_no_symlink(&path, content.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_audio_meta(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage3")
}

#[tauri::command]
pub async fn read_audio_file(path: String) -> Result<Vec<u8>, String> {
    read_allowlisted_output_bytes(path, "stage3")
}

#[tauri::command]
pub async fn read_subtitle_file(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage3")
}

#[tauri::command]
pub async fn read_storyboard_file(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage4")
}

#[tauri::command]
pub async fn write_storyboard_file(path: String, content: String) -> Result<(), String> {
    let path = allowlisted_output_path_for_write(&path, "stage4")?;
    write_no_symlink(&path, content.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_image_manifest(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage5")
}

#[tauri::command]
pub async fn read_image_file(path: String) -> Result<Vec<u8>, String> {
    read_allowlisted_output_bytes(path, "stage5")
}

#[tauri::command]
pub async fn read_final_meta(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage6")
}

#[tauri::command]
pub async fn read_video_file(path: String) -> Result<Vec<u8>, String> {
    read_allowlisted_output_bytes(path, "stage6")
}

#[tauri::command]
pub async fn read_thumbnail_pack(path: String) -> Result<String, String> {
    let path = allowlisted_output_path(&path, "stage7")?;
    thumbnail_pack_json(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_thumbnail_file(path: String) -> Result<Vec<u8>, String> {
    read_allowlisted_output_bytes(path, "stage7")
}

#[tauri::command]
pub async fn open_in_external(path: String) -> Result<(), String> {
    let path = allowlisted_output_path(&path, "stage7")?;
    let status = Command::new("open")
        .arg(path)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("open exited with status {}", status))
    }
}

/// 사용자가 직접 cp/이동할 수 있도록 macOS Finder 에서 path 의 부모 디렉토리를
/// 열고, 그 안의 path (파일이면) 를 강조해서 보여줌. path 는 모든 stage 의
/// output 디렉토리 중 하나에 속해야 보안 검사 통과.
#[tauri::command]
pub async fn reveal_in_finder(path: String) -> Result<(), String> {
    let stages = [
        "stage1", "stage2", "stage3", "stage4", "stage5", "stage6", "stage7",
    ];
    let mut canonical: Option<PathBuf> = None;
    for stage in stages {
        if let Ok(p) = allowlisted_output_path(&path, stage) {
            canonical = Some(p);
            break;
        }
    }
    let canonical =
        canonical.ok_or_else(|| "path not within any stage output directory".to_string())?;
    // -R : Finder 에서 파일을 강조해 reveal (파일이면 parent 가 열리고 그 파일 선택).
    let status = Command::new("open")
        .arg("-R")
        .arg(&canonical)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("open exited with status {}", status))
    }
}

#[tauri::command]
pub async fn open_youtube_video(video_id: String) -> Result<(), String> {
    let url = youtube_watch_url(&video_id)?;
    let status = Command::new("open")
        .arg(url)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("open exited with status {}", status))
    }
}

fn youtube_watch_url(video_id: &str) -> Result<String, String> {
    let id = video_id.trim();
    if !is_youtube_video_id(id) {
        return Err("invalid YouTube video id".to_string());
    }
    Ok(format!("https://www.youtube.com/watch?v={id}"))
}

fn is_youtube_video_id(value: &str) -> bool {
    value.len() == 11
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

#[tauri::command]
pub async fn check_dependencies() -> Result<DependencyStatus, String> {
    Ok(DependencyStatus {
        node: command_exists("node"),
        npx: command_exists("npx"),
        ffprobe: command_exists("ffprobe"),
    })
}

async fn list_recent_assets(
    db: State<'_, Arc<Db>>,
    stage: &str,
    output_types: &[&str],
    limit: u32,
    fallback_stage_dir: &str,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    query_recent_assets(
        db.inner(),
        stage,
        output_types,
        limit,
        fallback_stage_dir,
        project_id,
    )
}

fn query_recent_assets(
    db: &Arc<Db>,
    stage: &str,
    output_types: &[&str],
    limit: u32,
    fallback_stage_dir: &str,
    project_id: Option<i64>,
) -> Result<Vec<RecentStageAsset>, String> {
    let limit = limit.clamp(1, 20);
    let db_limit = (limit as i64) * 50;
    let rows = db
        .with(|conn| {
            let output_filter = output_types
                .iter()
                .map(|s| format!("'{}'", s.replace('\'', "''")))
                .collect::<Vec<_>>()
                .join(",");
            let sql = format!(
                "SELECT so.id, sr.run_id, sr.id, sr.stage,
                        COALESCE(p.title, r.keyword) AS title,
                        so.file_path,
                        so.created_at,
                        so.original_data_json
                   FROM stage_outputs so
                   JOIN stage_runs sr ON sr.id = so.stage_run_id
                   JOIN runs r ON r.id = sr.run_id
                  LEFT JOIN projects p ON p.id = r.project_id
                 WHERE sr.stage = ?1
                   AND sr.status = 'completed'
                   AND so.output_type IN ({})
                   AND (?3 IS NULL OR r.project_id = ?3)
                  ORDER BY so.created_at DESC
                  LIMIT ?2",
                output_filter
            );

            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt
                .query_map(rusqlite::params![stage, db_limit, project_id], |r| {
                    let file_path: Option<String> = r.get(5)?;
                    let meta_json: String = r.get(7)?;
                    Ok(RecentStageAsset {
                        id: r.get(0)?,
                        run_id: r.get(1)?,
                        stage_run_id: r.get(2)?,
                        stage: r.get(3)?,
                        title: r.get(4)?,
                        brief_id: brief_id_from_json(&meta_json),
                        file_path: normalize_asset_path(
                            file_path.unwrap_or_default(),
                            fallback_stage_dir,
                        ),
                        created_at: r.get(6)?,
                        meta_json,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
            Ok(rows)
        })
        .map_err(|e| e.to_string())?;
    let rows = rows
        .into_iter()
        .map(|row| hydrate_recent_asset(row, fallback_stage_dir))
        .collect();

    let mut rows = dedupe_recent_assets(rows, limit as usize);
    let project_scope_exists = project_id
        .map(|pid| {
            db.with(|conn| {
                conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM projects WHERE id=?1)",
                    rusqlite::params![pid],
                    |r| r.get::<_, bool>(0),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap_or(false)
        })
        .unwrap_or(false);
    // 실제 project scope 가 존재하면 filesystem fallback 을 끈다.
    // scan_output_assets 은 project 단위 격리를 못 하므로, 기존 프로젝트의
    // 산출물이 새 프로젝트 화면에 새어 들어오지 않게 한다. 단, 빈/미연결
    // DB 에서는 기존 CLI 산출물을 발견할 수 있도록 fallback 을 유지한다.
    if (!project_scope_exists || project_id.is_none()) && rows.len() < limit as usize {
        append_missing_assets(
            &mut rows,
            scan_output_assets(fallback_stage_dir, limit as usize),
            limit as usize,
        );
    }
    Ok(rows)
}

fn dedupe_recent_assets(rows: Vec<RecentStageAsset>, limit: usize) -> Vec<RecentStageAsset> {
    let mut out = Vec::new();
    append_missing_assets(&mut out, rows, limit);
    out
}

fn append_missing_assets(
    target: &mut Vec<RecentStageAsset>,
    candidates: Vec<RecentStageAsset>,
    limit: usize,
) {
    for row in candidates {
        if target.len() >= limit {
            break;
        }
        if target.iter().any(|item| item.file_path == row.file_path) {
            continue;
        }
        target.push(row);
    }
}

fn scan_output_assets(stage_dir: &str, limit: usize) -> Vec<RecentStageAsset> {
    let Some(root) = repo_root().ok() else {
        return vec![];
    };
    let dir = root.join("output").join(stage_dir);
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return vec![];
    };
    let mut rows = vec![];
    for (idx, entry) in entries.flatten().enumerate() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let asset = match stage_dir {
            "stage1" => path.join("brief.json"),
            "stage2" => path.join("script.md"),
            "stage3" => path.join("meta.json"),
            "stage4" => path.join("storyboard.json"),
            "stage5" => path.join("manifest.json"),
            "stage6" => path.join("meta.json"),
            "stage7" => path.join("manifest.json"),
            _ => continue,
        };
        if !asset.exists() {
            continue;
        }
        let meta_json = if stage_dir == "stage7" {
            thumbnail_pack_json(&asset).unwrap_or_else(|_| "{}".to_string())
        } else {
            std::fs::read_to_string(&asset).unwrap_or_else(|_| "{}".to_string())
        };
        rows.push(RecentStageAsset {
            id: -((idx as i64) + 1),
            run_id: 0,
            stage_run_id: 0,
            stage: stage_dir.to_string(),
            title: path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(stage_dir)
                .to_string(),
            brief_id: brief_id_from_json(&meta_json).or_else(|| {
                path.file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_string())
            }),
            file_path: asset.to_string_lossy().to_string(),
            created_at: entry
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0),
            meta_json,
        });
    }
    rows.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    rows.truncate(limit);
    rows
}

fn hydrate_recent_asset(mut row: RecentStageAsset, stage_dir: &str) -> RecentStageAsset {
    if let Some(meta_json) = recent_asset_snapshot(&row.file_path, stage_dir) {
        row.brief_id = brief_id_from_json(&meta_json).or(row.brief_id);
        row.meta_json = meta_json;
    }
    row
}

fn recent_asset_snapshot(file_path: &str, stage_dir: &str) -> Option<String> {
    if !matches!(
        stage_dir,
        "stage3" | "stage4" | "stage5" | "stage6" | "stage7"
    ) {
        return None;
    }
    let root = repo_root().ok()?;
    let base = root.join("output").join(stage_dir).canonicalize().ok()?;
    let candidate = absolutize_path(&root, file_path).canonicalize().ok()?;
    if !candidate.starts_with(base) {
        return None;
    }
    if stage_dir == "stage7"
        && candidate.file_name().and_then(|s| s.to_str()) == Some("manifest.json")
    {
        thumbnail_pack_json(&candidate).ok()
    } else {
        std::fs::read_to_string(candidate).ok()
    }
}

fn normalize_asset_path(path: String, stage_dir: &str) -> String {
    let p = PathBuf::from(path);
    let candidate = match stage_dir {
        "stage3" => output_manifest_path(&p, "scenes", "meta.json"),
        "stage5" => output_manifest_path(&p, "scenes", "manifest.json"),
        "stage6" => p
            .parent()
            .unwrap_or(&p)
            .join("meta.json")
            .to_string_lossy()
            .to_string(),
        "stage7" => output_manifest_path(&p, "thumbnails", "manifest.json"),
        _ => p.to_string_lossy().to_string(),
    };
    absolutize_for_frontend(candidate)
}

// asset:// 프로토콜과 frontend convertFileSrc 가 절대 경로를 요구하므로,
// stage_outputs.file_path 가 상대로 저장돼 있어도 항상 절대로 변환해 넘긴다.
fn absolutize_for_frontend(path: String) -> String {
    let p = PathBuf::from(&path);
    if p.is_absolute() {
        return path;
    }
    repo_root()
        .map(|r| r.join(&p).to_string_lossy().to_string())
        .unwrap_or(path)
}

fn output_manifest_path(path: &Path, asset_dir: &str, manifest: &str) -> String {
    let dir = if path.file_name().and_then(|s| s.to_str()) == Some(manifest) {
        path.parent().unwrap_or(path)
    } else if path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        == Some(asset_dir)
    {
        path.parent().and_then(|p| p.parent()).unwrap_or(path)
    } else {
        path.parent().unwrap_or(path)
    };
    dir.join(manifest).to_string_lossy().to_string()
}

fn brief_id_from_json(raw: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(raw).ok()?;
    value
        .get("brief_id")
        .and_then(|v| v.as_str())
        .or_else(|| value.get("briefId").and_then(|v| v.as_str()))
        .map(|s| s.to_string())
}

fn thumbnail_pack_json(manifest_path: &Path) -> anyhow::Result<String> {
    let raw = std::fs::read_to_string(manifest_path)?;
    let mut manifest: Value = serde_json::from_str(&raw)?;
    let Some(parent) = manifest_path.parent() else {
        return Ok(raw);
    };
    let text_path = parent.join("text_candidates.json");
    if let Ok(meta) = std::fs::symlink_metadata(&text_path) {
        if meta.file_type().is_symlink() {
            eprintln!(
                "[thumbnail_pack] refusing to read symlinked text candidates: {}",
                text_path.display()
            );
            return Ok(serde_json::to_string(&manifest)?);
        }
        if !meta.is_file() {
            return Ok(serde_json::to_string(&manifest)?);
        }
        let text_raw = std::fs::read_to_string(&text_path)?;
        let text_candidates: Value = serde_json::from_str(&text_raw)?;
        if let Some(obj) = manifest.as_object_mut() {
            obj.insert("text_candidates".to_string(), text_candidates);
        }
    }
    Ok(serde_json::to_string(&manifest)?)
}

fn read_allowlisted_output_file(path: String, stage_dir: &str) -> Result<String, String> {
    let path = allowlisted_output_path(&path, stage_dir)?;
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

fn read_allowlisted_output_bytes(path: String, stage_dir: &str) -> Result<Vec<u8>, String> {
    let path = allowlisted_output_path(&path, stage_dir)?;
    std::fs::read(path).map_err(|e| e.to_string())
}

fn allowlisted_output_path(path: &str, stage_dir: &str) -> Result<PathBuf, String> {
    let root = repo_root().map_err(|e| e.to_string())?;
    let base = root
        .join("output")
        .join(stage_dir)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let candidate = absolutize_path(&root, path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if candidate.starts_with(&base) {
        Ok(candidate)
    } else {
        Err(format!("path outside output/{}", stage_dir))
    }
}

fn allowlisted_output_path_for_write(path: &str, stage_dir: &str) -> Result<PathBuf, String> {
    let root = repo_root().map_err(|e| e.to_string())?;
    let base = root
        .join("output")
        .join(stage_dir)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let candidate = absolutize_path(&root, path);
    let parent = candidate
        .parent()
        .ok_or_else(|| "path has no parent".to_string())?;
    let parent = parent.canonicalize().map_err(|e| e.to_string())?;
    if parent.starts_with(&base) {
        if let Ok(meta) = std::fs::symlink_metadata(&candidate) {
            if meta.file_type().is_symlink() {
                return Err("refusing to write through symlink".to_string());
            }
        }
        Ok(candidate)
    } else {
        Err(format!("path outside output/{}", stage_dir))
    }
}

fn write_no_symlink(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        options.custom_flags(libc::O_NOFOLLOW);
    }
    let mut file = options.open(path)?;
    std::io::Write::write_all(&mut file, bytes)
}

fn absolutize_path(root: &Path, path: &str) -> PathBuf {
    let p = PathBuf::from(path);
    if p.is_absolute() {
        p
    } else {
        root.join(p)
    }
}

fn repo_root() -> anyhow::Result<PathBuf> {
    let current = std::env::current_dir()?;
    for dir in current.ancestors() {
        if dir.join("pyproject.toml").exists() && dir.join("src-tauri").exists() {
            return Ok(dir.to_path_buf());
        }
    }
    Ok(current)
}

/// dot-notation + `[i]` index path 로 serde_json::Value 트리에서 leaf 를 찾아 in-place 교체.
///
/// 지원 path 예:
///   - "title_primary"
///   - "video_proposal.title_primary"
///   - "video_proposal.title_alternatives[0]"
///   - "structure[1].content"
///
/// path 끝 leaf 만 바꾼다. 중간 노드는 반드시 미리 존재해야 함 — 없으면 에러.
pub(crate) fn patch_json_at_path(
    root: &mut serde_json::Value,
    path: &str,
    new_value: serde_json::Value,
) -> anyhow::Result<()> {
    use serde_json::Value;

    enum Seg<'a> {
        Field(&'a str),
        Index(usize),
    }
    let mut segs: Vec<Seg> = Vec::new();
    for token in path.split('.') {
        let mut rest = token;
        while let Some(open) = rest.find('[') {
            let (name, after) = rest.split_at(open);
            if !name.is_empty() {
                segs.push(Seg::Field(name));
            }
            let close = after
                .find(']')
                .ok_or_else(|| anyhow::anyhow!("malformed path: missing ']' near '{}'", token))?;
            let idx_str = &after[1..close];
            let idx: usize = idx_str
                .parse()
                .map_err(|_| anyhow::anyhow!("malformed path: '[{}]' is not a number", idx_str))?;
            segs.push(Seg::Index(idx));
            rest = &after[close + 1..];
            if rest.starts_with('.') {
                rest = &rest[1..];
            }
        }
        if !rest.is_empty() {
            segs.push(Seg::Field(rest));
        }
    }
    if segs.is_empty() {
        anyhow::bail!("empty path");
    }

    let last = segs.pop().unwrap();
    let mut cursor: &mut Value = root;
    for seg in segs {
        cursor = match seg {
            Seg::Field(name) => cursor
                .get_mut(name)
                .ok_or_else(|| anyhow::anyhow!("path segment '{}' not found", name))?,
            Seg::Index(i) => {
                let arr = cursor
                    .as_array_mut()
                    .ok_or_else(|| anyhow::anyhow!("expected array at path segment [{}]", i))?;
                let len = arr.len();
                arr.get_mut(i).ok_or_else(|| {
                    anyhow::anyhow!("array index {} out of range (len={})", i, len)
                })?
            }
        };
    }

    match last {
        Seg::Field(name) => {
            let obj = cursor
                .as_object_mut()
                .ok_or_else(|| anyhow::anyhow!("expected object at last segment '{}'", name))?;
            if !obj.contains_key(name) {
                anyhow::bail!("path field '{}' not found on object", name);
            }
            obj.insert(name.to_string(), new_value);
        }
        Seg::Index(i) => {
            let arr = cursor
                .as_array_mut()
                .ok_or_else(|| anyhow::anyhow!("expected array at last segment [{}]", i))?;
            if i >= arr.len() {
                anyhow::bail!(
                    "array index {} out of range (len={}) at last segment",
                    i,
                    arr.len()
                );
            }
            arr[i] = new_value;
        }
    }
    Ok(())
}

/// 테스트 친화적 inner — DB / fs 만 의존, Tauri State 비의존.
pub(crate) async fn save_brief_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    field_path: String,
    value: serde_json::Value,
) -> Result<(), String> {
    let (file_path, current_json): (String, String) = db
        .with(|conn| {
            conn.query_row(
                "SELECT file_path, COALESCE(edited_data_json, original_data_json)
                   FROM stage_outputs WHERE id=?1 AND output_type='brief'",
                rusqlite::params![output_id],
                |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, String>(1)?)),
            )
            .map(|(fp, j)| (fp.unwrap_or_default(), j))
            .map_err(|e| anyhow::anyhow!(e))
        })
        .map_err(|e| e.to_string())?;

    if file_path.is_empty() {
        return Err(format!("brief output {} has no file_path", output_id));
    }

    let mut tree: serde_json::Value =
        serde_json::from_str(&current_json).map_err(|e| format!("brief JSON parse: {e}"))?;
    patch_json_at_path(&mut tree, &field_path, value).map_err(|e| format!("path patch: {e}"))?;
    let patched =
        serde_json::to_string_pretty(&tree).map_err(|e| format!("brief JSON encode: {e}"))?;

    let abs = allowlisted_output_path_for_write(&file_path, "stage1")?;
    write_no_symlink(&abs, patched.as_bytes()).map_err(|e| e.to_string())?;

    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs
                SET edited_data_json=?1, user_edited=1
              WHERE id=?2",
            rusqlite::params![patched, output_id],
        )
        .map(|_| ())
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn save_brief_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    field_path: String,
    value: serde_json::Value,
) -> Result<(), String> {
    save_brief_edits_inner(db.inner(), output_id, field_path, value).await
}

pub(crate) async fn set_active_brief_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        let belongs: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='brief'",
                rusqlite::params![output_id, stage_run_id],
                |r| r.get(0),
            )
            .map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!(
                "brief output {} not found in stage_run {}",
                output_id,
                stage_run_id
            );
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='brief'",
            rusqlite::params![stage_run_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.execute(
            "UPDATE stage_outputs SET status='active' WHERE id=?1",
            rusqlite::params![output_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.commit().map_err(|e| anyhow::anyhow!(e))?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_active_brief(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_brief_inner(db.inner(), stage_run_id, output_id).await
}

fn command_exists(name: &str) -> bool {
    Command::new("sh")
        .arg("-lc")
        .arg(format!("command -v {} >/dev/null 2>&1", name))
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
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
pub async fn pin_project(db: State<'_, Arc<Db>>, id: i64, pinned: bool) -> Result<(), String> {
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

#[derive(serde::Deserialize)]
pub struct CreateChannelInput {
    pub slug: String,
    pub display_name: String,
    pub platform_channel_id: Option<String>,
    pub audience: Option<String>,
    pub voice_tone: Option<String>,
    pub content_pillars: Option<Vec<String>>,
    pub avoid_patterns: Option<Vec<String>>,
    pub title_role: Option<String>,
    pub thumbnail_role: Option<String>,
    pub intro_policy: Option<String>,
}

#[derive(serde::Deserialize)]
pub struct UpdateChannelProfileInput {
    pub slug: String,
    pub display_name: String,
    pub platform_channel_id: Option<String>,
    #[serde(default)]
    pub audience: Vec<String>,
    pub voice_tone: String,
    #[serde(default)]
    pub voice_avoid: Vec<String>,
    #[serde(default)]
    pub content_pillars: Vec<String>,
    #[serde(default)]
    pub avoid_patterns: Vec<String>,
    pub title_role: String,
    pub thumbnail_role: String,
    pub intro_policy: String,
    pub retention_goal_avg_percentage: Option<i64>,
}

#[tauri::command]
pub async fn create_channel(
    db: State<'_, Arc<Db>>,
    input: CreateChannelInput,
) -> Result<ChannelRow, String> {
    let slug = input.slug.trim().to_lowercase();
    let display_name = input.display_name.trim();
    if display_name.is_empty() {
        return Err("channel display name required".to_string());
    }
    validate_channel_slug(&slug)?;

    let now = chrono::Utc::now().timestamp();
    let channel_id = db
        .with(|conn| insert_channel_with_defaults(conn, &input, &slug, display_name, now))
        .map_err(|e| e.to_string())?;

    let rows = list_channels(db).await?;
    rows.into_iter()
        .find(|row| row.id == channel_id)
        .ok_or_else(|| format!("created channel not found: {slug}"))
}

#[tauri::command]
pub async fn update_channel_profile(
    db: State<'_, Arc<Db>>,
    input: UpdateChannelProfileInput,
) -> Result<ChannelProfileRow, String> {
    let slug = input.slug.trim().to_lowercase();
    validate_channel_slug(&slug)?;
    let display_name = input.display_name.trim();
    if display_name.is_empty() {
        return Err("channel display name required".to_string());
    }

    db.with(|conn| update_channel_profile_row(conn, &input, &slug, display_name))
        .map_err(|e| e.to_string())
}

fn insert_channel_with_defaults(
    conn: &rusqlite::Connection,
    input: &CreateChannelInput,
    slug: &str,
    display_name: &str,
    now: i64,
) -> anyhow::Result<i64> {
    conn.execute(
        "INSERT INTO channels (slug, display_name, platform, platform_channel_id, created_at, updated_at)
         VALUES (?1, ?2, 'youtube', ?3, ?4, ?4)",
        rusqlite::params![
            slug,
            display_name,
            input
                .platform_channel_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
            now
        ],
    )?;
    let channel_id = conn.last_insert_rowid();

    let target_audience = text_lines_or_default(
        input.audience.as_deref(),
        &["채널별 전략을 분리해서 운영하는 YouTube 시청자"],
    );
    let voice = json!({
        "tone": text_or_default(input.voice_tone.as_deref(), "차분하고 명확한 설명형"),
        "avoid": text_vec_or_default(input.avoid_patterns.as_ref(), &["채널 톤과 맞지 않는 과장"])
    });
    let content_pillars = text_vec_or_default(input.content_pillars.as_ref(), &["핵심 주제"]);
    let avoid_patterns = text_vec_or_default(input.avoid_patterns.as_ref(), &["과장된 약속"]);
    let packaging_rules = json!({
        "title_role": text_or_default(input.title_role.as_deref(), "시청자가 얻을 판단 기준을 구체적으로 약속"),
        "thumbnail_role": text_or_default(input.thumbnail_role.as_deref(), "한눈에 이해되는 감정과 문제 상황 제시"),
        "avoid_repetition": true
    });
    let script_rules = json!({
        "retention_goal_avg_percentage": 35,
        "intro_policy": text_or_default(input.intro_policy.as_deref(), "첫 15초 안에 고민, 볼 이유, 얻을 기준을 제시")
    });

    conn.execute(
        "INSERT INTO channel_profiles
          (channel_id, schema_version, target_audience_json, voice_json,
           content_pillars_json, avoid_patterns_json, packaging_rules_json,
           script_rules_json, active, created_at, updated_at)
         VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?8)",
        rusqlite::params![
            channel_id,
            serde_json::to_string(&target_audience)?,
            serde_json::to_string(&voice)?,
            serde_json::to_string(&content_pillars)?,
            serde_json::to_string(&avoid_patterns)?,
            serde_json::to_string(&packaging_rules)?,
            serde_json::to_string(&script_rules)?,
            now
        ],
    )?;

    let empty: Vec<String> = Vec::new();
    conn.execute(
        "INSERT INTO channel_learning_states
          (channel_id, schema_version, top_topics_json, weak_topics_json,
           winning_title_patterns_json, retention_issues_json, recent_averages_json,
           next_experiments_json, source_note, created_at, updated_at)
         VALUES (?1, 1, ?2, ?2, ?2, ?2, ?3, ?2, 'ui seed', ?4, ?4)",
        rusqlite::params![
            channel_id,
            serde_json::to_string(&empty)?,
            serde_json::to_string(&json!({}))?,
            now
        ],
    )?;
    Ok(channel_id)
}

fn load_channel_profile(
    conn: &rusqlite::Connection,
    slug: &str,
) -> anyhow::Result<ChannelProfileRow> {
    let row = conn
        .query_row(
            "SELECT
                c.id, c.slug, c.display_name, c.platform, c.platform_channel_id,
                p.target_audience_json, p.voice_json, p.content_pillars_json,
                p.avoid_patterns_json, p.packaging_rules_json, p.script_rules_json,
                p.updated_at
             FROM channels c
             JOIN channel_profiles p ON p.channel_id = c.id AND p.active = 1
            WHERE c.slug = ?1
            ORDER BY p.updated_at DESC, p.id DESC
            LIMIT 1",
            rusqlite::params![slug],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, String>(10)?,
                    r.get::<_, i64>(11)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("active channel profile not found: {slug}"))?;

    let voice = parse_json_column("voice_json", &row.6)?;
    let packaging = parse_json_column("packaging_rules_json", &row.9)?;
    let script = parse_json_column("script_rules_json", &row.10)?;

    Ok(ChannelProfileRow {
        id: row.0,
        slug: row.1,
        display_name: row.2,
        platform: row.3,
        platform_channel_id: row.4,
        audience: json_string_array(
            "target_audience_json",
            parse_json_column("target_audience_json", &row.5)?,
        )?,
        voice_tone: json_string_field(&voice, "tone").unwrap_or_default(),
        voice_avoid: json_string_array(
            "voice.avoid",
            voice.get("avoid").cloned().unwrap_or_else(|| json!([])),
        )?,
        content_pillars: json_string_array(
            "content_pillars_json",
            parse_json_column("content_pillars_json", &row.7)?,
        )?,
        avoid_patterns: json_string_array(
            "avoid_patterns_json",
            parse_json_column("avoid_patterns_json", &row.8)?,
        )?,
        title_role: json_string_field(&packaging, "title_role").unwrap_or_default(),
        thumbnail_role: json_string_field(&packaging, "thumbnail_role").unwrap_or_default(),
        intro_policy: json_string_field(&script, "intro_policy").unwrap_or_default(),
        retention_goal_avg_percentage: script
            .get("retention_goal_avg_percentage")
            .and_then(Value::as_i64)
            .unwrap_or(35),
        updated_at: row.11,
    })
}

fn update_channel_profile_row(
    conn: &rusqlite::Connection,
    input: &UpdateChannelProfileInput,
    slug: &str,
    display_name: &str,
) -> anyhow::Result<ChannelProfileRow> {
    let channel_id: i64 = conn
        .query_row(
            "SELECT id FROM channels WHERE slug = ?1",
            rusqlite::params![slug],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("channel not found: {slug}"))?;
    let active_profile_exists: bool = conn.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM channel_profiles
             WHERE channel_id = ?1 AND active = 1
        )",
        rusqlite::params![channel_id],
        |r| r.get::<_, i64>(0).map(|v| v == 1),
    )?;
    if !active_profile_exists {
        return Err(anyhow::anyhow!(
            "active channel profile not found: channel_id={channel_id}"
        ));
    }

    let now = chrono::Utc::now().timestamp();
    let audience = text_vec_or_default(Some(&input.audience), &["핵심 시청자"]);
    let voice = json!({
        "tone": text_or_default(Some(input.voice_tone.as_str()), "차분하고 명확한 설명형"),
        "avoid": text_vec_or_default(Some(&input.voice_avoid), &["채널 톤과 맞지 않는 과장"])
    });
    let content_pillars = text_vec_or_default(Some(&input.content_pillars), &["핵심 주제"]);
    let avoid_patterns = text_vec_or_default(Some(&input.avoid_patterns), &["과장된 약속"]);
    let packaging_rules = json!({
        "title_role": text_or_default(Some(input.title_role.as_str()), "시청자가 얻을 판단 기준을 구체적으로 약속"),
        "thumbnail_role": text_or_default(Some(input.thumbnail_role.as_str()), "한눈에 이해되는 감정과 문제 상황 제시"),
        "avoid_repetition": true
    });
    let script_rules = json!({
        "retention_goal_avg_percentage": input.retention_goal_avg_percentage.unwrap_or(35).clamp(1, 100),
        "intro_policy": text_or_default(Some(input.intro_policy.as_str()), "첫 15초 안에 고민, 볼 이유, 얻을 기준을 제시")
    });

    conn.execute(
        "UPDATE channels
            SET display_name = ?1,
                platform_channel_id = ?2,
                updated_at = ?3
          WHERE id = ?4",
        rusqlite::params![
            display_name,
            input
                .platform_channel_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
            now,
            channel_id
        ],
    )?;
    conn.execute(
        "UPDATE channel_profiles
            SET target_audience_json = ?1,
                voice_json = ?2,
                content_pillars_json = ?3,
                avoid_patterns_json = ?4,
                packaging_rules_json = ?5,
                script_rules_json = ?6,
                updated_at = ?7
          WHERE channel_id = ?8
            AND active = 1",
        rusqlite::params![
            serde_json::to_string(&audience)?,
            serde_json::to_string(&voice)?,
            serde_json::to_string(&content_pillars)?,
            serde_json::to_string(&avoid_patterns)?,
            serde_json::to_string(&packaging_rules)?,
            serde_json::to_string(&script_rules)?,
            now,
            channel_id
        ],
    )?;

    load_channel_profile(conn, slug)
}

fn text_or_default(value: Option<&str>, default: &str) -> String {
    value
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default)
        .to_string()
}

fn text_lines_or_default(value: Option<&str>, default: &[&str]) -> Vec<String> {
    value
        .map(|s| {
            s.lines()
                .map(str::trim)
                .filter(|line| !line.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .filter(|items| !items.is_empty())
        .unwrap_or_else(|| default.iter().map(|s| s.to_string()).collect())
}

fn text_vec_or_default(value: Option<&Vec<String>>, default: &[&str]) -> Vec<String> {
    value
        .map(|items| {
            items
                .iter()
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .filter(|items| !items.is_empty())
        .unwrap_or_else(|| default.iter().map(|s| s.to_string()).collect())
}

fn json_string_array(label: &str, value: Value) -> anyhow::Result<Vec<String>> {
    value
        .as_array()
        .ok_or_else(|| anyhow::anyhow!("{label} must be a JSON array"))?
        .iter()
        .map(|v| {
            v.as_str()
                .map(str::to_string)
                .ok_or_else(|| anyhow::anyhow!("{label} must contain only strings"))
        })
        .collect()
}

fn json_string_field(value: &Value, key: &str) -> Option<String> {
    value.get(key).and_then(Value::as_str).map(str::to_string)
}

#[derive(serde::Deserialize)]
pub struct CreateProjectInput {
    pub title: String,
    pub query: String,
    pub channel_slug: Option<String>,
    pub scraper_options: Option<CreateProjectScraperOptions>,
}

#[derive(serde::Deserialize)]
pub struct CreateProjectScraperOptions {
    pub days: Option<i64>,
    pub video_type: Option<String>,
    pub regions: Option<Vec<String>>,
    pub top: Option<i64>,
    pub min_views: Option<i64>,
    pub min_likes: Option<i64>,
    pub no_cache: Option<bool>,
    pub manual_urls: Option<Vec<String>>,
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
        .with(|conn| insert_project_and_run(conn, &input, &slug, now))
        .map_err(|e| e.to_string())?;

    let args = create_project_scraper_args(&input)?;
    let args_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let env: Vec<(String, String)> = Vec::new();

    let stage_run_id = do_spawn(
        app,
        db.inner().clone(),
        manager.inner().clone(),
        run_id,
        "scraper",
        1,
        "yt-scraper",
        &args_refs,
        env,
    )
    .await
    .map_err(|e| e.to_string())?;

    Ok(CreateProjectOutput {
        project_id,
        run_id,
        stage_run_id,
        slug,
    })
}

fn insert_project_and_run(
    conn: &rusqlite::Connection,
    input: &CreateProjectInput,
    slug: &str,
    now: i64,
) -> anyhow::Result<(i64, i64)> {
    let channel_id = resolve_channel_id(conn, input.channel_slug.as_deref())?;
    conn.execute(
        "INSERT INTO projects (slug, title, query, channel_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        rusqlite::params![
            slug,
            input.title.trim(),
            input.query.trim(),
            channel_id,
            now
        ],
    )?;
    let project_id = conn.last_insert_rowid();
    conn.execute(
        "INSERT INTO runs (keyword, status, started_at, project_id)
         VALUES (?1, 'running', ?2, ?3)",
        rusqlite::params![input.query.trim(), now, project_id],
    )?;
    let run_id = conn.last_insert_rowid();
    Ok((project_id, run_id))
}

fn resolve_channel_id(
    conn: &rusqlite::Connection,
    channel_slug: Option<&str>,
) -> anyhow::Result<i64> {
    let slug = channel_slug
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_CHANNEL_SLUG);
    validate_channel_slug(slug).map_err(|e| anyhow::anyhow!(e))?;
    let id = conn
        .query_row(
            "SELECT id FROM channels WHERE slug=?1",
            rusqlite::params![slug],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("channel not found: {slug}"))?;
    Ok(id)
}

fn create_project_scraper_args(input: &CreateProjectInput) -> Result<Vec<String>, String> {
    let mut args = vec![input.query.trim().to_string()];
    if let Some(options) = &input.scraper_options {
        if let Some(days) = options.days {
            args.push("--days".to_string());
            args.push(days.to_string());
        }
        if let Some(video_type) = &options.video_type {
            args.push("--type".to_string());
            args.push(video_type.clone());
        }
        if let Some(regions) = &options.regions {
            args.push("--region".to_string());
            args.push(regions.join(","));
        }
        if let Some(top) = options.top {
            args.push("--top".to_string());
            args.push(top.to_string());
        }
        if let Some(min_views) = options.min_views {
            args.push("--min-views".to_string());
            args.push(min_views.to_string());
        }
        if let Some(min_likes) = options.min_likes {
            args.push("--min-likes".to_string());
            args.push(min_likes.to_string());
        }
        if options.no_cache.unwrap_or(false) {
            args.push("--no-cache".to_string());
        }
        if let Some(manual_urls) = &options.manual_urls {
            for url in manual_urls {
                let trimmed = url.trim();
                if trimmed != input.query.trim() {
                    args.push("--include-url".to_string());
                    args.push(trimmed.to_string());
                }
            }
        }
    }
    validate_scraper_args(&args)
}

// `-` is preserved alongside whitespace so trim_matches('-') can strip leading/trailing dashes from user-typed inputs.
fn make_slug(query: &str, ts: i64) -> String {
    use chrono::{TimeZone, Utc};
    let safe: String = query
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else if c.is_whitespace() || c == '-' {
                '-'
            } else {
                '_'
            }
        })
        .collect();
    let head: String = safe.chars().take(40).collect();
    let stamp = Utc.timestamp_opt(ts, 0).unwrap().format("%Y%m%d-%H%M%S");
    format!("{}-{}", head.trim_matches('-'), stamp)
}

#[derive(serde::Deserialize)]
pub struct SpawnStageRunInput {
    pub run_id: i64,
    pub stage: String,
    pub args: Vec<String>,
}

struct StageSpawnSpec {
    stage_order: i64,
    program: &'static str,
}

fn stage_spawn_spec(stage: &str) -> Result<StageSpawnSpec, String> {
    let spec = match stage {
        "scraper" => StageSpawnSpec {
            stage_order: 1,
            program: "yt-scraper",
        },
        "benchmarker" => StageSpawnSpec {
            stage_order: 2,
            program: "yt-benchmarker",
        },
        "scriptwriter" => StageSpawnSpec {
            stage_order: 3,
            program: "yt-scriptwriter",
        },
        "tts" => StageSpawnSpec {
            stage_order: 4,
            program: "yt-tts",
        },
        "storyboarder" => StageSpawnSpec {
            stage_order: 5,
            program: "yt-storyboarder",
        },
        "imager" => StageSpawnSpec {
            stage_order: 6,
            program: "yt-imager",
        },
        "editor" => StageSpawnSpec {
            stage_order: 7,
            program: "yt-editor",
        },
        "thumbnailer" => StageSpawnSpec {
            stage_order: 8,
            program: "yt-thumbnailer",
        },
        _ => return Err(format!("unknown stage: {stage}")),
    };
    Ok(spec)
}

fn stage_env(run_id: i64) -> Vec<(String, String)> {
    vec![("YT_AUTOMATION_RUN_ID".to_string(), run_id.to_string())]
}

fn prepare_stage_args(
    db: &Db,
    run_id: i64,
    stage: &str,
    raw_args: &[String],
) -> Result<Vec<String>, String> {
    let mut args = validate_stage_args(stage, raw_args)?;
    if stage == "scriptwriter" && !has_flag(&args, "--script-version-suffix") {
        if let Some(suffix) = next_script_version_suffix_for_run(db, run_id)? {
            args.push("--script-version-suffix".to_string());
            args.push(suffix);
            args = validate_stage_args(stage, &args)?;
        }
    }
    if CHANNEL_CONTEXT_STAGES.contains(&stage) && !has_flag(&args, "--channel-context") {
        let context = db
            .with(|conn| resolve_channel_context_for_run(conn, run_id))
            .map_err(|e| e.to_string())?;
        let snapshot = write_channel_context_snapshot(run_id, stage, &context)?;
        args.push("--channel-context".to_string());
        args.push(snapshot);
        args = validate_stage_args(stage, &args)?;
    }
    Ok(args)
}

fn next_script_version_suffix_for_run(db: &Db, run_id: i64) -> Result<Option<String>, String> {
    let paths: Vec<String> = db
        .with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT so.file_path
                   FROM stage_outputs so
                   JOIN stage_runs sr ON sr.id = so.stage_run_id
                  WHERE sr.run_id = ?1
                    AND sr.stage = 'scriptwriter'
                    AND so.output_type = 'scriptwriter_script'
                    AND so.file_path IS NOT NULL",
            )?;
            let rows: Vec<String> = stmt
                .query_map(rusqlite::params![run_id], |r| r.get(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .map_err(|e: anyhow::Error| e.to_string())?;
    if paths.is_empty() {
        return Ok(None);
    }

    let re = regex::Regex::new(r"script(?:_v(\d+))?\.md$").unwrap();
    let mut max_v = 1u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps
                .get(1)
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(1);
            if v > max_v {
                max_v = v;
            }
        }
    }
    Ok(Some(format!("v{}", max_v + 1)))
}

fn has_flag(args: &[String], flag: &str) -> bool {
    args.iter().any(|arg| arg == flag)
}

fn resolve_channel_context_for_run(
    conn: &rusqlite::Connection,
    run_id: i64,
) -> anyhow::Result<Value> {
    let run_channel = conn
        .query_row(
            "SELECT r.project_id, p.channel_id
               FROM runs r
               LEFT JOIN projects p ON p.id = r.project_id
              WHERE r.id = ?1",
            rusqlite::params![run_id],
            |r| Ok((r.get::<_, Option<i64>>(0)?, r.get::<_, Option<i64>>(1)?)),
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("run not found: {run_id}"))?;

    let (project_id, channel_id) = run_channel;
    let mut warnings = Vec::new();
    let resolved_channel_id = match channel_id {
        Some(id) => id,
        None => {
            if project_id.is_some() {
                warnings.push(format!(
                    "project.channel_id is NULL; default channel {DEFAULT_CHANNEL_SLUG} used"
                ));
            } else {
                warnings.push(format!(
                    "run has no project_id; default channel {DEFAULT_CHANNEL_SLUG} used"
                ));
            }
            resolve_channel_id(conn, None)?
        }
    };

    build_channel_context(conn, resolved_channel_id, warnings)
}

fn build_channel_context(
    conn: &rusqlite::Connection,
    channel_id: i64,
    warnings: Vec<String>,
) -> anyhow::Result<Value> {
    let channel = conn
        .query_row(
            "SELECT id, slug, display_name, platform, platform_channel_id
               FROM channels
              WHERE id = ?1",
            rusqlite::params![channel_id],
            |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, i64>(0)?,
                    "slug": r.get::<_, String>(1)?,
                    "display_name": r.get::<_, String>(2)?,
                    "platform": r.get::<_, String>(3)?,
                    "platform_channel_id": r.get::<_, Option<String>>(4)?,
                }))
            },
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("channel not found: id={channel_id}"))?;

    let profile_row = conn
        .query_row(
            "SELECT schema_version, target_audience_json, voice_json,
                    content_pillars_json, avoid_patterns_json,
                    packaging_rules_json, script_rules_json
               FROM channel_profiles
              WHERE channel_id = ?1
                AND active = 1
              ORDER BY updated_at DESC, id DESC
              LIMIT 1",
            rusqlite::params![channel_id],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| {
            anyhow::anyhow!("active channel profile not found: channel_id={channel_id}")
        })?;

    let profile = serde_json::json!({
        "schema_version": profile_row.0,
        "target_audience": parse_json_column("target_audience_json", &profile_row.1)?,
        "voice": parse_json_column("voice_json", &profile_row.2)?,
        "content_pillars": parse_json_column("content_pillars_json", &profile_row.3)?,
        "avoid_patterns": parse_json_column("avoid_patterns_json", &profile_row.4)?,
        "packaging_rules": parse_json_column("packaging_rules_json", &profile_row.5)?,
        "script_rules": parse_json_column("script_rules_json", &profile_row.6)?,
    });

    let learning_row = conn
        .query_row(
            "SELECT schema_version, top_topics_json, weak_topics_json,
                    winning_title_patterns_json, retention_issues_json,
                    recent_averages_json, next_experiments_json, source_note
               FROM channel_learning_states
              WHERE channel_id = ?1
              ORDER BY updated_at DESC, id DESC
              LIMIT 1",
            rusqlite::params![channel_id],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, Option<String>>(7)?,
                ))
            },
        )
        .optional()?;

    let learning_state = if let Some(row) = learning_row {
        serde_json::json!({
            "schema_version": row.0,
            "top_topics": parse_json_column("top_topics_json", &row.1)?,
            "weak_topics": parse_json_column("weak_topics_json", &row.2)?,
            "winning_title_patterns": parse_json_column("winning_title_patterns_json", &row.3)?,
            "retention_issues": parse_json_column("retention_issues_json", &row.4)?,
            "recent_averages": parse_json_column("recent_averages_json", &row.5)?,
            "next_experiments": parse_json_column("next_experiments_json", &row.6)?,
            "source_note": row.7,
        })
    } else {
        serde_json::json!({
            "schema_version": 1,
            "top_topics": [],
            "weak_topics": [],
            "winning_title_patterns": [],
            "retention_issues": [],
            "recent_averages": {},
            "next_experiments": [],
            "source_note": null,
        })
    };

    Ok(serde_json::json!({
        "schema_version": 1,
        "channel": channel,
        "profile": profile,
        "learning_state": learning_state,
        "warnings": warnings,
    }))
}

fn parse_json_column(label: &str, raw: &str) -> anyhow::Result<Value> {
    serde_json::from_str(raw)
        .map_err(|e| anyhow::anyhow!("invalid channel context JSON in {label}: {e}"))
}

fn write_channel_context_snapshot(
    run_id: i64,
    stage: &str,
    context: &Value,
) -> Result<String, String> {
    let root = repo_root().map_err(|e| e.to_string())?;
    let dir = root.join("output").join("channel_contexts");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("run_{run_id}_{stage}.json"));
    let payload = serde_json::to_vec_pretty(context).map_err(|e| e.to_string())?;
    std::fs::write(&path, payload).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

fn validate_stage_args(stage: &str, args: &[String]) -> Result<Vec<String>, String> {
    match stage {
        "scraper" => validate_scraper_args(args),
        "benchmarker" => validate_benchmarker_args(args),
        "scriptwriter" => validate_scriptwriter_args(args),
        "tts" => validate_tts_args(args),
        "storyboarder" => validate_storyboarder_args(args),
        "imager" => validate_imager_args(args),
        "editor" => validate_editor_args(args),
        "thumbnailer" => validate_thumbnailer_args(args),
        _ => Err(format!("unknown stage: {stage}")),
    }
}

fn validate_scraper_args(args: &[String]) -> Result<Vec<String>, String> {
    let query = required_positional(args, 0, "query")?;
    if query.trim().is_empty() || query.starts_with('-') {
        return Err("scraper query is required".to_string());
    }

    let mut out = vec![query.trim().to_string()];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        if flag == "--include-url" || flag == "--video-url" {
            let value = value_after(args, &mut i, flag)?;
            validate_youtube_ref(value)?;
            push_flag_value(&mut out, "--include-url", value);
            continue;
        }
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--days" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 730)?;
                push_flag_value(&mut out, flag, value);
            }
            "--type" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["long", "short", "all"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--region" => {
                let value = value_after(args, &mut i, flag)?;
                validate_region_list(value)?;
                push_flag_value(&mut out, flag, value);
            }
            "--top" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 100)?;
                push_flag_value(&mut out, flag, value);
            }
            "--min-views" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 0, 10_000_000_000)?;
                push_flag_value(&mut out, flag, value);
            }
            "--min-likes" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 0, 1_000_000_000)?;
                push_flag_value(&mut out, flag, value);
            }
            "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            _ => return Err(format!("flag not allowed for scraper: {flag}")),
        }
    }
    Ok(out)
}

fn validate_benchmarker_args(args: &[String]) -> Result<Vec<String>, String> {
    let stage0_json =
        validate_output_root_file(required_positional(args, 0, "stage0_json")?, "json")?;
    let mut out = vec![stage0_json];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--top" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 100)?;
                push_flag_value(&mut out, flag, value);
            }
            "--target-length-s" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 10_800)?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel" => {
                let value = value_after(args, &mut i, flag)?;
                validate_channel_slug(value)?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel-context" => {
                let value = value_after(args, &mut i, flag)?;
                let path = validate_output_json_file(value)?;
                push_flag_value(&mut out, flag, &path);
            }
            "--skip-pass1" | "--with-comments" | "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            "--regenerate-instructions" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty() {
                    return Err(format!("{flag} requires non-empty text"));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--brief-version-suffix" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty()
                    || !value
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                {
                    return Err(format!("{flag} 은 영숫자/'_'/'-' 만 허용 (값: {value:?})"));
                }
                push_flag_value(&mut out, flag, value);
            }
            _ => return Err(format!("flag not allowed for benchmarker: {flag}")),
        }
    }
    Ok(out)
}

fn validate_scriptwriter_args(args: &[String]) -> Result<Vec<String>, String> {
    // brief.json (V1) 또는 brief_v{N}.json (V2+, 자연어 재생성 결과) 둘 다 허용.
    let brief_path = required_positional(args, 0, "brief_path")?;
    let candidate = allowlisted_output_path(brief_path, "stage1")?;
    if !candidate.is_file() {
        return Err("input path is not a file".to_string());
    }
    let name = candidate.file_name().and_then(|s| s.to_str()).unwrap_or("");
    let is_brief_json =
        name == "brief.json" || (name.starts_with("brief_") && name.ends_with(".json"));
    if !is_brief_json {
        return Err(format!(
            "input file must be brief.json or brief_*.json (got {name})"
        ));
    }
    let brief = candidate.to_string_lossy().to_string();
    let mut out = vec![brief];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--strategy" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["oneshot"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--target-length-s" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 10_800)?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel" => {
                let value = value_after(args, &mut i, flag)?;
                validate_channel_slug(value)?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel-context" => {
                let value = value_after(args, &mut i, flag)?;
                let path = validate_output_json_file(value)?;
                push_flag_value(&mut out, flag, &path);
            }
            "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            "--regenerate-instructions" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty() {
                    return Err(format!("{flag} requires non-empty text"));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--script-version-suffix" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty()
                    || !value
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                {
                    return Err(format!("{flag} 은 영숫자/'_'/'-' 만 허용 (값: {value:?})"));
                }
                push_flag_value(&mut out, flag, value);
            }
            _ => return Err(format!("flag not allowed for scriptwriter: {flag}")),
        }
    }
    Ok(out)
}

fn validate_tts_args(args: &[String]) -> Result<Vec<String>, String> {
    let script = validate_output_file(
        required_positional(args, 0, "script_path")?,
        "stage2",
        "script.md",
    )?;
    let mut out = vec![script];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--voice" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(
                    flag,
                    value,
                    &["alloy", "echo", "fable", "onyx", "nova", "shimmer"],
                )?;
                push_flag_value(&mut out, flag, value);
            }
            "--model" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["tts-1", "tts-1-hd"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--speed" => {
                let value = value_after(args, &mut i, flag)?;
                parse_f64_range(flag, value, 0.25, 4.0)?;
                push_flag_value(&mut out, flag, value);
            }
            "--language" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["ko"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--no-cache" | "--no-tts-cache" | "--no-align-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            _ => return Err(format!("flag not allowed for tts: {flag}")),
        }
    }
    Ok(out)
}

fn validate_storyboarder_args(args: &[String]) -> Result<Vec<String>, String> {
    let script = validate_output_file(
        required_positional(args, 0, "script_path")?,
        "stage2",
        "script.md",
    )?;
    let mut out = vec![script];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            "--regenerate-instructions" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty() {
                    return Err(format!("{flag} requires non-empty text"));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--storyboard-version-suffix" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty()
                    || !value
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                {
                    return Err(format!("{flag} 은 영숫자/'_'/'-' 만 허용 (값: {value:?})"));
                }
                push_flag_value(&mut out, flag, value);
            }
            _ => return Err(format!("flag not allowed for storyboarder: {flag}")),
        }
    }
    Ok(out)
}

fn validate_imager_args(args: &[String]) -> Result<Vec<String>, String> {
    let storyboard = validate_output_file(
        required_positional(args, 0, "storyboard_path")?,
        "stage4",
        "storyboard.json",
    )?;
    let mut out = vec![storyboard];
    let mut seen = std::collections::HashSet::new();
    let mut has_import_image = false;
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        if flag == "--import-image" {
            has_import_image = true;
            let value = value_after(args, &mut i, flag)?;
            let path = validate_existing_png_file(value)?;
            push_flag_value(&mut out, flag, &path);
            continue;
        }
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--quality" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["low", "medium", "high", "auto"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--aspect" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["9:16", "16:9"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--scenes" => {
                let value = value_after(args, &mut i, flag)?;
                if value.is_empty()
                    || !value
                        .chars()
                        .all(|c| c.is_ascii_digit() || c == ',' || c == '-')
                {
                    return Err(format!(
                        "--scenes 는 숫자/콤마/하이픈만 허용 (값: {value:?})"
                    ));
                }
                push_flag_value(&mut out, flag, value);
            }
            "--no-cache" => {
                out.push(flag.to_string());
                i += 1;
            }
            _ => return Err(format!("flag not allowed for imager: {flag}")),
        }
    }
    if !has_import_image {
        return Err("Stage 5 OpenAI API image generation is disabled; use --import-image".to_string());
    }
    Ok(out)
}

fn validate_editor_args(args: &[String]) -> Result<Vec<String>, String> {
    let stage5_dir = validate_output_dir(required_positional(args, 0, "stage5_dir")?, "stage5")?;
    let mut out = vec![stage5_dir];
    let mut seen = std::collections::HashSet::new();
    let mut i = 1;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--stage3-dir" => {
                let value = value_after(args, &mut i, flag)?;
                let dir = validate_output_dir(value, "stage3")?;
                push_flag_value(&mut out, flag, &dir);
            }
            "--aspect" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["9:16", "16:9"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--quality" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["draft", "final"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--fps" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 120)?;
                push_flag_value(&mut out, flag, value);
            }
            "--no-burn-in" | "--export-stems" => {
                out.push(flag.to_string());
                i += 1;
            }
            _ => return Err(format!("flag not allowed for editor: {flag}")),
        }
    }
    Ok(out)
}

fn validate_thumbnailer_args(args: &[String]) -> Result<Vec<String>, String> {
    // brief.json (V1) 또는 brief_v{N}.json (V2+, 자연어 재생성 결과) 둘 다 허용.
    let brief_path = required_positional(args, 0, "brief_path")?;
    let brief_candidate = allowlisted_output_path(brief_path, "stage1")?;
    if !brief_candidate.is_file() {
        return Err("brief input path is not a file".to_string());
    }
    let brief_name = brief_candidate
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("");
    if !(brief_name == "brief.json"
        || (brief_name.starts_with("brief_") && brief_name.ends_with(".json")))
    {
        return Err(format!(
            "input brief must be brief.json or brief_*.json (got {brief_name})"
        ));
    }
    let brief = brief_candidate.to_string_lossy().to_string();

    // script.md (V1) 또는 script_v{N}.md (V2+) 둘 다 허용.
    let script_path = required_positional(args, 1, "script_path")?;
    let script_candidate = allowlisted_output_path(script_path, "stage2")?;
    if !script_candidate.is_file() {
        return Err("script input path is not a file".to_string());
    }
    let script_name = script_candidate
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("");
    if !(script_name == "script.md"
        || (script_name.starts_with("script_") && script_name.ends_with(".md")))
    {
        return Err(format!(
            "input script must be script.md or script_*.md (got {script_name})"
        ));
    }
    let script = script_candidate.to_string_lossy().to_string();

    let mut out = vec![brief, script];
    let mut seen = std::collections::HashSet::new();
    let mut i = 2;
    while i < args.len() {
        let flag = args[i].as_str();
        ensure_unique_flag(&mut seen, flag)?;
        match flag {
            "--variants" => {
                let value = value_after(args, &mut i, flag)?;
                parse_i64_range(flag, value, 1, 8)?;
                push_flag_value(&mut out, flag, value);
            }
            "--quality" => {
                let value = value_after(args, &mut i, flag)?;
                validate_choice(flag, value, &["low", "medium", "high", "auto"])?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel" => {
                let value = value_after(args, &mut i, flag)?;
                validate_channel_slug(value)?;
                push_flag_value(&mut out, flag, value);
            }
            "--channel-context" => {
                let value = value_after(args, &mut i, flag)?;
                let path = validate_output_json_file(value)?;
                push_flag_value(&mut out, flag, &path);
            }
            "--no-cache" | "--regenerate-images" => {
                out.push(flag.to_string());
                i += 1;
            }
            _ => return Err(format!("flag not allowed for thumbnailer: {flag}")),
        }
    }
    Ok(out)
}

fn required_positional<'a>(
    args: &'a [String],
    index: usize,
    label: &str,
) -> Result<&'a str, String> {
    let Some(value) = args.get(index).map(String::as_str) else {
        return Err(format!("missing positional argument: {label}"));
    };
    if value.starts_with('-') {
        return Err(format!("missing positional argument: {label}"));
    }
    Ok(value)
}

fn value_after<'a>(args: &'a [String], index: &mut usize, flag: &str) -> Result<&'a str, String> {
    let value_index = *index + 1;
    let Some(value) = args.get(value_index).map(String::as_str) else {
        return Err(format!("missing value for {flag}"));
    };
    if value.starts_with('-') {
        return Err(format!("missing value for {flag}"));
    }
    *index += 2;
    Ok(value)
}

fn ensure_unique_flag(
    seen: &mut std::collections::HashSet<String>,
    flag: &str,
) -> Result<(), String> {
    if !flag.starts_with("--") {
        return Err(format!("unexpected positional argument: {flag}"));
    }
    if !seen.insert(flag.to_string()) {
        return Err(format!("duplicate flag: {flag}"));
    }
    Ok(())
}

fn push_flag_value(out: &mut Vec<String>, flag: &str, value: &str) {
    out.push(flag.to_string());
    out.push(value.to_string());
}

fn validate_youtube_ref(value: &str) -> Result<(), String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 || trimmed.starts_with('-') {
        return Err("invalid YouTube URL".to_string());
    }
    if trimmed.chars().any(|c| c == '\0' || c == '\n' || c == '\r') {
        return Err("invalid YouTube URL".to_string());
    }
    if is_youtube_video_id(trimmed) {
        return Ok(());
    }

    let lower = trimmed.to_ascii_lowercase();
    let allowed_prefixes = [
        "https://www.youtube.com/",
        "https://youtube.com/",
        "https://m.youtube.com/",
        "https://music.youtube.com/",
        "https://youtu.be/",
    ];
    if allowed_prefixes
        .iter()
        .any(|prefix| lower.starts_with(prefix))
    {
        Ok(())
    } else {
        Err("manual URL must be a YouTube URL or video id".to_string())
    }
}

fn validate_choice(flag: &str, value: &str, allowed: &[&str]) -> Result<(), String> {
    if allowed.contains(&value) {
        Ok(())
    } else {
        Err(format!("invalid value for {flag}: {value}"))
    }
}

fn validate_channel_slug(value: &str) -> Result<(), String> {
    if value.is_empty()
        || value.len() > 80
        || !value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!(
            "--channel 은 영숫자/'_'/'-' 만 허용 (값: {value:?})"
        ));
    }
    Ok(())
}

fn parse_i64_range(flag: &str, value: &str, min: i64, max: i64) -> Result<i64, String> {
    let parsed = value
        .parse::<i64>()
        .map_err(|_| format!("invalid integer for {flag}: {value}"))?;
    if parsed < min || parsed > max {
        return Err(format!("{flag} out of range: {value}"));
    }
    Ok(parsed)
}

fn parse_f64_range(flag: &str, value: &str, min: f64, max: f64) -> Result<f64, String> {
    let parsed = value
        .parse::<f64>()
        .map_err(|_| format!("invalid number for {flag}: {value}"))?;
    if !parsed.is_finite() || parsed < min || parsed > max {
        return Err(format!("{flag} out of range: {value}"));
    }
    Ok(parsed)
}

fn validate_region_list(value: &str) -> Result<(), String> {
    let regions: Vec<&str> = value.split(',').filter(|r| !r.trim().is_empty()).collect();
    if regions.is_empty() || regions.len() > 10 {
        return Err("invalid --region list".to_string());
    }
    for region in regions {
        if region.len() != 2 || !region.chars().all(|c| c.is_ascii_alphabetic()) {
            return Err(format!("invalid region code: {region}"));
        }
    }
    Ok(())
}

fn validate_output_root_file(path: &str, extension: &str) -> Result<String, String> {
    let root = repo_root().map_err(|e| e.to_string())?;
    let base = root
        .join("output")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let candidate = absolutize_path(&root, path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if candidate.parent() != Some(base.as_path()) {
        return Err("path outside output root".to_string());
    }
    if !candidate.is_file() {
        return Err("input path is not a file".to_string());
    }
    if candidate.extension().and_then(|s| s.to_str()) != Some(extension) {
        return Err(format!("input path must be .{extension}"));
    }
    Ok(candidate.to_string_lossy().to_string())
}

fn validate_output_json_file(path: &str) -> Result<String, String> {
    let root = repo_root().map_err(|e| e.to_string())?;
    let base = root
        .join("output")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let candidate = absolutize_path(&root, path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !candidate.starts_with(&base) {
        return Err("path outside output".to_string());
    }
    if !candidate.is_file() {
        return Err("input path is not a file".to_string());
    }
    if candidate.extension().and_then(|s| s.to_str()) != Some("json") {
        return Err("input path must be .json".to_string());
    }
    Ok(candidate.to_string_lossy().to_string())
}

fn validate_output_file(path: &str, stage_dir: &str, filename: &str) -> Result<String, String> {
    let candidate = allowlisted_output_path(path, stage_dir)?;
    if !candidate.is_file() {
        return Err("input path is not a file".to_string());
    }
    if candidate.file_name().and_then(|s| s.to_str()) != Some(filename) {
        return Err(format!("input file must be {filename}"));
    }
    Ok(candidate.to_string_lossy().to_string())
}

fn validate_output_dir(path: &str, stage_dir: &str) -> Result<String, String> {
    let candidate = allowlisted_output_path(path, stage_dir)?;
    if !candidate.is_dir() {
        return Err("input path is not a directory".to_string());
    }
    Ok(candidate.to_string_lossy().to_string())
}

fn validate_existing_png_file(path: &str) -> Result<String, String> {
    let path = path.trim();
    let (scene_assignment, path) = if let Some((scene, assigned_path)) = path.split_once('=') {
        let scene_idx = scene
            .parse::<i64>()
            .map_err(|_| "import image scene assignment must start with a number".to_string())?;
        if scene_idx <= 0 {
            return Err("import image scene assignment must be positive".to_string());
        }
        (Some(scene_idx), assigned_path.trim())
    } else {
        (None, path)
    };
    let candidate = PathBuf::from(path);
    let candidate = candidate.canonicalize().map_err(|e| e.to_string())?;
    if let Ok(meta) = std::fs::symlink_metadata(&candidate) {
        if meta.file_type().is_symlink() {
            return Err("refusing symlinked PNG input".to_string());
        }
    }
    if !candidate.is_file() {
        return Err("input path is not a file".to_string());
    }
    if candidate.extension().and_then(|s| s.to_str()) != Some("png") {
        return Err("input path must be .png".to_string());
    }
    let canonical = candidate.to_string_lossy().to_string();
    Ok(match scene_assignment {
        Some(scene_idx) => format!("{scene_idx}={canonical}"),
        None => canonical,
    })
}

/// 같은 stage_run_id 의 brief output 들 중 file_path 의 _v{N} suffix 최댓값 + 1 을 "v{N+1}" 로 반환.
/// suffix 없는 brief.json 은 v1 으로 친다. brief 가 하나도 없으면 v2.
pub(crate) fn next_brief_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db
        .with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='brief' AND file_path IS NOT NULL",
            )?;
            let rows: Vec<String> = stmt
                .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"brief(?:_v(\d+))?\.json$").unwrap();
    let mut max_v = 0u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps
                .get(1)
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(1);
            if v > max_v {
                max_v = v;
            }
        }
    }
    if max_v == 0 {
        max_v = 1;
    }
    Ok(format!("v{}", max_v + 1))
}

/// 같은 stage_run_id 의 scriptwriter_script output 중 file_path 의 _v{N} suffix
/// 최댓값 + 1 을 "v{N+1}" 로 반환. brief 와 동일 로직, output_type 만 다름.
pub(crate) fn next_script_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db
        .with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='scriptwriter_script'
                AND file_path IS NOT NULL",
            )?;
            let rows: Vec<String> = stmt
                .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"script(?:_v(\d+))?\.md$").unwrap();
    let mut max_v = 0u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps
                .get(1)
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(1);
            if v > max_v {
                max_v = v;
            }
        }
    }
    if max_v == 0 {
        max_v = 1;
    }
    Ok(format!("v{}", max_v + 1))
}

/// 같은 stage_run_id 의 storyboard output 중 file_path 의 _v{N} suffix
/// 최댓값 + 1 을 "v{N+1}" 로 반환. brief/script 와 동일 로직, output_type 만 다름.
pub(crate) fn next_storyboard_version_suffix(
    db: &crate::db::Db,
    stage_run_id: i64,
) -> Result<String, String> {
    let paths: Vec<String> = db
        .with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT file_path FROM stage_outputs
              WHERE stage_run_id=?1 AND output_type='storyboard'
                AND file_path IS NOT NULL",
            )?;
            let rows: Vec<String> = stmt
                .query_map(rusqlite::params![stage_run_id], |r| r.get(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .map_err(|e: anyhow::Error| e.to_string())?;

    let re = regex::Regex::new(r"storyboard(?:_v(\d+))?\.json$").unwrap();
    let mut max_v = 0u32;
    for p in &paths {
        if let Some(caps) = re.captures(p) {
            let v = caps
                .get(1)
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(1);
            if v > max_v {
                max_v = v;
            }
        }
    }
    if max_v == 0 {
        max_v = 1;
    }
    Ok(format!("v{}", max_v + 1))
}

// ── Stage 3 subtitle inline edit ─────────────────────────────────────────

#[derive(serde::Deserialize, Debug, Clone)]
pub struct SubtitleCue {
    pub index: i64,
    pub start_s: f64,
    pub end_s: f64,
    pub text: String,
}

fn format_srt_timestamp(seconds: f64) -> String {
    let total_ms = (seconds.max(0.0) * 1000.0).round() as i64;
    let h = total_ms / 3_600_000;
    let m = (total_ms / 60_000) % 60;
    let s = (total_ms / 1000) % 60;
    let ms = total_ms % 1000;
    format!("{:02}:{:02}:{:02},{:03}", h, m, s, ms)
}

fn serialize_srt(cues: &[SubtitleCue]) -> String {
    let mut out = String::new();
    for (i, c) in cues.iter().enumerate() {
        out.push_str(&format!("{}\n", c.index));
        out.push_str(&format!(
            "{} --> {}\n",
            format_srt_timestamp(c.start_s),
            format_srt_timestamp(c.end_s)
        ));
        out.push_str(&c.text);
        out.push('\n');
        if i + 1 < cues.len() {
            out.push('\n');
        }
    }
    out
}

pub(crate) async fn save_subtitle_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    cues: Vec<SubtitleCue>,
) -> Result<(), String> {
    let meta_path: String = db
        .with(|conn| {
            conn.query_row(
                "SELECT file_path FROM stage_outputs \
                  WHERE id=?1 AND output_type='audio_pack'",
                rusqlite::params![output_id],
                |r| r.get::<_, Option<String>>(0),
            )
            .map(|fp| fp.unwrap_or_default())
            .map_err(|e| anyhow::anyhow!(e))
        })
        .map_err(|e| e.to_string())?;

    if meta_path.is_empty() {
        return Err(format!("audio_pack output {} has no file_path", output_id));
    }

    let meta_pathbuf = std::path::PathBuf::from(&meta_path);
    let parent = meta_pathbuf
        .parent()
        .ok_or_else(|| format!("invalid meta path: {}", meta_path))?;
    let srt_str = parent.join("subtitles.srt").to_string_lossy().to_string();

    let abs = allowlisted_output_path_for_write(&srt_str, "stage3")?;
    let content = serialize_srt(&cues);
    write_no_symlink(&abs, content.as_bytes()).map_err(|e| e.to_string())?;

    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs SET user_edited=1 WHERE id=?1",
            rusqlite::params![output_id],
        )
        .map(|_| ())
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn save_subtitle_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    cues: Vec<SubtitleCue>,
) -> Result<(), String> {
    save_subtitle_edits_inner(db.inner(), output_id, cues).await
}

/// script.md 통째 write — Stage 2 textarea 통째 편집용. JSON path patch
/// (Stage 1 의 brief 인라인 편집) 와 달리 markdown content 전체를 받는다.
pub(crate) async fn save_script_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    content: String,
) -> Result<(), String> {
    let file_path: String = db
        .with(|conn| {
            conn.query_row(
                "SELECT file_path FROM stage_outputs
              WHERE id=?1 AND output_type='scriptwriter_script'",
                rusqlite::params![output_id],
                |r| r.get::<_, Option<String>>(0),
            )
            .map(|fp| fp.unwrap_or_default())
            .map_err(|e| anyhow::anyhow!(e))
        })
        .map_err(|e| e.to_string())?;

    if file_path.is_empty() {
        return Err(format!("script output {} has no file_path", output_id));
    }
    let abs = allowlisted_output_path_for_write(&file_path, "stage2")?;
    write_no_symlink(&abs, content.as_bytes()).map_err(|e| e.to_string())?;

    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs
                SET edited_data_json=?1, user_edited=1
              WHERE id=?2",
            rusqlite::params![content, output_id],
        )
        .map(|_| ())
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn save_script_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    content: String,
) -> Result<(), String> {
    save_script_edits_inner(db.inner(), output_id, content).await
}

pub(crate) async fn set_active_script_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        let belongs: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='scriptwriter_script'",
                rusqlite::params![output_id, stage_run_id],
                |r| r.get(0),
            )
            .map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!(
                "script output {} not found in stage_run {}",
                output_id,
                stage_run_id
            );
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='scriptwriter_script'",
            rusqlite::params![stage_run_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.execute(
            "UPDATE stage_outputs SET status='active' WHERE id=?1",
            rusqlite::params![output_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.commit().map_err(|e| anyhow::anyhow!(e))?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_active_script(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_script_inner(db.inner(), stage_run_id, output_id).await
}

pub(crate) async fn set_active_storyboard_inner(
    db: &crate::db::Db,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    db.with_mut(|conn| {
        let tx = conn.transaction().map_err(|e| anyhow::anyhow!(e))?;
        let belongs: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM stage_outputs
              WHERE id=?1 AND stage_run_id=?2 AND output_type='storyboard'",
                rusqlite::params![output_id, stage_run_id],
                |r| r.get(0),
            )
            .map_err(|e| anyhow::anyhow!(e))?;
        if belongs == 0 {
            anyhow::bail!(
                "storyboard output {} not found in stage_run {}",
                output_id,
                stage_run_id
            );
        }
        tx.execute(
            "UPDATE stage_outputs SET status='inactive'
              WHERE stage_run_id=?1 AND output_type='storyboard'",
            rusqlite::params![stage_run_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.execute(
            "UPDATE stage_outputs SET status='active' WHERE id=?1",
            rusqlite::params![output_id],
        )
        .map_err(|e| anyhow::anyhow!(e))?;
        tx.commit().map_err(|e| anyhow::anyhow!(e))?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_active_storyboard(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    stage_run_id: i64,
    output_id: i64,
) -> Result<(), String> {
    set_active_storyboard_inner(db.inner(), stage_run_id, output_id).await
}

pub(crate) async fn spawn_stage_run_inner(
    app: AppHandle,
    db: Arc<Db>,
    manager: Arc<RunManager>,
    input: SpawnStageRunInput,
) -> Result<i64, String> {
    let spec = stage_spawn_spec(&input.stage)?;
    let args = prepare_stage_args(&db, input.run_id, &input.stage, &input.args)?;
    let args_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    do_spawn(
        app,
        db,
        manager,
        input.run_id,
        &input.stage,
        spec.stage_order,
        spec.program,
        &args_refs,
        stage_env(input.run_id),
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn spawn_stage_run(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    input: SpawnStageRunInput,
) -> Result<i64, String> {
    spawn_stage_run_inner(app, db.inner().clone(), manager.inner().clone(), input).await
}

#[tauri::command]
/// 같은 stage_run 의 active brief (없으면 가장 최근 row) 의 video_proposal.target_length_seconds 추출.
/// 자연어 재생성 시 길이를 자동 이어받기 위해 사용.
pub(crate) fn current_brief_target_length_s(db: &crate::db::Db, stage_run_id: i64) -> Option<i64> {
    let json: Option<String> = db
        .with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT COALESCE(edited_data_json, original_data_json)
                   FROM stage_outputs
                  WHERE stage_run_id=?1 AND output_type='brief'
                  ORDER BY (status='active') DESC, id DESC
                  LIMIT 1",
            )?;
            let mut rows = stmt.query(rusqlite::params![stage_run_id])?;
            if let Some(row) = rows.next()? {
                Ok(Some(row.get::<_, String>(0)?))
            } else {
                Ok(None)
            }
        })
        .ok()
        .flatten();
    let v: serde_json::Value = serde_json::from_str(&json?).ok()?;
    v.get("video_proposal")?
        .get("target_length_seconds")?
        .as_i64()
}

#[tauri::command]
pub async fn regenerate_brief(
    app: AppHandle,
    db: State<'_, Arc<Db>>,
    manager: State<'_, Arc<RunManager>>,
    run_id: i64,
    benchmarker_stage_run_id: i64,
    stage0_json_path: String,
    instructions: String,
) -> Result<i64, String> {
    let suffix = next_brief_version_suffix(db.inner(), benchmarker_stage_run_id)?;
    let mut args = vec![
        stage0_json_path,
        "--skip-pass1".into(),
        "--regenerate-instructions".into(),
        instructions,
        "--brief-version-suffix".into(),
        suffix,
    ];
    // 길이 자동 이어받기 — 사용자가 instructions 에 길이 변경을 따로 안 적으면
    // 이전 brief 의 target_length_seconds 가 후보 영상 평균(보통 long-form 25분)
    // 으로 폭증하지 않도록 강제.
    if let Some(t) = current_brief_target_length_s(db.inner(), benchmarker_stage_run_id) {
        args.push("--target-length-s".into());
        args.push(t.to_string());
    }
    let input = SpawnStageRunInput {
        run_id,
        stage: "benchmarker".into(),
        args,
    };
    spawn_stage_run_inner(app, db.inner().clone(), manager.inner().clone(), input).await
}

#[tauri::command]
pub async fn cancel_stage_run(
    manager: State<'_, Arc<RunManager>>,
    stage_run_id: i64,
) -> Result<bool, String> {
    manager.cancel(stage_run_id).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_NAME_COUNTER: AtomicU64 = AtomicU64::new(0);

    #[test]
    fn make_slug_handles_korean_query() {
        // 한국어 글리프는 alphanumeric 이 아니라 '_' 로 치환되고 trailing '_' 가 남지 않음.
        let s = make_slug("AI 뉴스", 1715200000);
        assert!(s.starts_with("ai-_")); // "AI" -> "ai", " " -> "-", "뉴" -> "_", "스" -> "_"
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

    #[test]
    fn brief_id_from_json_reads_snake_case() {
        assert_eq!(
            brief_id_from_json(r#"{"brief_id":"brief-1"}"#),
            Some("brief-1".to_string())
        );
    }

    #[test]
    fn normalize_image_output_points_to_manifest() {
        let p = normalize_asset_path(
            "output/stage5/brief/scenes/scene_01.png".to_string(),
            "stage5",
        );
        assert!(p.ends_with("output/stage5/brief/manifest.json"));
    }

    #[test]
    fn normalize_audio_scene_output_points_to_meta() {
        let p = normalize_asset_path(
            "output/stage3/brief/scenes/scene_01.mp3".to_string(),
            "stage3",
        );
        assert!(p.ends_with("output/stage3/brief/meta.json"));
    }

    #[test]
    fn normalize_thumbnail_output_points_to_manifest() {
        let p = normalize_asset_path(
            "output/stage7/brief/thumbnails/thumbnail_v01_native.png".to_string(),
            "stage7",
        );
        assert!(p.ends_with("output/stage7/brief/manifest.json"));
    }

    #[test]
    fn stage_spawn_spec_is_backend_allowlisted() {
        let scraper = stage_spawn_spec("scraper").unwrap();
        assert_eq!(scraper.program, "yt-scraper");
        assert_eq!(scraper.stage_order, 1);

        let editor = stage_spawn_spec("editor").unwrap();
        assert_eq!(editor.program, "yt-editor");
        assert_eq!(editor.stage_order, 7);

        assert!(stage_spawn_spec("sh").is_err());
        assert!(stage_spawn_spec("../yt-scraper").is_err());
    }

    #[test]
    fn create_project_scraper_args_include_allowed_options() {
        let input = CreateProjectInput {
            title: "T".to_string(),
            query: "부자 되는 법".to_string(),
            channel_slug: None,
            scraper_options: Some(CreateProjectScraperOptions {
                days: Some(90),
                video_type: Some("long".to_string()),
                regions: Some(vec!["KR".to_string(), "JP".to_string()]),
                top: Some(40),
                min_views: Some(1_000),
                min_likes: Some(10),
                no_cache: Some(true),
                manual_urls: Some(vec![
                    "https://www.youtube.com/watch?v=0xAH1onGyi8".to_string(),
                    "https://youtu.be/e60cvOZr_vY".to_string(),
                ]),
            }),
        };

        let args = create_project_scraper_args(&input).unwrap();

        assert_eq!(
            args,
            vec![
                "부자 되는 법",
                "--days",
                "90",
                "--type",
                "long",
                "--region",
                "KR,JP",
                "--top",
                "40",
                "--min-views",
                "1000",
                "--min-likes",
                "10",
                "--no-cache",
                "--include-url",
                "https://www.youtube.com/watch?v=0xAH1onGyi8",
                "--include-url",
                "https://youtu.be/e60cvOZr_vY",
            ]
        );
    }

    #[test]
    fn insert_project_and_run_stores_default_channel_id() {
        let db = temp_db();
        let input = CreateProjectInput {
            title: "마음챕터 프로젝트".to_string(),
            query: "회피형 연락".to_string(),
            channel_slug: None,
            scraper_options: None,
        };

        db.with(|conn| {
            let (project_id, run_id) =
                insert_project_and_run(conn, &input, "project-default-channel", 1)?;
            let row: (String, String) = conn.query_row(
                "SELECT p.title, c.slug
                   FROM projects p
                   JOIN channels c ON c.id = p.channel_id
                  WHERE p.id = ?1",
                rusqlite::params![project_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            let run_project_id: i64 = conn.query_row(
                "SELECT project_id FROM runs WHERE id = ?1",
                rusqlite::params![run_id],
                |r| r.get(0),
            )?;
            assert_eq!(
                row,
                (
                    "마음챕터 프로젝트".to_string(),
                    DEFAULT_CHANNEL_SLUG.to_string()
                )
            );
            assert_eq!(run_project_id, project_id);
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn insert_channel_with_defaults_creates_resolvable_context() {
        let db = temp_db();
        let channel = CreateChannelInput {
            slug: "english_side".to_string(),
            display_name: "English Side".to_string(),
            platform_channel_id: Some("UC123".to_string()),
            audience: Some("English self-help viewers".to_string()),
            voice_tone: Some("direct and practical".to_string()),
            content_pillars: Some(vec!["relationships".to_string(), "career".to_string()]),
            avoid_patterns: Some(vec!["vague advice".to_string()]),
            title_role: Some("make the decision obvious".to_string()),
            thumbnail_role: Some("show the concrete tension".to_string()),
            intro_policy: Some("open with the practical dilemma".to_string()),
        };
        let project = CreateProjectInput {
            title: "English Project".to_string(),
            query: "dating advice".to_string(),
            channel_slug: Some("english_side".to_string()),
            scraper_options: None,
        };

        let run_id = db
            .with(|conn| {
                insert_channel_with_defaults(conn, &channel, "english_side", "English Side", 1)?;
                let (_, run_id) = insert_project_and_run(conn, &project, "english-project", 2)?;
                Ok(run_id)
            })
            .unwrap();

        let context = db
            .with(|conn| resolve_channel_context_for_run(conn, run_id))
            .unwrap();

        assert_eq!(context["channel"]["slug"].as_str(), Some("english_side"));
        assert_eq!(
            context["profile"]["voice"]["tone"].as_str(),
            Some("direct and practical")
        );
        assert!(context["profile"]["content_pillars"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v.as_str() == Some("relationships")));
    }

    #[test]
    fn update_channel_profile_row_changes_resolved_context() {
        let db = temp_db();
        let input = UpdateChannelProfileInput {
            slug: DEFAULT_CHANNEL_SLUG.to_string(),
            display_name: "마음챕터 리브랜딩".to_string(),
            platform_channel_id: Some("UC999".to_string()),
            audience: vec!["관계 회복을 원하는 시청자".to_string()],
            voice_tone: "따뜻하지만 단호한 톤".to_string(),
            voice_avoid: vec!["공포 조장".to_string()],
            content_pillars: vec!["연애".to_string(), "자존감".to_string()],
            avoid_patterns: vec!["과장된 약속".to_string()],
            title_role: "판단 기준을 선명하게 약속".to_string(),
            thumbnail_role: "갈등의 핵심 장면을 보여줌".to_string(),
            intro_policy: "첫 15초 안에 고민과 판단 기준을 제시".to_string(),
            retention_goal_avg_percentage: Some(42),
        };

        let profile = db
            .with(|conn| {
                update_channel_profile_row(conn, &input, DEFAULT_CHANNEL_SLUG, "마음챕터 리브랜딩")
            })
            .unwrap();

        assert_eq!(profile.display_name, "마음챕터 리브랜딩");
        assert_eq!(profile.platform_channel_id.as_deref(), Some("UC999"));
        assert_eq!(profile.voice_tone, "따뜻하지만 단호한 톤");
        assert_eq!(profile.content_pillars, vec!["연애", "자존감"]);

        let context = db
            .with(|conn| build_channel_context(conn, profile.id, Vec::new()))
            .unwrap();
        assert_eq!(
            context["profile"]["script_rules"]["retention_goal_avg_percentage"].as_i64(),
            Some(42)
        );
        assert_eq!(
            context["profile"]["packaging_rules"]["title_role"].as_str(),
            Some("판단 기준을 선명하게 약속")
        );
    }

    #[test]
    fn channel_context_resolver_merges_profile_and_latest_learning_state() {
        let db = temp_db();
        let input = CreateProjectInput {
            title: "T".to_string(),
            query: "모쏠".to_string(),
            channel_slug: None,
            scraper_options: None,
        };

        let run_id = db
            .with(|conn| {
                let (_, run_id) = insert_project_and_run(conn, &input, "project-context", 1)?;
                Ok(run_id)
            })
            .unwrap();

        let context = db
            .with(|conn| resolve_channel_context_for_run(conn, run_id))
            .unwrap();

        assert_eq!(
            context["channel"]["slug"].as_str(),
            Some(DEFAULT_CHANNEL_SLUG)
        );
        assert_eq!(
            context["profile"]["script_rules"]["retention_goal_avg_percentage"].as_i64(),
            Some(35)
        );
        assert!(context["learning_state"]["top_topics"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v.as_str() == Some("모쏠")));
    }

    #[test]
    fn channel_context_resolver_falls_back_for_legacy_project() {
        let db = temp_db();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, slug, title, query, created_at, updated_at)
                 VALUES (77, 'legacy-channel-null', 'Legacy', 'legacy', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at, project_id)
                 VALUES (88, 'legacy', 'completed', 1, 77)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let context = db
            .with(|conn| resolve_channel_context_for_run(conn, 88))
            .unwrap();

        assert_eq!(
            context["channel"]["slug"].as_str(),
            Some(DEFAULT_CHANNEL_SLUG)
        );
        assert!(context["warnings"][0]
            .as_str()
            .unwrap()
            .contains("project.channel_id is NULL"));
    }

    #[test]
    fn channel_context_resolver_rejects_invalid_profile_json() {
        let db = temp_db();
        db.with(|conn| {
            conn.execute(
                "UPDATE channel_profiles
                    SET voice_json = 'not-json'
                  WHERE channel_id = (SELECT id FROM channels WHERE slug = ?1)",
                rusqlite::params![DEFAULT_CHANNEL_SLUG],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at)
                 VALUES (99, 'no project', 'completed', 1)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let err = db
            .with(|conn| resolve_channel_context_for_run(conn, 99))
            .unwrap_err()
            .to_string();
        assert!(err.contains("voice_json"));
    }

    #[test]
    fn validate_scraper_args_allows_repeated_manual_urls() {
        let args = vec![
            "부자 되는 법".to_string(),
            "--include-url".to_string(),
            "https://www.youtube.com/watch?v=0xAH1onGyi8".to_string(),
            "--include-url".to_string(),
            "https://youtu.be/e60cvOZr_vY".to_string(),
            "--video-url".to_string(),
            "e60cvOZr_vY".to_string(),
        ];

        assert_eq!(
            validate_stage_args("scraper", &args).unwrap(),
            vec![
                "부자 되는 법",
                "--include-url",
                "https://www.youtube.com/watch?v=0xAH1onGyi8",
                "--include-url",
                "https://youtu.be/e60cvOZr_vY",
                "--include-url",
                "e60cvOZr_vY",
            ]
        );
    }

    #[test]
    fn validate_scraper_args_rejects_non_youtube_manual_url() {
        let args = vec![
            "부자 되는 법".to_string(),
            "--include-url".to_string(),
            "https://example.com/watch?v=0xAH1onGyi8".to_string(),
        ];

        assert!(validate_stage_args("scraper", &args).is_err());
    }

    #[test]
    fn youtube_watch_url_accepts_video_id_only() {
        assert_eq!(
            youtube_watch_url("e60cvOZr_vY").unwrap(),
            "https://www.youtube.com/watch?v=e60cvOZr_vY"
        );
        assert!(youtube_watch_url("https://evil.test/watch?v=e60cvOZr_vY").is_err());
        assert!(youtube_watch_url("../e60cvOZ").is_err());
    }

    #[test]
    fn recent_assets_are_filtered_by_project_id() {
        let db = temp_db();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, slug, title, query, created_at, updated_at)
                 VALUES (1, 'project-a', 'Project A', 'a', 1, 1),
                        (2, 'project-b', 'Project B', 'b', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at, project_id)
                 VALUES (10, 'a', 'completed', 1, 1),
                        (20, 'b', 'completed', 2, 2)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (100, 10, 'scriptwriter', 2, 'completed', 0, 1, 0),
                        (200, 20, 'scriptwriter', 2, 'completed', 0, 2, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES
                    (1000, 100, 'scriptwriter_script', '{\"brief_id\":\"a\"}', 'output/stage2/a/script.md', 'ready', 10),
                    (2000, 200, 'scriptwriter_script', '{\"brief_id\":\"b\"}', 'output/stage2/b/script.md', 'ready', 20)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let project_a = query_recent_assets(
            &db,
            "scriptwriter",
            SCRIPT_OUTPUT_TYPES,
            5,
            "stage2",
            Some(1),
        )
        .unwrap();
        let project_b = query_recent_assets(
            &db,
            "scriptwriter",
            SCRIPT_OUTPUT_TYPES,
            5,
            "stage2",
            Some(2),
        )
        .unwrap();

        assert_eq!(project_a[0].title, "Project A");
        assert_eq!(project_a[0].brief_id.as_deref(), Some("a"));
        assert!(project_a[0]
            .file_path
            .ends_with("output/stage2/a/script.md"));
        assert!(!project_a.iter().any(|row| row.run_id == 20));

        assert_eq!(project_b[0].title, "Project B");
        assert_eq!(project_b[0].brief_id.as_deref(), Some("b"));
        assert!(project_b[0]
            .file_path
            .ends_with("output/stage2/b/script.md"));
        assert!(!project_b.iter().any(|row| row.run_id == 10));
    }

    #[test]
    fn scoped_recent_assets_include_filesystem_fallback() {
        let db = temp_db();
        let name = unique_test_name("scoped_no_fallback");
        let fallback = write_output_file(&format!("stage4/{name}/storyboard.json"), "{}");

        let rows = query_recent_assets(&db, "storyboarder", &["storyboard"], 5, "stage4", Some(7))
            .unwrap();

        assert!(rows
            .iter()
            .any(|row| row.file_path == fallback.to_string_lossy()));
        let _ = std::fs::remove_dir_all(fallback.parent().unwrap());
    }

    #[test]
    fn recent_assets_dedupe_scene_outputs_before_limit() {
        let db = temp_db();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, slug, title, query, created_at, updated_at)
                 VALUES (1, 'project-a', 'Project A', 'a', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at, project_id)
                 VALUES (10, 'a', 'completed', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (100, 10, 'imager', 5, 'completed', 0, 1, 0),
                        (200, 10, 'imager', 5, 'completed', 0, 2, 0)",
                [],
            )?;
            for idx in 1..=8 {
                conn.execute(
                    "INSERT INTO stage_outputs
                        (id, stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (?1, 100, 'image', '{}', ?2, 'ready', ?3)",
                    rusqlite::params![
                        1000 + idx,
                        format!("output/stage5/a/scenes/scene_{idx:02}.png"),
                        100 + idx
                    ],
                )?;
            }
            conn.execute(
                "INSERT INTO stage_outputs
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (2001, 200, 'image', '{}', 'output/stage5/b/scenes/scene_01.png', 'ready', 10)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let rows =
            query_recent_assets(&db, "imager", IMAGE_OUTPUT_TYPES, 5, "stage5", Some(1)).unwrap();

        assert!(rows[0].file_path.ends_with("output/stage5/a/manifest.json"));
        assert!(rows[1].file_path.ends_with("output/stage5/b/manifest.json"));
        assert_eq!(
            rows.iter()
                .filter(|row| row.file_path.ends_with("output/stage5/a/manifest.json"))
                .count(),
            1
        );
    }

    #[test]
    fn recent_image_scene_outputs_include_manifest_snapshot() {
        let db = temp_db();
        let name = unique_test_name("image_snapshot");
        let manifest = write_output_file(
            &format!("stage5/{name}/manifest.json"),
            r#"{"brief_id":"brief-from-manifest","scene_count":1,"scenes":[{"scene_idx":1,"filename":"scenes/scene_01.png"}]}"#,
        );
        write_output_file(&format!("stage5/{name}/scenes/scene_01.png"), "png");
        db.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, slug, title, query, created_at, updated_at)
                 VALUES (1, 'project-a', 'Project A', 'a', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at, project_id)
                 VALUES (10, 'a', 'completed', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (100, 10, 'imager', 5, 'completed', 0, 1, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1000, 100, 'image', '{\"event\":\"output_saved\"}', ?1, 'ready', 10)",
                [format!("output/stage5/{name}/scenes/scene_01.png")],
            )?;
            Ok(())
        })
        .unwrap();

        let rows =
            query_recent_assets(&db, "imager", IMAGE_OUTPUT_TYPES, 5, "stage5", Some(1)).unwrap();

        assert_eq!(rows[0].brief_id.as_deref(), Some("brief-from-manifest"));
        assert!(rows[0].file_path.ends_with("manifest.json"));
        assert!(rows[0].meta_json.contains("\"scene_count\":1"));
        let _ = std::fs::remove_dir_all(manifest.parent().unwrap());
    }

    #[test]
    fn recent_thumbnail_outputs_include_merged_text_snapshot() {
        let db = temp_db();
        let name = unique_test_name("thumbnail_snapshot");
        let manifest = write_output_file(
            &format!("stage7/{name}/manifest.json"),
            r#"{"brief_id":"brief-thumb","thumbnails":[{"variant_idx":1,"filename":"thumbnail_v01_native.png"}],"text_candidates":{"from_cache":false}}"#,
        );
        write_output_file(
            &format!("stage7/{name}/text_candidates.json"),
            r#"{"brief_id":"brief-thumb","main_text":["메인"],"sub_label":["보조"]}"#,
        );
        write_output_file(
            &format!("stage7/{name}/thumbnails/thumbnail_v01_native.png"),
            "png",
        );
        db.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, slug, title, query, created_at, updated_at)
                 VALUES (1, 'project-a', 'Project A', 'a', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at, project_id)
                 VALUES (10, 'a', 'completed', 1, 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
                 VALUES (100, 10, 'thumbnailer', 8, 'completed', 0, 1, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                    (id, stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1000, 100, 'thumbnail', '{\"event\":\"output_saved\"}', ?1, 'ready', 10)",
                [format!("output/stage7/{name}/thumbnails/thumbnail_v01_native.png")],
            )?;
            Ok(())
        })
        .unwrap();

        let rows = query_recent_assets(
            &db,
            "thumbnailer",
            THUMBNAIL_OUTPUT_TYPES,
            5,
            "stage7",
            Some(1),
        )
        .unwrap();

        assert_eq!(rows[0].brief_id.as_deref(), Some("brief-thumb"));
        assert!(rows[0].file_path.ends_with("manifest.json"));
        assert!(rows[0].meta_json.contains("\"main_text\":[\"메인\"]"));
        let _ = std::fs::remove_dir_all(manifest.parent().unwrap());
    }

    fn temp_db() -> Arc<Db> {
        let path = std::env::temp_dir().join(format!("{}.db", unique_test_name("yt_cmd_test")));
        Arc::new(Db::open(&path).unwrap())
    }

    fn unique_test_name(prefix: &str) -> String {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = TEST_NAME_COUNTER.fetch_add(1, Ordering::Relaxed);
        format!("{}_{}_{}_{}", prefix, std::process::id(), nanos, seq)
    }

    fn write_output_file(relative: &str, content: &str) -> PathBuf {
        let path = repo_root().unwrap().join("output").join(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, content).unwrap();
        path
    }

    fn create_output_dir(relative: &str) -> PathBuf {
        let path = repo_root().unwrap().join("output").join(relative);
        std::fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn spawn_args_reject_path_control_flags() {
        let scraper_args = vec![
            "AI 뉴스".to_string(),
            "--output".to_string(),
            "/Users/kyle/.ssh".to_string(),
        ];
        assert!(validate_stage_args("scraper", &scraper_args)
            .unwrap_err()
            .contains("flag not allowed"));

        let name = unique_test_name("spawn_args_reject");
        let brief = write_output_file(&format!("stage1/{name}/brief.json"), "{}");
        let script = write_output_file(&format!("stage2/{name}/script.md"), "# script\n");
        let thumbnail_args = vec![
            brief.to_string_lossy().to_string(),
            script.to_string_lossy().to_string(),
            "--cache-db".to_string(),
            "/Users/kyle/.ssh/known_hosts".to_string(),
        ];
        assert!(validate_stage_args("thumbnailer", &thumbnail_args)
            .unwrap_err()
            .contains("flag not allowed"));

        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage1").join(&name));
        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage2").join(&name));
    }

    #[test]
    fn spawn_args_accept_only_canonical_output_inputs() {
        let name = unique_test_name("spawn_args_accept");
        let stage0 = write_output_file(&format!("{name}.json"), r#"{"candidates":[]}"#);
        let stage3_dir = create_output_dir(&format!("stage3/{name}"));
        let stage5_dir = create_output_dir(&format!("stage5/{name}"));
        let context = write_output_file(
            &format!("channel_contexts/{name}.json"),
            r#"{"schema_version":1}"#,
        );

        let benchmarker_args = vec![
            stage0.to_string_lossy().to_string(),
            "--top".to_string(),
            "5".to_string(),
            "--with-comments".to_string(),
            "--channel".to_string(),
            "maeumchapter".to_string(),
            "--channel-context".to_string(),
            context.to_string_lossy().to_string(),
        ];
        let accepted = validate_stage_args("benchmarker", &benchmarker_args).unwrap();
        assert_eq!(
            accepted[0],
            stage0.canonicalize().unwrap().to_string_lossy().to_string()
        );
        assert!(accepted.iter().any(|a| a == "--channel-context"));

        // 자연어 재생성 두 flag 도 통과
        let regenerate_args = vec![
            stage0.to_string_lossy().to_string(),
            "--skip-pass1".to_string(),
            "--regenerate-instructions".to_string(),
            "hook 좀 더 도발적으로".to_string(),
            "--brief-version-suffix".to_string(),
            "v2".to_string(),
        ];
        let accepted = validate_stage_args("benchmarker", &regenerate_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--regenerate-instructions"));
        assert!(accepted.iter().any(|a| a == "v2"));

        // 빈 instructions 거부
        let empty_instr = vec![
            stage0.to_string_lossy().to_string(),
            "--skip-pass1".to_string(),
            "--regenerate-instructions".to_string(),
            "".to_string(),
        ];
        assert!(validate_stage_args("benchmarker", &empty_instr).is_err());

        // 위험한 suffix 거부
        let bad_suffix = vec![
            stage0.to_string_lossy().to_string(),
            "--skip-pass1".to_string(),
            "--brief-version-suffix".to_string(),
            "../etc".to_string(),
        ];
        assert!(validate_stage_args("benchmarker", &bad_suffix).is_err());

        let editor_args = vec![
            stage5_dir.to_string_lossy().to_string(),
            "--stage3-dir".to_string(),
            stage3_dir.to_string_lossy().to_string(),
            "--aspect".to_string(),
            "9:16".to_string(),
            "--quality".to_string(),
            "draft".to_string(),
            "--fps".to_string(),
            "30".to_string(),
        ];
        let accepted = validate_stage_args("editor", &editor_args).unwrap();
        assert_eq!(
            accepted[0],
            stage5_dir
                .canonicalize()
                .unwrap()
                .to_string_lossy()
                .to_string()
        );
        assert_eq!(
            accepted[2],
            stage3_dir
                .canonicalize()
                .unwrap()
                .to_string_lossy()
                .to_string()
        );

        // scriptwriter 자연어 재생성 flag — 새 케이스
        let brief_in_stage1 = write_output_file(&format!("stage1/{name}/brief.json"), "{}");
        let script_regenerate_args = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            "--regenerate-instructions".to_string(),
            "톤 캐주얼".to_string(),
            "--script-version-suffix".to_string(),
            "v2".to_string(),
            "--channel-context".to_string(),
            context.to_string_lossy().to_string(),
        ];
        let accepted = validate_stage_args("scriptwriter", &script_regenerate_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--regenerate-instructions"));
        assert!(accepted.iter().any(|a| a == "v2"));
        assert!(accepted.iter().any(|a| a == "--channel-context"));

        let script_target_length_args = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            "--target-length-s".to_string(),
            "180".to_string(),
        ];
        let accepted = validate_stage_args("scriptwriter", &script_target_length_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--target-length-s"));
        assert!(accepted.iter().any(|a| a == "180"));

        let script_in_stage2 = write_output_file(&format!("stage2/{name}/script.md"), "# T\n");
        let tts_cache_args = vec![
            script_in_stage2.to_string_lossy().to_string(),
            "--no-tts-cache".to_string(),
            "--no-align-cache".to_string(),
        ];
        let accepted = validate_stage_args("tts", &tts_cache_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--no-tts-cache"));
        assert!(accepted.iter().any(|a| a == "--no-align-cache"));

        let storyboard_in_stage4 = write_output_file(
            &format!("stage4/{name}/storyboard.json"),
            r#"{"scenes":[]}"#,
        );
        let manual_png = std::env::temp_dir().join(format!("{name}_manual.png"));
        std::fs::write(&manual_png, b"not a real png").unwrap();
        let imager_import_args = vec![
            storyboard_in_stage4.to_string_lossy().to_string(),
            "--import-image".to_string(),
            manual_png.to_string_lossy().to_string(),
            "--import-image".to_string(),
            format!("2={}", manual_png.to_string_lossy()),
        ];
        let accepted = validate_stage_args("imager", &imager_import_args).unwrap();
        assert_eq!(
            accepted.iter().filter(|a| *a == "--import-image").count(),
            2
        );
        assert!(accepted.iter().any(|a| a.starts_with("2=")));
        let imager_api_args = vec![
            storyboard_in_stage4.to_string_lossy().to_string(),
            "--quality".to_string(),
            "medium".to_string(),
        ];
        assert!(validate_stage_args("imager", &imager_api_args)
            .unwrap_err()
            .contains("OpenAI API image generation is disabled"));

        let thumbnail_args = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            script_in_stage2.to_string_lossy().to_string(),
            "--variants".to_string(),
            "3".to_string(),
            "--channel".to_string(),
            "maeumchapter".to_string(),
            "--channel-context".to_string(),
            context.to_string_lossy().to_string(),
        ];
        let accepted = validate_stage_args("thumbnailer", &thumbnail_args).unwrap();
        assert!(accepted.iter().any(|a| a == "--channel"));
        assert!(accepted.iter().any(|a| a == "--channel-context"));

        // suffix 가 path traversal 이면 거부
        let bad_suffix = vec![
            brief_in_stage1.to_string_lossy().to_string(),
            "--script-version-suffix".to_string(),
            "../etc".to_string(),
        ];
        assert!(validate_stage_args("scriptwriter", &bad_suffix).is_err());

        let _ = std::fs::remove_file(stage0);
        let _ = std::fs::remove_file(context);
        let _ = std::fs::remove_file(manual_png);
        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage1").join(&name));
        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage2").join(&name));
        let _ = std::fs::remove_dir_all(stage3_dir);
        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage4").join(&name));
        let _ = std::fs::remove_dir_all(stage5_dir);
    }

    #[test]
    fn prepare_stage_args_injects_channel_context_snapshot() {
        let db = temp_db();
        let name = unique_test_name("inject_context");
        let stage0 = write_output_file(&format!("{name}.json"), r#"{"candidates":[]}"#);
        let input = CreateProjectInput {
            title: "T".to_string(),
            query: "회피형".to_string(),
            channel_slug: None,
            scraper_options: None,
        };
        let run_id = db
            .with(|conn| {
                let (_, run_id) = insert_project_and_run(conn, &input, &name, 1)?;
                Ok(run_id)
            })
            .unwrap();

        let args = vec![stage0.to_string_lossy().to_string()];
        let prepared = prepare_stage_args(&db, run_id, "benchmarker", &args).unwrap();

        let context_index = prepared
            .iter()
            .position(|a| a == "--channel-context")
            .expect("channel context flag");
        let context_path = PathBuf::from(&prepared[context_index + 1]);
        assert!(context_path.ends_with(format!("run_{run_id}_benchmarker.json")));
        let payload = std::fs::read_to_string(&context_path).unwrap();
        assert!(payload.contains(DEFAULT_CHANNEL_SLUG));

        let _ = std::fs::remove_file(stage0);
        let _ = std::fs::remove_file(context_path);
    }

    #[test]
    fn prepare_stage_args_adds_script_suffix_when_run_has_existing_script() {
        let db = temp_db();
        let name = unique_test_name("script_suffix_run");
        let brief = write_output_file(&format!("stage1/{name}/brief_v2.json"), "{}");
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at)
                 VALUES (10, 'keyword', 'completed', 1)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs (id, run_id, stage, stage_order, status)
                 VALUES (900, 10, 'scriptwriter', 3, 'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs
                   (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES
                   (900, 'scriptwriter_script', '{}', 'output/stage2/x/script.md', 'inactive', 1),
                   (900, 'scriptwriter_script', '{}', 'output/stage2/x/script_v2.md', 'active', 2)",
                [],
            )?;
            Ok(())
        })
        .unwrap();

        let args = vec![
            brief.to_string_lossy().to_string(),
            "--strategy".to_string(),
            "oneshot".to_string(),
        ];
        let prepared = prepare_stage_args(&db, 10, "scriptwriter", &args).unwrap();

        assert!(prepared
            .windows(2)
            .any(|pair| pair == ["--script-version-suffix", "v3"]));

        let _ = std::fs::remove_dir_all(repo_root().unwrap().join("output/stage1").join(&name));
    }

    #[test]
    fn spawn_args_reject_output_path_traversal() {
        let outside = std::env::temp_dir().join(format!("{}.json", unique_test_name("outside")));
        std::fs::write(&outside, "{}").unwrap();
        let args = vec![outside.to_string_lossy().to_string()];

        assert!(validate_stage_args("scriptwriter", &args)
            .unwrap_err()
            .contains("path outside output/stage1"));

        let _ = std::fs::remove_file(outside);
    }

    #[test]
    fn thumbnail_pack_json_merges_text_candidates_file() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("yt_thumb_pack_{}_{}", std::process::id(), nanos));
        std::fs::create_dir_all(&root).unwrap();
        let manifest_path = root.join("manifest.json");
        std::fs::write(
            &manifest_path,
            r#"{"brief_id":"brief-1","text_candidates":{"from_cache":false},"thumbnails":[]}"#,
        )
        .unwrap();
        std::fs::write(
            root.join("text_candidates.json"),
            r#"{"brief_id":"brief-1","main_text":["폭락"],"sub_label":["3분 요약"]}"#,
        )
        .unwrap();

        let merged = thumbnail_pack_json(&manifest_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&merged).unwrap();

        assert_eq!(parsed["text_candidates"]["main_text"][0], "폭락");
        assert_eq!(parsed["text_candidates"]["sub_label"][0], "3분 요약");
    }

    #[cfg(unix)]
    #[test]
    fn thumbnail_pack_json_refuses_symlinked_text_candidates() {
        let root = std::env::temp_dir().join(unique_test_name("yt_thumb_symlink"));
        std::fs::create_dir_all(&root).unwrap();
        let manifest_path = root.join("manifest.json");
        std::fs::write(
            &manifest_path,
            r#"{"brief_id":"brief-1","text_candidates":{"from_cache":false},"thumbnails":[]}"#,
        )
        .unwrap();
        let secret_path = root.join("secret.json");
        std::fs::write(&secret_path, r#"{"main_text":["secret"]}"#).unwrap();
        std::os::unix::fs::symlink(&secret_path, root.join("text_candidates.json")).unwrap();

        let merged = thumbnail_pack_json(&manifest_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&merged).unwrap();

        assert_eq!(parsed["text_candidates"]["from_cache"], false);
        assert!(parsed["text_candidates"]["main_text"].is_null());

        let _ = std::fs::remove_dir_all(root);
    }
}

#[cfg(test)]
mod brief_edits_tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Arc;
    use std::time::{SystemTime, UNIX_EPOCH};

    static BRIEF_TEST_COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_test_dir(label: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let mut p = std::env::temp_dir();
        p.push(format!(
            "yt_brief_{label}_{}_{}_{}",
            std::process::id(),
            nanos,
            seq
        ));
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    fn temp_db_with_brief_in_stage1(
        content: &str,
    ) -> (Arc<crate::db::Db>, std::path::PathBuf, i64) {
        // repo_root()/output/stage1/<unique>/brief.json 형태로 만든다
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_brief_test_{}_{}", nanos, seq);

        let stage1_root = repo_root()
            .unwrap()
            .join("output")
            .join("stage1")
            .join(&unique);
        std::fs::create_dir_all(&stage1_root).unwrap();
        let brief_path = stage1_root.join("brief.json");
        std::fs::write(&brief_path, content).unwrap();

        // db 는 별도 임시 디렉토리에
        let db_dir = temp_test_dir("db");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());
        let brief_id: i64 = db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs (keyword, status, started_at) VALUES ('q', 'completed', 1)",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1, 'benchmarker', 1, 'completed')",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'brief', ?1, ?2, 'active', 1)",
                    rusqlite::params![content, brief_path.to_str().unwrap()],
                )?;
                Ok(conn.last_insert_rowid())
            })
            .unwrap();

        (db, brief_path, brief_id)
    }

    // ── patch_json_at_path unit tests ──────────────────────────────────────

    #[test]
    fn patch_simple_field() {
        let mut v = json!({"a": "old"});
        patch_json_at_path(&mut v, "a", json!("new")).unwrap();
        assert_eq!(v, json!({"a": "new"}));
    }

    #[test]
    fn patch_nested_field() {
        let mut v = json!({"video_proposal": {"title_primary": "old"}});
        patch_json_at_path(&mut v, "video_proposal.title_primary", json!("new")).unwrap();
        assert_eq!(v["video_proposal"]["title_primary"], json!("new"));
    }

    #[test]
    fn patch_array_index() {
        let mut v = json!({"alts": ["a", "b", "c"]});
        patch_json_at_path(&mut v, "alts[1]", json!("B")).unwrap();
        assert_eq!(v, json!({"alts": ["a", "B", "c"]}));
    }

    #[test]
    fn patch_nested_array_object() {
        let mut v = json!({"structure": [
            {"section": "Hook", "content": "old"},
            {"section": "Body", "content": "x"},
        ]});
        patch_json_at_path(&mut v, "structure[0].content", json!("new")).unwrap();
        assert_eq!(v["structure"][0]["content"], json!("new"));
        assert_eq!(v["structure"][1]["content"], json!("x"));
    }

    #[test]
    fn patch_unknown_field_errors() {
        let mut v = json!({"a": 1});
        let err = patch_json_at_path(&mut v, "b.c", json!("x")).unwrap_err();
        assert!(err.to_string().contains("path"));
    }

    #[test]
    fn patch_array_index_out_of_range_errors() {
        let mut v = json!({"a": ["x"]});
        let err = patch_json_at_path(&mut v, "a[5]", json!("y")).unwrap_err();
        assert!(err.to_string().contains("index"));
    }

    // ── save_brief_edits integration test ─────────────────────────────────

    #[test]
    fn save_brief_edits_patches_file_and_db() {
        let (db, brief_path, brief_id) = temp_db_with_brief_in_stage1(
            r#"{"video_proposal":{"title_primary":"old","title_alternatives":[]}}"#,
        );

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            save_brief_edits_inner(
                &db,
                brief_id,
                "video_proposal.title_primary".into(),
                serde_json::Value::String("new".into()),
            )
            .await
            .unwrap();
        });

        // 파일 patch 검증
        let on_disk: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&brief_path).unwrap()).unwrap();
        assert_eq!(on_disk["video_proposal"]["title_primary"], "new");

        // DB row 검증
        let (edited_json, user_edited): (Option<String>, i64) = db
            .with(|conn| {
                conn.query_row(
                    "SELECT edited_data_json, user_edited FROM stage_outputs WHERE id=?1",
                    rusqlite::params![brief_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        let edited: serde_json::Value = serde_json::from_str(&edited_json.unwrap()).unwrap();
        assert_eq!(edited["video_proposal"]["title_primary"], "new");
        assert_eq!(user_edited, 1);

        // cleanup
        let _ = std::fs::remove_dir_all(brief_path.parent().unwrap());
    }

    // ── set_active_brief tests ────────────────────────────────────────────

    #[test]
    fn set_active_brief_single_active_invariant() {
        let dir = temp_test_dir("set_active");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());

        // run + stage_run + 3개 brief row (둘은 active, 하나는 inactive 로 시작 — 비정상 상태)
        let (sr, ids): (i64, Vec<i64>) = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            )?;
            let sr = conn.last_insert_rowid();
            let mut ids = vec![];
            for (status, body) in [("active", "{}"), ("active", "{}"), ("inactive", "{}")] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                     VALUES (?1, 'brief', ?2, ?3, 1)",
                    rusqlite::params![sr, body, status],
                )?;
                ids.push(conn.last_insert_rowid());
            }
            Ok((sr, ids))
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(super::set_active_brief_inner(&db, sr, ids[1]))
            .unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs WHERE stage_run_id=?1 AND output_type='brief' ORDER BY id"
            )?;
            let rows = stmt.query_map(rusqlite::params![sr], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();

        assert_eq!(
            statuses,
            vec![
                (ids[0], "inactive".into()),
                (ids[1], "active".into()),
                (ids[2], "inactive".into()),
            ]
        );
    }

    #[test]
    fn set_active_brief_unknown_id_errors() {
        let dir = temp_test_dir("set_active_err");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        let rt = tokio::runtime::Runtime::new().unwrap();
        let res = rt.block_on(super::set_active_brief_inner(&db, 999, 999));
        assert!(res.is_err());
    }

    #[test]
    fn next_brief_version_suffix_increments() {
        let dir = temp_test_dir("next_v_inc");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());

        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            )?;
            for fp in ["/x/brief.json", "/x/brief_v2.json"] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'brief', '{}', ?1, 'inactive', 1)",
                    rusqlite::params![fp],
                )?;
            }
            Ok(())
        }).unwrap();

        let s = super::next_brief_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v3");
    }

    #[test]
    fn next_brief_version_suffix_first_regenerate_returns_v2() {
        let dir = temp_test_dir("next_v_first");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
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

        let s = super::next_brief_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v2");
    }

    #[test]
    fn current_brief_target_length_s_reads_active() {
        let dir = temp_test_dir("target_len_active");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                 VALUES (1, 'brief', ?1, 'inactive', 1)",
                rusqlite::params![r#"{"video_proposal":{"target_length_seconds":1500}}"#],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                 VALUES (1, 'brief', ?1, 'active', 2)",
                rusqlite::params![r#"{"video_proposal":{"target_length_seconds":180}}"#],
            )?;
            Ok(())
        }).unwrap();

        // active row 의 180 이 우선
        assert_eq!(super::current_brief_target_length_s(&db, 1), Some(180));
    }

    #[test]
    fn current_brief_target_length_s_falls_back_to_latest_when_no_active() {
        let dir = temp_test_dir("target_len_fallback");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'benchmarker',1,'completed')",
                [],
            )?;
            // 둘 다 'ready' (레거시) — fallback 으로 가장 최근 (id 큰) row 채택
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                 VALUES (1, 'brief', ?1, 'ready', 1)",
                rusqlite::params![r#"{"video_proposal":{"target_length_seconds":300}}"#],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                 VALUES (1, 'brief', ?1, 'ready', 2)",
                rusqlite::params![r#"{"video_proposal":{"target_length_seconds":240}}"#],
            )?;
            Ok(())
        }).unwrap();
        assert_eq!(super::current_brief_target_length_s(&db, 1), Some(240));
    }

    #[test]
    fn current_brief_target_length_s_none_when_no_brief() {
        let dir = temp_test_dir("target_len_empty");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        assert_eq!(super::current_brief_target_length_s(&db, 999), None);
    }

    // ── next_script_version_suffix tests ─────────────────────────────────

    #[test]
    fn next_script_version_suffix_increments() {
        let dir = temp_test_dir("next_script_inc");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            for fp in ["/x/script.md", "/x/script_v2.md"] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'scriptwriter_script', '{}', ?1, 'inactive', 1)",
                    rusqlite::params![fp],
                )?;
            }
            Ok(())
        }).unwrap();
        let s = super::next_script_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v3");
    }

    #[test]
    fn next_script_version_suffix_first_regenerate_returns_v2() {
        let dir = temp_test_dir("next_script_first");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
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
        let s = super::next_script_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v2");
    }

    // ── save_script_edits tests ───────────────────────────────────────────

    fn temp_db_with_script_in_stage2(
        content: &str,
    ) -> (Arc<crate::db::Db>, std::path::PathBuf, i64) {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_script_test_{}_{}", nanos, seq);

        let stage2_root = super::repo_root()
            .unwrap()
            .join("output")
            .join("stage2")
            .join(&unique);
        std::fs::create_dir_all(&stage2_root).unwrap();
        let script_path = stage2_root.join("script.md");
        std::fs::write(&script_path, content).unwrap();

        let db_dir = temp_test_dir("script_db");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());
        let script_id: i64 = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q', 'completed', 1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1, 'scriptwriter', 2, 'completed')", [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'scriptwriter_script', ?1, ?2, 'active', 1)",
                rusqlite::params![content, script_path.to_str().unwrap()],
            )?;
            Ok(conn.last_insert_rowid())
        }).unwrap();
        (db, script_path, script_id)
    }

    #[test]
    fn save_script_edits_writes_file_and_db() {
        let (db, script_path, sid) =
            temp_db_with_script_in_stage2("# old\n\n## Scene 1\n\nold body\n");
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_script_edits_inner(&db, sid, "# new\n\n## Scene 1\n\nnew body\n".into())
                .await
                .unwrap();
        });

        assert!(std::fs::read_to_string(&script_path)
            .unwrap()
            .contains("new body"));

        let (edited, user_edited): (Option<String>, i64) = db
            .with(|conn| {
                conn.query_row(
                    "SELECT edited_data_json, user_edited FROM stage_outputs WHERE id=?1",
                    rusqlite::params![sid],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert!(edited.unwrap().contains("new body"));
        assert_eq!(user_edited, 1);

        let _ = std::fs::remove_dir_all(script_path.parent().unwrap());
    }

    // ── set_active_script tests ───────────────────────────────────────────

    #[test]
    fn set_active_script_single_active_invariant() {
        let dir = temp_test_dir("set_active_script");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        let (sr, ids): (i64, Vec<i64>) = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'scriptwriter',2,'completed')",
                [],
            )?;
            let sr = conn.last_insert_rowid();
            let mut ids = vec![];
            for (status, body) in [("active", "x"), ("active", "y"), ("inactive", "z")] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                     VALUES (?1, 'scriptwriter_script', ?2, ?3, 1)",
                    rusqlite::params![sr, body, status],
                )?;
                ids.push(conn.last_insert_rowid());
            }
            Ok((sr, ids))
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(super::set_active_script_inner(&db, sr, ids[1]))
            .unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs WHERE stage_run_id=?1 AND output_type='scriptwriter_script' ORDER BY id"
            )?;
            let rows = stmt.query_map(rusqlite::params![sr], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();

        assert_eq!(
            statuses,
            vec![
                (ids[0], "inactive".into()),
                (ids[1], "active".into()),
                (ids[2], "inactive".into()),
            ]
        );
    }

    // ── save_subtitle_edits tests ─────────────────────────────────────────

    #[test]
    fn serialize_srt_produces_standard_format() {
        let cues = vec![
            super::SubtitleCue {
                index: 1,
                start_s: 0.5,
                end_s: 1.75,
                text: "안녕".into(),
            },
            super::SubtitleCue {
                index: 2,
                start_s: 1.75,
                end_s: 3.0,
                text: "여러분".into(),
            },
        ];
        let got = super::serialize_srt(&cues);
        assert_eq!(
            got,
            "1\n00:00:00,500 --> 00:00:01,750\n안녕\n\n\
             2\n00:00:01,750 --> 00:00:03,000\n여러분\n"
        );
    }

    #[test]
    fn serialize_srt_handles_multi_line_text() {
        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "first line\nsecond line".into(),
        }];
        let got = super::serialize_srt(&cues);
        assert_eq!(
            got,
            "1\n00:00:00,000 --> 00:00:01,000\nfirst line\nsecond line\n"
        );
    }

    fn temp_db_with_audio_pack_in_stage3(
        srt_content: &str,
    ) -> (Arc<crate::db::Db>, std::path::PathBuf, i64) {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_audio_test_{}_{}", nanos, seq);

        let stage3_root = super::repo_root()
            .unwrap()
            .join("output")
            .join("stage3")
            .join(&unique);
        std::fs::create_dir_all(&stage3_root).unwrap();
        let meta_path = stage3_root.join("meta.json");
        std::fs::write(&meta_path, "{}").unwrap();
        let srt_path = stage3_root.join("subtitles.srt");
        std::fs::write(&srt_path, srt_content).unwrap();

        let db_dir = temp_test_dir("audio_db");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());
        let oid: i64 = db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_runs (run_id, stage, stage_order, status) \
                     VALUES (1,'tts',3,'completed')",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                     VALUES (1, 'audio_pack', '{}', ?1, 'active', 1)",
                    rusqlite::params![meta_path.to_str().unwrap()],
                )?;
                Ok(conn.last_insert_rowid())
            })
            .unwrap();
        (db, srt_path, oid)
    }

    #[test]
    fn save_subtitle_edits_writes_srt_and_flags_db() {
        let (db, srt_path, oid) =
            temp_db_with_audio_pack_in_stage3("1\n00:00:00,000 --> 00:00:01,000\nold\n");
        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "new".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_subtitle_edits_inner(&db, oid, cues)
                .await
                .unwrap();
        });

        let srt = std::fs::read_to_string(&srt_path).unwrap();
        assert!(srt.contains("new"));
        assert!(!srt.contains("old"));

        let user_edited: i64 = db
            .with(|conn| {
                conn.query_row(
                    "SELECT user_edited FROM stage_outputs WHERE id=?1",
                    rusqlite::params![oid],
                    |r| r.get(0),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert_eq!(user_edited, 1);

        let _ = std::fs::remove_dir_all(srt_path.parent().unwrap());
    }

    #[test]
    fn save_subtitle_edits_rejects_path_outside_stage3() {
        let db_dir = temp_test_dir("audio_db_traverse");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());

        // file_path 가 output/stage3 밖을 가리킴 → traversal
        let attacker_path = "/tmp/not_in_output/meta.json";
        let oid: i64 = db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_runs (run_id, stage, stage_order, status) \
                     VALUES (1,'tts',3,'completed')",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                     VALUES (1, 'audio_pack', '{}', ?1, 'active', 1)",
                    rusqlite::params![attacker_path],
                )?;
                Ok(conn.last_insert_rowid())
            })
            .unwrap();

        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "x".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        let result = rt.block_on(async { super::save_subtitle_edits_inner(&db, oid, cues).await });

        assert!(result.is_err());
        let err = result.unwrap_err();
        assert!(
            err.contains("path outside output/stage3") || err.contains("No such file"),
            "expected path traversal error, got: {err}"
        );
    }

    #[test]
    fn save_subtitle_edits_preserves_edited_data_json() {
        let (db, srt_path, oid) =
            temp_db_with_audio_pack_in_stage3("1\n00:00:00,000 --> 00:00:01,000\nold\n");

        // 기존 edited_data_json 에 임의 값 미리 박아둠
        db.with(|conn| {
            conn.execute(
                "UPDATE stage_outputs SET edited_data_json='{\"keep\":\"this\"}' WHERE id=?1",
                rusqlite::params![oid],
            )
            .map(|_| ())
            .map_err(|e| anyhow::anyhow!(e))
        })
        .unwrap();

        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "new".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_subtitle_edits_inner(&db, oid, cues)
                .await
                .unwrap();
        });

        let edited: Option<String> = db
            .with(|conn| {
                conn.query_row(
                    "SELECT edited_data_json FROM stage_outputs WHERE id=?1",
                    rusqlite::params![oid],
                    |r| r.get(0),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert_eq!(edited.as_deref(), Some("{\"keep\":\"this\"}"));

        let _ = std::fs::remove_dir_all(srt_path.parent().unwrap());
    }

    #[test]
    fn subtitle_cue_deserializes_from_snake_case_json() {
        // Frontend (api/commands.ts) 가 snake_case 로 보내므로 serde 가 그대로
        // 받아야 한다. 과거 #[serde(rename_all = "camelCase")] 가 박혀 있어
        // 실 IPC 호출 시 missing field 로 실패했던 회귀를 잠금.
        let json = r#"{"index":1,"start_s":0.5,"end_s":1.75,"text":"hi"}"#;
        let cue: super::SubtitleCue =
            serde_json::from_str(json).expect("snake_case JSON 이 deserialize 되어야 한다");
        assert_eq!(cue.index, 1);
        assert_eq!(cue.start_s, 0.5);
        assert_eq!(cue.end_s, 1.75);
        assert_eq!(cue.text, "hi");
    }

    // ── validate_storyboarder_args 새 flag 테스트 ─────────────────────────

    #[test]
    fn validate_storyboarder_accepts_new_flags() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_storyboard_flags_{}_{}", nanos, seq);
        let script_dir = repo_root()
            .unwrap()
            .join("output")
            .join("stage2")
            .join(&unique);
        std::fs::create_dir_all(&script_dir).unwrap();
        let script = script_dir.join("script.md");
        std::fs::write(&script, "# script\n").unwrap();

        // --regenerate-instructions 허용
        let args = vec![
            script.to_string_lossy().to_string(),
            "--regenerate-instructions".to_string(),
            "장면 더 역동적으로".to_string(),
        ];
        let accepted = super::validate_storyboarder_args(&args).unwrap();
        assert!(accepted.iter().any(|a| a == "--regenerate-instructions"));
        assert!(accepted.iter().any(|a| a == "장면 더 역동적으로"));

        // --storyboard-version-suffix 허용
        let args2 = vec![
            script.to_string_lossy().to_string(),
            "--storyboard-version-suffix".to_string(),
            "v2".to_string(),
        ];
        let accepted2 = super::validate_storyboarder_args(&args2).unwrap();
        assert!(accepted2.iter().any(|a| a == "v2"));

        // 빈 instructions 거부
        let empty_instr = vec![
            script.to_string_lossy().to_string(),
            "--regenerate-instructions".to_string(),
            "".to_string(),
        ];
        assert!(super::validate_storyboarder_args(&empty_instr).is_err());

        // 위험한 suffix 거부
        let bad_suffix = vec![
            script.to_string_lossy().to_string(),
            "--storyboard-version-suffix".to_string(),
            "../etc".to_string(),
        ];
        assert!(super::validate_storyboarder_args(&bad_suffix).is_err());

        let _ = std::fs::remove_file(&script);
    }

    // ── next_storyboard_version_suffix tests ──────────────────────────────

    #[test]
    fn next_storyboard_version_suffix_walks() {
        let dir = temp_test_dir("next_storyboard_inc");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'storyboarder',4,'completed')",
                [],
            )?;
            for fp in ["/x/storyboard.json", "/x/storyboard_v2.json"] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                     VALUES (1, 'storyboard', '{}', ?1, 'inactive', 1)",
                    rusqlite::params![fp],
                )?;
            }
            Ok(())
        }).unwrap();
        let s = super::next_storyboard_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v3");
    }

    #[test]
    fn next_storyboard_version_suffix_first_regenerate_returns_v2() {
        let dir = temp_test_dir("next_storyboard_first");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'storyboarder',4,'completed')",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at)
                 VALUES (1, 'storyboard', '{}', '/x/storyboard.json', 'active', 1)",
                [],
            )?;
            Ok(())
        }).unwrap();
        let s = super::next_storyboard_version_suffix(&db, 1).unwrap();
        assert_eq!(s, "v2");
    }

    // ── set_active_storyboard tests ───────────────────────────────────────

    #[test]
    fn set_active_storyboard_single_active_invariant() {
        let dir = temp_test_dir("set_active_storyboard");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        let (sr, ids): (i64, Vec<i64>) = db.with(|conn| {
            conn.execute("INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)", [])?;
            conn.execute(
                "INSERT INTO stage_runs (run_id, stage, stage_order, status) VALUES (1,'storyboarder',4,'completed')",
                [],
            )?;
            let sr = conn.last_insert_rowid();
            let mut ids = vec![];
            for (status, body) in [("active", "{}"), ("active", "{}"), ("inactive", "{}")] {
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, status, created_at)
                     VALUES (?1, 'storyboard', ?2, ?3, 1)",
                    rusqlite::params![sr, body, status],
                )?;
                ids.push(conn.last_insert_rowid());
            }
            Ok((sr, ids))
        }).unwrap();

        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(super::set_active_storyboard_inner(&db, sr, ids[1]))
            .unwrap();

        let statuses: Vec<(i64, String)> = db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, status FROM stage_outputs WHERE stage_run_id=?1 AND output_type='storyboard' ORDER BY id"
            )?;
            let rows = stmt.query_map(rusqlite::params![sr], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        }).unwrap();

        assert_eq!(
            statuses,
            vec![
                (ids[0], "inactive".into()),
                (ids[1], "active".into()),
                (ids[2], "inactive".into()),
            ]
        );
    }

    #[test]
    fn set_active_storyboard_unknown_id_errors() {
        let dir = temp_test_dir("set_active_storyboard_unknown");
        let db = Arc::new(crate::db::Db::open(&dir.join("app.db")).unwrap());
        let rt = tokio::runtime::Runtime::new().unwrap();
        let res = rt.block_on(super::set_active_storyboard_inner(&db, 999, 999));
        assert!(res.is_err());
    }
}
