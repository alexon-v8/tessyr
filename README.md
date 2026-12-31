<div align="center">
  <img src="src-tauri/icons/tessyr_logo.svg" alt="Tessyr Logo" width="120" height="120" />
  <h1>Tessyr — Study Smarter Offline (v1.0.0)</h1>
  <p>
    <strong>Mobile-First Student Study App · Offline Study Path · Interactive Games &amp; Labs · Flashcards &amp; Notes · Parent Summary</strong>
  </p>
</div>

---

## Overview

**Tessyr** is a 100% offline-first, cross-platform study app for school and competitive-exam students built with **Tauri v2** (Rust + bundled SQLite FTS5) and **Vite + TypeScript** (zero external CDN fonts or stylesheets). It runs on Android, Windows, macOS, and Linux—giving students a clean, warm, distraction-free mobile-first workspace (`360px+` portrait scaling cleanly to desktop split-pane).

---

## What's New in v1.0.0 (Student-First Redesign)

- **4 Clean, Thumb-Friendly Tabs**:
  - **Study** — *Continue where you left off* hero card with animated **Daily Goal Ring**, 1-tap **Resume**, and a vertical scrollable **Chapter Path** (`Locked`, `Ready`, `Mastered`).
  - **Practice** — Categorized **Study Games**, **Quick Drills**, **Speed Runs**, and a built-in **Focus Sprint** distraction-free timer (`15 / 25 / 45 min`).
  - **Library** — Offline **Notes** (with compressed photo attachments stored in **IndexedDB**—never bloating `localStorage`), 3D tap-to-flip **Flashcards** (`Hard` / `Easy`), searchable **Formulas**, **Mistake Bank**, and an **Add Note / Scan** quick sheet.
  - **Profile** — Customizable geometric avatar, streak & XP progress bar, 7-day **Weekly Study Chart**, plain-English **Parent Summary** card with verified study record (raw proof hidden behind *"Show technical proof"*), and **Settings**.
- **3-Step Learning Flow**: Every activity opens with **Quick Concept** (key formulas & intuition) → full-screen **Play / Solve** (floating `×` & `?` pills) → **Review & Save** (XP earned, 1-tap confidence check auto-queuing shaky/missed topics to **Mistake Bank**).
- **Dark Obsidian & Crisp Light Mode**: Refined Dark Obsidian default with a 1-tap Light/Dark theme switch in `Profile → Settings`.
- **Opt-In Creator Mode** *(OFF by default)*: Advanced tools—Cartridge Forge, PipeHub Macros, PackHub, Model Manager, LAN-Arena, and SDK Self-Test—stay neatly tucked inside **Creator Studio** when toggled ON.
- **Modular State Architecture & Real App Icons**: Split `src/bridge/backend.ts` (71 KB → 2.7 KB facade) into `src/state/{adapter,studyStore,libraryStore,profileStore,mediaStore}.ts`, and generated multi-resolution PNG/ICO icons (`32`, `128`, `256`) from `src-tauri/icons/tessyr_logo.svg`.

---

## Built-In Interactive Activities

| Activity | Category | Subject |
|---|---|---|
| **Vector Breach** | Study Game | Physics — 2D Kinematics & Ricochet |
| **Logic Siege** | Study Game | CS — Binary Packets & Logic Gates |
| **Stoich Core** | Study Game | Chemistry — Balancing & Limiting Reagents |
| **Chrono Glitch** | Study Game | History / Bio — Timeline Anomalies |
| **Formula Web** | Tool / Drill | Physics & Math — 15-Formula Rearranger |
| **Error Ledger** | Tool / Drill | Study Skills — Mistake Bank Logger |
| **Omni Pulse** | Tool | Focus — Split-Timer & Web Audio Synth |
| **Circuit Zero** | Lab | Physics — DC Breadboard & Logic Gates |
| **Optics Bench** | Lab | Physics — Ray-Tracing Mirror & Thin Lens |
| **Trap Pack 01** | Quick Drill | Math & Science — Procedural Recall |

---

## Under the Hood (Security, Offline AI & Cloud)

- **Sandboxed Micro-Apps**: Activities run inside `<iframe sandbox="allow-scripts">` with strict CSP (`default-src 'none'; connect-src 'none'`), 256 KB per-app SQLite KV quota, anti-cheat checks, and a 2.5s watchdog.
- **Tamper-Evident Study Proof**: Accepted sessions append a SHA-256 hash-chained receipt (`merkle_receipts`) verified end-to-end inside `Profile → Parent Summary`.
- **Offline Smart Help**: Works completely offline at **0 MB** using Rust SQLite FTS5 reference notes and formula hints; optional local weights (`Gemma 4-E2B` / `Qwen3-4B`) with RAM guard and Baton-Pass swapping live in Creator Mode.
- **Zero-Dollar Cloud & Community Registry**: Optional Turso + Cloudflare Worker edge API (`cloud/`), Google Drive `appDataFolder` AES-256-GCM backups, and GitHub Actions Hub Registry CI (`hub-registry/`).

---

## Downloads

Grab the latest installer for your device from the [GitHub Releases](https://github.com/alexon-v8/tessyr/releases/tag/v1.0.0) page:
- **Android (`arm64-v8a`)**: `tessyr-v1.0.0-arm64.apk`
- **Windows (`x64`)**: `Tessyr_1.0.0_x64-setup.exe` / `.msi`
- **macOS (Universal)**: `.dmg`
- **Linux**: `.AppImage` / `.deb`

---

## Development

```bash
# Install dependencies
npm install

# Run web dev server
npm run dev

# Build frontend (TypeScript + Vite)
npm run build

# Regenerate PNG & ICO app icons from tessyr_logo.svg
node scripts/generate-icons.mjs

# Run Rust backend unit tests
cd src-tauri && cargo test
```
