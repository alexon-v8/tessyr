import './styles/theme.css';
import backend from './bridge/backend';
import {
  STARTER_CARTRIDGES,
  getCartridgeForNode,
} from './cartridges/registry';
import { BuddyDrawer } from './components/BuddyDrawer';
import { CartridgeModal } from './components/CartridgeModal';
import { NodeSheet } from './components/NodeSheet';
import { exportCartridgeHtml } from './runtime/exporter';
import type {
  CartridgeManifest,
  LanPeer,
  LanRoomInfo,
  MasteryResult,
  ReferenceDoc,
  SyllabusNode,
  SyllabusState,
} from './types/tessyr';
import { DeadDrop } from './views/DeadDrop';
import { HexMap } from './views/HexMap';
import { VaultView } from './views/VaultView';

type TabKey = 'map' | 'hubs' | 'forge' | 'vault';
type HubsSubTab = 'cartridges' | 'reader' | 'lan';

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
  private activeHubsSubTab: HubsSubTab = 'cartridges';
  private toastTimer: number | null = null;

  // Reference Reader state
  private readerUrl =
    'https://en.wikipedia.org/api/rest_v1/page/summary/Kinematics';
  private readerSearch = '';
  private readerDocs: ReferenceDoc[] = [];
  private readerBusy = false;

  // LAN-Arena state
  private lanRoomName = 'Physics Squad Alpha';
  private lanRoom: LanRoomInfo | null = null;
  private lanPeers: LanPeer[] = [];
  private lanBroadcastMsg = 'Ready for Wave 1!';
  private lanStatusNote = '';
  private deadDrop: DeadDrop | null = null;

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

    this.buddyDrawer = new BuddyDrawer(this.root, {
      onNavigateToModels: () => {
        this.switchTab('vault');
        requestAnimationFrame(() => {
          const mm = this.vaultPanelEl.querySelector('[data-model-manager-host]');
          mm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      },
    });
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
        this.cartridgeModal.open(manifest, node.id, { ghostMode: false });
      },
      onGhostRun: (node) => {
        if (node.state === 'fogged') {
          this.showToast('Clear prerequisite nodes first to unlock Ghost-Run.');
          return;
        }
        const manifest =
          getCartridgeForNode(node.cartridgeId) ?? buildFallbackNodeManifest(node);
        this.buddyDrawer.setContextTag(manifest.topicTag);
        this.cartridgeModal.open(manifest, node.id, { ghostMode: true });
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
    if (this.deadDrop && this.activeHubsSubTab !== 'lan') {
      this.deadDrop.destroy();
      this.deadDrop = null;
    }

    const subTabHeader = `
      <div class="subview-header">
        <h2 class="subview-title">Hubs, Reference Reader &amp; LAN-Arena</h2>
        <p class="subview-subtitle">Launch or export .cart.html bundles, cache offline references, or host a LAN Dead-Drop sprint.</p>
      </div>
      <div class="hubs-subtab-bar">
        <button type="button" class="hub-filter-pill${this.activeHubsSubTab === 'cartridges' ? ' is-active' : ''}" data-hubs-sub="cartridges">Cartridges</button>
        <button type="button" class="hub-filter-pill${this.activeHubsSubTab === 'reader' ? ' is-active' : ''}" data-hubs-sub="reader">Reference Reader</button>
        <button type="button" class="hub-filter-pill${this.activeHubsSubTab === 'lan' ? ' is-active' : ''}" data-hubs-sub="lan">LAN-Arena &amp; Dead-Drop</button>
      </div>
    `;

    if (this.activeHubsSubTab === 'cartridges') {
      this.renderHubsCartridges(subTabHeader);
    } else if (this.activeHubsSubTab === 'reader') {
      this.renderHubsReader(subTabHeader);
    } else {
      this.renderHubsLan(subTabHeader);
    }

    this.hubsPanelEl.querySelectorAll('[data-hubs-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeHubsSubTab = (btn as HTMLElement).dataset
          .hubsSub as HubsSubTab;
        if (this.activeHubsSubTab === 'reader' && this.readerDocs.length === 0) {
          void this.runReaderSearch();
        }
        this.renderHubsTab();
      });
    });
  }

  private renderHubsCartridges(subTabHeader: string): void {
    const categories = ['ALL', 'GameHub', 'UtilHub', 'LabHub'];
    const filtered =
      this.activeHubFilter === 'ALL'
        ? STARTER_CARTRIDGES
        : STARTER_CARTRIDGES.filter((c) => c.hub === this.activeHubFilter);

    const nodes = this.latestState?.nodes ?? [];

    this.hubsPanelEl.innerHTML = `
      <div class="subview-scroll">
        ${subTabHeader}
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
            .map((c) => {
              const exported = exportCartridgeHtml(c);
              const kb = (exported.byteLength / 1024).toFixed(1);
              return `
            <div class="hub-cartridge-card">
              <div class="hub-cartridge-top">
                <div class="hub-cartridge-meta">
                  <span class="badge badge-hub">${escapeHtml(c.hub)}</span>
                  <span class="badge badge-topic">${escapeHtml(c.topicTag)}</span>
                </div>
                <h3 class="hub-cartridge-title">${escapeHtml(c.title)}</h3>
                <span class="stat-card-note">${escapeHtml(c.id)} · v${escapeHtml(c.version)} · ${kb} KB</span>
              </div>
              <div class="hub-card-actions">
                <button type="button" class="btn btn-primary" data-launch-cartridge="${escapeHtml(c.id)}">
                  Launch Cartridge
                </button>
                <button type="button" class="btn btn-secondary" data-export-cartridge="${escapeHtml(c.id)}">
                  Export .cart.html (${kb} KB)
                </button>
              </div>
            </div>`;
            })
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
          this.cartridgeModal.open(manifest, nodeId, { ghostMode: false });
        });
      });

    this.hubsPanelEl
      .querySelectorAll('[data-export-cartridge]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.exportCartridge ?? '';
          const manifest = getCartridgeForNode(cid);
          if (!manifest) return;
          const { filename, html, byteLength } = exportCartridgeHtml(manifest);
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          this.showToast(
            `Exported ${filename} (${(byteLength / 1024).toFixed(1)} KB, standalone offline)`,
          );
        });
      });
  }

  private async runReaderFetch(): Promise<void> {
    if (this.readerBusy) return;
    this.readerBusy = true;
    this.renderHubsTab();
    try {
      const doc = await backend.fetchReference(this.readerUrl);
      this.readerDocs = [doc, ...this.readerDocs.filter((d) => d.url !== doc.url)];
      this.showToast(`Cached "${doc.title}" into FTS5 Reference Reader`);
    } catch (err) {
      this.showToast(
        `Fetch error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.readerBusy = false;
      this.renderHubsTab();
    }
  }

  private async runReaderSearch(): Promise<void> {
    if (this.readerBusy) return;
    this.readerBusy = true;
    try {
      this.readerDocs = await backend.searchReferences(this.readerSearch || 'physics', 10);
    } finally {
      this.readerBusy = false;
      this.renderHubsTab();
    }
  }

  private renderHubsReader(subTabHeader: string): void {
    this.hubsPanelEl.innerHTML = `
      <div class="subview-scroll">
        ${subTabHeader}
        <div class="stat-card reader-controls">
          <span class="stat-card-label">1. FETCH &amp; STRIP TO OFFLINE FTS5</span>
          <div class="reader-row">
            <input type="url" class="buddy-input" data-reader-url placeholder="https://en.wikipedia.org/api/rest_v1/page/summary/Kinematics" />
            <button type="button" class="btn btn-primary" data-reader-fetch ${this.readerBusy ? 'disabled' : ''}>
              ${this.readerBusy ? 'Fetching…' : 'Fetch &amp; Cache'}
            </button>
          </div>
          <div class="reader-row">
            <button type="button" class="hub-filter-pill" data-preset-url="https://en.wikipedia.org/api/rest_v1/page/summary/Kinematics">Preset: Wikipedia Kinematics</button>
            <button type="button" class="hub-filter-pill" data-preset-url="https://en.wikipedia.org/api/rest_v1/page/summary/Ohm%27s_law">Preset: Wikipedia Ohm's Law</button>
          </div>
        </div>

        <div class="stat-card reader-controls">
          <span class="stat-card-label">2. OFFLINE FTS5 SEARCH</span>
          <div class="reader-row">
            <input type="text" class="buddy-input" data-reader-search placeholder="Search cached notes (e.g. kinematics, circuit, energy)…" />
            <button type="button" class="btn btn-amber" data-reader-search-btn ${this.readerBusy ? 'disabled' : ''}>Search</button>
          </div>
        </div>

        <div class="vault-receipt-list" data-reader-results></div>
      </div>
    `;

    const urlInput = this.hubsPanelEl.querySelector('[data-reader-url]') as HTMLInputElement;
    urlInput.value = this.readerUrl;
    urlInput.addEventListener('input', () => {
      this.readerUrl = urlInput.value;
    });

    const searchInput = this.hubsPanelEl.querySelector('[data-reader-search]') as HTMLInputElement;
    searchInput.value = this.readerSearch;
    searchInput.addEventListener('input', () => {
      this.readerSearch = searchInput.value;
    });

    this.hubsPanelEl
      .querySelector('[data-reader-fetch]')
      ?.addEventListener('click', () => {
        void this.runReaderFetch();
      });

    this.hubsPanelEl.querySelectorAll('[data-preset-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.readerUrl = (btn as HTMLElement).dataset.presetUrl ?? '';
        void this.runReaderFetch();
      });
    });

    this.hubsPanelEl
      .querySelector('[data-reader-search-btn]')
      ?.addEventListener('click', () => {
        void this.runReaderSearch();
      });

    const resultsEl = this.hubsPanelEl.querySelector('[data-reader-results]')!;
    if (this.readerDocs.length === 0) {
      resultsEl.innerHTML = `<p class="buddy-empty-note">No cached docs matched yet. Click Fetch &amp; Cache or Search.</p>`;
    } else {
      for (const doc of this.readerDocs) {
        const card = document.createElement('div');
        card.className = 'reader-doc-card';
        card.innerHTML = `
          <div class="buddy-snippet-head">
            <strong></strong>
            <span class="badge badge-topic"></span>
          </div>
          <p class="reader-doc-body"></p>
        `;
        card.querySelector('strong')!.textContent = doc.title;
        card.querySelector('.badge-topic')!.textContent = doc.topicTag;
        card.querySelector('.reader-doc-body')!.textContent =
          doc.body.slice(0, 320) + (doc.body.length > 320 ? '…' : '');
        resultsEl.appendChild(card);
      }
    }
  }

  private renderHubsLan(subTabHeader: string): void {
    this.hubsPanelEl.innerHTML = `
      <div class="subview-scroll">
        ${subTabHeader}
        <div class="lan-grid">
          <div class="stat-card lan-controls">
            <span class="stat-card-label">LAN-ARENA ROOM SERVER</span>
            <div class="reader-row">
              <input type="text" class="buddy-input" data-lan-name placeholder="Room Name" />
              ${
                this.lanRoom?.active
                  ? `<button type="button" class="btn btn-danger" data-lan-stop>Stop Room</button>`
                  : `<button type="button" class="btn btn-primary" data-lan-start>Start LAN Room</button>`
              }
            </div>
            ${
              this.lanRoom?.active
                ? `
              <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
                <div class="lan-qr-box">${this.lanRoom.qrSvg}</div>
                <div style="display:flex;flex-direction:column;gap:6px;flex:1;min-width:160px;">
                  <span class="badge badge-state-cleared">ROOM ${escapeHtml(this.lanRoom.roomCode)}</span>
                  <code class="vault-mono-block">${escapeHtml(this.lanRoom.wsUrl)}</code>
                  <span class="stat-card-note">Peers connected: ${this.lanPeers.length}</span>
                  <button type="button" class="btn btn-secondary" data-lan-refresh style="padding:6px 10px;font-size:12px;">Refresh Peers</button>
                </div>
              </div>
              <div class="reader-row">
                <input type="text" class="buddy-input" data-lan-msg />
                <button type="button" class="btn btn-amber" data-lan-send>Broadcast</button>
              </div>
            `
                : `<p class="buddy-empty-note">Start an offline LAN room to generate an SVG QR code &amp; local WebSocket endpoint for nearby peers.</p>`
            }
            ${
              this.lanStatusNote
                ? `<span class="stat-card-note" style="color:var(--accent-cyan);">${escapeHtml(this.lanStatusNote)}</span>`
                : ''
            }
          </div>

          <div data-deaddrop-host></div>
        </div>
      </div>
    `;

    const nameInput = this.hubsPanelEl.querySelector('[data-lan-name]') as HTMLInputElement;
    nameInput.value = this.lanRoomName;
    nameInput.addEventListener('input', () => {
      this.lanRoomName = nameInput.value;
    });

    const msgInput = this.hubsPanelEl.querySelector('[data-lan-msg]') as HTMLInputElement | null;
    if (msgInput) {
      msgInput.value = this.lanBroadcastMsg;
      msgInput.addEventListener('input', () => {
        this.lanBroadcastMsg = msgInput.value;
      });
    }

    this.hubsPanelEl
      .querySelector('[data-lan-start]')
      ?.addEventListener('click', () => {
        void backend
          .lanStartRoom(this.lanRoomName || 'Tessyr Room')
          .then((room) => {
            this.lanRoom = room;
            this.lanPeers = room.peers;
            this.lanStatusNote = `Hosting ${room.roomName} (${room.roomCode})`;
            this.renderHubsTab();
          });
      });

    this.hubsPanelEl
      .querySelector('[data-lan-stop]')
      ?.addEventListener('click', () => {
        void backend.lanStopRoom().then(() => {
          this.lanRoom = null;
          this.lanPeers = [];
          this.lanStatusNote = 'Room stopped.';
          this.renderHubsTab();
        });
      });

    this.hubsPanelEl
      .querySelector('[data-lan-refresh]')
      ?.addEventListener('click', () => {
        void backend.lanGetPeers().then((peers) => {
          this.lanPeers = peers;
          this.renderHubsTab();
        });
      });

    this.hubsPanelEl
      .querySelector('[data-lan-send]')
      ?.addEventListener('click', () => {
        void backend.lanBroadcast(this.lanBroadcastMsg).then(() => {
          this.lanStatusNote = `Broadcasted: "${this.lanBroadcastMsg}"`;
          this.renderHubsTab();
        });
      });

    const ddHost = this.hubsPanelEl.querySelector('[data-deaddrop-host]') as HTMLElement;
    this.deadDrop = new DeadDrop({
      container: ddHost,
      onVaultUpdate: () => {
        void this.refreshState();
        void this.vaultView.refresh();
      },
      onToast: (msg) => this.showToast(msg),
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
          <p class="subview-subtitle">Manifest v1.0 validator, 50 KB starter bundle budget &amp; standalone .cart.html exporter.</p>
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
