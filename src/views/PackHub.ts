import backend from '../bridge/backend';
import type {
  AnchorPackEntry,
  LanPeer,
  SyllabusPack,
} from '../types/tessyr';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PackHubViewOptions {
  container: HTMLElement;
  onSyllabusActivated: () => void;
  onToast: (msg: string) => void;
}

export class PackHubView {
  private readonly container: HTMLElement;
  private readonly onSyllabusActivated: () => void;
  private readonly onToast: (msg: string) => void;

  private packs: SyllabusPack[] = [];
  private anchorPacks: AnchorPackEntry[] = [];
  private lanPeers: LanPeer[] = [];
  private forkTitle = 'Physics & Math (Custom Fork)';
  private forkAuthor = 'Student';
  private datasetEndpoint = 'https://huggingface.co/datasets/tessyr/anchor-packs';
  private busy = false;
  private downloadingId: string | null = null;

  constructor(options: PackHubViewOptions) {
    this.container = options.container;
    this.onSyllabusActivated = options.onSyllabusActivated;
    this.onToast = options.onToast;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    try {
      const [packs, anchors, peers] = await Promise.all([
        backend.listSyllabusPacks(),
        backend.listAnchorPacks(),
        backend.lanGetPeers().catch(() => [] as LanPeer[]),
      ]);
      this.packs = packs;
      this.anchorPacks = anchors;
      this.lanPeers = peers;
    } catch (err) {
      this.onToast(
        `PackHub load failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    this.render();
  }

  private async handleFork(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      const created = await backend.forkCurrentSyllabus(
        this.forkTitle.trim() || 'Custom Syllabus Fork',
        this.forkAuthor.trim() || 'Student',
      );
      this.onToast(`Forked syllabus "${created.title}" (.pack.json ready)`);
      await this.refresh();
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async handleActivate(packId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      await backend.activateSyllabusPack(packId);
      this.onToast('Activated syllabus pack — HexMap updated!');
      this.onSyllabusActivated();
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private handleExportPack(pack: SyllabusPack): void {
    const json = JSON.stringify(pack, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pack.id}.pack.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.onToast(`Exported ${pack.id}.pack.json`);
  }

  private async handleImportFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const imported = await backend.importSyllabusPack(text);
      this.onToast(`Imported "${imported.title}"`);
      await this.refresh();
    } catch (err) {
      this.onToast(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async handleDownloadAnchor(entry: AnchorPackEntry): Promise<void> {
    if (this.downloadingId) return;
    this.downloadingId = entry.id;
    this.render();
    try {
      await backend.downloadAnchorPack(entry);
      this.onToast(
        `Verified SHA-256 & indexed "${entry.title}" (${entry.refs.length} notes) into offline FTS5!`,
      );
    } catch (err) {
      this.onToast(
        `Anchor Pack error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.downloadingId = null;
      this.render();
    }
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="stat-card" style="gap: 12px;">
        <div class="vault-proof-head">
          <div>
            <span class="stat-card-label">CURRICULUM-FORK (.pack.json BUNDLES)</span>
            <h3 style="margin: 2px 0 0; font-size: 15px;">Fork, Import &amp; Switch Syllabi</h3>
          </div>
          <label class="btn btn-secondary" style="padding: 6px 10px; font-size: 12px; cursor: pointer;">
            Import .pack.json
            <input type="file" accept=".json,.pack.json" data-pack-import style="display:none;" />
          </label>
        </div>

        <div class="reader-row">
          <input type="text" class="buddy-input" data-fork-title placeholder="Fork Title" />
          <input type="text" class="buddy-input" data-fork-author placeholder="Author" style="max-width: 160px;" />
          <button type="button" class="btn btn-primary" data-fork-btn ${this.busy ? 'disabled' : ''}>
            Fork Active Syllabus
          </button>
        </div>

        <div class="subview-grid">
          ${this.packs
            .map(
              (p) => `
            <div class="mm-model-card">
              <div class="mm-model-head">
                <div>
                  <strong style="font-size: 14px;">${escapeHtml(p.title)}</strong>
                  <div class="stat-card-note">by ${escapeHtml(p.author)} · ${p.nodes.length} nodes · v${escapeHtml(p.version)}</div>
                </div>
                <span class="badge badge-topic">PACK</span>
              </div>
              <div class="mm-model-actions">
                <button type="button" class="btn btn-amber" data-pack-activate="${escapeHtml(p.id)}" ${this.busy ? 'disabled' : ''}>
                  Switch Active Syllabus
                </button>
                <button type="button" class="btn btn-secondary" data-pack-export="${escapeHtml(p.id)}">
                  Export .pack.json
                </button>
              </div>
            </div>`,
            )
            .join('')}
        </div>
      </div>

      <div class="stat-card" style="gap: 12px;">
        <div class="vault-proof-head">
          <div>
            <span class="stat-card-label">HUGGING FACE ANCHOR PACKS (OFFLINE FTS5 BUNDLES)</span>
            <h3 style="margin: 2px 0 0; font-size: 15px;">Grade &amp; Board Formula Packs</h3>
          </div>
          <span class="badge ${this.lanPeers.length > 0 ? 'badge-state-cleared' : ''}">
            Bit-Swarm-Packs: ${this.lanPeers.length > 0 ? `${this.lanPeers.length} LAN peer(s)` : 'CDN / Offline'}
          </span>
        </div>

        <input type="url" class="buddy-input" data-anchor-endpoint placeholder="Hugging Face Dataset Endpoint" />

        <div class="subview-grid">
          ${this.anchorPacks
            .map(
              (a) => `
            <div class="mm-model-card">
              <div class="mm-model-head">
                <div>
                  <strong style="font-size: 14px;">${escapeHtml(a.title)}</strong>
                  <div class="stat-card-note">${escapeHtml(a.board)} · ${escapeHtml(a.grade)} · ${escapeHtml(a.sizeLabel)} · ${a.refs.length} notes</div>
                </div>
                <span class="badge badge-topic">FTS5</span>
              </div>
              <code class="vault-mono-block">sha256:${escapeHtml(a.sha256.slice(0, 20))}…</code>
              <button type="button" class="btn btn-primary" data-anchor-dl="${escapeHtml(a.id)}" ${this.downloadingId === a.id ? 'disabled' : ''}>
                ${this.downloadingId === a.id ? 'Verifying SHA-256…' : 'Download & Verify SHA-256'}
              </button>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    `;

    const titleInput = this.container.querySelector('[data-fork-title]') as HTMLInputElement;
    titleInput.value = this.forkTitle;
    titleInput.addEventListener('input', () => {
      this.forkTitle = titleInput.value;
    });

    const authorInput = this.container.querySelector('[data-fork-author]') as HTMLInputElement;
    authorInput.value = this.forkAuthor;
    authorInput.addEventListener('input', () => {
      this.forkAuthor = authorInput.value;
    });

    const endpointInput = this.container.querySelector('[data-anchor-endpoint]') as HTMLInputElement;
    endpointInput.value = this.datasetEndpoint;
    endpointInput.addEventListener('input', () => {
      this.datasetEndpoint = endpointInput.value;
    });

    this.container
      .querySelector('[data-fork-btn]')
      ?.addEventListener('click', () => void this.handleFork());

    const fileInput = this.container.querySelector('[data-pack-import]') as HTMLInputElement | null;
    fileInput?.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (f) void this.handleImportFile(f);
    });

    this.container.querySelectorAll('[data-pack-activate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.packActivate ?? '';
        void this.handleActivate(id);
      });
    });

    this.container.querySelectorAll('[data-pack-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.packExport ?? '';
        const pack = this.packs.find((p) => p.id === id);
        if (pack) this.handleExportPack(pack);
      });
    });

    this.container.querySelectorAll('[data-anchor-dl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.anchorDl ?? '';
        const entry = this.anchorPacks.find((a) => a.id === id);
        if (entry) void this.handleDownloadAnchor(entry);
      });
    });
  }
}
