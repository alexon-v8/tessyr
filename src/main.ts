import './styles/theme.css';
import backend from './bridge/backend';
import {
  STARTER_CARTRIDGES,
  getCartridgeForNode,
} from './cartridges/registry';
import { BuddyDrawer } from './components/BuddyDrawer';
import { CartridgeModal } from './components/CartridgeModal';
import { NodeSheet } from './components/NodeSheet';
import type {
  CartridgeManifest,
  MasteryResult,
  SyllabusNode,
  SyllabusState,
} from './types/tessyr';
import { HexMap } from './views/HexMap';
import { VaultView } from './views/VaultView';

type TabKey = 'map' | 'hubs' | 'forge' | 'vault';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackNodeManifest(node: SyllabusNode): CartridgeManifest {
  const safeTitle = escapeHtml(node.title);
  const safeTopic = escapeHtml(node.topicTag);
  const safeHub = escapeHtml(node.hub);
  const minSolveMs = Math.max(1000, node.minSolveMs);

  const entryHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 18px;
      background: #020617;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      max-width: 620px;
      margin: 0 auto;
      padding: 18px;
      border-radius: 14px;
      background: #0f172a;
      border: 1px solid #1e293b;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .pill {
      display: inline-block;
      align-self: flex-start;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-family: ui-monospace, monospace;
      color: #38bdf8;
      border: 1px solid rgba(56, 189, 248, 0.35);
    }
    button {
      padding: 11px 14px;
      border-radius: 10px;
      border: 0;
      background: #38bdf8;
      color: #020617;
      font-weight: 700;
      cursor: pointer;
    }
    pre {
      margin: 0;
      padding: 10px;
      border-radius: 8px;
      background: #020617;
      border: 1px solid #1e293b;
      color: #94a3b8;
      font-size: 12px;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div class="card">
    <span class="pill">${safeHub} · ${safeTopic}</span>
    <h2 style="margin:0;">${safeTitle}</h2>
    <p style="margin:0;color:#94a3b8;font-size:13px;">
      Sandboxed cartridge shell. Submit a mastery attempt after ${minSolveMs}ms to clear this node and unlock downstream Fog-of-War nodes.
    </p>
    <button id="btn-complete">Submit Mastery Attempt</button>
    <pre id="out">Ready.</pre>
  </div>
  <script>
    (function () {
      var out = document.getElementById('out');
      window.HubSDK.lifecycle.ready().catch(function () {});
      document.getElementById('btn-complete').addEventListener('click', function () {
        var promptHash = 'p1_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        window.HubSDK.mastery.submitAttempt({
          promptHash: promptHash,
          elapsedMs: ${minSolveMs + 250},
          difficulty: 1,
          score: 1.0
        }).then(function (res) {
          out.textContent = JSON.stringify(res, null, 2);
        }).catch(function (err) {
          out.textContent = 'Error: ' + (err && err.message ? err.message : String(err));
        });
      });
    })();
  </script>
</body>
</html>`;

  return {
    id: node.cartridgeId,
    version: '1.0.0',
    title: node.title,
    hub: node.hub,
    subMode: 'study-game',
    topicTag: node.topicTag,
    permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
    maxBundleBytes: 153600,
    antiCheat: { minSolveMs },
    entryHtml,
  };
}

class TessyrApp {
  private readonly root: HTMLElement;
  private latestState: SyllabusState | null = null;
  private selectedNodeId: string | null = null;
  private activeHubFilter = 'ALL';
  private toastTimer: number | null = null;

  private hudTitleEl!: HTMLElement;
  private hudMasteryPctEl!: HTMLElement;
  private hudProgressFillEl!: HTMLElement;
  private hudVaultCountEl!: HTMLElement;
  private hudOnlinePillEl!: HTMLElement;
  private hudOnlineLabelEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private hubsPanelEl!: HTMLElement;
  private forgePanelEl!: HTMLElement;
  private vaultPanelEl!: HTMLElement;

  private hexMap!: HexMap;
  private nodeSheet!: NodeSheet;
  private cartridgeModal!: CartridgeModal;
  private buddyDrawer!: BuddyDrawer;
  private vaultView!: VaultView;

  constructor(root: HTMLElement) {
    this.root = root;
    this.renderShell();
    this.bindOnlineListeners();
    void this.refreshState();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <header class="hud-bar">
        <div class="hud-brand">
          <div class="hud-logo">T</div>
          <div class="hud-title-wrap">
            <span class="hud-app-name">TESSYR · STUDY OS</span>
            <span class="hud-syllabus-title">Loading syllabus…</span>
          </div>
        </div>
        <div class="hud-metrics">
          <div class="hud-mastery">
            <div class="hud-mastery-top">
              <span>Mastery</span>
              <span class="hud-mastery-pct">0%</span>
            </div>
            <div class="hud-progress-track">
              <div class="hud-progress-fill"></div>
            </div>
          </div>
          <div class="hud-pill hud-pill-vault" title="Receipt-Vault Count">
            <span>⛨</span>
            <span class="hud-vault-count">0</span>
          </div>
          <div class="hud-pill hud-online-pill" title="Network Status">
            <span class="hud-status-dot"></span>
            <span class="hud-pill-status-label">Online</span>
          </div>
        </div>
      </header>

      <main class="workspace-shell">
        <section class="primary-viewport">
          <div class="tab-panel is-active" data-panel="map"></div>
          <div class="tab-panel" data-panel="hubs"></div>
          <div class="tab-panel" data-panel="forge"></div>
          <div class="tab-panel" data-panel="vault"></div>
        </section>

        <div class="node-sheet-backdrop"></div>
        <aside class="node-sheet is-empty" aria-label="Node Action Sheet"></aside>
      </main>

      <nav class="bottom-nav" aria-label="Primary Navigation">
        <button type="button" class="nav-tab is-active" data-tab="map">
          <span class="nav-tab-icon">⬡</span>
          <span>Map</span>
        </button>
        <button type="button" class="nav-tab" data-tab="hubs">
          <span class="nav-tab-icon">⊞</span>
          <span>Hubs</span>
        </button>
        <button type="button" class="nav-tab" data-tab="forge">
          <span class="nav-tab-icon">⚒</span>
          <span>Forge</span>
        </button>
        <button type="button" class="nav-tab" data-tab="vault">
          <span class="nav-tab-icon">⛨</span>
          <span>Vault</span>
        </button>
      </nav>

      <div class="cartridge-modal" role="dialog" aria-modal="true" aria-label="Cartridge Runtime"></div>
      <div class="toast" role="status" aria-live="polite"></div>
    `;

    this.hudTitleEl = this.root.querySelector('.hud-syllabus-title') as HTMLElement;
    this.hudMasteryPctEl = this.root.querySelector('.hud-mastery-pct') as HTMLElement;
    this.hudProgressFillEl = this.root.querySelector('.hud-progress-fill') as HTMLElement;
    this.hudVaultCountEl = this.root.querySelector('.hud-vault-count') as HTMLElement;
    this.hudOnlinePillEl = this.root.querySelector('.hud-online-pill') as HTMLElement;
    this.hudOnlineLabelEl = this.root.querySelector(
      '.hud-pill-status-label',
    ) as HTMLElement;
    this.toastEl = this.root.querySelector('.toast') as HTMLElement;

    const mapPanel = this.root.querySelector('[data-panel="map"]') as HTMLElement;
    this.hubsPanelEl = this.root.querySelector('[data-panel="hubs"]') as HTMLElement;
    this.forgePanelEl = this.root.querySelector('[data-panel="forge"]') as HTMLElement;
    this.vaultPanelEl = this.root.querySelector('[data-panel="vault"]') as HTMLElement;

    this.buddyDrawer = new BuddyDrawer(this.root);
    this.vaultView = new VaultView(this.vaultPanelEl);

    this.hexMap = new HexMap({
      container: mapPanel,
      onSelectNode: (node) => {
        this.selectedNodeId = node.id;
        this.hexMap.setSelectedNode(node.id);
        this.buddyDrawer.setContextTag(node.topicTag);
        this.nodeSheet.open(node);
      },
    });

    this.nodeSheet = new NodeSheet({
      backdropEl: this.root.querySelector('.node-sheet-backdrop') as HTMLElement,
      sheetEl: this.root.querySelector('.node-sheet') as HTMLElement,
      onLaunchCartridge: (node) => {
        const manifest =
          getCartridgeForNode(node.cartridgeId) ?? buildFallbackNodeManifest(node);
        this.buddyDrawer.setContextTag(manifest.topicTag);
        this.cartridgeModal.open(manifest, node.id);
      },
      onGhostRun: (node) => {
        this.showToast(
          `Ghost-Run queued for "${node.title}" — deterministic replay & seeded trace verification arrives in Phase 3.`,
        );
      },
      onAskBuddy: (node) => {
        this.buddyDrawer.open(
          node.topicTag,
          `Key concepts and strategy for ${node.title}`,
        );
      },
      onClose: () => {
        this.selectedNodeId = null;
        this.hexMap.setSelectedNode(null);
      },
    });

    this.cartridgeModal = new CartridgeModal({
      modalEl: this.root.querySelector('.cartridge-modal') as HTMLElement,
      onMasteryUpdate: (result) => {
        void this.handleMasteryUpdate(result);
      },
      onClose: () => {
        void this.refreshState();
      },
    });

    this.root.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as TabKey | undefined;
        if (tab) this.switchTab(tab);
      });
    });

    this.updateOnlineStatus();
  }

  private bindOnlineListeners(): void {
    window.addEventListener('online', () => this.updateOnlineStatus());
    window.addEventListener('offline', () => this.updateOnlineStatus());
  }

  private updateOnlineStatus(): void {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.hudOnlinePillEl.classList.toggle('is-offline', !online);
    this.hudOnlineLabelEl.textContent = online ? 'Online' : 'Offline';
  }

  private switchTab(tab: TabKey): void {
    this.root.querySelectorAll('.nav-tab').forEach((el) => {
      el.classList.toggle('is-active', (el as HTMLElement).dataset.tab === tab);
    });
    this.root.querySelectorAll('.tab-panel').forEach((el) => {
      el.classList.toggle('is-active', (el as HTMLElement).dataset.panel === tab);
    });
    if (tab === 'map') {
      requestAnimationFrame(() => this.hexMap.fitToNodes());
    } else if (tab === 'vault') {
      void this.vaultView.refresh();
    }
  }

  private async handleMasteryUpdate(result: MasteryResult): Promise<void> {
    await this.refreshState();
    await this.vaultView.refresh();
    if (result.accepted) {
      if (result.unlockedNodes.length > 0) {
        this.showToast(
          `Fog cleared! Unlocked ${result.unlockedNodes.join(', ')}`,
        );
      } else {
        this.showToast(result.message || 'Mastery recorded.');
      }
    }
  }

  private async refreshState(): Promise<void> {
    const state = await backend.getSyllabusState();
    this.latestState = state;

    this.hudTitleEl.textContent = state.syllabusTitle;
    const pct = Math.round(state.masteryPercent);
    this.hudMasteryPctEl.textContent = `${pct}%`;
    this.hudProgressFillEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    this.hudVaultCountEl.textContent = String(state.receiptCount);

    this.hexMap.update(state.nodes, this.selectedNodeId);

    if (this.selectedNodeId) {
      const updated = state.nodes.find((n) => n.id === this.selectedNodeId);
      if (updated) {
        this.nodeSheet.updateNode(updated);
      }
    }

    this.renderHubsTab();
    this.renderForgeTab(state);
  }

  private renderHubsTab(): void {
    const categories = ['ALL', 'GameHub', 'UtilHub', 'LabHub'];
    const filtered =
      this.activeHubFilter === 'ALL'
        ? STARTER_CARTRIDGES
        : STARTER_CARTRIDGES.filter((c) => c.hub === this.activeHubFilter);

    const nodes = this.latestState?.nodes ?? [];

    this.hubsPanelEl.innerHTML = `
      <div class="subview-scroll">
        <div class="subview-header">
          <h2 class="subview-title">Starter Cartridges &amp; Hubs</h2>
          <p class="subview-subtitle">Launch any bundled Phase 2 cartridge directly inside the sandboxed runtime.</p>
        </div>
        <div class="hubs-filter-bar">
          ${categories
            .map(
              (cat) => `
            <button type="button" class="hub-filter-pill${this.activeHubFilter === cat ? ' is-active' : ''}" data-hub-filter="${cat}">
              ${cat}
            </button>`,
            )
            .join('')}
        </div>
        <div class="subview-grid">
          ${filtered
            .map(
              (c) => `
            <div class="hub-cartridge-card">
              <div class="hub-cartridge-top">
                <div class="hub-cartridge-meta">
                  <span class="badge badge-hub">${escapeHtml(c.hub)}</span>
                  <span class="badge badge-topic">${escapeHtml(c.topicTag)}</span>
                </div>
                <h3 class="hub-cartridge-title">${escapeHtml(c.title)}</h3>
                <span class="stat-card-note">${escapeHtml(c.id)} · v${escapeHtml(c.version)}</span>
              </div>
              <button type="button" class="btn btn-primary" data-launch-cartridge="${escapeHtml(c.id)}">
                Launch Cartridge
              </button>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    `;

    this.hubsPanelEl.querySelectorAll('[data-hub-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeHubFilter = (btn as HTMLElement).dataset.hubFilter ?? 'ALL';
        this.renderHubsTab();
      });
    });

    this.hubsPanelEl
      .querySelectorAll('[data-launch-cartridge]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.launchCartridge ?? '';
          const manifest = getCartridgeForNode(cid);
          if (!manifest) return;
          const matchingNode =
            nodes.find((n) => n.cartridgeId === cid) ??
            nodes.find((n) => n.state === 'frontier') ??
            nodes[0];
          const nodeId = matchingNode?.id ?? 'n1_sdk_selftest';
          this.buddyDrawer.setContextTag(manifest.topicTag);
          this.cartridgeModal.open(manifest, nodeId);
        });
      });
  }

  private renderForgeTab(state: SyllabusState): void {
    const cleared = state.nodes.filter((n) => n.state === 'cleared').length;
    const frontier = state.nodes.filter((n) => n.state === 'frontier').length;
    const fogged = state.nodes.filter((n) => n.state === 'fogged').length;

    this.forgePanelEl.innerHTML = `
      <div class="subview-scroll">
        <div class="subview-header">
          <h2 class="subview-title">Cartridge Forge</h2>
          <p class="subview-subtitle">Manifest v1.0 validator, 50 KB starter bundle budget &amp; 2.5s watchdog.</p>
        </div>
        <div class="subview-grid">
          <div class="stat-card">
            <span class="stat-card-label">Bundled Starters</span>
            <span class="stat-card-value" style="color: var(--accent-amber);">${STARTER_CARTRIDGES.length}</span>
            <span class="stat-card-note">SDK Self-Test, Vector-Breach, Formula-Web, Error-Ledger, Circuit-Zero</span>
          </div>
          <div class="stat-card">
            <span class="stat-card-label">Frontier Nodes</span>
            <span class="stat-card-value">${frontier}</span>
            <span class="stat-card-note">${cleared} cleared · ${fogged} fogged in current syllabus</span>
          </div>
        </div>
      </div>
    `;
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 3400);
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new TessyrApp(appRoot);
}
