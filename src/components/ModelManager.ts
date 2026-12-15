import backend from '../bridge/backend';
import type {
  HardwareProfile,
  MemoryTelemetry,
  ModelEntry,
} from '../types/tessyr';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ModelManager {
  private readonly container: HTMLElement;
  private hw: HardwareProfile | null = null;
  private telemetry: MemoryTelemetry | null = null;
  private models: ModelEntry[] = [];
  private statusMsg = '';
  private busyId: string | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    try {
      const [hw, telemetry, models] = await Promise.all([
        backend.getHardwareProfile(),
        backend.getMemoryTelemetry(),
        backend.listModels(),
      ]);
      this.hw = hw;
      this.telemetry = telemetry;
      this.models = models;
      this.render();
    } catch (err) {
      this.statusMsg = err instanceof Error ? err.message : String(err);
      this.render();
    }
  }

  private async runAction(
    modelId: string,
    fn: () => Promise<unknown>,
    note?: string,
  ): Promise<void> {
    if (this.busyId) return;
    this.busyId = modelId;
    this.statusMsg = '';
    this.render();
    try {
      await fn();
      if (note) this.statusMsg = note;
      await this.refresh();
    } catch (err) {
      this.statusMsg = err instanceof Error ? err.message : String(err);
      this.render();
    } finally {
      this.busyId = null;
      this.render();
    }
  }

  private render(): void {
    const hw = this.hw;
    const tel = this.telemetry;

    this.container.innerHTML = `
      <div class="stat-card model-mgr-card">
        <div class="vault-proof-head">
          <div>
            <span class="stat-card-label">LOCAL AI WEIGHTS &amp; BATON-PASS TELEMETRY</span>
            <h3 style="margin: 2px 0 0; font-size: 15px;">Single-Slot Model Manager</h3>
          </div>
          <button type="button" class="btn btn-secondary" data-mm-refresh style="padding: 6px 10px; font-size: 12px;">
            Refresh
          </button>
        </div>

        <div class="mm-telemetry-row">
          <span class="badge">RAM: ${hw ? `${hw.totalRamGb.toFixed(1)} GB (${hw.platform})` : '…'}</span>
          <span class="badge badge-topic">RSS: ${tel ? `${tel.rssMb.toFixed(1)} MB` : '…'}</span>
          <span class="badge">Active: ${tel?.activeModelId ? escapeHtml(tel.activeModelId) : 'Zero-Weight FTS5'}</span>
          <span class="badge ${tel?.prefixPinned ? 'badge-state-cleared' : ''}">
            ${tel?.prefixPinned ? 'KV Prefix Pinned' : 'Prefix Unpinned'}
          </span>
        </div>

        ${
          this.statusMsg
            ? `<div class="stat-card-note" style="color: var(--accent-amber);">${escapeHtml(this.statusMsg)}</div>`
            : ''
        }

        <div class="mm-models-grid">
          ${this.models.map((m) => this.renderModelCard(m, hw)).join('')}
        </div>
      </div>
    `;

    this.container
      .querySelector('[data-mm-refresh]')
      ?.addEventListener('click', () => {
        void this.refresh();
      });

    for (const m of this.models) {
      const urlInput = this.container.querySelector(
        `[data-mm-url="${m.id}"]`,
      ) as HTMLInputElement | null;
      urlInput?.addEventListener('change', () => {
        void this.runAction(
          m.id,
          () => backend.setModelUrl(m.id, urlInput.value.trim()),
          `Updated URL for ${m.title}`,
        );
      });

      this.container
        .querySelector(`[data-mm-download="${m.id}"]`)
        ?.addEventListener('click', () => {
          void this.runAction(
            m.id,
            () => backend.startModelDownload(m.id),
            `Download started/completed for ${m.title}`,
          );
        });

      this.container
        .querySelector(`[data-mm-pause="${m.id}"]`)
        ?.addEventListener('click', () => {
          void this.runAction(
            m.id,
            () => backend.pauseModelDownload(m.id),
            `Paused ${m.title}`,
          );
        });

      this.container
        .querySelector(`[data-mm-cancel="${m.id}"]`)
        ?.addEventListener('click', () => {
          void this.runAction(
            m.id,
            () => backend.cancelModelDownload(m.id),
            `Cancelled ${m.title}`,
          );
        });

      this.container
        .querySelector(`[data-mm-activate="${m.id}"]`)
        ?.addEventListener('click', () => {
          void this.runAction(
            m.id,
            () => backend.switchActiveModel(m.id),
            `Baton-Pass swapped active slot to ${m.title}`,
          );
        });
    }
  }

  private renderModelCard(m: ModelEntry, hw: HardwareProfile | null): string {
    const isLocked = m.locked || (m.id === 'qwen3-4b' && Boolean(hw?.qwenLocked));
    const lockText =
      m.lockReason || hw?.lockReason || 'Desktop/6GB+ Recommended';
    const pct =
      m.totalBytes > 0
        ? Math.min(100, Math.round((m.downloadedBytes / m.totalBytes) * 100))
        : m.state === 'ready'
          ? 100
          : 0;
    const busy = this.busyId === m.id;

    return `
      <div class="mm-model-card${m.active ? ' is-active' : ''}">
        <div class="mm-model-head">
          <div>
            <strong style="font-size: 14px;">${escapeHtml(m.title)}</strong>
            <div class="stat-card-note">${escapeHtml(m.role)} · ${escapeHtml(m.quant)} · ${escapeHtml(m.sizeLabel)}</div>
          </div>
          <span class="badge ${m.active ? 'badge-state-cleared' : isLocked ? 'badge-state-fogged' : 'badge-topic'}">
            ${m.active ? 'ACTIVE' : isLocked ? 'LOCKED' : m.state.toUpperCase()}
          </span>
        </div>

        ${
          isLocked
            ? `<div class="node-sheet-lock-note">${escapeHtml(lockText)}</div>`
            : ''
        }

        <input
          type="url"
          class="buddy-input"
          data-mm-url="${escapeHtml(m.id)}"
          value="${escapeHtml(m.url)}"
          placeholder="Hugging Face GGUF URL"
          ${isLocked ? 'disabled' : ''}
        />

        <div class="hud-progress-track">
          <div class="hud-progress-fill" style="width: ${pct}%;"></div>
        </div>

        <div class="mm-model-actions">
          ${
            m.state === 'not_downloaded' || m.state === 'paused' || m.state === 'error'
              ? `<button type="button" class="btn btn-primary" data-mm-download="${escapeHtml(m.id)}" ${isLocked || busy ? 'disabled' : ''}>
                  ${m.state === 'paused' ? 'Resume' : 'Download'}
                </button>`
              : ''
          }
          ${
            m.state === 'downloading'
              ? `<button type="button" class="btn btn-secondary" data-mm-pause="${escapeHtml(m.id)}" ${busy ? 'disabled' : ''}>Pause</button>`
              : ''
          }
          ${
            m.state === 'downloading' || m.state === 'paused'
              ? `<button type="button" class="btn btn-danger" data-mm-cancel="${escapeHtml(m.id)}" ${busy ? 'disabled' : ''}>Cancel</button>`
              : ''
          }
          ${
            m.state === 'ready' && !m.active
              ? `<button type="button" class="btn btn-amber" data-mm-activate="${escapeHtml(m.id)}" ${isLocked || busy ? 'disabled' : ''}>
                  Activate (Baton-Pass)
                </button>`
              : ''
          }
        </div>
      </div>
    `;
  }
}
