import backend from '../bridge/backend';
import { ModelManager } from '../components/ModelManager';
import type { IntegrityReport, VaultState } from '../types/tessyr';
import {
  formatDna,
  parseDna,
  renderDnaAvatar,
  type DnaParts,
} from '../utils/dnaAvatar';

export class VaultView {
  private readonly container: HTMLElement;
  private modelManager: ModelManager | null = null;
  private vaultState: VaultState | null = null;
  private integrityReport: IntegrityReport | null = null;
  private verifying = false;
  private savingDna = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderLoading();
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    try {
      this.vaultState = await backend.getVaultState();
      this.render();
      await this.modelManager?.refresh();
    } catch (err) {
      this.container.innerHTML = `
        <div class="subview-scroll">
          <div class="node-sheet-lock-note">Failed to load Vault: ${
            err instanceof Error ? err.message : String(err)
          }</div>
        </div>
      `;
    }
  }

  private renderLoading(): void {
    this.container.innerHTML = `
      <div class="subview-scroll">
        <div class="subview-header">
          <h2 class="subview-title">Receipt-Vault</h2>
          <p class="subview-subtitle">Loading Merkle receipts &amp; DNA-Avatar…</p>
        </div>
      </div>
    `;
  }

  private async updateDna(parts: DnaParts): Promise<void> {
    if (this.savingDna) return;
    this.savingDna = true;
    const dna = formatDna(parts);
    try {
      await backend.setAvatarDna(dna);
      if (this.vaultState) {
        this.vaultState.avatarDna = dna;
      }
      this.render();
    } finally {
      this.savingDna = false;
    }
  }

  private async handleVerifyIntegrity(): Promise<void> {
    if (this.verifying) return;
    this.verifying = true;
    this.render();
    try {
      this.integrityReport = await backend.verifyMerkleChain();
    } finally {
      this.verifying = false;
      this.render();
    }
  }

  private render(): void {
    const state = this.vaultState;
    if (!state) return;

    const dnaParts = parseDna(state.avatarDna);
    const avatarSvg = renderDnaAvatar(state.avatarDna, 96);

    const sliderConfigs: Array<{ key: keyof DnaParts; label: string }> = [
      { key: 'bg', label: 'Backdrop' },
      { key: 'sh', label: 'Chassis' },
      { key: 'ey', label: 'Visor' },
      { key: 'ac', label: 'Accent' },
      { key: 'rm', label: 'Frame' },
    ];

    this.container.innerHTML = `
      <div class="subview-scroll">
        <div class="subview-header">
          <h2 class="subview-title">Receipt-Vault &amp; Identity</h2>
          <p class="subview-subtitle">Tamper-evident SHA-256 study receipts, Break-Room credits &amp; 24-byte DNA-Avatar.</p>
        </div>

        <div class="vault-top-grid">
          <div class="stat-card vault-avatar-card">
            <div class="vault-avatar-preview">
              <div class="vault-avatar-svg">${avatarSvg}</div>
              <div class="vault-avatar-info">
                <span class="stat-card-label">DNA-AVATAR (0-ASSET SVG)</span>
                <code class="vault-dna-code"></code>
                <button type="button" class="btn btn-secondary" data-action="randomize-dna" style="padding: 6px 10px; font-size: 12px;" ${this.savingDna ? 'disabled' : ''}>
                  Randomize DNA
                </button>
              </div>
            </div>
            <div class="vault-dna-controls">
              ${sliderConfigs
                .map(
                  (c) => `
                <label class="dna-control-row">
                  <span>${c.label}</span>
                  <input type="range" min="0" max="7" step="1" value="${dnaParts[c.key]}" data-dna-part="${c.key}" />
                  <code>${String(dnaParts[c.key]).padStart(2, '0')}</code>
                </label>`,
                )
                .join('')}
            </div>
          </div>

          <div class="vault-metrics-col">
            <div class="stat-card">
              <span class="stat-card-label">Break-Room Credits</span>
              <span class="stat-card-value" style="color: var(--accent-amber);">${state.breakRoomCredits} min available</span>
              <span class="stat-card-note">+5 min minted on every verified mastery receipt</span>
            </div>
            <div class="stat-card">
              <span class="stat-card-label">Unlocked Bitmask</span>
              <code class="vault-mono-block">${state.unlockedBitmask}</code>
              <span class="stat-card-note">${state.receiptCount} verified study receipt(s)</span>
            </div>
            <div class="stat-card">
              <span class="stat-card-label">Rolling 128-Hex Merkle Root</span>
              <code class="vault-mono-block vault-root-hash"></code>
            </div>
          </div>
        </div>

        <div class="stat-card vault-proof-card">
          <div class="vault-proof-head">
            <div>
              <span class="stat-card-label">PARENT PROOF VIEW</span>
              <h3 style="margin: 2px 0 0; font-size: 15px;">Merkle Study Chain (${state.receiptCount})</h3>
            </div>
            <button type="button" class="btn btn-primary" data-action="verify" ${this.verifying ? 'disabled' : ''}>
              ${this.verifying ? 'Verifying…' : 'Verify Integrity'}
            </button>
          </div>
          <div class="vault-integrity-slot"></div>
          <div class="vault-receipt-list"></div>
        </div>

        <div data-model-manager-host></div>
      </div>
    `;

    const dnaCodeEl = this.container.querySelector('.vault-dna-code');
    if (dnaCodeEl) dnaCodeEl.textContent = state.avatarDna;

    const rootHashEl = this.container.querySelector('.vault-root-hash');
    if (rootHashEl) rootHashEl.textContent = state.merkleRoot;

    this.container
      .querySelector('[data-action="randomize-dna"]')
      ?.addEventListener('click', () => {
        const rand = () => Math.floor(Math.random() * 8);
        void this.updateDna({
          bg: rand(),
          sh: rand(),
          ey: rand(),
          ac: rand(),
          rm: rand(),
        });
      });

    this.container.querySelectorAll('[data-dna-part]').forEach((input) => {
      input.addEventListener('change', (e) => {
        const el = e.target as HTMLInputElement;
        const part = el.dataset.dnaPart as keyof DnaParts;
        const next: DnaParts = { ...dnaParts, [part]: Number(el.value) };
        void this.updateDna(next);
      });
    });

    this.container
      .querySelector('[data-action="verify"]')
      ?.addEventListener('click', () => {
        void this.handleVerifyIntegrity();
      });

    const integritySlot = this.container.querySelector('.vault-integrity-slot')!;
    if (this.integrityReport) {
      const isPass = this.integrityReport.status === 'PASS';
      const banner = document.createElement('div');
      banner.className = `integrity-banner ${isPass ? 'is-pass' : 'is-tampered'}`;
      banner.innerHTML = `
        <strong>${this.integrityReport.status}</strong>
        <span></span>
      `;
      banner.querySelector('span')!.textContent = this.integrityReport.message;
      integritySlot.appendChild(banner);
    }

    const listEl = this.container.querySelector('.vault-receipt-list')!;
    if (state.receipts.length === 0) {
      listEl.innerHTML = `<p class="buddy-empty-note">No mastery receipts recorded yet. Clear a frontier node on the HexMap to mint your first SHA-256 study receipt.</p>`;
    } else {
      for (const rec of state.receipts) {
        const row = document.createElement('div');
        row.className = 'vault-receipt-row';
        const timeStr = new Date(rec.timestamp * 1000).toLocaleString();
        row.innerHTML = `
          <div class="vault-receipt-main">
            <strong class="vault-receipt-summary"></strong>
            <span class="vault-receipt-meta"></span>
          </div>
          <span class="badge badge-topic">#${rec.id}</span>
        `;
        row.querySelector('.vault-receipt-summary')!.textContent = rec.summary;
        row.querySelector('.vault-receipt-meta')!.textContent =
          `${rec.nodeId} · ${rec.elapsedMs}ms · ${timeStr}`;
        listEl.appendChild(row);
      }
    }

    const mmHost = this.container.querySelector('[data-model-manager-host]') as HTMLElement | null;
    if (mmHost) {
      this.modelManager = new ModelManager(mmHost);
    }
  }
}
