import backend from '../bridge/backend';
import { STARTER_CARTRIDGES } from '../cartridges/registry';
import type { CartridgeManifest, PipeMacro } from '../types/tessyr';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PipeHubViewOptions {
  container: HTMLElement;
  onRunMacro: (steps: CartridgeManifest[]) => void;
  onToast: (msg: string) => void;
}

export class PipeHubView {
  private readonly container: HTMLElement;
  private readonly onRunMacro: (steps: CartridgeManifest[]) => void;
  private readonly onToast: (msg: string) => void;

  private macros: PipeMacro[] = [];
  private step1Id = 'devteam.formula-web';
  private step2Id = 'devteam.trap-pack-01';
  private step3Id = '';
  private macroName = 'Formula -> Trap-Pack Drill';

  constructor(options: PipeHubViewOptions) {
    this.container = options.container;
    this.onRunMacro = options.onRunMacro;
    this.onToast = options.onToast;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    try {
      this.macros = await backend.listPipeMacros();
    } catch {
      this.macros = [];
    }
    this.render();
  }

  private getEmitters(): CartridgeManifest[] {
    return STARTER_CARTRIDGES.filter(
      (c) => (c.pipe?.emits?.length ?? 0) > 0,
    );
  }

  private getCompatibleAccepters(emitterId: string): CartridgeManifest[] {
    const emitter = STARTER_CARTRIDGES.find((c) => c.id === emitterId);
    const emits = new Set(emitter?.pipe?.emits ?? []);
    const matched = STARTER_CARTRIDGES.filter((c) =>
      (c.pipe?.accepts ?? []).some((mime) => emits.has(mime)),
    );
    return matched.length > 0 ? matched : STARTER_CARTRIDGES;
  }

  private async handleSaveMacro(): Promise<void> {
    const steps = [this.step1Id, this.step2Id, this.step3Id].filter(Boolean);
    if (steps.length < 2) {
      this.onToast('Select at least Step 1 and Step 2 to save a macro.');
      return;
    }
    const macro: PipeMacro = {
      id: `macro_${Date.now()}`,
      name: this.macroName.trim() || 'Custom Pipe Macro',
      steps,
    };
    await backend.savePipeMacro(macro);
    this.onToast(`Saved Pipe Macro "${macro.name}"`);
    await this.refresh();
  }

  private launchSelected(): void {
    const ids = [this.step1Id, this.step2Id, this.step3Id].filter(Boolean);
    const manifests = ids
      .map((id) => STARTER_CARTRIDGES.find((c) => c.id === id))
      .filter((m): m is CartridgeManifest => Boolean(m));
    if (manifests.length === 0) {
      this.onToast('Select valid cartridges for the Pipe Macro.');
      return;
    }
    this.onRunMacro(manifests);
  }

  private render(): void {
    const emitters = this.getEmitters();
    if (!emitters.some((e) => e.id === this.step1Id) && emitters[0]) {
      this.step1Id = emitters[0].id;
    }
    const accepters = this.getCompatibleAccepters(this.step1Id);
    if (!accepters.some((a) => a.id === this.step2Id) && accepters[0]) {
      this.step2Id = accepters[0].id;
    }

    this.container.innerHTML = `
      <div class="stat-card" style="gap: 12px;">
        <div>
          <span class="stat-card-label">PIPEHUB · COMPOSABLE MACRO RUNNER</span>
          <h3 style="margin: 2px 0 0; font-size: 15px;">Chain Cartridges via HubSDK.pipe.emit</h3>
        </div>

        <div class="forge-knobs-grid">
          <label class="forge-knob-row">
            <span>Step 1 (Emitter)</span>
            <select class="buddy-input" data-pipe-step1>
              ${emitters
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}" ${c.id === this.step1Id ? 'selected' : ''}>${escapeHtml(c.title)} (${escapeHtml(c.hub)})</option>`,
                )
                .join('')}
            </select>
          </label>

          <label class="forge-knob-row">
            <span>Step 2 (Compatible Receiver)</span>
            <select class="buddy-input" data-pipe-step2>
              ${accepters
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}" ${c.id === this.step2Id ? 'selected' : ''}>${escapeHtml(c.title)} (${escapeHtml(c.hub)})</option>`,
                )
                .join('')}
            </select>
          </label>

          <label class="forge-knob-row">
            <span>Step 3 (Optional)</span>
            <select class="buddy-input" data-pipe-step3>
              <option value="">None</option>
              ${STARTER_CARTRIDGES.map(
                (c) =>
                  `<option value="${escapeHtml(c.id)}" ${c.id === this.step3Id ? 'selected' : ''}>${escapeHtml(c.title)}</option>`,
              ).join('')}
            </select>
          </label>
        </div>

        <div class="reader-row">
          <input type="text" class="buddy-input" data-pipe-name placeholder="Macro Name" />
          <button type="button" class="btn btn-secondary" data-pipe-save>Save Macro</button>
          <button type="button" class="btn btn-primary" data-pipe-run>Run Pipe Macro</button>
        </div>
      </div>

      <div class="stat-card" style="gap: 10px;">
        <span class="stat-card-label">SAVED MACROS (${this.macros.length})</span>
        <div class="vault-receipt-list">
          ${
            this.macros.length === 0
              ? `<p class="buddy-empty-note">No saved Pipe Macros yet.</p>`
              : this.macros
                  .map(
                    (m) => `
                  <div class="vault-receipt-row">
                    <div class="vault-receipt-main">
                      <strong class="vault-receipt-summary">${escapeHtml(m.name)}</strong>
                      <span class="vault-receipt-meta">${escapeHtml(m.steps.join(' → '))}</span>
                    </div>
                    <button type="button" class="btn btn-amber" data-macro-run="${escapeHtml(m.id)}" style="padding: 6px 10px; font-size: 12px;">
                      Run
                    </button>
                  </div>`,
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    const s1 = this.container.querySelector('[data-pipe-step1]') as HTMLSelectElement;
    s1.addEventListener('change', () => {
      this.step1Id = s1.value;
      this.render();
    });

    const s2 = this.container.querySelector('[data-pipe-step2]') as HTMLSelectElement;
    s2.addEventListener('change', () => {
      this.step2Id = s2.value;
    });

    const s3 = this.container.querySelector('[data-pipe-step3]') as HTMLSelectElement;
    s3.addEventListener('change', () => {
      this.step3Id = s3.value;
    });

    const nameInput = this.container.querySelector('[data-pipe-name]') as HTMLInputElement;
    nameInput.value = this.macroName;
    nameInput.addEventListener('input', () => {
      this.macroName = nameInput.value;
    });

    this.container
      .querySelector('[data-pipe-save]')
      ?.addEventListener('click', () => void this.handleSaveMacro());

    this.container
      .querySelector('[data-pipe-run]')
      ?.addEventListener('click', () => this.launchSelected());

    this.container.querySelectorAll('[data-macro-run]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.macroRun ?? '';
        const macro = this.macros.find((m) => m.id === id);
        if (!macro) return;
        const manifests = macro.steps
          .map((sid) => STARTER_CARTRIDGES.find((c) => c.id === sid))
          .filter((m): m is CartridgeManifest => Boolean(m));
        if (manifests.length > 0) this.onRunMacro(manifests);
      });
    });
  }
}
