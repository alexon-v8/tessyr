use crate::db::DbState;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

pub const DEFAULT_AVATAR_DNA: &str = "v1:bg04:sh02:ey05:ac01:rm03";
pub const DEFAULT_BREAK_CREDITS: i64 = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MerkleReceiptRow {
    pub id: i64,
    pub prev_hash: String,
    pub node_id: String,
    pub prompt_hash: String,
    pub elapsed_ms: i64,
    pub difficulty: i64,
    pub timestamp: i64,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptSummary {
    pub id: i64,
    pub node_id: String,
    pub summary: String,
    pub elapsed_ms: i64,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultState {
    pub merkle_root: String,
    pub unlocked_bitmask: String,
    pub break_room_credits: i64,
    pub avatar_dna: String,
    pub receipt_count: i64,
    pub receipts: Vec<ReceiptSummary>,
    pub raw_receipts: Vec<MerkleReceiptRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityReport {
    pub status: String,
    pub total_receipts: i64,
    pub broken_at_id: Option<i64>,
    pub recomputed_root: String,
    pub stored_root: String,
    pub message: String,
}

fn now_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn sha256_hex(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
    hex::encode(digest)
}

pub fn compute_receipt_hash(
    prev_hash: &str,
    node_id: &str,
    prompt_hash: &str,
    elapsed_ms: i64,
    difficulty: i64,
    timestamp: i64,
) -> String {
    let payload = format!("{prev_hash}{node_id}{prompt_hash}{elapsed_ms}{difficulty}{timestamp}");
    sha256_hex(&payload)
}

pub fn compute_merkle_root(hashes: &[String]) -> String {
    if hashes.is_empty() {
        return "0".repeat(128);
    }
    let concat: String = hashes.concat();
    let latest_hash = hashes.last().map(|s| s.as_str()).unwrap_or("");
    let left = sha256_hex(&concat);
    let right = sha256_hex(&format!("root:{}:{}", latest_hash, hashes.len()));
    format!("{left}{right}")
}

pub fn compute_unlocked_bitmask(conn: &Connection) -> Result<String, String> {
    let mut stmt = conn
        .prepare("SELECT state FROM syllabus_nodes ORDER BY rowid ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut mask: u64 = 0;
    for (idx, row) in rows.enumerate() {
        let state = row.map_err(|e| e.to_string())?;
        if state != "fogged" && idx < 64 {
            mask |= 1u64 << idx;
        }
    }
    Ok(format!("0x{mask:03X}"))
}

fn get_meta(conn: &Connection, key: &str, default: &str) -> Result<String, String> {
    conn.query_row(
        "SELECT value FROM vault_meta WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
    .map(|opt| opt.unwrap_or_else(|| default.to_string()))
}

fn set_meta(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO vault_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn init_vault_meta(conn: &Connection) -> Result<(), rusqlite::Error> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS vault_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        ",
    )?;

    let genesis_root = "0".repeat(128);
    let defaults = [
        ("merkle_root", genesis_root.as_str()),
        ("unlocked_bitmask", "0x001"),
        ("break_room_credits", "5"),
        ("avatar_dna", DEFAULT_AVATAR_DNA),
    ];

    for (k, v) in defaults {
        conn.execute(
            "INSERT OR IGNORE INTO vault_meta (key, value) VALUES (?1, ?2)",
            params![k, v],
        )?;
    }
    Ok(())
}

pub fn refresh_unlocked_bitmask(conn: &Connection) -> Result<String, String> {
    let bitmask = compute_unlocked_bitmask(conn)?;
    set_meta(conn, "unlocked_bitmask", &bitmask)?;
    Ok(bitmask)
}

pub fn append_merkle_receipt(
    conn: &Connection,
    node_id: &str,
    prompt_hash: &str,
    elapsed_ms: i64,
    difficulty: i64,
    timestamp: i64,
) -> Result<(String, i64), String> {
    let prev_hash: String = conn
        .query_row(
            "SELECT hash FROM merkle_receipts ORDER BY id DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| "0".repeat(64));

    let hash = compute_receipt_hash(
        &prev_hash,
        node_id,
        prompt_hash,
        elapsed_ms,
        difficulty,
        timestamp,
    );

    conn.execute(
        "INSERT INTO merkle_receipts (prev_hash, node_id, prompt_hash, elapsed_ms, difficulty, timestamp, hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![prev_hash, node_id, prompt_hash, elapsed_ms, difficulty, timestamp, hash],
    )
    .map_err(|e| e.to_string())?;

    let receipt_id = conn.last_insert_rowid();

    let mut stmt = conn
        .prepare("SELECT hash FROM merkle_receipts ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let hashes: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let merkle_root = compute_merkle_root(&hashes);
    set_meta(conn, "merkle_root", &merkle_root)?;

    refresh_unlocked_bitmask(conn)?;

    let current_credits: i64 = get_meta(conn, "break_room_credits", "5")?
        .parse::<i64>()
        .unwrap_or(DEFAULT_BREAK_CREDITS);
    let new_credits = current_credits + 5;
    set_meta(conn, "break_room_credits", &new_credits.to_string())?;

    Ok((merkle_root, receipt_id))
}

pub fn get_vault_state_impl(conn: &Connection) -> Result<VaultState, String> {
    let merkle_root = get_meta(conn, "merkle_root", &"0".repeat(128))?;
    let unlocked_bitmask = get_meta(conn, "unlocked_bitmask", "0x001")?;
    let break_room_credits = get_meta(conn, "break_room_credits", "5")?
        .parse::<i64>()
        .unwrap_or(DEFAULT_BREAK_CREDITS);
    let avatar_dna = get_meta(conn, "avatar_dna", DEFAULT_AVATAR_DNA)?;

    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.prev_hash, r.node_id, r.prompt_hash, r.elapsed_ms, r.difficulty, r.timestamp, r.hash,
                    COALESCE(s.title, r.node_id)
             FROM merkle_receipts r
             LEFT JOIN syllabus_nodes s ON s.id = r.node_id
             ORDER BY r.id DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok((
                MerkleReceiptRow {
                    id: row.get(0)?,
                    prev_hash: row.get(1)?,
                    node_id: row.get(2)?,
                    prompt_hash: row.get(3)?,
                    elapsed_ms: row.get(4)?,
                    difficulty: row.get(5)?,
                    timestamp: row.get(6)?,
                    hash: row.get(7)?,
                },
                row.get::<_, String>(8)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut raw_receipts = Vec::new();
    let mut receipts = Vec::new();

    for row in rows {
        let (raw, node_title) = row.map_err(|e| e.to_string())?;
        let summary = format!(
            "Cleared {} (D{}, {:.1}s)",
            node_title,
            raw.difficulty,
            raw.elapsed_ms as f64 / 1000.0
        );
        receipts.push(ReceiptSummary {
            id: raw.id,
            node_id: raw.node_id.clone(),
            summary,
            elapsed_ms: raw.elapsed_ms,
            timestamp: raw.timestamp,
        });
        raw_receipts.push(raw);
    }

    let receipt_count = raw_receipts.len() as i64;

    Ok(VaultState {
        merkle_root,
        unlocked_bitmask,
        break_room_credits,
        avatar_dna,
        receipt_count,
        receipts,
        raw_receipts,
    })
}

pub fn verify_merkle_chain_impl(conn: &Connection) -> Result<IntegrityReport, String> {
    let stored_root = get_meta(conn, "merkle_root", &"0".repeat(128))?;

    let mut stmt = conn
        .prepare(
            "SELECT id, prev_hash, node_id, prompt_hash, elapsed_ms, difficulty, timestamp, hash
             FROM merkle_receipts
             ORDER BY id ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows: Vec<MerkleReceiptRow> = stmt
        .query_map([], |row| {
            Ok(MerkleReceiptRow {
                id: row.get(0)?,
                prev_hash: row.get(1)?,
                node_id: row.get(2)?,
                prompt_hash: row.get(3)?,
                elapsed_ms: row.get(4)?,
                difficulty: row.get(5)?,
                timestamp: row.get(6)?,
                hash: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let total_receipts = rows.len() as i64;
    let mut expected_prev = "0".repeat(64);
    let mut hashes = Vec::with_capacity(rows.len());

    for row in &rows {
        if row.prev_hash != expected_prev {
            let recomputed_root = compute_merkle_root(&hashes);
            return Ok(IntegrityReport {
                status: "TAMPERED".to_string(),
                total_receipts,
                broken_at_id: Some(row.id),
                recomputed_root,
                stored_root,
                message: format!(
                    "Chain linkage broken at receipt #{}: prev_hash mismatch.",
                    row.id
                ),
            });
        }

        let expected_hash = compute_receipt_hash(
            &row.prev_hash,
            &row.node_id,
            &row.prompt_hash,
            row.elapsed_ms,
            row.difficulty,
            row.timestamp,
        );

        if row.hash != expected_hash {
            let recomputed_root = compute_merkle_root(&hashes);
            return Ok(IntegrityReport {
                status: "TAMPERED".to_string(),
                total_receipts,
                broken_at_id: Some(row.id),
                recomputed_root,
                stored_root,
                message: format!(
                    "Hash verification failed at receipt #{}: payload altered.",
                    row.id
                ),
            });
        }

        expected_prev = row.hash.clone();
        hashes.push(row.hash.clone());
    }

    let recomputed_root = compute_merkle_root(&hashes);
    if recomputed_root != stored_root {
        return Ok(IntegrityReport {
            status: "TAMPERED".to_string(),
            total_receipts,
            broken_at_id: rows.last().map(|r| r.id),
            recomputed_root,
            stored_root,
            message: "Stored Merkle root does not match recomputed chain root.".to_string(),
        });
    }

    Ok(IntegrityReport {
        status: "PASS".to_string(),
        total_receipts,
        broken_at_id: None,
        recomputed_root,
        stored_root,
        message: format!(
            "All {total_receipts} receipt(s) verified from genesis with matching Merkle root."
        ),
    })
}

pub fn deduct_break_room_credit_impl(conn: &Connection, minutes: i64) -> Result<i64, String> {
    if minutes <= 0 {
        return Err("minutes must be positive".to_string());
    }
    let current_credits: i64 = get_meta(conn, "break_room_credits", "5")?
        .parse::<i64>()
        .unwrap_or(DEFAULT_BREAK_CREDITS);

    if current_credits < minutes {
        return Err("INSUFFICIENT_BREAK_CREDITS".to_string());
    }

    let remaining = current_credits - minutes;
    set_meta(conn, "break_room_credits", &remaining.to_string())?;
    Ok(remaining)
}

pub fn set_avatar_dna_impl(conn: &Connection, dna: &str) -> Result<(), String> {
    set_meta(conn, "avatar_dna", dna)
}

pub fn save_ghost_trace_impl(
    conn: &Connection,
    cartridge_id: &str,
    seed: &str,
    total_ms: i64,
    trace_json: &str,
) -> Result<(), String> {
    let now = now_epoch_secs();
    conn.execute(
        "INSERT INTO ghost_traces (cartridge_id, seed, total_ms, trace_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![cartridge_id, seed, total_ms, trace_json, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// --- Tauri Commands ---

#[tauri::command]
pub fn get_vault_state(state: State<'_, DbState>) -> Result<VaultState, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    get_vault_state_impl(&conn)
}

#[tauri::command]
pub fn verify_merkle_chain(state: State<'_, DbState>) -> Result<IntegrityReport, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    verify_merkle_chain_impl(&conn)
}

#[tauri::command]
pub fn deduct_break_room_credit(
    state: State<'_, DbState>,
    minutes: i64,
) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    deduct_break_room_credit_impl(&conn, minutes)
}

#[tauri::command]
pub fn set_avatar_dna(state: State<'_, DbState>, dna: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    set_avatar_dna_impl(&conn, &dna)
}

#[tauri::command]
pub fn save_ghost_trace(
    state: State<'_, DbState>,
    cartridge_id: String,
    seed: String,
    total_ms: i64,
    trace_json: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    save_ghost_trace_impl(&conn, &cartridge_id, &seed, total_ms, &trace_json)
}
