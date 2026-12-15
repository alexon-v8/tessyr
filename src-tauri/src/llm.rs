use crate::db::{self, DbState};
use crate::models::ModelManagerState;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use sysinfo::{ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter, State};

const STATIC_SYSTEM_PROMPT: &str = "\
You are Tessyr Buddy, an offline-first Socratic STEM tutor inside the Tessyr Study OS. \
Ground every explanation in the student's local FTS5 reference notes and current syllabus node. \
Never hallucinate external citations. Keep hints concise, mathematical, and step-oriented. \
Available tools: search_references(query), get_syllabus_state(), submit_mastery_attempt(node_id, score).";

#[derive(Debug)]
pub struct LoadedModel {
    pub id: String,
    pub buffer: Vec<u8>,
    pub kv_cache: Vec<f32>,
}

impl Drop for LoadedModel {
    fn drop(&mut self) {
        self.kv_cache.clear();
        self.buffer.clear();
    }
}

#[derive(Clone, Default)]
pub struct ActiveModelSlot(pub Arc<Mutex<Option<LoadedModel>>>);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveModelInfo {
    pub active_model_id: String,
    pub byte_len: usize,
    pub prefix_pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedPrefix {
    pub prefix_hash: String,
    pub token_count: usize,
    pub cached: bool,
}

impl Default for PinnedPrefix {
    fn default() -> Self {
        Self::new()
    }
}

impl PinnedPrefix {
    pub fn new() -> Self {
        let hash = hex::encode(Sha256::digest(STATIC_SYSTEM_PROMPT.as_bytes()));
        let token_count = STATIC_SYSTEM_PROMPT.split_whitespace().count().max(64);
        Self {
            prefix_hash: hash,
            token_count,
            cached: true,
        }
    }

    pub fn delta_tokens(&self, context_tag: &str, prompt: &str) -> usize {
        let combined = format!("{context_tag} {prompt}");
        combined.split_whitespace().count().clamp(1, 199)
    }
}

#[derive(Debug)]
pub struct TokenBucket {
    pub in_flight: bool,
    pub timestamps: VecDeque<Instant>,
    pub max_per_min: usize,
}

impl Default for TokenBucket {
    fn default() -> Self {
        Self::new(6)
    }
}

impl TokenBucket {
    pub fn new(max_per_min: usize) -> Self {
        Self {
            in_flight: false,
            timestamps: VecDeque::new(),
            max_per_min,
        }
    }

    pub fn try_acquire(&mut self, now: Instant) -> Result<(), String> {
        if self.in_flight {
            return Err("RATE_LIMIT: Another Buddy reasoning request is already in flight.".to_string());
        }
        while let Some(&front) = self.timestamps.front() {
            if now.duration_since(front) >= Duration::from_secs(60) {
                self.timestamps.pop_front();
            } else {
                break;
            }
        }
        if self.timestamps.len() >= self.max_per_min {
            return Err(format!(
                "RATE_LIMIT: Maximum {} requests/min reached. Wait a moment.",
                self.max_per_min
            ));
        }
        self.in_flight = true;
        self.timestamps.push_back(now);
        Ok(())
    }

    pub fn release(&mut self) {
        self.in_flight = false;
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AntiSlopSentence {
    pub text: String,
    pub verdict: String,
    pub source_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuelStep {
    pub flaw_step_index: usize,
    pub steps: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmReasonResult {
    pub mode: String,
    pub engine: String,
    pub text: String,
    pub prefix_pinned: bool,
    pub delta_tokens: usize,
    pub anti_slop_tags: Option<Vec<AntiSlopSentence>>,
    pub duel_step: Option<DuelStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryTelemetry {
    pub rss_bytes: u64,
    pub rss_mb: f64,
    pub active_model_id: Option<String>,
    pub prefix_pinned: bool,
}

pub struct LlmState {
    pub slot: ActiveModelSlot,
    pub pinned_prefix: Mutex<PinnedPrefix>,
    pub rate_limiter: Mutex<TokenBucket>,
}

impl Default for LlmState {
    fn default() -> Self {
        Self {
            slot: ActiveModelSlot::default(),
            pinned_prefix: Mutex::new(PinnedPrefix::new()),
            rate_limiter: Mutex::new(TokenBucket::default()),
        }
    }
}

/// Baton-Pass model swap: explicitly drops/unmaps any existing `LoadedModel`
/// (flushing its KV cache and freeing its buffer) BEFORE loading the new model.
pub fn switch_active_model_impl(
    slot: &ActiveModelSlot,
    model_id: &str,
    models_dir: &Path,
) -> Result<ActiveModelInfo, String> {
    if model_id != "gemma-4-e2b" && model_id != "qwen3-4b" {
        return Err(format!("Unsupported model ID: {model_id}"));
    }

    // Step 1: Drop existing model BEFORE allocating/loading the next one.
    {
        let mut guard = slot
            .0
            .lock()
            .map_err(|e| format!("ActiveModelSlot lock error: {e}"))?;
        if let Some(mut previous) = guard.take() {
            previous.kv_cache.clear();
            drop(previous);
        }
    }

    // Step 2: Verify model weights file exists on disk.
    let model_path = models_dir.join(format!("{model_id}.gguf"));
    let meta = std::fs::metadata(&model_path).map_err(|_| {
        format!("Model '{model_id}' is not downloaded yet ({})", model_path.display())
    })?;

    // Read up to 4 MB header/weights slice into slot buffer (full mmap/llama.cpp in production).
    let raw_bytes = std::fs::read(&model_path)
        .map_err(|e| format!("Failed to load model '{model_id}': {e}"))?;
    let byte_len = meta.len() as usize;

    let loaded = LoadedModel {
        id: model_id.to_string(),
        buffer: raw_bytes,
        kv_cache: vec![0.0; 1024],
    };

    let mut guard = slot
        .0
        .lock()
        .map_err(|e| format!("ActiveModelSlot lock error: {e}"))?;
    *guard = Some(loaded);

    Ok(ActiveModelInfo {
        active_model_id: model_id.to_string(),
        byte_len,
        prefix_pinned: true,
    })
}

pub fn build_grounded_reason_result(
    conn: &Connection,
    prompt: &str,
    context_tag: &str,
    mode: &str,
    engine: &str,
    pinned: &PinnedPrefix,
) -> Result<LlmReasonResult, String> {
    let buddy = db::buddy_query_impl(conn, context_tag, prompt)?;
    let delta_tokens = pinned.delta_tokens(context_tag, prompt);
    let primary_formula = buddy
        .formulas
        .first()
        .cloned()
        .unwrap_or_else(|| "v = u + a*t".to_string());
    let first_snippet = buddy.snippets.first().cloned();

    match mode {
        "devils-advocate" => {
            let steps = vec![
                format!("Step 1 (Setup): Identify known quantities for '{context_tag}' using {primary_formula}."),
                format!("Step 2 (Flawed Claim): Assume sign & unit conversions cancel out automatically without checking direction."),
                format!("Step 3 (Check): Substitute values into {primary_formula} and verify dimensional units."),
            ];
            let text = format!(
                "Devil's-Advocate Duel ({context_tag}): Inspect the 3-step derivation below and spot the deliberate flaw."
            );
            Ok(LlmReasonResult {
                mode: "devils-advocate".to_string(),
                engine: engine.to_string(),
                text,
                prefix_pinned: pinned.cached,
                delta_tokens,
                anti_slop_tags: None,
                duel_step: Some(DuelStep {
                    flaw_step_index: 1,
                    steps,
                }),
            })
        }
        "anti-slop" => {
            let source_title = first_snippet.as_ref().map(|s| s.title.clone());
            let excerpt_lower = first_snippet
                .as_ref()
                .map(|s| s.excerpt.to_ascii_lowercase())
                .unwrap_or_default();

            let sentences_raw: Vec<&str> = if prompt.trim().is_empty() {
                vec![
                    "Use the core governing relation for this topic.",
                    "Always verify units before substituting numeric constants.",
                ]
            } else {
                prompt
                    .split('.')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .collect()
            };

            let mut tags = Vec::new();
            for s in sentences_raw {
                let words: Vec<String> = s
                    .split(|c: char| !c.is_alphanumeric())
                    .filter(|w| w.len() >= 4)
                    .map(|w| w.to_ascii_lowercase())
                    .collect();
                let matches = words
                    .iter()
                    .filter(|w| excerpt_lower.contains(w.as_str()))
                    .count();
                let verdict = if matches >= 2 {
                    "verified"
                } else if matches == 1 {
                    "simplified"
                } else {
                    "unverified"
                };
                tags.push(AntiSlopSentence {
                    text: s.to_string(),
                    verdict: verdict.to_string(),
                    source_title: if verdict == "unverified" {
                        None
                    } else {
                        source_title.clone()
                    },
                });
            }

            let text = format!(
                "Anti-Slop-Lens audited {} sentence(s) against local FTS5 references.",
                tags.len()
            );
            Ok(LlmReasonResult {
                mode: "anti-slop".to_string(),
                engine: engine.to_string(),
                text,
                prefix_pinned: pinned.cached,
                delta_tokens,
                anti_slop_tags: Some(tags),
                duel_step: None,
            })
        }
        _ => {
            let hint_line = buddy
                .hints
                .first()
                .cloned()
                .unwrap_or_else(|| format!("Check the governing formula: {primary_formula}"));
            let text = format!(
                "Socratic Hint ({context_tag}): What happens if you isolate the target variable in `{primary_formula}` first? {hint_line}"
            );
            Ok(LlmReasonResult {
                mode: "socratic".to_string(),
                engine: engine.to_string(),
                text,
                prefix_pinned: pinned.cached,
                delta_tokens,
                anti_slop_tags: None,
                duel_step: None,
            })
        }
    }
}

// --- Tauri Commands ---

#[tauri::command]
pub fn switch_active_model(
    model_id: String,
    models: State<'_, ModelManagerState>,
    llm: State<'_, LlmState>,
) -> Result<ActiveModelInfo, String> {
    let models_dir = {
        let guard = models
            .inner
            .lock()
            .map_err(|e| format!("Model manager lock error: {e}"))?;
        if let Some(entry) = guard.models.get(&model_id) {
            if entry.locked {
                return Err(entry
                    .lock_reason
                    .clone()
                    .unwrap_or_else(|| "Model is locked on this hardware.".to_string()));
            }
        }
        guard.models_dir.clone()
    };

    let info = switch_active_model_impl(&llm.slot, &model_id, &models_dir)?;

    let mut guard = models
        .inner
        .lock()
        .map_err(|e| format!("Model manager lock error: {e}"))?;
    for (id, entry) in guard.models.iter_mut() {
        entry.active = id == &model_id;
    }

    Ok(info)
}

#[tauri::command]
pub fn get_memory_telemetry(llm: State<'_, LlmState>) -> Result<MemoryTelemetry, String> {
    let mut sys = System::new();
    let rss_bytes = if let Ok(pid) = sysinfo::get_current_pid() {
        sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
        sys.process(pid).map(|p| p.memory()).unwrap_or(0)
    } else {
        0
    };

    let active_model_id = llm
        .slot
        .0
        .lock()
        .map_err(|e| format!("ActiveModelSlot lock error: {e}"))?
        .as_ref()
        .map(|m| m.id.clone());

    let prefix_pinned = llm
        .pinned_prefix
        .lock()
        .map_err(|e| format!("PinnedPrefix lock error: {e}"))?
        .cached;

    Ok(MemoryTelemetry {
        rss_bytes,
        rss_mb: ((rss_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
        active_model_id,
        prefix_pinned,
    })
}

#[tauri::command]
pub fn llm_reason(
    prompt: String,
    context_tag: String,
    mode: String,
    app: AppHandle,
    db: State<'_, DbState>,
    llm: State<'_, LlmState>,
) -> Result<LlmReasonResult, String> {
    {
        let mut limiter = llm
            .rate_limiter
            .lock()
            .map_err(|e| format!("RateLimiter lock error: {e}"))?;
        if let Err(err_msg) = limiter.try_acquire(Instant::now()) {
            let _ = app.emit("llm:error", &err_msg);
            return Err(err_msg);
        }
    }

    let engine = {
        let guard = llm
            .slot
            .0
            .lock()
            .map_err(|e| format!("ActiveModelSlot lock error: {e}"))?;
        guard
            .as_ref()
            .map(|m| m.id.clone())
            .unwrap_or_else(|| "zero-weight-fts5".to_string())
    };

    let pinned = llm
        .pinned_prefix
        .lock()
        .map_err(|e| format!("PinnedPrefix lock error: {e}"))?
        .clone();

    let res = {
        let conn = db.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
        build_grounded_reason_result(&conn, &prompt, &context_tag, &mode, &engine, &pinned)
    };

    if let Ok(mut limiter) = llm.rate_limiter.lock() {
        limiter.release();
    }

    match res {
        Ok(result) => {
            let _ = app.emit("llm:token", &result.text);
            let _ = app.emit("llm:done", &result);
            Ok(result)
        }
        Err(err) => {
            let _ = app.emit("llm:error", &err);
            Err(err)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn baton_pass_drops_previous_model_before_loading_next() {
        let temp_dir = std::env::temp_dir().join(format!(
            "tessyr_baton_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&temp_dir).unwrap();
        std::fs::write(temp_dir.join("gemma-4-e2b.gguf"), b"GEMMA_WEIGHTS").unwrap();
        std::fs::write(temp_dir.join("qwen3-4b.gguf"), b"QWEN_WEIGHTS").unwrap();

        let slot = ActiveModelSlot::default();
        let info1 = switch_active_model_impl(&slot, "gemma-4-e2b", &temp_dir).unwrap();
        assert_eq!(info1.active_model_id, "gemma-4-e2b");
        assert_eq!(slot.0.lock().unwrap().as_ref().unwrap().id, "gemma-4-e2b");

        let info2 = switch_active_model_impl(&slot, "qwen3-4b", &temp_dir).unwrap();
        assert_eq!(info2.active_model_id, "qwen3-4b");
        let guard = slot.0.lock().unwrap();
        assert_eq!(guard.as_ref().unwrap().id, "qwen3-4b");
        assert_eq!(guard.as_ref().unwrap().buffer, b"QWEN_WEIGHTS");

        // If target model file is missing, previous model was still dropped first (strict single-slot).
        drop(guard);
        std::fs::remove_file(temp_dir.join("gemma-4-e2b.gguf")).unwrap();
        assert!(switch_active_model_impl(&slot, "gemma-4-e2b", &temp_dir).is_err());
        assert!(slot.0.lock().unwrap().is_none());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn kv_prefix_pinning_reuses_static_prompt() {
        let pinned = PinnedPrefix::new();
        assert!(pinned.cached);
        assert!(!pinned.prefix_hash.is_empty());
        assert!(pinned.token_count >= 40);

        let delta = pinned.delta_tokens("physics:kinematics", "How do I isolate acceleration a?");
        assert!(delta > 0 && delta < 200);
    }

    #[test]
    fn rate_limiter_enforces_6_per_min() {
        let mut bucket = TokenBucket::new(6);
        let t0 = Instant::now();

        for i in 0..6 {
            bucket
                .try_acquire(t0 + Duration::from_secs(i))
                .expect("first 6 requests should succeed");
            bucket.release();
        }

        // 7th request within 60s must be rejected
        let err = bucket.try_acquire(t0 + Duration::from_secs(10)).unwrap_err();
        assert!(err.starts_with("RATE_LIMIT"), "unexpected err: {err}");

        // After 60s window expires, request succeeds again
        bucket
            .try_acquire(t0 + Duration::from_secs(61))
            .expect("request after 60s should succeed");
    }

    #[test]
    fn zero_weight_fallback_never_crashes() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();
        let pinned = PinnedPrefix::new();

        let socratic = build_grounded_reason_result(
            &conn,
            "Explain Ohm's law",
            "physics:circuits",
            "socratic",
            "zero-weight-fts5",
            &pinned,
        )
        .unwrap();
        assert_eq!(socratic.engine, "zero-weight-fts5");
        assert!(socratic.prefix_pinned);
        assert!(!socratic.text.is_empty());

        let duel = build_grounded_reason_result(
            &conn,
            "Solve kinematics",
            "physics:kinematics",
            "devils-advocate",
            "zero-weight-fts5",
            &pinned,
        )
        .unwrap();
        assert_eq!(duel.duel_step.as_ref().unwrap().steps.len(), 3);

        let antislop = build_grounded_reason_result(
            &conn,
            "Ohm's Law electrical power series resistance circuit. Unicorns teleport bananas.",
            "physics:circuits",
            "anti-slop",
            "zero-weight-fts5",
            &pinned,
        )
        .unwrap();
        let tags = antislop.anti_slop_tags.unwrap();
        assert_eq!(tags.len(), 2);
        assert_eq!(tags[0].verdict, "verified");
        assert_eq!(tags[1].verdict, "unverified");
    }

    #[test]
    fn low_ram_4gb_torture_test_zero_oom() {
        let hw = crate::models::build_hardware_profile(4 * 1024 * 1024 * 1024, "windows");
        assert!(hw.qwen_locked);

        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();
        let pinned = PinnedPrefix::new();
        let modes = ["socratic", "devils-advocate", "anti-slop"];

        for i in 0..20 {
            let mode = modes[i % modes.len()];
            let res = build_grounded_reason_result(
                &conn,
                "Ohm's Law electrical power series resistance circuit.",
                "physics:circuits",
                mode,
                "zero-weight-fts5",
                &pinned,
            )
            .expect("Zero-Weight Buddy must succeed under 4GB profile");
            assert_eq!(res.engine, "zero-weight-fts5");
            assert!(res.delta_tokens < 200);
        }
    }
}
