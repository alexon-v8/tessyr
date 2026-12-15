pub mod db;
pub mod receipts;

use db::DbState;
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
            app.manage(db_state);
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
