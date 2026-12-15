<div align="center">
  <img src="src-tauri/icons/tessyr_logo.svg" alt="Tessyr Logo" width="120" height="120" />
  <h1>Tessyr — Offline-First Student Study OS (v1.0.0)</h1>
  <p>
    <strong>Fog-of-War Syllabus Hex Map · Sandboxed HTML5 Cartridges · Cryptographic Receipt-Vault · Zero-Weight &amp; Local LLM Buddy</strong>
  </p>
</div>

---

## Overview

**Tessyr** is a cross-platform, 100% offline-first student study OS built with **Tauri v2** (Rust + bundled SQLite FTS5) and **Vite + TypeScript** (dark obsidian theme, zero external CDN fonts or stylesheets). It transforms any school syllabus into an interactive **Fog-of-War** hex map where each study node launches sandboxed micro-apps (**Cartridges**) through a strict `HubSDK` JSON-RPC bridge.

---

## Core Architecture

- **Fog-of-War Syllabus Hex Map**: Interactive pan/zoom SVG hex graph with `fogged`, `frontier`, and `cleared` states plus glowing shortcut tunnels between mastered foundational nodes.
- **Sandboxed `CartridgeRunner` & `HubSDK`**:
  - `<iframe sandbox="allow-scripts">` with strict CSP (`default-src 'none'; connect-src 'none'`).
  - 64 KB JSON-RPC payload cap, strict `manifest.permissions` enforcement (`ERR_PERMISSION_DENIED`), 256 KB per-cartridge SQLite KV storage, anti-cheat (`TOO_FAST`, `DUPLICATE_HASH`), and 2.0s/2.5s Watchdog infinite-loop killer.
- **Cryptographic `Receipt-Vault` & DNA-Avatar**:
  - Every accepted mastery attempt appends a SHA-256 hash-chained receipt (`merkle_receipts`), updates a rolling 128-hex `merkle_root`, mints Break-Room credits, and supports full genesis-to-tip integrity verification (`PASS` / `TAMPERED`).
  - Deterministic 24-byte vector SVG `DNA-Avatar` generator & customizer.
- **Zero-Weight & Baton-Pass Local AI (`Buddy`)**:
  - Works 100% offline at **0 MB** via Rust SQLite FTS5 reference notes and formula rearrangements (`Socratic Co-Pilot`, `Devil's-Advocate`, `Anti-Slop-Lens`).
  - Optional Model Manager with RAM guard (<5.5 GB locks `Qwen3-4B`), resumable HTTP Range + SHA-256 verification, KV-cache prefix pinning, and strict single-slot Baton-Pass swapping (`Gemma 4-E2B` ↔ `Qwen3-4B`).
- **Native Reference Reader, LAN-Arena, Dead-Drop & `.cart.html` Export**:
  - CORS-free `reqwest` educational article indexer into SQLite FTS5.
  - Local `tokio-tungstenite` WebSocket + SVG QR code room server (`LAN-Arena`) and `Dead-Drop` co-op focus sprints.
  - Portable `< 50 KB` single-file `.cart.html` exporter.
- **Cartridge-Forge, 5-Second Sandbox Linter & Bug-Museum**:
  - Dual-mode (`Knob & Prompt` + `Raw Code` hot-reload) cartridge studio, static + 3s headless iframe `360x640` linter, and Web Worker-verified FSRS `Bug-Museum` misconception mutator.
- **PackHub, PipeHub & Zero-Dollar Cloud**:
  - `.pack.json` Curriculum-Forking & Hugging Face Anchor Packs (`Bit-Swarm-Packs` LAN discovery + SHA-256).
  - `PipeHub` composable macro workflows chaining `manifest.pipe.emits` → `SessionContext.pipeInput`.
  - Turso + Cloudflare Worker edge API, Google Drive `appDataFolder` AES-256-GCM `Vault-Bounce`, and GitHub Actions Hub Registry CI.

---

## Pre-Bundled Starter Cartridges (10 + Diagnostics)

| ID | Title | Hub | Domain |
|---|---|---|---|
| `devteam.sdk-selftest` | SDK Self-Test & Kinematics I | `GameHub` | Diagnostics / KV / CSP / Watchdog |
| `devteam.vector-breach` | Vector-Breach | `GameHub` | 2D Kinematics & Ricochet |
| `devteam.logic-siege` | Logic-Siege | `GameHub` | Binary Packet Logic Gate TD |
| `devteam.stoich-core` | Stoich-Core | `GameHub` | Chemical Balancing & Limiting Reagents |
| `devteam.chrono-glitch` | Chrono-Glitch | `GameHub` | Historical & Biological Timeline Anomalies |
| `devteam.formula-web` | Formula-Web | `UtilHub` | 15-Formula Algebraic Rearranger |
| `devteam.error-ledger` | Error-Ledger | `UtilHub` | 2-Tap Mistake Logger & Score-Leak Chart |
| `devteam.omni-pulse` | Omni-Pulse | `UtilHub` | Exam Split-Timer & Web Audio Focus Synth |
| `devteam.circuit-zero` | Circuit-Zero | `LabHub` | DC Breadboard & Logic Gate Simulator |
| `devteam.optics-bench` | Optics-Bench | `LabHub` | Ray-Tracing Mirror & Thin-Lens Bench |
| `devteam.trap-pack-01` | Trap-Pack 01 | `DrillHub` | Pipe-Aware Procedural Recall Drill |

---

## Development & Release Builds

```bash
# Install frontend dependencies
npm install

# Run Vite dev server
npm run dev

# Run Rust SQLite / Backend unit tests (21 tests)
cd src-tauri && cargo test

# Build release packages
npm run build:msi   # Windows x64 Setup Wizard / MSI
npm run build:apk   # Android arm64-v8a APK
```
