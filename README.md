<div align="center">
  <img src="./tessyr_logo.svg" alt="Tessyr Logo" width="120" height="120" />
  <h1>Tessyr</h1>
  <p><strong>An offline-first, sandboxed study OS and cartridge ecosystem for students—built for autonomy, mastery, and verifiable trust.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Android%20(.apk)%20%7C%20Windows%20(.exe)-0F172A?style=flat-square&logo=tauri&logoColor=38BDF8" alt="Platforms" />
    <img src="https://img.shields.io/badge/Architecture-Offline--First%20%7C%20Local%20AI-0F172A?style=flat-square&logo=sqlite&logoColor=F59E0B" alt="Offline-First" />
    <img src="https://img.shields.io/badge/Runtime-HubSDK%20v1.0%20Sandbox-0F172A?style=flat-square&logo=javascript&logoColor=38BDF8" alt="HubSDK" />
    <img src="https://img.shields.io/badge/Cloud%20Cost-%240%20Zero--Infra%20Split-0F172A?style=flat-square&logo=github&logoColor=F8FAFC" alt="Zero-Cost Cloud" />
  </p>
</div>

---

## What is Tessyr?

Most student study apps fall into a predictable trap: they bribe students with shallow streaks and mascots while handing parents a surveillance dashboard. Students uninstall patronizing apps within weeks, and micromanagement kills intrinsic motivation.

**Tessyr** (from *tessera*—an ancient Roman proof-token and interlocking mosaic tile) solves this with **asymmetric alignment**:
* **For Students:** Turns dry syllabi into a roguelike **Fog-of-War** map, replaces passive worksheets with sandboxed interactive **Cartridges** (games, labs, drills, utilities), supports zero-internet **LAN-Arena** multiplayer, and ships a built-in **Cartridge-Forge** so anyone can build, mod, and publish study tools.
* **For Parents:** Zero invasive screen-spying. Instead, students mint cryptographic **Receipt-Vault** proofs of genuine problem-solving effort to unlock Break-Room games or real-world privileges.

---

## Core Mechanics & Features

### 1. The Single-Spine Experience
* **`Fog-of-War` Syllabus Map:** The primary screen renders your curriculum as an unexplored hex territory. Clearing foundational concepts lifts the fog and unlocks **shortcut tunnels** that let you skip repetitive drill nodes.
* **`Receipt-Vault` (Cryptographic Proof-of-Work):** Every verified mastery check appends a SHA-256 link (`prev_hash || attempt_digest || timestamp`) to an append-only local Merkle chain. Parents can inspect and verify tamper-proof study receipts without micromanagement.
* **`Dead-Drop` Co-Op Focus Lock:** Start a 15–45 minute offline focus sprint solo or with friends over local Wi-Fi. Picking up your phone to scroll breaks the squad seal; finishing the block unlocks a 2-question procedural recall check to claim your receipt.
* **`Ghost-Run` Pacing Trials:** Race against translucent step-time delta bars recorded from your personal bests or peer runs (with time penalties for careless errors so speed never rewards sloppy guessing).

### 2. Local Multimodal AI (`Baton-Pass Runtime`) & `Buddy`
Tessyr ships ultra-light (`< 15 MB` installer) with **Zero-Weight Mode** active on Day 1, and lazily downloads quantized local weights from Hugging Face when hardware permits:
* **`Buddy` (Resident Co-Pilot on `Gemma 4-E2B`):** Sits across every screen using pinned KV-cache prefixes (`< 200` token screen deltas). Acts as a Socratic tutor, a **`Devil's-Advocate`** boss that deliberately plants syllabus misconceptions for you to catch and patch, and a **`Feynman-Mic`** screen-off oral examiner.
* **`Baton-Pass Runtime`:** On 6 GB+ RAM devices, Tessyr completely unmaps `Gemma 4-E2B` before loading **`Qwen3-4B`** for live-coding bursts inside the Forge—preventing mobile out-of-memory (OOM) crashes. On 4 GB phones, `Qwen3-4B` locks automatically while `Buddy` and all offline cartridges run at full speed.
* **`Living-Text` Camera Compiler:** Snap a textbook circuit, optics diagram, or kinematics problem and compile its extracted parameters directly into an interactive simulation.
* **`Anti-Slop-Lens`:** Cross-checks local LLM explanations against native-fetched primary open references (Wikipedia, OpenStax, arXiv) and badges claims as **Verified**, **Simplified**, or **Unverified**.

### 3. Study Norms & Active Retention
* **`Bug-Museum`:** Automatically catalogs misconceptions from `Error-Ledger` (*Sign Flip*, *Concept Gap*, *Misread*, *Time Crunch*) and ambushes you days later with mutated, number-swapped variants.
* **FSRS + Anki `.apkg` Interop:** Built-in spaced repetition with 1-click `.apkg` import/export.
* **Native CORS-Free Reference Reader:** Fetches open educational articles and PDFs natively in Rust and indexes them into local SQLite FTS5 for instant offline RAG.

---

## The Hub Ecosystem & `Cartridge-Forge`

Every tool, game, or lab in Tessyr is a self-contained **`.cart` bundle** (`<= 150 KB`)—or a single-file **`.cart.html`** (`< 50 KB`) shareable over WhatsApp or QR code and playable in any browser before installing the app.

| Hub | Role | Starter Cartridges Included Offline |
| :--- | :--- | :--- |
| **`GameHub`** | Mastery-gated study games (`HubSDK.mastery` required) & Break-Room rewards | **`Vector-Breach`** (kinematics/trig laser puzzle), **`Logic-Siege`** (Boolean/algebra tower defense), **`Stoich-Core`** (chemical reactor balancing), **`Chrono-Glitch`** (timeline/pathway anomaly hunt) |
| **`UtilHub`** | Calculators, trackers & focus utilities | **`Formula-Web`** (interactive variable-rearranging node graph), **`Error-Ledger`** (mistake analytics), **`Omni-Pulse`** (exam timer + Web Audio focus synth) |
| **`LabHub`** | Open-ended interactive physics/chem/math sandboxes | **`Circuit-Zero`** (DC & logic gate breadboard), **`Optics-Bench`** (real-time ray-tracing mirror/lens bench) |
| **`DrillHub`** | Deterministic procedural problem generators + verifiers | **`Trap-Pack 01`** (25 classic sign-flip, domain & unit traps) |
| **`PackHub`** | Git-style `Curriculum-Fork` syllabi & offline Anchor Packs | Pre-seeded Foundations syllabus + Hugging Face Dataset pack loader |
| **`BossHub`** | Custom `Devil's-Advocate` flawed-AI persona rule packs | Syllabus-grounded rival presets |
| **`SkinHub`** | Accessible themes & procedural Web Audio soundscapes | Obsidian/OLED palettes & zero-MP3 ambient synths |
| **`PipeHub`** | Unix-pipe macro chains connecting compatible cartridges | Typed `accepts` / `emits` MIME workflow runner |

### `Cartridge-Forge` & Sandbox Security
* **Dual-Mode Mobile Workbench:** Edit cartridges via touch sliders and natural-language `Buddy` patches (*Knob & Prompt Mode*) or drop into a live hot-reloading HTML/JS/CSS editor (*Raw Code Mode*).
* **5-Second Sandbox Linter:** Validates `manifest.json`, enforces `<= 150 KB` size, blocks external URLs, checks mobile portrait responsiveness, and verifies `HubSDK` hooks before export or Hub submission.
* **Strict WebView Isolation:** Cartridges run inside `sandbox="allow-scripts"` iframes with `connect-src 'none'`, 64 KB RPC payload caps, 256 KB scoped SQLite KV storage, and a **2.5-second infinite-loop watchdog**.

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Tauri v2 App Shell                           │
│                  Android (.apk arm64) & Windows (.exe)               │
├─────────────────────────────────┬────────────────────────────────────┤
│   Frontend (TypeScript / Vite)  │        Rust Core (src-tauri)       │
│  • Fog-of-War Hex Map           │  • SQLite + FTS5 (rusqlite)        │
│  • Buddy Drawer & DNA-Avatar    │  • Baton-Pass LLM (E2B <-> Qwen3)  │
│  • Cartridge-Forge & Linter     │  • Native Reference Reader         │
│  • Sandboxed Cartridge Iframe   │  • LAN-Arena WebSocket Server      │
│    └─ window.HubSDK (RPC Bridge)│  • Merkle Receipt-Vault Engine     │
└─────────────────────────────────┴────────────────────────────────────┘
                                   │
             ┌─────────────────────┼─────────────────────┐
             ▼                     ▼                     ▼
┌─────────────────────┐ ┌─────────────────────┐ ┌──────────────────────┐
│  Turso (libSQL)     │ │ Google Drive        │ │ GitHub Org + HF Hub  │
│  Public Profiles,   │ │ appDataFolder       │ │ PR CI Linter + AI    │
│  DNA-Avatars & 128B │ │ Encrypted Personal  │ │ Code Audit, jsDelivr │
│  Merkle Roots       │ │ SQLite Vault Backup │ │ CDN & Anchor Packs   │
└─────────────────────┘ └─────────────────────┘ └──────────────────────┘
