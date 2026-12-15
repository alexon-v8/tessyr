use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

pub const KV_QUOTA_BYTES: usize = 256 * 1024;
const SYLLABUS_TITLE: &str = "Physics & Math Foundations";

pub struct DbState {
    pub conn: Mutex<Connection>,
}

impl DbState {
    /// Opens (or creates) the persistent SQLite database at `db_path`,
    /// initializes tables, and seeds the 12-node syllabus on first launch.
    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create app data directory: {e}"))?;
        }
        let conn = Connection::open(db_path)
            .map_err(|e| format!("Failed to open SQLite database: {e}"))?;
        Self::from_connection(conn)
    }

    /// Opens an in-memory SQLite database for unit tests.
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite database: {e}"))?;
        Self::from_connection(conn)
    }

    fn from_connection(conn: Connection) -> Result<Self, String> {
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
            .map_err(|e| format!("Failed to configure SQLite pragmas: {e}"))?;
        init_schema(&conn).map_err(|e| format!("Failed to initialize schema: {e}"))?;
        seed_syllabus_if_empty(&conn).map_err(|e| format!("Failed to seed syllabus: {e}"))?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyllabusNode {
    pub id: String,
    pub title: String,
    pub topic_tag: String,
    pub hub: String,
    pub cartridge_id: String,
    pub hex_q: i64,
    pub hex_r: i64,
    pub state: String,
    pub mastery_level: i64,
    pub min_solve_ms: i64,
    pub prerequisites: Vec<String>,
    pub shortcuts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyllabusState {
    pub syllabus_title: String,
    pub nodes: Vec<SyllabusNode>,
    pub mastery_percent: f64,
    pub receipt_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MasteryResult {
    pub accepted: bool,
    pub code: String,
    pub message: String,
    pub unlocked_nodes: Vec<String>,
    pub node_state: String,
    pub mastery_level: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuddyStubResponse {
    pub mode: String,
    pub context_tag: String,
    pub message: String,
}

fn now_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn init_schema(conn: &Connection) -> Result<(), rusqlite::Error> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS syllabus_nodes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            topic_tag TEXT NOT NULL,
            hub TEXT NOT NULL,
            cartridge_id TEXT NOT NULL,
            hex_q INTEGER NOT NULL,
            hex_r INTEGER NOT NULL,
            state TEXT NOT NULL,
            mastery_level INTEGER NOT NULL DEFAULT 0,
            min_solve_ms INTEGER NOT NULL DEFAULT 1500,
            prerequisites_json TEXT NOT NULL,
            shortcuts_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cartridge_kv (
            cartridge_id TEXT NOT NULL,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (cartridge_id, key)
        );

        CREATE TABLE IF NOT EXISTS mastery_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_id TEXT NOT NULL,
            cartridge_id TEXT NOT NULL,
            prompt_hash TEXT NOT NULL,
            elapsed_ms INTEGER NOT NULL,
            difficulty INTEGER NOT NULL,
            score REAL NOT NULL,
            session_id TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS merkle_receipts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prev_hash TEXT NOT NULL,
            node_id TEXT NOT NULL,
            prompt_hash TEXT NOT NULL,
            elapsed_ms INTEGER NOT NULL,
            difficulty INTEGER NOT NULL,
            timestamp INTEGER NOT NULL,
            hash TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ghost_traces (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cartridge_id TEXT NOT NULL,
            seed TEXT NOT NULL,
            total_ms INTEGER NOT NULL,
            trace_json TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS references_fts USING fts5(
            title, url, topic_tag, body, fetched_at
        );
        ",
    )
}

struct SeedNode {
    id: &'static str,
    title: &'static str,
    topic_tag: &'static str,
    hub: &'static str,
    cartridge_id: &'static str,
    hex_q: i64,
    hex_r: i64,
    state: &'static str,
    min_solve_ms: i64,
    prerequisites_json: &'static str,
    shortcuts_json: &'static str,
}

const SEED_NODES: &[SeedNode] = &[
    SeedNode {
        id: "n1_sdk_selftest",
        title: "SDK Self-Test & Kinematics I",
        topic_tag: "physics:kinematics",
        hub: "GameHub",
        cartridge_id: "devteam.sdk-selftest",
        hex_q: 0,
        hex_r: 0,
        state: "frontier",
        min_solve_ms: 1000,
        prerequisites_json: "[]",
        shortcuts_json: r#"["n5_energy_work"]"#,
    },
    SeedNode {
        id: "n2_kinematics_1d",
        title: "Kinematics 1D: Motion & Acceleration",
        topic_tag: "physics:kinematics",
        hub: "GameHub",
        cartridge_id: "tessyr.kinematics-1d",
        hex_q: 1,
        hex_r: 0,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n1_sdk_selftest"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n3_vectors_2d",
        title: "Vectors 2D: Components & Projectiles",
        topic_tag: "physics:vectors",
        hub: "GameHub",
        cartridge_id: "tessyr.vectors-2d",
        hex_q: 0,
        hex_r: 1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n1_sdk_selftest"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n4_newtons_laws",
        title: "Newton's Laws & Free-Body Diagrams",
        topic_tag: "physics:dynamics",
        hub: "GameHub",
        cartridge_id: "tessyr.newtons-laws",
        hex_q: 1,
        hex_r: 1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n2_kinematics_1d","n3_vectors_2d"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n5_energy_work",
        title: "Work, Energy & Conservation",
        topic_tag: "physics:energy",
        hub: "GameHub",
        cartridge_id: "tessyr.energy-work",
        hex_q: 2,
        hex_r: 0,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n4_newtons_laws"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n6_momentum",
        title: "Momentum & Collisions",
        topic_tag: "physics:momentum",
        hub: "GameHub",
        cartridge_id: "tessyr.momentum",
        hex_q: 2,
        hex_r: 1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n4_newtons_laws"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n7_algebra_quadratics",
        title: "Algebra: Quadratics & Roots",
        topic_tag: "math:algebra",
        hub: "MathHub",
        cartridge_id: "tessyr.algebra-quadratics",
        hex_q: -1,
        hex_r: 1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n1_sdk_selftest"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n8_trig_waves",
        title: "Trigonometry & Harmonic Waves",
        topic_tag: "math:trigonometry",
        hub: "MathHub",
        cartridge_id: "tessyr.trig-waves",
        hex_q: -1,
        hex_r: 2,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n7_algebra_quadratics"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n9_optics_refraction",
        title: "Optics: Snell's Law & Refraction",
        topic_tag: "physics:optics",
        hub: "LabHub",
        cartridge_id: "tessyr.optics-refraction",
        hex_q: 0,
        hex_r: 2,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n8_trig_waves"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n10_ohms_circuits",
        title: "Ohm's Law & DC Circuits",
        topic_tag: "physics:circuits",
        hub: "LabHub",
        cartridge_id: "tessyr.ohms-circuits",
        hex_q: 1,
        hex_r: -1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n5_energy_work","n7_algebra_quadratics"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n11_logic_gates",
        title: "Boolean Logic & Digital Gates",
        topic_tag: "cs:logic",
        hub: "LabHub",
        cartridge_id: "tessyr.logic-gates",
        hex_q: 2,
        hex_r: -1,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n10_ohms_circuits"]"#,
        shortcuts_json: "[]",
    },
    SeedNode {
        id: "n12_capstone_mechanics",
        title: "Capstone: Unified Mechanics & Waves",
        topic_tag: "physics:capstone",
        hub: "GameHub",
        cartridge_id: "tessyr.capstone-mechanics",
        hex_q: 1,
        hex_r: 2,
        state: "fogged",
        min_solve_ms: 1500,
        prerequisites_json: r#"["n5_energy_work","n6_momentum","n9_optics_refraction"]"#,
        shortcuts_json: "[]",
    },
];

pub fn seed_syllabus_if_empty(conn: &Connection) -> Result<(), rusqlite::Error> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM syllabus_nodes", [], |row| row.get(0))?;
    if count > 0 {
        return Ok(());
    }

    let mut stmt = conn.prepare(
        "INSERT INTO syllabus_nodes (
            id, title, topic_tag, hub, cartridge_id,
            hex_q, hex_r, state, mastery_level, min_solve_ms,
            prerequisites_json, shortcuts_json
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?10, ?11)",
    )?;

    for node in SEED_NODES {
        stmt.execute(params![
            node.id,
            node.title,
            node.topic_tag,
            node.hub,
            node.cartridge_id,
            node.hex_q,
            node.hex_r,
            node.state,
            node.min_solve_ms,
            node.prerequisites_json,
            node.shortcuts_json,
        ])?;
    }
    Ok(())
}

fn parse_string_array(json_str: &str) -> Result<Vec<String>, String> {
    serde_json::from_str::<Vec<String>>(json_str)
        .map_err(|e| format!("Invalid JSON array in syllabus_nodes: {e}"))
}

pub fn get_syllabus_state_impl(conn: &Connection) -> Result<SyllabusState, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, topic_tag, hub, cartridge_id,
                    hex_q, hex_r, state, mastery_level, min_solve_ms,
                    prerequisites_json, shortcuts_json
             FROM syllabus_nodes
             ORDER BY rowid ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, i64>(5)?,
                row.get::<_, i64>(6)?,
                row.get::<_, String>(7)?,
                row.get::<_, i64>(8)?,
                row.get::<_, i64>(9)?,
                row.get::<_, String>(10)?,
                row.get::<_, String>(11)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut nodes = Vec::new();
    let mut cleared_count = 0usize;

    for row in rows {
        let (
            id,
            title,
            topic_tag,
            hub,
            cartridge_id,
            hex_q,
            hex_r,
            state,
            mastery_level,
            min_solve_ms,
            prereqs_json,
            shortcuts_json,
        ) = row.map_err(|e| e.to_string())?;

        if state == "cleared" {
            cleared_count += 1;
        }

        nodes.push(SyllabusNode {
            id,
            title,
            topic_tag,
            hub,
            cartridge_id,
            hex_q,
            hex_r,
            state,
            mastery_level,
            min_solve_ms,
            prerequisites: parse_string_array(&prereqs_json)?,
            shortcuts: parse_string_array(&shortcuts_json)?,
        });
    }

    let mastery_percent = if nodes.is_empty() {
        0.0
    } else {
        (cleared_count as f64 / nodes.len() as f64) * 100.0
    };

    let receipt_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM merkle_receipts", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    Ok(SyllabusState {
        syllabus_title: SYLLABUS_TITLE.to_string(),
        nodes,
        mastery_percent,
        receipt_count,
    })
}

pub fn kv_get_impl(
    conn: &Connection,
    cartridge_id: &str,
    key: &str,
) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM cartridge_kv WHERE cartridge_id = ?1 AND key = ?2",
        params![cartridge_id, key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

pub fn kv_set_impl(
    conn: &Connection,
    cartridge_id: &str,
    key: &str,
    value: &str,
) -> Result<(), String> {
    // Sum byte sizes of all existing entries for this cartridge excluding the key being overwritten.
    let existing_other_bytes: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(LENGTH(CAST(key AS BLOB)) + LENGTH(CAST(value AS BLOB))), 0)
             FROM cartridge_kv
             WHERE cartridge_id = ?1 AND key != ?2",
            params![cartridge_id, key],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let new_total = (existing_other_bytes as usize)
        .saturating_add(key.len())
        .saturating_add(value.len());

    if new_total > KV_QUOTA_BYTES {
        return Err("ERR_QUOTA_EXCEEDED: 256 KB limit reached".to_string());
    }

    let now = now_epoch_secs();
    conn.execute(
        "INSERT INTO cartridge_kv (cartridge_id, key, value, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(cartridge_id, key) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at",
        params![cartridge_id, key, value, now],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub fn kv_remove_impl(conn: &Connection, cartridge_id: &str, key: &str) -> Result<(), String> {
    conn.execute(
        "DELETE FROM cartridge_kv WHERE cartridge_id = ?1 AND key = ?2",
        params![cartridge_id, key],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn kv_keys_impl(conn: &Connection, cartridge_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT key FROM cartridge_kv WHERE cartridge_id = ?1 ORDER BY key ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![cartridge_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut keys = Vec::new();
    for row in rows {
        keys.push(row.map_err(|e| e.to_string())?);
    }
    Ok(keys)
}

fn append_merkle_receipt(
    conn: &Connection,
    node_id: &str,
    prompt_hash: &str,
    elapsed_ms: i64,
    difficulty: i64,
    timestamp: i64,
) -> Result<(), String> {
    let prev_hash: String = conn
        .query_row(
            "SELECT hash FROM merkle_receipts ORDER BY id DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| "0".repeat(64));

    let payload = format!("{prev_hash}|{node_id}|{prompt_hash}|{elapsed_ms}|{difficulty}|{timestamp}");
    let digest = Sha256::digest(payload.as_bytes());
    let hash = hex::encode(digest);

    conn.execute(
        "INSERT INTO merkle_receipts (prev_hash, node_id, prompt_hash, elapsed_ms, difficulty, timestamp, hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![prev_hash, node_id, prompt_hash, elapsed_ms, difficulty, timestamp, hash],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub fn submit_mastery_attempt_impl(
    conn: &Connection,
    node_id: &str,
    cartridge_id: &str,
    prompt_hash: &str,
    elapsed_ms: i64,
    difficulty: i64,
    score: f64,
    session_id: &str,
) -> Result<MasteryResult, String> {
    let node_row: Option<(String, i64, i64)> = conn
        .query_row(
            "SELECT state, mastery_level, min_solve_ms FROM syllabus_nodes WHERE id = ?1",
            params![node_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (current_state, current_mastery, min_solve_ms) = match node_row {
        Some(row) => row,
        None => return Err(format!("Syllabus node not found: {node_id}")),
    };

    if elapsed_ms < min_solve_ms {
        return Ok(MasteryResult {
            accepted: false,
            code: "TOO_FAST".to_string(),
            message: format!(
                "Solve time {elapsed_ms}ms is below minimum threshold {min_solve_ms}ms."
            ),
            unlocked_nodes: Vec::new(),
            node_state: current_state,
            mastery_level: current_mastery,
        });
    }

    let duplicate_exists: bool = conn
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM mastery_attempts
                WHERE session_id = ?1 AND prompt_hash = ?2
            )",
            params![session_id, prompt_hash],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if duplicate_exists {
        return Ok(MasteryResult {
            accepted: false,
            code: "DUPLICATE_HASH".to_string(),
            message: "Duplicate prompt hash submitted within the same session.".to_string(),
            unlocked_nodes: Vec::new(),
            node_state: current_state,
            mastery_level: current_mastery,
        });
    }

    let now = now_epoch_secs();
    conn.execute(
        "INSERT INTO mastery_attempts (
            node_id, cartridge_id, prompt_hash, elapsed_ms, difficulty, score, session_id, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            node_id,
            cartridge_id,
            prompt_hash,
            elapsed_ms,
            difficulty,
            score,
            session_id,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    append_merkle_receipt(conn, node_id, prompt_hash, elapsed_ms, difficulty, now)?;

    let new_mastery = (current_mastery + 1).min(5);
    let new_state = "cleared".to_string();

    conn.execute(
        "UPDATE syllabus_nodes SET state = ?1, mastery_level = ?2 WHERE id = ?3",
        params![new_state, new_mastery, node_id],
    )
    .map_err(|e| e.to_string())?;

    // Collect all cleared node IDs to evaluate fogged nodes' prerequisites.
    let mut cleared_ids = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT id FROM syllabus_nodes WHERE state = 'cleared'")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        for r in rows {
            cleared_ids.insert(r.map_err(|e| e.to_string())?);
        }
    }

    let mut fogged_nodes = Vec::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, prerequisites_json FROM syllabus_nodes WHERE state = 'fogged'")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            fogged_nodes.push(r.map_err(|e| e.to_string())?);
        }
    }

    let mut unlocked_nodes = Vec::new();
    for (fogged_id, prereqs_json) in fogged_nodes {
        let prereqs = parse_string_array(&prereqs_json)?;
        if !prereqs.is_empty() && prereqs.iter().all(|p| cleared_ids.contains(p)) {
            conn.execute(
                "UPDATE syllabus_nodes SET state = 'frontier' WHERE id = ?1",
                params![fogged_id],
            )
            .map_err(|e| e.to_string())?;
            unlocked_nodes.push(fogged_id);
        }
    }

    Ok(MasteryResult {
        accepted: true,
        code: "ACCEPTED".to_string(),
        message: "Mastery attempt recorded.".to_string(),
        unlocked_nodes,
        node_state: new_state,
        mastery_level: new_mastery,
    })
}

pub fn buddy_query_impl(context_tag: String, query: String) -> BuddyStubResponse {
    BuddyStubResponse {
        mode: "ZERO_WEIGHT_MODE".to_string(),
        context_tag: context_tag.clone(),
        message: format!(
            "[ZERO_WEIGHT_MODE] Offline stub active for '{context_tag}'. Query received: \"{query}\""
        ),
    }
}

// --- Tauri Commands ---

#[tauri::command]
pub fn get_syllabus_state(state: State<'_, DbState>) -> Result<SyllabusState, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    get_syllabus_state_impl(&conn)
}

#[tauri::command]
pub fn kv_get(
    state: State<'_, DbState>,
    cartridge_id: String,
    key: String,
) -> Result<Option<String>, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    kv_get_impl(&conn, &cartridge_id, &key)
}

#[tauri::command]
pub fn kv_set(
    state: State<'_, DbState>,
    cartridge_id: String,
    key: String,
    value: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    kv_set_impl(&conn, &cartridge_id, &key, &value)
}

#[tauri::command]
pub fn kv_remove(
    state: State<'_, DbState>,
    cartridge_id: String,
    key: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    kv_remove_impl(&conn, &cartridge_id, &key)
}

#[tauri::command]
pub fn kv_keys(state: State<'_, DbState>, cartridge_id: String) -> Result<Vec<String>, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    kv_keys_impl(&conn, &cartridge_id)
}

#[tauri::command]
pub fn submit_mastery_attempt(
    state: State<'_, DbState>,
    node_id: String,
    cartridge_id: String,
    prompt_hash: String,
    elapsed_ms: i64,
    difficulty: i64,
    score: f64,
    session_id: String,
) -> Result<MasteryResult, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    submit_mastery_attempt_impl(
        &conn,
        &node_id,
        &cartridge_id,
        &prompt_hash,
        elapsed_ms,
        difficulty,
        score,
        &session_id,
    )
}

#[tauri::command]
pub fn buddy_query(context_tag: String, query: String) -> Result<BuddyStubResponse, String> {
    Ok(buddy_query_impl(context_tag, query))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_and_12_node_seed() {
        let db = DbState::open_in_memory().expect("in-memory db should open");
        let conn = db.conn.lock().unwrap();

        let state = get_syllabus_state_impl(&conn).expect("get_syllabus_state should succeed");
        assert_eq!(state.syllabus_title, "Physics & Math Foundations");
        assert_eq!(state.nodes.len(), 12);
        assert_eq!(state.receipt_count, 0);
        assert!((state.mastery_percent - 0.0).abs() < f64::EPSILON);

        let n1 = state
            .nodes
            .iter()
            .find(|n| n.id == "n1_sdk_selftest")
            .expect("n1_sdk_selftest should exist");
        assert_eq!(n1.state, "frontier");
        assert_eq!(n1.min_solve_ms, 1000);
        assert_eq!(n1.shortcuts, vec!["n5_energy_work".to_string()]);

        let fogged_count = state.nodes.iter().filter(|n| n.state == "fogged").count();
        assert_eq!(fogged_count, 11);

        // Verify FTS5 virtual table is queryable.
        conn.execute(
            "INSERT INTO references_fts (title, url, topic_tag, body, fetched_at)
             VALUES ('Kinematics', 'https://example.com', 'physics:kinematics', 'v = u + at', '2026-01-01')",
            [],
        )
        .expect("FTS5 insert should succeed");
        let fts_hits: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM references_fts WHERE references_fts MATCH 'kinematics'",
                [],
                |row| row.get(0),
            )
            .expect("FTS5 query should succeed");
        assert_eq!(fts_hits, 1);
    }

    #[test]
    fn kv_256kb_quota_enforced() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();
        let cart = "devteam.sdk-selftest";

        // Fill close to 256 KB
        let big_val = "a".repeat(256 * 1024 - 10);
        kv_set_impl(&conn, cart, "k1", &big_val).expect("within 256 KB limit");
        assert_eq!(kv_get_impl(&conn, cart, "k1").unwrap(), Some(big_val));
        assert_eq!(kv_keys_impl(&conn, cart).unwrap(), vec!["k1".to_string()]);

        // Exceed 256 KB with a second key
        let err = kv_set_impl(&conn, cart, "k2", "1234567890").unwrap_err();
        assert!(err.starts_with("ERR_QUOTA_EXCEEDED"), "unexpected err: {err}");

        // Remove k1 and verify k2 now fits
        kv_remove_impl(&conn, cart, "k1").unwrap();
        kv_set_impl(&conn, cart, "k2", "1234567890").expect("should fit after removal");
        assert_eq!(kv_keys_impl(&conn, cart).unwrap(), vec!["k2".to_string()]);
    }

    #[test]
    fn too_fast_rejected() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();

        let res = submit_mastery_attempt_impl(
            &conn,
            "n1_sdk_selftest",
            "devteam.sdk-selftest",
            "hash_fast",
            999, // min_solve_ms is 1000
            1,
            1.0,
            "sess_1",
        )
        .unwrap();

        assert!(!res.accepted);
        assert_eq!(res.code, "TOO_FAST");
        assert_eq!(res.node_state, "frontier");
        assert_eq!(res.mastery_level, 0);
        assert!(res.unlocked_nodes.is_empty());
    }

    #[test]
    fn duplicate_hash_rejected() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();

        let first = submit_mastery_attempt_impl(
            &conn,
            "n1_sdk_selftest",
            "devteam.sdk-selftest",
            "hash_dup",
            1200,
            1,
            1.0,
            "sess_dup",
        )
        .unwrap();
        assert!(first.accepted);
        assert_eq!(first.mastery_level, 1);

        let second = submit_mastery_attempt_impl(
            &conn,
            "n1_sdk_selftest",
            "devteam.sdk-selftest",
            "hash_dup",
            1500,
            1,
            1.0,
            "sess_dup",
        )
        .unwrap();
        assert!(!second.accepted);
        assert_eq!(second.code, "DUPLICATE_HASH");
        assert_eq!(second.mastery_level, 1);
    }

    #[test]
    fn fog_of_war_unlocks_node2_when_node1_cleared() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();

        let res = submit_mastery_attempt_impl(
            &conn,
            "n1_sdk_selftest",
            "devteam.sdk-selftest",
            "hash_clear_n1",
            1500,
            1,
            1.0,
            "sess_unlock",
        )
        .unwrap();

        assert!(res.accepted);
        assert_eq!(res.node_state, "cleared");
        assert!(res.unlocked_nodes.contains(&"n2_kinematics_1d".to_string()));
        assert!(res.unlocked_nodes.contains(&"n3_vectors_2d".to_string()));
        assert!(res.unlocked_nodes.contains(&"n7_algebra_quadratics".to_string()));
        // n4 requires both n2 and n3, so it must stay fogged.
        assert!(!res.unlocked_nodes.contains(&"n4_newtons_laws".to_string()));

        let state = get_syllabus_state_impl(&conn).unwrap();
        let n2 = state
            .nodes
            .iter()
            .find(|n| n.id == "n2_kinematics_1d")
            .unwrap();
        assert_eq!(n2.state, "frontier");
        assert_eq!(state.receipt_count, 1);
    }
}
