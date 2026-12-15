use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use sysinfo::System;
use tauri::{AppHandle, Emitter, State};
use tokio::fs::{self, OpenOptions};
use tokio::io::AsyncWriteExt;
use tokio::sync::watch;

pub const QWEN_MIN_RAM_GB: f64 = 5.5;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareProfile {
    pub total_ram_bytes: u64,
    pub total_ram_gb: f64,
    pub qwen_locked: bool,
    pub lock_reason: Option<String>,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelEntry {
    pub id: String,
    pub title: String,
    pub role: String,
    pub size_label: String,
    pub quant: String,
    pub url: String,
    pub expected_sha256: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub state: String,
    pub locked: bool,
    pub lock_reason: Option<String>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub model_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub state: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DownloadSignal {
    Running,
    Pause,
    Cancel,
}

pub struct ModelManagerInner {
    pub models_dir: PathBuf,
    pub models: HashMap<String, ModelEntry>,
    pub controls: HashMap<String, watch::Sender<DownloadSignal>>,
}

pub struct ModelManagerState {
    pub inner: Arc<Mutex<ModelManagerInner>>,
}

pub fn build_hardware_profile(total_ram_bytes: u64, platform: &str) -> HardwareProfile {
    let total_ram_gb = total_ram_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
    let qwen_locked = total_ram_gb < QWEN_MIN_RAM_GB;
    let lock_reason = if qwen_locked {
        Some("Desktop/6GB+ Recommended (< 5.5 GB RAM detected)".to_string())
    } else {
        None
    };
    HardwareProfile {
        total_ram_bytes,
        total_ram_gb: (total_ram_gb * 100.0).round() / 100.0,
        qwen_locked,
        lock_reason,
        platform: platform.to_string(),
    }
}

pub fn detect_hardware_profile() -> HardwareProfile {
    let mut sys = System::new_all();
    sys.refresh_memory();
    build_hardware_profile(sys.total_memory(), std::env::consts::OS)
}

impl ModelManagerState {
    pub fn new(app_data_dir: &Path) -> Result<Self, String> {
        let models_dir = app_data_dir.join("models");
        std::fs::create_dir_all(&models_dir)
            .map_err(|e| format!("Failed to create models directory: {e}"))?;

        let hw = detect_hardware_profile();
        let mut models = HashMap::new();

        let mut gemma = ModelEntry {
            id: "gemma-4-e2b".to_string(),
            title: "Gemma 4-E2B".to_string(),
            role: "Default Multimodal Reasoning".to_string(),
            size_label: "~1.3 GB".to_string(),
            quant: "Q4_K_M".to_string(),
            url: "https://huggingface.co/google/gemma-4-e2b-it-gguf/resolve/main/gemma-4-e2b-Q4_K_M.gguf".to_string(),
            expected_sha256: String::new(),
            downloaded_bytes: 0,
            total_bytes: 1_395_864_371,
            state: "not_downloaded".to_string(),
            locked: false,
            lock_reason: None,
            active: false,
        };

        let mut qwen = ModelEntry {
            id: "qwen3-4b".to_string(),
            title: "Qwen3-4B".to_string(),
            role: "Forge Live-Coding".to_string(),
            size_label: "~2.6 GB".to_string(),
            quant: "Q4_K_M".to_string(),
            url: "https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/qwen3-4b-Q4_K_M.gguf".to_string(),
            expected_sha256: String::new(),
            downloaded_bytes: 0,
            total_bytes: 2_791_728_742,
            state: "not_downloaded".to_string(),
            locked: hw.qwen_locked,
            lock_reason: hw.lock_reason,
            active: false,
        };

        sync_disk_state(&models_dir, &mut gemma);
        sync_disk_state(&models_dir, &mut qwen);

        models.insert(gemma.id.clone(), gemma);
        models.insert(qwen.id.clone(), qwen);

        Ok(Self {
            inner: Arc::new(Mutex::new(ModelManagerInner {
                models_dir,
                models,
                controls: HashMap::new(),
            })),
        })
    }
}

fn sync_disk_state(models_dir: &Path, entry: &mut ModelEntry) {
    let final_path = models_dir.join(format!("{}.gguf", entry.id));
    let part_path = models_dir.join(format!("{}.gguf.part", entry.id));

    if let Ok(meta) = std::fs::metadata(&final_path) {
        entry.downloaded_bytes = meta.len();
        entry.total_bytes = meta.len();
        entry.state = "ready".to_string();
    } else if let Ok(meta) = std::fs::metadata(&part_path) {
        entry.downloaded_bytes = meta.len();
        if meta.len() > 0 {
            entry.state = "paused".to_string();
        }
    }
}

pub fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("Failed to read file for SHA-256: {e}"))?;
    let digest = Sha256::digest(&bytes);
    Ok(hex::encode(digest))
}

pub async fn download_model_to_disk<F>(
    url: &str,
    part_path: &Path,
    final_path: &Path,
    expected_sha256: &str,
    mut control_rx: watch::Receiver<DownloadSignal>,
    mut on_progress: F,
) -> Result<(u64, u64, String), String>
where
    F: FnMut(u64, u64, &str),
{
    if let Some(parent) = part_path.parent() {
        fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create models dir: {e}"))?;
    }

    let existing_len = match fs::metadata(part_path).await {
        Ok(m) => m.len(),
        Err(_) => 0,
    };

    let client = reqwest::Client::builder()
        .user_agent("Tessyr/0.1")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let mut req = client.get(url);
    if existing_len > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={existing_len}-"));
    }

    let mut resp = req
        .send()
        .await
        .map_err(|e| format!("Download request failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP error {status}"));
    }

    let is_partial = status == reqwest::StatusCode::PARTIAL_CONTENT && existing_len > 0;
    let content_len = resp.content_length().unwrap_or(0);
    let total_bytes = if is_partial {
        existing_len + content_len
    } else {
        content_len
    };

    let mut file = if is_partial {
        OpenOptions::new()
            .create(true)
            .append(true)
            .open(part_path)
            .await
            .map_err(|e| format!("Failed to open .part file for append: {e}"))?
    } else {
        OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(part_path)
            .await
            .map_err(|e| format!("Failed to create .part file: {e}"))?
    };

    let mut downloaded = if is_partial { existing_len } else { 0 };

    loop {
        if *control_rx.borrow() == DownloadSignal::Pause {
            file.flush().await.map_err(|e| e.to_string())?;
            return Ok((downloaded, total_bytes, "paused".to_string()));
        }
        if *control_rx.borrow() == DownloadSignal::Cancel {
            drop(file);
            let _ = fs::remove_file(part_path).await;
            return Ok((0, total_bytes, "not_downloaded".to_string()));
        }

        tokio::select! {
            _ = control_rx.changed() => {
                let sig = *control_rx.borrow();
                match sig {
                    DownloadSignal::Pause => {
                        file.flush().await.map_err(|e| e.to_string())?;
                        return Ok((downloaded, total_bytes, "paused".to_string()));
                    }
                    DownloadSignal::Cancel => {
                        drop(file);
                        let _ = fs::remove_file(part_path).await;
                        return Ok((0, total_bytes, "not_downloaded".to_string()));
                    }
                    DownloadSignal::Running => {}
                }
            }
            chunk_res = resp.chunk() => {
                match chunk_res {
                    Ok(Some(chunk)) => {
                        file.write_all(&chunk)
                            .await
                            .map_err(|e| format!("Disk write error: {e}"))?;
                        downloaded += chunk.len() as u64;
                        on_progress(downloaded, total_bytes.max(downloaded), "downloading");
                    }
                    Err(e) => {
                        return Err(format!("Stream error: {e}"));
                    }
                    Ok(None) => break,
                }
            }
        }
    }

    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    on_progress(downloaded, total_bytes.max(downloaded), "verifying");

    let actual_sha = compute_file_sha256(part_path)?;
    if !expected_sha256.trim().is_empty()
        && !actual_sha.eq_ignore_ascii_case(expected_sha256.trim())
    {
        return Err(format!(
            "SHA-256 mismatch: expected {}, got {}",
            expected_sha256.trim(),
            actual_sha
        ));
    }

    if fs::metadata(final_path).await.is_ok() {
        let _ = fs::remove_file(final_path).await;
    }
    fs::rename(part_path, final_path)
        .await
        .map_err(|e| format!("Failed to finalize model file: {e}"))?;

    on_progress(downloaded, total_bytes.max(downloaded), "ready");
    Ok((downloaded, total_bytes.max(downloaded), "ready".to_string()))
}

// --- Tauri Commands ---

#[tauri::command]
pub fn get_hardware_profile() -> Result<HardwareProfile, String> {
    Ok(detect_hardware_profile())
}

#[tauri::command]
pub fn list_models(state: State<'_, ModelManagerState>) -> Result<Vec<ModelEntry>, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|e| format!("Model manager lock error: {e}"))?;
    let mut list: Vec<ModelEntry> = guard.models.values().cloned().collect();
    list.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(list)
}

#[tauri::command]
pub fn set_model_url(
    model_id: String,
    url: String,
    expected_sha256: Option<String>,
    state: State<'_, ModelManagerState>,
) -> Result<ModelEntry, String> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|e| format!("Model manager lock error: {e}"))?;
    let entry = guard
        .models
        .get_mut(&model_id)
        .ok_or_else(|| format!("Unknown model ID: {model_id}"))?;
    entry.url = url;
    if let Some(sha) = expected_sha256 {
        entry.expected_sha256 = sha;
    }
    Ok(entry.clone())
}

#[tauri::command]
pub async fn start_model_download(
    model_id: String,
    app: AppHandle,
    state: State<'_, ModelManagerState>,
) -> Result<ModelEntry, String> {
    let (url, expected_sha, part_path, final_path, control_rx, snapshot) = {
        let mut guard = state
            .inner
            .lock()
            .map_err(|e| format!("Model manager lock error: {e}"))?;

        let models_dir = guard.models_dir.clone();
        let entry = guard
            .models
            .get_mut(&model_id)
            .ok_or_else(|| format!("Unknown model ID: {model_id}"))?;

        if entry.locked {
            return Err(entry
                .lock_reason
                .clone()
                .unwrap_or_else(|| "Model is locked on this hardware.".to_string()));
        }

        entry.state = "downloading".to_string();
        let url = entry.url.clone();
        let expected_sha = entry.expected_sha256.clone();
        let snapshot = entry.clone();

        let (tx, rx) = watch::channel(DownloadSignal::Running);
        guard.controls.insert(model_id.clone(), tx);

        (
            url,
            expected_sha,
            models_dir.join(format!("{model_id}.gguf.part")),
            models_dir.join(format!("{model_id}.gguf")),
            rx,
            snapshot,
        )
    };

    let state_arc = Arc::clone(&state.inner);
    let mid = model_id.clone();

    tokio::spawn(async move {
        let res = download_model_to_disk(
            &url,
            &part_path,
            &final_path,
            &expected_sha,
            control_rx,
            |downloaded, total, st| {
                if let Ok(mut guard) = state_arc.lock() {
                    if let Some(entry) = guard.models.get_mut(&mid) {
                        entry.downloaded_bytes = downloaded;
                        entry.total_bytes = total;
                        entry.state = st.to_string();
                    }
                }
                let _ = app.emit(
                    "model:download_progress",
                    DownloadProgressEvent {
                        model_id: mid.clone(),
                        downloaded_bytes: downloaded,
                        total_bytes: total,
                        state: st.to_string(),
                        error: None,
                    },
                );
            },
        )
        .await;

        match res {
            Ok((downloaded, total, final_state)) => {
                if let Ok(mut guard) = state_arc.lock() {
                    if let Some(entry) = guard.models.get_mut(&mid) {
                        entry.downloaded_bytes = downloaded;
                        entry.total_bytes = total;
                        entry.state = final_state.clone();
                    }
                    guard.controls.remove(&mid);
                }
                let _ = app.emit(
                    "model:download_progress",
                    DownloadProgressEvent {
                        model_id: mid,
                        downloaded_bytes: downloaded,
                        total_bytes: total,
                        state: final_state,
                        error: None,
                    },
                );
            }
            Err(err_msg) => {
                if let Ok(mut guard) = state_arc.lock() {
                    if let Some(entry) = guard.models.get_mut(&mid) {
                        entry.state = "error".to_string();
                    }
                    guard.controls.remove(&mid);
                }
                let _ = app.emit(
                    "model:download_progress",
                    DownloadProgressEvent {
                        model_id: mid,
                        downloaded_bytes: 0,
                        total_bytes: 0,
                        state: "error".to_string(),
                        error: Some(err_msg),
                    },
                );
            }
        }
    });

    Ok(snapshot)
}

#[tauri::command]
pub fn pause_model_download(
    model_id: String,
    state: State<'_, ModelManagerState>,
) -> Result<ModelEntry, String> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|e| format!("Model manager lock error: {e}"))?;
    if let Some(tx) = guard.controls.get(&model_id) {
        let _ = tx.send(DownloadSignal::Pause);
    }
    let entry = guard
        .models
        .get_mut(&model_id)
        .ok_or_else(|| format!("Unknown model ID: {model_id}"))?;
    if entry.state == "downloading" {
        entry.state = "paused".to_string();
    }
    Ok(entry.clone())
}

#[tauri::command]
pub fn cancel_model_download(
    model_id: String,
    state: State<'_, ModelManagerState>,
) -> Result<ModelEntry, String> {
    let models_dir = {
        let guard = state
            .inner
            .lock()
            .map_err(|e| format!("Model manager lock error: {e}"))?;
        if let Some(tx) = guard.controls.get(&model_id) {
            let _ = tx.send(DownloadSignal::Cancel);
        }
        guard.models_dir.clone()
    };

    let part_path = models_dir.join(format!("{model_id}.gguf.part"));
    let _ = std::fs::remove_file(&part_path);

    let mut guard = state
        .inner
        .lock()
        .map_err(|e| format!("Model manager lock error: {e}"))?;
    let entry = guard
        .models
        .get_mut(&model_id)
        .ok_or_else(|| format!("Unknown model ID: {model_id}"))?;
    entry.downloaded_bytes = 0;
    entry.state = "not_downloaded".to_string();
    Ok(entry.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn ram_below_5_5gb_locks_qwen3_4b() {
        let four_gb = 4 * 1024 * 1024 * 1024;
        let low = build_hardware_profile(four_gb, "windows");
        assert!(low.qwen_locked);
        assert!(low
            .lock_reason
            .as_deref()
            .unwrap_or("")
            .contains("Desktop/6GB+ Recommended"));

        let eight_gb = 8 * 1024 * 1024 * 1024;
        let ok = build_hardware_profile(eight_gb, "windows");
        assert!(!ok.qwen_locked);
        assert!(ok.lock_reason.is_none());
    }

    #[tokio::test]
    async fn resumable_range_download_and_sha256_verify() {
        let payload = b"TESSYR_GGUF_MOCK_PAYLOAD_1234567890_ABCDEF";
        let expected_sha = hex::encode(Sha256::digest(payload));

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();

        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                tokio::spawn(async move {
                    let mut buf = [0u8; 1024];
                    let n = sock.read(&mut buf).await.unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let mut offset = 0usize;
                    for line in req.lines() {
                        if let Some(rest) = line.strip_prefix("Range: bytes=") {
                            if let Some(num_str) = rest.strip_suffix('-') {
                                offset = num_str.trim().parse::<usize>().unwrap_or(0);
                            }
                        }
                    }
                    let slice = &payload[offset.min(payload.len())..];
                    let resp_head = if offset > 0 {
                        format!(
                            "HTTP/1.1 206 Partial Content\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nConnection: close\r\n\r\n",
                            slice.len(),
                            offset,
                            payload.len() - 1,
                            payload.len()
                        )
                    } else {
                        format!(
                            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            slice.len()
                        )
                    };
                    let _ = sock.write_all(resp_head.as_bytes()).await;
                    let _ = sock.write_all(slice).await;
                    let _ = sock.shutdown().await;
                });
            }
        });

        let temp_dir = std::env::temp_dir().join(format!(
            "tessyr_dl_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&temp_dir).unwrap();

        let part_path = temp_dir.join("gemma.gguf.part");
        let final_path = temp_dir.join("gemma.gguf");

        // Simulate partial download of first 12 bytes
        std::fs::write(&part_path, &payload[..12]).unwrap();

        let url = format!("http://{addr}/gemma.gguf");
        let (_tx, rx) = watch::channel(DownloadSignal::Running);
        let (downloaded, total, status) =
            download_model_to_disk(&url, &part_path, &final_path, &expected_sha, rx, |_, _, _| {})
                .await
                .expect("resumed download should succeed");

        assert_eq!(status, "ready");
        assert_eq!(downloaded, payload.len() as u64);
        assert_eq!(total, payload.len() as u64);
        assert_eq!(std::fs::read(&final_path).unwrap(), payload);

        // Now verify SHA-256 mismatch fails cleanly
        std::fs::write(&part_path, &payload[..5]).unwrap();
        let (_tx2, rx2) = watch::channel(DownloadSignal::Running);
        let err = download_model_to_disk(
            &url,
            &part_path,
            &final_path,
            "0000000000000000000000000000000000000000000000000000000000000000",
            rx2,
            |_, _, _| {},
        )
        .await
        .unwrap_err();
        assert!(err.contains("SHA-256 mismatch"), "unexpected err: {err}");

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
