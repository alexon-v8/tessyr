use crate::db::DbState;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use url::Url;

const MAX_BODY_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceDoc {
    pub title: String,
    pub url: String,
    pub topic_tag: String,
    pub body: String,
    pub fetched_at: i64,
}

#[derive(Debug, Deserialize)]
struct WikiSummary {
    title: Option<String>,
    extract: Option<String>,
}

fn now_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn validate_open_edu_url(raw_url: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw_url).map_err(|e| format!("Invalid URL: {e}"))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| "URL missing host".to_string())?
        .to_ascii_lowercase();

    let is_local = host == "localhost" || host == "127.0.0.1";
    if parsed.scheme() != "https" && !(is_local && parsed.scheme() == "http") {
        return Err("Only https:// URLs are permitted for educational reference fetching.".to_string());
    }

    let allowed = matches!(
        host.as_str(),
        "en.wikipedia.org"
            | "wikipedia.org"
            | "openstax.org"
            | "arxiv.org"
            | "export.arxiv.org"
            | "raw.githubusercontent.com"
            | "localhost"
            | "127.0.0.1"
    ) || host.ends_with(".wikipedia.org")
        || host.ends_with(".openstax.org");

    if !allowed {
        return Err(format!(
            "Host '{host}' is not on the open educational allowlist (wikipedia.org, openstax.org, arxiv.org, raw.githubusercontent.com)."
        ));
    }

    Ok(parsed)
}

fn remove_tag_blocks(input: &str, tag: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let open_pat = format!("<{tag}");
    let close_pat = format!("</{tag}>");
    let mut out = String::with_capacity(input.len());
    let mut cursor = 0;

    while let Some(rel_start) = lower[cursor..].find(&open_pat) {
        let start = cursor + rel_start;
        out.push_str(&input[cursor..start]);
        if let Some(rel_end) = lower[start..].find(&close_pat) {
            cursor = start + rel_end + close_pat.len();
        } else {
            // Unclosed tag: drop rest of block
            cursor = input.len();
            break;
        }
    }
    if cursor < input.len() {
        out.push_str(&input[cursor..]);
    }
    out
}

fn extract_html_title(input: &str) -> String {
    let lower = input.to_ascii_lowercase();
    if let Some(start) = lower.find("<title") {
        if let Some(gt_rel) = lower[start..].find('>') {
            let content_start = start + gt_rel + 1;
            if let Some(end_rel) = lower[content_start..].find("</title>") {
                return decode_entities(&input[content_start..content_start + end_rel])
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
            }
        }
    }
    String::new()
}

fn decode_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}

fn truncate_utf8(s: &str, max_bytes: usize) -> String {
    if s.len() <= max_bytes {
        return s.to_string();
    }
    let mut end = max_bytes;
    while !s.is_char_boundary(end) && end > 0 {
        end -= 1;
    }
    s[..end].to_string()
}

/// Strips `<script>`, `<style>`, `<nav>`, `<header>`, `<footer>`, and HTML tags,
/// collapses whitespace, and returns `(title, clean_body)` capped at 64 KB.
pub fn strip_html_to_text(html: &str) -> (String, String) {
    let title = extract_html_title(html);
    let mut cleaned = html.to_string();
    for tag in ["script", "style", "nav", "header", "footer"] {
        cleaned = remove_tag_blocks(&cleaned, tag);
    }

    let mut text = String::with_capacity(cleaned.len() / 2);
    let mut in_tag = false;
    for ch in cleaned.chars() {
        match ch {
            '<' => {
                in_tag = true;
                text.push(' ');
            }
            '>' => {
                in_tag = false;
                text.push(' ');
            }
            _ if !in_tag => text.push(ch),
            _ => {}
        }
    }

    let decoded = decode_entities(&text);
    let collapsed = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    (title, truncate_utf8(&collapsed, MAX_BODY_BYTES))
}

pub fn insert_reference_impl(conn: &Connection, doc: &ReferenceDoc) -> Result<(), String> {
    conn.execute(
        "INSERT INTO references_fts (title, url, topic_tag, body, fetched_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            doc.title,
            doc.url,
            doc.topic_tag,
            doc.body,
            doc.fetched_at.to_string()
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn sanitize_fts_query(raw: &str) -> String {
    raw.split(|c: char| !c.is_alphanumeric())
        .filter(|s| s.len() >= 2)
        .map(|s| format!("{s}*"))
        .collect::<Vec<_>>()
        .join(" OR ")
}

pub fn search_references_impl(
    conn: &Connection,
    query: &str,
    limit: usize,
) -> Result<Vec<ReferenceDoc>, String> {
    let capped_limit = limit.clamp(1, 50) as i64;
    let fts_expr = sanitize_fts_query(query);
    let mut results = Vec::new();

    if !fts_expr.is_empty() {
        let mut stmt = conn
            .prepare(
                "SELECT title, url, topic_tag, body, fetched_at
                 FROM references_fts
                 WHERE references_fts MATCH ?1
                 ORDER BY rank
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![fts_expr, capped_limit], |row| {
                let fetched_str: String = row.get(4)?;
                let fetched_at = fetched_str.parse::<i64>().unwrap_or(0);
                Ok(ReferenceDoc {
                    title: row.get(0)?,
                    url: row.get(1)?,
                    topic_tag: row.get(2)?,
                    body: row.get(3)?,
                    fetched_at,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            results.push(r.map_err(|e| e.to_string())?);
        }
    }

    if results.is_empty() {
        let like_pattern = format!("%{}%", query.trim());
        let mut stmt = conn
            .prepare(
                "SELECT title, url, topic_tag, body, fetched_at
                 FROM references_fts
                 WHERE title LIKE ?1 OR topic_tag LIKE ?1 OR body LIKE ?1
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![like_pattern, capped_limit], |row| {
                let fetched_str: String = row.get(4)?;
                let fetched_at = fetched_str.parse::<i64>().unwrap_or(0);
                Ok(ReferenceDoc {
                    title: row.get(0)?,
                    url: row.get(1)?,
                    topic_tag: row.get(2)?,
                    body: row.get(3)?,
                    fetched_at,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            results.push(r.map_err(|e| e.to_string())?);
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn fetch_reference(
    url: String,
    topic_tag: Option<String>,
    state: State<'_, DbState>,
) -> Result<ReferenceDoc, String> {
    let parsed = validate_open_edu_url(&url)?;
    let client = reqwest::Client::builder()
        .user_agent("Tessyr/0.1")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

    let resp = client
        .get(parsed.clone())
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP error {}", resp.status()));
    }

    let raw_text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?;

    let (title, body) = if parsed.path().contains("/api/rest_v1/page/summary/") {
        if let Ok(summary) = serde_json::from_str::<WikiSummary>(&raw_text) {
            let t = summary.title.unwrap_or_else(|| "Wikipedia Summary".to_string());
            let b = truncate_utf8(&summary.extract.unwrap_or_default(), MAX_BODY_BYTES);
            (t, b)
        } else {
            strip_html_to_text(&raw_text)
        }
    } else {
        strip_html_to_text(&raw_text)
    };

    let final_title = if title.is_empty() {
        parsed.host_str().unwrap_or("Reference").to_string()
    } else {
        title
    };

    let doc = ReferenceDoc {
        title: final_title,
        url: parsed.to_string(),
        topic_tag: topic_tag.unwrap_or_else(|| "general".to_string()),
        body,
        fetched_at: now_epoch_secs(),
    };

    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    insert_reference_impl(&conn, &doc)?;
    Ok(doc)
}

#[tauri::command]
pub fn search_references(
    query: String,
    limit: Option<usize>,
    state: State<'_, DbState>,
) -> Result<Vec<ReferenceDoc>, String> {
    let conn = state.conn.lock().map_err(|e| format!("DB lock error: {e}"))?;
    search_references_impl(&conn, &query, limit.unwrap_or(10))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strip_html_removes_chrome_and_extracts_title() {
        let html = r#"
            <html>
              <head>
                <title>Snell's Law &amp; Optics</title>
                <style>.hidden { display: none; }</style>
                <script>console.log("ignore me");</script>
              </head>
              <body>
                <header>Site Header</header>
                <nav>Menu Item</nav>
                <main>
                  <h1>Refraction</h1>
                  <p>Light bends according to n1*sin(theta1) = n2*sin(theta2).</p>
                </main>
                <footer>Copyright 2026</footer>
              </body>
            </html>
        "#;

        let (title, body) = strip_html_to_text(html);
        assert_eq!(title, "Snell's Law & Optics");
        assert!(body.contains("Refraction"));
        assert!(body.contains("n1*sin(theta1) = n2*sin(theta2)"));
        assert!(!body.contains("console.log"));
        assert!(!body.contains("display: none"));
        assert!(!body.contains("Site Header"));
        assert!(!body.contains("Menu Item"));
        assert!(!body.contains("Copyright 2026"));
    }

    #[test]
    fn fts5_reference_insert_and_search_roundtrip() {
        let db = DbState::open_in_memory().unwrap();
        let conn = db.conn.lock().unwrap();

        let doc = ReferenceDoc {
            title: "Wave-Particle Duality".to_string(),
            url: "https://en.wikipedia.org/wiki/Wave-particle_duality".to_string(),
            topic_tag: "physics:quantum".to_string(),
            body: "Photons exhibit both wave interference and discrete quanta.".to_string(),
            fetched_at: 1700000000,
        };
        insert_reference_impl(&conn, &doc).unwrap();

        let hits = search_references_impl(&conn, "duality interference", 5).unwrap();
        assert!(!hits.is_empty());
        assert_eq!(hits[0].title, "Wave-Particle Duality");
        assert_eq!(hits[0].fetched_at, 1700000000);

        // Punctuation fallback test
        let punct_hits = search_references_impl(&conn, "???", 5).unwrap();
        assert!(punct_hits.is_empty());
    }

    #[test]
    fn url_allowlist_enforced() {
        assert!(validate_open_edu_url("https://en.wikipedia.org/api/rest_v1/page/summary/Kinematics").is_ok());
        assert!(validate_open_edu_url("http://en.wikipedia.org/wiki/Kinematics").is_err());
        assert!(validate_open_edu_url("https://evil.example.com/malware").is_err());
    }
}
