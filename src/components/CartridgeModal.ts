import backend from '../bridge/backend';
import { CartridgeRunner } from '../runtime/cartridgeRunner';
import type {
  CartridgeManifest,
  MasteryResult,
  WatchdogStatus,
} from '../types/tessyr';
import { GhostBar } from './GhostBar';

export interface CartridgeModalOptions {
  modalEl: HTMLElement;
  onMasteryUpdate: (result: MasteryResult) => void;
  onClose: () => void;
}

export class CartridgeModal {
  private readonly modalEl: HTMLElement;
  private readonly onMasteryUpdate: (result: MasteryResult) => void;
  private readonly onClose: () => void;

  private readonly titleEl: HTMLElement;
  private readonly watchdogPillEl: HTMLElement;
  private readonly watchdogLabelEl: HTMLElement;
  private readonly stageEl: HTMLElement;
  private readonly mountEl: HTMLElement;
  private readonly haltOverlayEl: HTMLElement;
  private readonly haltTitleEl: HTMLElement;

  private readonly ghostBar: GhostBar;
  private runner: CartridgeRunner | null = null;
  private activeManifest: CartridgeManifest | null = null;
  private activeNodeId: string | null = null;
  private ghostMode = false;
  private pipeInput: { mimeType: string; data: unknown } | undefined = undefined;
  private onPipeEmit:
    | ((payload: { mimeType: string; data: unknown }) => void)
    | undefined = undefined;

  constructor(options: CartridgeModalOptions) {
    this.modalEl = options.modalEl;
    this.onMasteryUpdate = options.onMasteryUpdate;
    this.onClose = options.onClose;

    this.modalEl.innerHTML = `
      <div class="cartridge-topbar">
        <div class="cartridge-topbar-left">
          <button type="button" class="btn btn-secondary" data-action="back" style="padding: 6px 10px; font-size: 12px;">
            ← Back
          </button>
          <span class="cartridge-title">Cartridge</span>
        </div>
        <div class="cartridge-topbar-right">
          <div class="watchdog-pill status-starting" title="Cartridge Watchdog Status">
            <span class="watchdog-dot"></span>
            <span class="watchdog-label">starting</span>
          </div>
          <button type="button" class="btn btn-secondary" data-action="reset" style="padding: 6px 10px; font-size: 12px;">
            Reset
          </button>
        </div>
      </div>
      <div class="cartridge-stage">
        <div class="cartridge-mount"></div>
        <div class="cartridge-halt-overlay">
          <div class="halt-card">
            <span class="halt-badge">WATCHDOG RECOVERY</span>
            <h3 class="halt-title">Cartridge Halted (Infinite Loop Detected)</h3>
            <p class="halt-desc">
              The guest cartridge stopped responding to host heartbeats for over 2.5 seconds and was safely terminated without freezing Tessyr.
            </p>
            <div class="halt-actions">
              <button type="button" class="btn btn-primary" data-action="halt-reset">
                Reset Cartridge
              </button>
              <button type="button" class="btn btn-secondary" data-action="halt-return">
                Return to Map
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.titleEl = this.modalEl.querySelector('.cartridge-title') as HTMLElement;
    this.watchdogPillEl = this.modalEl.querySelector('.watchdog-pill') as HTMLElement;
    this.watchdogLabelEl = this.modalEl.querySelector('.watchdog-label') as HTMLElement;
    this.stageEl = this.modalEl.querySelector('.cartridge-stage') as HTMLElement;
    this.mountEl = this.modalEl.querySelector('.cartridge-mount') as HTMLElement;
    this.ghostBar = new GhostBar(this.stageEl);
    this.haltOverlayEl = this.modalEl.querySelector(
      '.cartridge-halt-overlay',
    ) as HTMLElement;
    this.haltTitleEl = this.modalEl.querySelector('.halt-title') as HTMLElement;

    this.modalEl
      .querySelector('[data-action="back"]')
      ?.addEventListener('click', () => this.close());
    this.modalEl
      .querySelector('[data-action="reset"]')
      ?.addEventListener('click', () => this.reset());
    this.modalEl
      .querySelector('[data-action="halt-reset"]')
      ?.addEventListener('click', () => this.reset());
    this.modalEl
      .querySelector('[data-action="halt-return"]')
      ?.addEventListener('click', () => this.close());
  }

  public open(
    manifest: CartridgeManifest,
    nodeId: string,
    opts?: {
      ghostMode?: boolean;
      pipeInput?: { mimeType: string; data: unknown };
      onPipeEmit?: (payload: { mimeType: string; data: unknown }) => void;
    },
  ): void {
    this.activeManifest = manifest;
    this.activeNodeId = nodeId;
    this.ghostMode = Boolean(opts?.ghostMode);
    this.pipeInput = opts?.pipeInput;
    this.onPipeEmit = opts?.onPipeEmit;
    this.titleEl.textContent = this.ghostMode
      ? `${manifest.title} · Ghost-Run`
      : manifest.title;
    this.modalEl.classList.add('is-open');
    this.mountRunner();
  }

  public reset(): void {
    if (!this.activeManifest || !this.activeNodeId) return;
    this.mountRunner();
  }

  public close(): void {
    this.teardownRunner();
    this.activeManifest = null;
    this.activeNodeId = null;
    this.modalEl.classList.remove('is-open');
    this.haltOverlayEl.classList.remove('is-visible');
    this.onClose();
  }

  private mountRunner(): void {
    if (!this.activeManifest || !this.activeNodeId) return;
    this.teardownRunner();
    this.haltOverlayEl.classList.remove('is-visible');
    this.setWatchdogStatus('starting');

    const manifest = this.activeManifest;
    this.runner = new CartridgeRunner({
      container: this.mountEl,
      manifest,
      nodeId: this.activeNodeId,
      pipeInput: this.pipeInput,
      onPipeEmit: (payload) => this.onPipeEmit?.(payload),
      onMasteryUpdate: (result) => this.onMasteryUpdate(result),
      onMasteryAttempt: (result) => {
        if (!result.accepted) {
          this.ghostBar.applyPenalty(5000);
        }
      },
      onWatchdogStatus: (status) => this.setWatchdogStatus(status),
      onWatchdogHalt: (message) => {
        this.ghostBar.stop();
        this.setWatchdogStatus('halted');
        this.haltTitleEl.textContent =
          message || 'Cartridge Halted (Infinite Loop Detected)';
        this.haltOverlayEl.classList.add('is-visible');
      },
    });

    void backend
      .getLatestGhostTrace(manifest.id)
      .then((trace) => {
        if (!this.runner || this.activeManifest?.id !== manifest.id) return;
        if (trace) {
          this.ghostBar.start(trace.totalMs, trace.seed);
        } else if (this.ghostMode) {
          this.ghostBar.start(12000, 'par-ghost');
        }
      })
      .catch(() => {
        if (this.ghostMode && this.runner) {
          this.ghostBar.start(12000, 'par-ghost');
        }
      });
  }

  private teardownRunner(): void {
    this.ghostBar.stop();
    if (this.runner) {
      this.runner.destroy();
      this.runner = null;
    }
    this.mountEl.innerHTML = '';
  }

  private setWatchdogStatus(status: WatchdogStatus): void {
    this.watchdogPillEl.className = `watchdog-pill status-${status}`;
    this.watchdogLabelEl.textContent = status;
  }
}
