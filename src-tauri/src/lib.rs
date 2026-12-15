pub mod db;
pub mod lan;
pub mod llm;
pub mod models;
pub mod reader;
pub mod receipts;
pub mod vault_bounce;

use db::DbState;
use lan::LanState;
use llm::LlmState;
use models::ModelManagerState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
            let db_path = app_data_dir.join("tessyr.db");
            let db_state = DbState::open(&db_path)?;
            let model_state = ModelManagerState::new(&app_data_dir)?;
            app.manage(db_state);
            app.manage(LanState::default());
            app.manage(model_state);
            app.manage(LlmState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::get_syllabus_state,
            db::kv_get,
            db::kv_set,
            db::kv_remove,
            db::kv_keys,
            db::submit_mastery_attempt,
            db::buddy_query,
            receipts::get_vault_state,
            receipts::verify_merkle_chain,
            receipts::deduct_break_room_credit,
            receipts::set_avatar_dna,
            receipts::save_ghost_trace,
            reader::fetch_reference,
            reader::search_references,
            lan::lan_start_room,
            lan::lan_stop_room,
            lan::lan_get_peers,
            lan::lan_broadcast,
            lan::lan_send_to,
            models::get_hardware_profile,
            models::list_models,
            models::start_model_download,
            models::pause_model_download,
            models::cancel_model_download,
            models::set_model_url,
            llm::switch_active_model,
            llm::get_memory_telemetry,
            llm::llm_reason,
            vault_bounce::vault_bounce_start_pkce,
            vault_bounce::vault_bounce_export_encrypted,
            vault_bounce::vault_bounce_upload_drive,
            vault_bounce::vault_bounce_restore_drive,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
