import {
  listBugMuseumItems,
  submitBugMuseumAnswer,
  syncBugMuseumFromLedger,
} from '../runtime/bugMuseum';
import type { BugMuseumItem } from '../types/tessyr';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class BugMuseumView {
  private readonly container: HTMLElement;
  private items: BugMuseumItem[] = [];
  private answers: Record<string, string> = {};
  private feedback: Record<string, { ok: boolean; text: string }> = {};
  private loading = false;

  constructor(container: HTMLElement) {
    this.container = container;
    void this.syncAndLoad();
  }

  public async syncAndLoad(): Promise<void> {
    this.loading = true;
    this.render();
    try {
      await syncBugMuseumFromLedger();
      this.items = await listBugMuseumItems();
    } catch {
      this.items = await listBugMuseumItems().catch(() => []);
    } finally {
      this.loading = false;
      this.render();
    }
  }

  private async handleSubmit(id: string): Promise<void> {
    const ans = (this.answers[id] ?? '').trim();
    if (!ans) {
      this.feedback[id] = { ok: false, text: 'Enter an answer first.' };
      this.render();
      return;
    }
    try {
      const res = await submitBugMuseumAnswer(id, ans);
      this.feedback[id] = {
        ok: res.correct,
        text: res.correct
          ? `Correct! FSRS interval updated to ${res.item.intervalDays}d (${res.item.status}).`
          : `Not quite — Hint: ${res.item.hint}`,
      };
      this.items = await listBugMuseumItems();
    } catch (err) {
      this.feedback[id] = {
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      };
    }
    this.render();
  }

  private render(): void {
    const dueCount = this.items.filter((i) => i.status === 'due').length;

    this.container.innerHTML = `
      <div class="stat-card">
        <div class="vault-proof-head">
          <div>
            <span class="stat-card-label">BUG-MUSEUM · FSRS RECALL QUEUE</span>
            <h3 style="margin: 2px 0 0; font-size: 15px;">Mutated Error-Ledger Drills (${dueCount} due)</h3>
          </div>
          <button type="button" class="btn btn-secondary" data-bm-sync style="padding: 6px 10px; font-size: 12px;" ${this.loading ? 'disabled' : ''}>
            ${this.loading ? 'Syncing…' : 'Sync Ledger'}
          </button>
        </div>

        <div class="vault-receipt-list">
          ${
            this.items.length === 0
              ? `<p class="buddy-empty-note">No Bug-Museum items yet. Log a mistake in Error-Ledger or click Sync Ledger to generate mutated FSRS recall cards.</p>`
              : this.items.map((item) => this.renderItem(item)).join('')
          }
        </div>
      </div>
    `;

    this.container
      .querySelector('[data-bm-sync]')
      ?.addEventListener('click', () => {
        void this.syncAndLoad();
      });

    for (const item of this.items) {
      const input = this.container.querySelector(
        `[data-bm-input="${item.id}"]`,
      ) as HTMLInputElement | null;
      if (input) {
        input.value = this.answers[item.id] ?? '';
        input.addEventListener('input', () => {
          this.answers[item.id] = input.value;
        });
      }

      this.container
        .querySelector(`[data-bm-submit="${item.id}"]`)
        ?.addEventListener('click', () => {
          void this.handleSubmit(item.id);
        });
    }
  }

  private renderItem(item: BugMuseumItem): string {
    const fb = this.feedback[item.id];
    return `
      <div class="mm-model-card">
        <div class="mm-model-head">
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <span class="badge badge-topic">${escapeHtml(item.category)}</span>
            <span class="badge">${item.intervalDays}d FSRS</span>
            <span class="badge ${item.workerVerified ? 'badge-state-cleared' : ''}">
              ${item.workerVerified ? 'Worker Verified' : 'Unverified'}
            </span>
          </div>
          <span class="badge ${item.status === 'mastered' ? 'badge-state-cleared' : 'badge-state-frontier'}">
            ${item.status.toUpperCase()}
          </span>
        </div>

        <div style="font-size: 13px; color: var(--text-primary); line-height: 1.45;">
          ${escapeHtml(item.question)}
        </div>
        <div class="stat-card-note">Source: ${escapeHtml(item.sourceNote)}</div>

        <div class="reader-row">
          <input
            type="text"
            class="buddy-input"
            data-bm-input="${escapeHtml(item.id)}"
            placeholder="Your answer…"
          />
          <button type="button" class="btn btn-amber" data-bm-submit="${escapeHtml(item.id)}">
            Check
          </button>
        </div>

        ${
          fb
            ? `<div class="integrity-banner ${fb.ok ? 'is-pass' : 'is-tampered'}">${escapeHtml(fb.text)}</div>`
            : ''
        }
      </div>
    `;
  }
}
