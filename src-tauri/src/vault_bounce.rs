use crate::db::DbState;
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::{STANDARD as B64_STD, URL_SAFE_NO_PAD as B64_URL};
use base64::Engine;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use pbkdf2::pbkdf2_hmac;
use rand::rngs::OsRng;
use rand::RngCore;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use tauri::State;

pub const DRIVE_APPDATA_SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata";
const MAGIC_HEADER: &[u8; 7] = b"TESSYR1";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const PBKDF2_ITERS: u32 = 100_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PkceAuthRequest {
    pub auth_url: String,
    pub code_verifier: String,
    pub state: String,
    pub scope: String,
}

#[derive(Debug, Deserialize)]
struct DriveFileResponse {
    id: Option<String>,
}

pub fn vault_bounce_build_pkce_url(
    client_id: String,
    redirect_uri: String,
) -> Result<PkceAuthRequest, String> {
    if client_id.trim().is_empty() {
        return Err("client_id must not be empty".to_string());
    }
    if redirect_uri.trim().is_empty() {
        return Err("redirect_uri must not be empty".to_string());
    }

    let mut verifier_bytes = [0u8; 32];
    let mut state_bytes = [0u8; 16];
    OsRng.fill_bytes(&mut verifier_bytes);
    OsRng.fill_bytes(&mut state_bytes);

    let code_verifier = B64_URL.encode(verifier_bytes);
    let state = hex::encode(state_bytes);
    let challenge_digest = Sha256::digest(code_verifier.as_bytes());
    let code_challenge = B64_URL.encode(challenge_digest);

    let query = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("client_id", client_id.trim())
        .append_pair("redirect_uri", redirect_uri.trim())
        .append_pair("response_type", "code")
        .append_pair("scope", DRIVE_APPDATA_SCOPE)
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state)
        .append_pair("access_type", "offline")
        .finish();

    Ok(PkceAuthRequest {
        auth_url: format!("https://accounts.google.com/o/oauth2/v2/auth?{query}"),
        code_verifier,
        state,
        scope: DRIVE_APPDATA_SCOPE.to_string(),
    })
}

pub fn encrypt_vault_blob(sqlite_bytes: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if passphrase.is_empty() {
        return Err("Passphrase must not be empty".to_string());
    }

    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(sqlite_bytes)
        .map_err(|e| format!("Gzip compression error: {e}"))?;
    let compressed = encoder
        .finish()
        .map_err(|e| format!("Gzip finish error: {e}"))?;

    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut salt);
    OsRng.fill_bytes(&mut nonce_bytes);

    let mut key = [0u8; 32];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, PBKDF2_ITERS, &mut key);

    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| format!("Failed to initialize AES-256-GCM: {e}"))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, compressed.as_ref())
        .map_err(|e| format!("AES-256-GCM encryption failed: {e}"))?;

    let mut out = Vec::with_capacity(MAGIC_HEADER.len() + SALT_LEN + NONCE_LEN + ciphertext.len());
    out.extend_from_slice(MAGIC_HEADER);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_vault_blob(blob: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    let min_len = MAGIC_HEADER.len() + SALT_LEN + NONCE_LEN + 16;
    if blob.len() < min_len {
        return Err("Encrypted vault blob is truncated".to_string());
    }
    if &blob[..MAGIC_HEADER.len()] != MAGIC_HEADER {
        return Err("Invalid vault magic header (expected TESSYR1)".to_string());
    }

    let salt_start = MAGIC_HEADER.len();
    let nonce_start = salt_start + SALT_LEN;
    let ct_start = nonce_start + NONCE_LEN;

    let salt = &blob[salt_start..nonce_start];
    let nonce_bytes = &blob[nonce_start..ct_start];
    let ciphertext = &blob[ct_start..];

    let mut key = [0u8; 32];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, PBKDF2_ITERS, &mut key);

    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| format!("Failed to initialize AES-256-GCM: {e}"))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    let compressed = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| "Decryption failed: wrong passphrase or corrupted vault blob".to_string())?;

    let mut decoder = GzDecoder::new(&compressed[..]);
    let mut plain = Vec::new();
    decoder
        .read_to_end(&mut plain)
        .map_err(|e| format!("Gzip decompression error: {e}"))?;
    Ok(plain)
}

fn export_db_snapshot_bytes(conn: &Connection) -> Result<Vec<u8>, String> {
    let mut meta_stmt = conn
        .prepare("SELECT key, value FROM vault_meta ORDER BY key ASC")
        .map_err(|e| e.to_string())?;
    let meta_rows: Vec<(String, String)> = meta_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut nodes_stmt = conn
        .prepare("SELECT id, state, mastery_level FROM syllabus_nodes ORDER BY rowid ASC")
        .map_err(|e| e.to_string())?;
    let node_rows: Vec<(String, String, i64)> = nodes_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut kv_stmt = conn
        .prepare("SELECT cartridge_id, key, value FROM cartridge_kv ORDER BY cartridge_id, key")
        .map_err(|e| e.to_string())?;
    let kv_rows: Vec<(String, String, String)> = kv_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let snapshot = serde_json::json!({
        "format": "tessyr-vault-snapshot-v1",
        "vaultMeta": meta_rows,
        "syllabusNodes": node_rows,
        "cartridgeKv": kv_rows,
    });
    serde_json::to_vec(&snapshot).map_err(|e| e.to_string())
}

// --- Tauri Commands ---

#[tauri::command]
pub fn vault_bounce_start_pkce(
    client_id: String,
    redirect_uri: String,
) -> Result<PkceAuthRequest, String> {
    vault_bounce_build_pkce_url(client_id, redirect_uri)
}

#[tauri::command]
pub fn vault_bounce_export_encrypted(
    passphrase: String,
    db_state: State<'_, DbState>,
) -> Result<String, String> {
    let snapshot_bytes = {
        let conn = db_state
            .conn
            .lock()
            .map_err(|e| format!("DB lock error: {e}"))?;
        export_db_snapshot_bytes(&conn)?
    };
    let encrypted = encrypt_vault_blob(&snapshot_bytes, &passphrase)?;
    Ok(B64_STD.encode(encrypted))
}

#[tauri::command]
pub async fn vault_bounce_upload_drive(
    access_token: String,
    passphrase: String,
    db_state: State<'_, DbState>,
) -> Result<String, String> {
    let snapshot_bytes = {
        let conn = db_state
            .conn
            .lock()
            .map_err(|e| format!("DB lock error: {e}"))?;
        export_db_snapshot_bytes(&conn)?
    };
    let encrypted = encrypt_vault_blob(&snapshot_bytes, &passphrase)?;

    let boundary = "tessyr_vault_boundary_7f3a9c";
    let metadata_json = r#"{"name":"tessyr_vault.enc","parents":["appDataFolder"]}"#;

    let mut body = Vec::new();
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{metadata_json}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(&encrypted);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let client = reqwest::Client::builder()
        .user_agent("Tessyr/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .post("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart")
        .bearer_auth(access_token)
        .header(
            reqwest::header::CONTENT_TYPE,
            format!("multipart/related; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Drive upload failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("Drive upload error {status}: {text}"));
    }

    let text = resp.text().await.map_err(|e| e.to_string())?;
    if let Ok(parsed) = serde_json::from_str::<DriveFileResponse>(&text) {
        if let Some(id) = parsed.id {
            return Ok(id);
        }
    }
    Ok(text)
}

#[tauri::command]
pub async fn vault_bounce_restore_drive(
    access_token: String,
    file_id: String,
    passphrase: String,
) -> Result<usize, String> {
    let client = reqwest::Client::builder()
        .user_agent("Tessyr/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let url = format!("https://www.googleapis.com/drive/v3/files/{file_id}?alt=media");
    let resp = client
        .get(url)
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| format!("Drive download failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Drive download error {}", resp.status()));
    }

    let encrypted = resp.bytes().await.map_err(|e| e.to_string())?;
    let decrypted = decrypt_vault_blob(&encrypted, &passphrase)?;
    Ok(decrypted.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_enforces_drive_appdata_scope_only() {
        let req = vault_bounce_build_pkce_url(
            "test-client-id.apps.googleusercontent.com".to_string(),
            "http://127.0.0.1:1420/oauth".to_string(),
        )
        .expect("PKCE URL should build");

        assert_eq!(req.scope, "https://www.googleapis.com/auth/drive.appdata");
        assert!(req.auth_url.contains("drive.appdata"));
        assert!(req.auth_url.contains("code_challenge_method=S256"));
        assert!(!req.auth_url.contains("drive.file"));
        assert!(!req.auth_url.contains("https://www.googleapis.com/auth/drive\""));
        assert!(req.code_verifier.len() >= 43);
        assert_eq!(req.state.len(), 32);
    }

    #[test]
    fn aes256_gcm_compress_encrypt_decrypt_roundtrip_and_wrong_key_rejected() {
        let plaintext = b"SQLite format 3\0TESSYR_VAULT_TEST_PAYLOAD_REPEAT_REPEAT_REPEAT_12345";
        let passphrase = "correct-horse-battery-staple";

        let encrypted = encrypt_vault_blob(plaintext, passphrase).expect("encryption should succeed");
        assert!(encrypted.starts_with(b"TESSYR1"));

        let decrypted = decrypt_vault_blob(&encrypted, passphrase).expect("decryption should succeed");
        assert_eq!(decrypted, plaintext);

        let wrong = decrypt_vault_blob(&encrypted, "wrong-passphrase").unwrap_err();
        assert!(wrong.contains("Decryption failed"), "unexpected err: {wrong}");
    }
}
