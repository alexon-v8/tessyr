use futures_util::{SinkExt, StreamExt};
use qrcode::render::svg;
use qrcode::QrCode;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::UdpSocket;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, mpsc, watch};
use tokio_tungstenite::tungstenite::Message;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPeer {
    pub id: String,
    pub name: String,
    pub joined_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanRoomInfo {
    pub active: bool,
    pub room_name: String,
    pub room_code: String,
    pub ws_url: String,
    pub qr_svg: String,
    pub peers: Vec<LanPeer>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LanMessageEvent {
    peer_id: String,
    payload: String,
}

pub struct ActiveRoom {
    pub room_code: String,
    pub room_name: String,
    pub port: u16,
    pub local_ip: String,
    pub ws_url: String,
    pub qr_svg: String,
    pub peers: HashMap<String, LanPeer>,
    pub peer_txs: HashMap<String, mpsc::UnboundedSender<String>>,
    pub next_peer_seq: u64,
    pub shutdown_tx: watch::Sender<bool>,
    pub tx_broadcast: broadcast::Sender<String>,
}

#[derive(Default)]
pub struct LanState {
    pub inner: Arc<Mutex<Option<ActiveRoom>>>,
}

fn now_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn detect_local_ipv4() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

pub fn generate_qr_svg(content: &str) -> Result<String, String> {
    let code = QrCode::new(content.as_bytes())
        .map_err(|e| format!("Failed to generate QR code: {e}"))?;
    let svg_str = code
        .render::<svg::Color>()
        .min_dimensions(180, 180)
        .dark_color(svg::Color("#020617"))
        .light_color(svg::Color("#F8FAFC"))
        .build();
    Ok(svg_str)
}

pub fn build_room_info(
    room_name: &str,
    room_code: &str,
    local_ip: &str,
    port: u16,
    peers: Vec<LanPeer>,
) -> Result<LanRoomInfo, String> {
    let ws_url = format!("ws://{local_ip}:{port}/room/{room_code}");
    let qr_svg = generate_qr_svg(&ws_url)?;
    Ok(LanRoomInfo {
        active: true,
        room_name: room_name.to_string(),
        room_code: room_code.to_string(),
        ws_url,
        qr_svg,
        peers,
    })
}

fn generate_room_code() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{:06X}", (nanos & 0xFFFFFF) as u32)
}

fn render_join_html(room_name: &str, room_code: &str, ws_url: &str) -> String {
    format!(
        r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tessyr LAN-Arena — {room_name}</title>
  <style>
    body {{ margin:0; font-family: system-ui, sans-serif; background:#020617; color:#F8FAFC; padding:16px; }}
    .card {{ max-width:480px; margin:0 auto; background:#0F172A; border:1px solid #1E293B; border-radius:12px; padding:16px; }}
    h1 {{ font-size:18px; margin:0 0 8px; color:#38BDF8; }}
    .meta {{ font-size:13px; color:#94A3B8; margin-bottom:12px; }}
    #log {{ background:#020617; border:1px solid #1E293B; border-radius:8px; height:220px; overflow:auto; padding:8px; font-family:monospace; font-size:12px; margin-bottom:12px; }}
    .row {{ display:flex; gap:8px; }}
    input {{ flex:1; background:#1E293B; color:#F8FAFC; border:1px solid #334155; border-radius:8px; padding:10px; }}
    button {{ background:#38BDF8; color:#020617; border:none; border-radius:8px; padding:10px 14px; font-weight:600; cursor:pointer; }}
  </style>
</head>
<body>
  <div class="card">
    <h1>Tessyr LAN-Arena: {room_name}</h1>
    <div class="meta">Room Code: <strong>{room_code}</strong> · Status: <span id="st">Connecting...</span></div>
    <div id="log"></div>
    <div class="row">
      <input id="msg" placeholder="Send message to squad..." />
      <button id="send">Send</button>
    </div>
  </div>
  <script>
    const st = document.getElementById('st');
    const log = document.getElementById('log');
    const msg = document.getElementById('msg');
    const ws = new WebSocket({ws_json});
    function add(line) {{ const d = document.createElement('div'); d.textContent = line; log.appendChild(d); log.scrollTop = log.scrollHeight; }}
    ws.onopen = () => {{ st.textContent = 'Connected'; add('[connected]'); }};
    ws.onclose = () => {{ st.textContent = 'Disconnected'; add('[disconnected]'); }};
    ws.onmessage = (ev) => add('< ' + ev.data);
    document.getElementById('send').onclick = () => {{
      if (!msg.value.trim()) return;
      ws.send(msg.value);
      add('> ' + msg.value);
      msg.value = '';
    }};
  </script>
</body>
</html>"#,
        ws_json = serde_json::to_string(ws_url).unwrap_or_else(|_| "\"\"".to_string())
    )
}

async fn handle_tcp_connection(
    mut stream: TcpStream,
    state_arc: Arc<Mutex<Option<ActiveRoom>>>,
    app: AppHandle,
    room_name: String,
    room_code: String,
    ws_url: String,
) {
    let mut peek_buf = [0u8; 1024];
    let n = match stream.peek(&mut peek_buf).await {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let head_lower = String::from_utf8_lossy(&peek_buf[..n]).to_ascii_lowercase();

    if !head_lower.contains("upgrade: websocket") {
        let mut discard = [0u8; 2048];
        let _ = stream.read(&mut discard).await;
        let html = render_join_html(&room_name, &room_code, &ws_url);
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            html.len(),
            html
        );
        let _ = stream.write_all(resp.as_bytes()).await;
        let _ = stream.shutdown().await;
        return;
    }

    let ws_stream = match tokio_tungstenite::accept_async(stream).await {
        Ok(ws) => ws,
        Err(_) => return,
    };

    let (mut ws_write, mut ws_read) = ws_stream.split();
    let (peer_tx, mut peer_rx) = mpsc::unbounded_channel::<String>();

    let (peer_id, mut broadcast_rx, peer_snapshot) = {
        let mut guard = match state_arc.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        let Some(room) = guard.as_mut() else {
            return;
        };
        room.next_peer_seq += 1;
        let id = format!("peer-{}", room.next_peer_seq);
        let peer = LanPeer {
            id: id.clone(),
            name: format!("Scholar {}", room.next_peer_seq),
            joined_at: now_epoch_secs(),
        };
        room.peers.insert(id.clone(), peer);
        room.peer_txs.insert(id.clone(), peer_tx);
        let rx = room.tx_broadcast.subscribe();
        let list: Vec<LanPeer> = room.peers.values().cloned().collect();
        (id, rx, list)
    };

    if let Ok(peers_json) = serde_json::to_string(&serde_json::json!({
        "type": "peers",
        "peers": peer_snapshot,
    })) {
        if let Ok(guard) = state_arc.lock() {
            if let Some(room) = guard.as_ref() {
                let _ = room.tx_broadcast.send(peers_json);
            }
        }
    }

    loop {
        tokio::select! {
            Some(direct_msg) = peer_rx.recv() => {
                if ws_write.send(Message::Text(direct_msg)).await.is_err() {
                    break;
                }
            }
            Ok(bcast_msg) = broadcast_rx.recv() => {
                if ws_write.send(Message::Text(bcast_msg)).await.is_err() {
                    break;
                }
            }
            incoming = ws_read.next() => {
                match incoming {
                    Some(Ok(Message::Text(txt))) => {
                        let _ = app.emit("lan:message", LanMessageEvent {
                            peer_id: peer_id.clone(),
                            payload: txt.clone(),
                        });
                        if let Ok(guard) = state_arc.lock() {
                            if let Some(room) = guard.as_ref() {
                                let _ = room.tx_broadcast.send(txt);
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }

    // Cleanup disconnected peer
    let remaining_peers: Option<Vec<LanPeer>> = {
        if let Ok(mut guard) = state_arc.lock() {
            if let Some(room) = guard.as_mut() {
                room.peers.remove(&peer_id);
                room.peer_txs.remove(&peer_id);
                Some(room.peers.values().cloned().collect())
            } else {
                None
            }
        } else {
            None
        }
    };

    if let Some(peers) = remaining_peers {
        if let Ok(peers_json) = serde_json::to_string(&serde_json::json!({
            "type": "peers",
            "peers": peers,
        })) {
            if let Ok(guard) = state_arc.lock() {
                if let Some(room) = guard.as_ref() {
                    let _ = room.tx_broadcast.send(peers_json);
                }
            }
        }
    }
}

fn stop_active_room_locked(guard: &mut Option<ActiveRoom>) {
    if let Some(room) = guard.take() {
        let _ = room.shutdown_tx.send(true);
    }
}

#[tauri::command]
pub async fn lan_start_room(
    room_name: String,
    app: AppHandle,
    state: State<'_, LanState>,
) -> Result<LanRoomInfo, String> {
    {
        let mut guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
        stop_active_room_locked(&mut guard);
    }

    let listener = TcpListener::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("Failed to bind LAN listener: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to inspect local port: {e}"))?
        .port();

    let local_ip = detect_local_ipv4();
    let room_code = generate_room_code();
    let clean_name = if room_name.trim().is_empty() {
        "Tessyr Squad".to_string()
    } else {
        room_name.trim().to_string()
    };

    let info = build_room_info(&clean_name, &room_code, &local_ip, port, Vec::new())?;
    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
    let (tx_broadcast, _) = broadcast::channel::<String>(64);

    {
        let mut guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
        *guard = Some(ActiveRoom {
            room_code: info.room_code.clone(),
            room_name: info.room_name.clone(),
            port,
            local_ip,
            ws_url: info.ws_url.clone(),
            qr_svg: info.qr_svg.clone(),
            peers: HashMap::new(),
            peer_txs: HashMap::new(),
            next_peer_seq: 0,
            shutdown_tx,
            tx_broadcast,
        });
    }

    let state_arc = Arc::clone(&state.inner);
    let r_name = info.room_name.clone();
    let r_code = info.room_code.clone();
    let r_ws = info.ws_url.clone();

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                accept_res = listener.accept() => {
                    match accept_res {
                        Ok((stream, _addr)) => {
                            let arc_clone = Arc::clone(&state_arc);
                            let app_clone = app.clone();
                            let rn = r_name.clone();
                            let rc = r_code.clone();
                            let rw = r_ws.clone();
                            tokio::spawn(async move {
                                handle_tcp_connection(stream, arc_clone, app_clone, rn, rc, rw).await;
                            });
                        }
                        Err(_) => break,
                    }
                }
            }
        }
    });

    Ok(info)
}

#[tauri::command]
pub fn lan_stop_room(state: State<'_, LanState>) -> Result<(), String> {
    let mut guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
    stop_active_room_locked(&mut guard);
    Ok(())
}

#[tauri::command]
pub fn lan_get_peers(state: State<'_, LanState>) -> Result<Vec<LanPeer>, String> {
    let guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
    match guard.as_ref() {
        Some(room) => Ok(room.peers.values().cloned().collect()),
        None => Ok(Vec::new()),
    }
}

#[tauri::command]
pub fn lan_broadcast(payload: String, state: State<'_, LanState>) -> Result<(), String> {
    let guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
    let room = guard
        .as_ref()
        .ok_or_else(|| "No active LAN room.".to_string())?;
    let _ = room.tx_broadcast.send(payload);
    Ok(())
}

#[tauri::command]
pub fn lan_send_to(
    peer_id: String,
    payload: String,
    state: State<'_, LanState>,
) -> Result<(), String> {
    let guard = state.inner.lock().map_err(|e| format!("LAN lock error: {e}"))?;
    let room = guard
        .as_ref()
        .ok_or_else(|| "No active LAN room.".to_string())?;
    let tx = room
        .peer_txs
        .get(&peer_id)
        .ok_or_else(|| format!("Peer not found: {peer_id}"))?;
    tx.send(payload)
        .map_err(|e| format!("Failed to send to peer {peer_id}: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn qr_svg_and_room_info_generation() {
        let info = build_room_info("Physics Squad", "A1B2C3", "192.168.1.42", 45123, Vec::new())
            .expect("room info should build");

        assert!(info.active);
        assert_eq!(info.room_name, "Physics Squad");
        assert_eq!(info.room_code, "A1B2C3");
        assert_eq!(info.ws_url, "ws://192.168.1.42:45123/room/A1B2C3");
        assert!(info.qr_svg.contains("<svg"));
        assert!(info.qr_svg.contains("</svg>"));
    }
}
