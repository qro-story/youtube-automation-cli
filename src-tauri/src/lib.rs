//! Tauri v2 backend for youtube-automation. UI 화면은 디자이너 산출물 도착 후 별도 plan.

mod caffeinate;
mod cancel;
mod commands;
mod cost;
pub mod db;
mod poll;
mod recovery;
mod run_manager;
mod spawn;
mod stdout_reader;
mod tray;

use std::sync::Arc;

use db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Arc::new(Db::open(&db::default_db_path()).expect("failed to open app.db"));

    let orphaned = recovery::reconcile_on_startup(&db).expect("recovery failed");
    if orphaned > 0 {
        eprintln!("recovered {} orphaned stage_runs", orphaned);
    }

    let db_for_state = db.clone();
    let run_manager = Arc::new(run_manager::RunManager::new());

    tauri::Builder::default()
        .manage(db_for_state)
        .manage(run_manager.clone())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_projects,
            commands::get_project,
            commands::list_channels,
            commands::get_channel_profile,
            commands::list_recent_runs,
            commands::list_stage_runs,
            commands::list_stage_outputs,
            commands::list_recent_briefs,
            commands::list_recent_scripts,
            commands::list_recent_audio_packs,
            commands::list_recent_storyboards,
            commands::list_recent_image_packs,
            commands::list_recent_finals,
            commands::list_recent_thumbnail_packs,
            commands::read_script_file,
            commands::write_script_file,
            commands::save_brief_edits,
            commands::set_active_brief,
            commands::save_script_edits,
            commands::set_active_script,
            commands::set_active_storyboard,
            commands::save_subtitle_edits,
            commands::read_audio_meta,
            commands::read_audio_file,
            commands::read_subtitle_file,
            commands::read_storyboard_file,
            commands::write_storyboard_file,
            commands::read_image_manifest,
            commands::read_image_file,
            commands::read_final_meta,
            commands::read_video_file,
            commands::read_thumbnail_pack,
            commands::read_thumbnail_file,
            commands::open_in_external,
            commands::reveal_in_finder,
            commands::open_youtube_video,
            commands::check_dependencies,
            commands::today_burn,
            commands::pin_project,
            commands::archive_project,
            commands::update_project_title,
            commands::create_channel,
            commands::update_channel_profile,
            commands::create_project,
            commands::spawn_stage_run,
            commands::regenerate_brief,
            commands::cancel_stage_run,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(move |app| {
            tray::install(app.handle())?;
            poll::spawn(app.handle().clone(), db.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
