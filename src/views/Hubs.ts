import backend from '../bridge/backend';
import {
  STARTER_CARTRIDGES,
  getCartridgeForNode,
} from '../cartridges/registry';
import { exportCartridgeHtml } from '../runtime/exporter';
import type {
  CachedHubCartridge,
  CartridgeManifest,
  HubIndex,
  HubIndexEntry,
  LanPeer,
  LanRoomInfo,
  ReferenceDoc,
  SyllabusNode,
} from '../types/tessyr';
import { DeadDrop } from './DeadDrop';
import { PackHubView } from './PackHub';
import { PipeHubView } from './PipeHub';

type HubsSubTab = 'cartridges' | 'packhub' | 'pipehub' | 'reader' | 'lan';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface HubsViewOptions {
  container: HTMLElement;
  onLaunchCartridge: (manifest: CartridgeManifest, nodeId: string) => void;
  onRunPipeMacro: (steps: CartridgeManifest[]) => void;
  onSyllabusActivated: () => void;
  onVaultUpdate: () => void;
  onToast: (msg: string) => void;
}

export class HubsView {
  private readonly container: HTMLElement;
  private readonly onLaunchCartridge: (
    manifest: CartridgeManifest,
    nodeId: string,
  ) => void;
  private readonly onRunPipeMacro: (steps: CartridgeManifest[]) => void;
  private readonly onSyllabusActivated: () => void;
  private readonly onVaultUpdate: () => void;
  private readonly onToast: (msg: string) => void;

  private nodes: SyllabusNode[] = [];
  private userCartridges: CartridgeManifest[] = [];
  private cachedCartridges: CachedHubCartridge[] = [];
  private hubIndex: HubIndex | null = null;
  private registryBusy = false;
  private downloadingId: string | null = null;

  private activeHubFilter = 'ALL';
  private activeSubTab: HubsSubTab = 'cartridges';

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

  constructor(options: HubsViewOptions) {
    this.container = options.container;
    this.onLaunchCartridge = options.onLaunchCartridge;
    this.onRunPipeMacro = options.onRunPipeMacro;
    this.onSyllabusActivated = options.onSyllabusActivated;
    this.onVaultUpdate = options.onVaultUpdate;
    this.onToast = options.onToast;
    void this.refreshRegistryAndCache();
  }

  public setData(
    nodes: SyllabusNode[],
    userCartridges: CartridgeManifest[],
  ): void {
    this.nodes = nodes;
    this.userCartridges = userCartridges;
    this.render();
  }

  public async refreshRegistryAndCache(): Promise<void> {
    if (this.registryBusy) return;
    this.registryBusy = true;
    this.render();
    try {
      const [idx, cached, peers] = await Promise.all([
        backend.fetchHubIndex(),
        backend.listCachedHubCartridges(),
        backend.lanGetPeers().catch(() => [] as LanPeer[]),
      ]);
      this.hubIndex = idx;
      this.cachedCartridges = cached;
      this.lanPeers = peers;
    } catch (err) {
      this.onToast(
        `Registry refresh failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.registryBusy = false;
      this.render();
    }
  }

  private async downloadEntry(entry: HubIndexEntry): Promise<void> {
    if (this.downloadingId) return;
    this.downloadingId = entry.id;
    this.render();
    try {
      const starterMatch = getCartridgeForNode(entry.id);
      const cached = await backend.downloadAndVerifyCartridge(
        entry,
        starterMatch?.entryHtml,
      );
      this.cachedCartridges = await backend.listCachedHubCartridges();
      this.userCartridges = await backend.listUserCartridges().catch(
        () => this.userCartridges,
      );
      this.onToast(
        `Verified SHA-256 & cached "${entry.title}" (${cached.source}) for offline use!`,
      );
    } catch (err) {
      this.onToast(
        `Download failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.downloadingId = null;
      this.render();
    }
  }

  private launchManifest(manifest: CartridgeManifest): void {
    const matchingNode =
      this.nodes.find((n) => n.cartridgeId === manifest.id) ??
      this.nodes.find((n) => n.state === 'frontier') ??
      this.nodes[0];
    this.onLaunchCartridge(manifest, matchingNode?.id ?? 'n1_sdk_selftest');
  }

  private render(): void {
    if (this.deadDrop && this.activeSubTab !== 'lan') {
      this.deadDrop.destroy();
      this.deadDrop = null;
    }

    const subTabHeader = `
      <div class="subview-header">
        <h2 class="subview-title">Hubs, Remote Registry &amp; LAN-Arena</h2>
        <p class="subview-subtitle">Browse all 7 hubs, verify SHA-256 remote bundles, cache offline references, or run a LAN Dead-Drop sprint.</p>
      </div>
      <div class="hubs-subtab-bar">
        <button type="button" class="hub-filter-pill${this.activeSubTab === 'cartridges' ? ' is-active' : ''}" data-hubs-sub="cartridges">Registry &amp; Cartridges</button>
        <button type="button" class="hub-filter-pill${this.activeSubTab === 'packhub' ? ' is-active' : ''}" data-hubs-sub="packhub">PackHub</button>
        <button type="button" class="hub-filter-pill${this.activeSubTab === 'pipehub' ? ' is-active' : ''}" data-hubs-sub="pipehub">PipeHub</button>
        <button type="button" class="hub-filter-pill${this.activeSubTab === 'reader' ? ' is-active' : ''}" data-hubs-sub="reader">Reference Reader</button>
        <button type="button" class="hub-filter-pill${this.activeSubTab === 'lan' ? ' is-active' : ''}" data-hubs-sub="lan">LAN-Arena &amp; Dead-Drop</button>
      </div>
    `;

    if (this.activeSubTab === 'cartridges') {
      this.renderCartridges(subTabHeader);
    } else if (this.activeSubTab === 'packhub') {
      this.renderPackHub(subTabHeader);
    } else if (this.activeSubTab === 'pipehub') {
      this.renderPipeHub(subTabHeader);
    } else if (this.activeSubTab === 'reader') {
      this.renderReader(subTabHeader);
    } else {
      this.renderLan(subTabHeader);
    }

    this.container.querySelectorAll('[data-hubs-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeSubTab = (btn as HTMLElement).dataset.hubsSub as HubsSubTab;
        if (this.activeSubTab === 'reader' && this.readerDocs.length === 0) {
          void this.runReaderSearch();
        }
        this.render();
      });
    });
  }

  private renderPackHub(subTabHeader: string): void {
    this.container.innerHTML = `
      <div class="subview-scroll">
        ${subTabHeader}
        <div data-packhub-host style="display:flex;flex-direction:column;gap:12px;"></div>
      </div>
    `;
    const host = this.container.querySelector('[data-packhub-host]') as HTMLElement;
    new PackHubView({
      container: host,
      onSyllabusActivated: () => this.onSyllabusActivated(),
      onToast: (msg) => this.onToast(msg),
    });
  }

  private renderPipeHub(subTabHeader: string): void {
    this.container.innerHTML = `
      <div class="subview-scroll">
        ${subTabHeader}
        <div data-pipehub-host style="display:flex;flex-direction:column;gap:12px;"></div>
      </div>
    `;
    const host = this.container.querySelector('[data-pipehub-host]') as HTMLElement;
    new PipeHubView({
      container: host,
      onRunMacro: (steps) => this.onRunPipeMacro(steps),
      onToast: (msg) => this.onToast(msg),
    });
  }

  private renderCartridges(subTabHeader: string): void {
    const categories = [
      'ALL',
      'GameHub',
      'UtilHub',
      'LabHub',
      'DrillHub',
      'PackHub',
      'BossHub',
      'SkinHub',
    ];

    const byId = new Map<string, CartridgeManifest>();
    for (const c of STARTER_CARTRIDGES) byId.set(c.id, c);
    for (const c of this.cachedCartridges) byId.set(c.manifest.id, c.manifest);
    for (const c of this.userCartridges) byId.set(c.id, c);

    const localList = Array.from(byId.values());
    const filteredLocal =
      this.activeHubFilter === 'ALL'
        ? localList
        : localList.filter((c) => c.hub === this.activeHubFilter);

    const remoteEntries = (this.hubIndex?.cartridges ?? []).filter(
      (e) => this.activeHubFilter === 'ALL' || e.hub === this.activeHubFilter,
    );
    const cachedIds = new Set(this.cachedCartridges.map((c) => c.manifest.id));

    this.container.innerHTML = `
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
          ${
            filteredLocal.length === 0
              ? `<p class="buddy-empty-note">No local cartridges in ${escapeHtml(this.activeHubFilter)} yet. Check Remote Hub Registry below or remix one in Forge!</p>`
              : filteredLocal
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
                  .join('')
          }
        </div>

        <div class="stat-card" style="gap: 12px;">
          <div class="vault-proof-head">
            <div>
              <span class="stat-card-label">REMOTE HUB REGISTRY (index.min.json)</span>
              <h3 style="margin: 2px 0 0; font-size: 15px;">Signed Bundle Catalog (${remoteEntries.length})</h3>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="badge ${this.lanPeers.length > 0 ? 'badge-state-cleared' : ''}">
                Bit-Swarm-Packs: ${this.lanPeers.length > 0 ? `${this.lanPeers.length} LAN peer(s)` : 'CDN / Offline Cache'}
              </span>
              <button type="button" class="btn btn-secondary" data-refresh-registry style="padding: 6px 10px; font-size: 12px;" ${this.registryBusy ? 'disabled' : ''}>
                ${this.registryBusy ? 'Refreshing…' : 'Refresh Registry'}
              </button>
            </div>
          </div>

          <div class="subview-grid">
            ${
              remoteEntries.length === 0
                ? `<p class="buddy-empty-note">Click Refresh Registry to load index.min.json entries.</p>`
                : remoteEntries
                    .map((e) => {
                      const isCached = cachedIds.has(e.id);
                      const isBusy = this.downloadingId === e.id;
                      return `
                    <div class="mm-model-card">
                      <div class="mm-model-head">
                        <div>
                          <strong style="font-size: 14px;">${escapeHtml(e.title)}</strong>
                          <div class="stat-card-note">${escapeHtml(e.hub)} · ${escapeHtml(e.topicTag)} · ${(e.byteLength / 1024).toFixed(1)} KB</div>
                        </div>
                        <span class="badge ${isCached ? 'badge-state-cleared' : 'badge-topic'}">
                          ${isCached ? 'CACHED' : 'REMOTE'}
                        </span>
                      </div>
                      <code class="vault-mono-block">sha256:${escapeHtml(e.sha256.slice(0, 20))}…</code>
                      <button type="button" class="btn btn-amber" data-download-entry="${escapeHtml(e.id)}" ${isBusy ? 'disabled' : ''}>
                        ${isBusy ? 'Verifying SHA-256…' : isCached ? 'Re-Verify & Cache' : 'Download & Verify SHA-256'}
                      </button>
                    </div>`;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-hub-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeHubFilter = (btn as HTMLElement).dataset.hubFilter ?? 'ALL';
        this.render();
      });
    });

    this.container
      .querySelector('[data-refresh-registry]')
      ?.addEventListener('click', () => {
        void this.refreshRegistryAndCache();
      });

    this.container
      .querySelectorAll('[data-download-entry]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = (btn as HTMLElement).dataset.downloadEntry ?? '';
          const entry = this.hubIndex?.cartridges.find((e) => e.id === id);
          if (entry) void this.downloadEntry(entry);
        });
      });

    this.container
      .querySelectorAll('[data-launch-cartridge]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.launchCartridge ?? '';
          const manifest = byId.get(cid);
          if (manifest) this.launchManifest(manifest);
        });
      });

    this.container
      .querySelectorAll('[data-export-cartridge]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.exportCartridge ?? '';
          const manifest = byId.get(cid);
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
          this.onToast(
            `Exported ${filename} (${(byteLength / 1024).toFixed(1)} KB, standalone offline)`,
          );
        });
      });
  }

  private async runReaderFetch(): Promise<void> {
    if (this.readerBusy) return;
    this.readerBusy = true;
    this.render();
    try {
      const doc = await backend.fetchReference(this.readerUrl);
      this.readerDocs = [
        doc,
        ...this.readerDocs.filter((d) => d.url !== doc.url),
      ];
      this.onToast(`Cached "${doc.title}" into FTS5 Reference Reader`);
    } catch (err) {
      this.onToast(
        `Fetch error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.readerBusy = false;
      this.render();
    }
  }

  private async runReaderSearch(): Promise<void> {
    if (this.readerBusy) return;
    this.readerBusy = true;
    try {
      this.readerDocs = await backend.searchReferences(
        this.readerSearch || 'physics',
        10,
      );
    } finally {
      this.readerBusy = false;
      this.render();
    }
  }

  private renderReader(subTabHeader: string): void {
    this.container.innerHTML = `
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

    const urlInput = this.container.querySelector(
      '[data-reader-url]',
    ) as HTMLInputElement;
    urlInput.value = this.readerUrl;
    urlInput.addEventListener('input', () => {
      this.readerUrl = urlInput.value;
    });

    const searchInput = this.container.querySelector(
      '[data-reader-search]',
    ) as HTMLInputElement;
    searchInput.value = this.readerSearch;
    searchInput.addEventListener('input', () => {
      this.readerSearch = searchInput.value;
    });

    this.container
      .querySelector('[data-reader-fetch]')
      ?.addEventListener('click', () => void this.runReaderFetch());

    this.container.querySelectorAll('[data-preset-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.readerUrl = (btn as HTMLElement).dataset.presetUrl ?? '';
        void this.runReaderFetch();
      });
    });

    this.container
      .querySelector('[data-reader-search-btn]')
      ?.addEventListener('click', () => void this.runReaderSearch());

    const resultsEl = this.container.querySelector('[data-reader-results]')!;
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

  private renderLan(subTabHeader: string): void {
    this.container.innerHTML = `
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

    const nameInput = this.container.querySelector(
      '[data-lan-name]',
    ) as HTMLInputElement;
    nameInput.value = this.lanRoomName;
    nameInput.addEventListener('input', () => {
      this.lanRoomName = nameInput.value;
    });

    const msgInput = this.container.querySelector(
      '[data-lan-msg]',
    ) as HTMLInputElement | null;
    if (msgInput) {
      msgInput.value = this.lanBroadcastMsg;
      msgInput.addEventListener('input', () => {
        this.lanBroadcastMsg = msgInput.value;
      });
    }

    this.container
      .querySelector('[data-lan-start]')
      ?.addEventListener('click', () => {
        void backend
          .lanStartRoom(this.lanRoomName || 'Tessyr Room')
          .then((room) => {
            this.lanRoom = room;
            this.lanPeers = room.peers;
            this.lanStatusNote = `Hosting ${room.roomName} (${room.roomCode})`;
            this.render();
          });
      });

    this.container
      .querySelector('[data-lan-stop]')
      ?.addEventListener('click', () => {
        void backend.lanStopRoom().then(() => {
          this.lanRoom = null;
          this.lanPeers = [];
          this.lanStatusNote = 'Room stopped.';
          this.render();
        });
      });

    this.container
      .querySelector('[data-lan-refresh]')
      ?.addEventListener('click', () => {
        void backend.lanGetPeers().then((peers) => {
          this.lanPeers = peers;
          this.render();
        });
      });

    this.container
      .querySelector('[data-lan-send]')
      ?.addEventListener('click', () => {
        void backend.lanBroadcast(this.lanBroadcastMsg).then(() => {
          this.lanStatusNote = `Broadcasted: "${this.lanBroadcastMsg}"`;
          this.render();
        });
      });

    const ddHost = this.container.querySelector(
      '[data-deaddrop-host]',
    ) as HTMLElement;
    this.deadDrop = new DeadDrop({
      container: ddHost,
      onVaultUpdate: () => this.onVaultUpdate(),
      onToast: (msg) => this.onToast(msg),
    });
  }
}
