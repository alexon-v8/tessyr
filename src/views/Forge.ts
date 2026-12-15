import backend from '../bridge/backend';
import { STARTER_CARTRIDGES } from '../cartridges/registry';
import { CartridgeRunner } from '../runtime/cartridgeRunner';
import { runSandboxLinter } from '../runtime/linter';
import type {
  CartridgeManifest,
  HubType,
  LintReport,
} from '../types/tessyr';
import { BugMuseumView } from './BugMuseumView';

type ForgeMode = 'knob' | 'raw' | 'museum';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BLANK_TEMPLATE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Custom Lab</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: #020617;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      max-width: 560px;
      margin: 0 auto;
      padding: 16px;
      border-radius: 12px;
      background: #0f172a;
      border: 1px solid #1e293b;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    button {
      padding: 10px 14px;
      border-radius: 9px;
      border: 0;
      background: #38bdf8;
      color: #020617;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0;color:#38bdf8;">Custom Forge Cartridge</h2>
    <p id="info" style="margin:0;color:#94a3b8;font-size:13px;">Gravity G = 9.81 m/s²</p>
    <button id="btn-solve">Submit Mastery Attempt</button>
    <pre id="log" style="margin:0;font-size:12px;color:#94a3b8;">Ready.</pre>
  </div>
  <script>
    (function () {
      var G = 9.81;
      var TARGET_DIST = 20;
      document.getElementById('info').textContent = 'G = ' + G + ' m/s², Target = ' + TARGET_DIST + ' m';
      window.HubSDK.lifecycle.ready().catch(function () {});
      document.getElementById('btn-solve').addEventListener('click', function () {
        window.HubSDK.mastery.submitAttempt({
          promptHash: 'forge_' + Date.now(),
          elapsedMs: 1400,
          difficulty: 1,
          score: 1.0
        }).then(function (r) {
          document.getElementById('log').textContent = JSON.stringify(r);
        });
      });
    })();
  </script>
</body>
</html>`;

function createBlankManifest(): CartridgeManifest {
  return {
    id: `user.custom-${Date.now().toString().slice(-4)}`,
    version: '1.0.0',
    title: 'Custom Forge Cartridge',
    hub: 'GameHub',
    subMode: 'study-game',
    topicTag: 'physics:kinematics',
    permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
    maxBundleBytes: 153600,
    antiCheat: { minSolveMs: 1000 },
    entryHtml: BLANK_TEMPLATE_HTML,
  };
}

interface ParsedKnob {
  kind: 'number' | 'color';
  label: string;
  rawMatch: string;
  prefix: string;
  value: string;
}

function parseEditableKnobs(html: string): ParsedKnob[] {
  const knobs: ParsedKnob[] = [];
  const seen = new Set<string>();

  const numRegex = /\b((?:var|let|const)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*)(-?\d+(?:\.\d+)?)\b/g;
  let m: RegExpExecArray | null;
  while ((m = numRegex.exec(html)) !== null && knobs.length < 6) {
    const label = m[2];
    if (seen.has(label)) continue;
    seen.add(label);
    knobs.push({
      kind: 'number',
      label,
      rawMatch: m[0],
      prefix: m[1],
      value: m[3],
    });
  }

  const colorRegex = /(#[0-9a-fA-F]{6})\b/g;
  let cIdx = 0;
  while ((m = colorRegex.exec(html)) !== null && knobs.length < 9) {
    const hex = m[1];
    const key = `color_${hex.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cIdx += 1;
    knobs.push({
      kind: 'color',
      label: `Color ${cIdx} (${hex})`,
      rawMatch: hex,
      prefix: '',
      value: hex,
    });
  }

  return knobs;
}

export interface ForgeViewOptions {
  container: HTMLElement;
  onSaved?: () => void;
  onToast?: (msg: string) => void;
}

export class ForgeView {
  private readonly container: HTMLElement;
  private readonly onSaved?: () => void;
  private readonly onToast?: (msg: string) => void;

  private mode: ForgeMode = 'knob';
  private draft: CartridgeManifest = createBlankManifest();
  private rollbackSnapshot: CartridgeManifest | null = null;
  private promptText = '';
  private patchSpecOut = '';
  private lintReport: LintReport | null = null;
  private linting = false;
  private previewErrors: string[] = [];
  private previewRunner: CartridgeRunner | null = null;

  constructor(options: ForgeViewOptions) {
    this.container = options.container;
    this.onSaved = options.onSaved;
    this.onToast = options.onToast;
    this.render();
  }

  private cloneManifest(m: CartridgeManifest): CartridgeManifest {
    return {
      ...m,
      permissions: [...m.permissions],
      antiCheat: { ...m.antiCheat },
    };
  }

  private loadSeed(manifest: CartridgeManifest, asFork: boolean): void {
    this.rollbackSnapshot = this.cloneManifest(this.draft);
    const copy = this.cloneManifest(manifest);
    if (asFork) {
      copy.id = `user.remix-${manifest.id.split('.').pop() ?? 'cart'}`;
      copy.title = `${manifest.title} (Remix)`;
    }
    this.draft = copy;
    this.lintReport = null;
    this.previewErrors = [];
    this.render();
  }

  private generateFromPrompt(prompt: string): void {
    const clean = prompt.trim() || 'Projectile Gravity Lab';
    this.rollbackSnapshot = this.cloneManifest(this.draft);
    const newTitle = clean.slice(0, 36);
    const patchedHtml = BLANK_TEMPLATE_HTML.replace(
      'Custom Forge Cartridge',
      escapeHtml(newTitle),
    );
    this.draft = {
      ...createBlankManifest(),
      title: newTitle,
      entryHtml: patchedHtml,
    };
    this.patchSpecOut = JSON.stringify(
      {
        action: 'generate_from_prompt',
        title: newTitle,
        hub: this.draft.hub,
        constantsPatched: ['G = 9.81', 'TARGET_DIST = 20'],
      },
      null,
      2,
    );
    this.lintReport = null;
    this.render();
  }

  private async runLinter(): Promise<void> {
    if (this.linting) return;
    this.linting = true;
    this.render();
    try {
      this.lintReport = await runSandboxLinter(this.draft);
    } finally {
      this.linting = false;
      this.render();
    }
  }

  private async saveDraft(): Promise<void> {
    if (!this.lintReport?.passed) return;
    await backend.saveUserCartridge(this.draft);
    this.onToast?.(`Saved "${this.draft.title}" to Hubs!`);
    this.onSaved?.();
  }

  private hotReloadPreview(mountEl: HTMLElement): void {
    if (this.previewRunner) {
      this.previewRunner.destroy();
      this.previewRunner = null;
    }
    mountEl.innerHTML = '';
    this.previewErrors = [];

    try {
      this.previewRunner = new CartridgeRunner({
        container: mountEl,
        manifest: this.draft,
        nodeId: 'n1_sdk_selftest',
        onWatchdogHalt: (msg) => {
          this.previewErrors.push(msg);
          this.updateErrorBox();
        },
      });
    } catch (err) {
      this.previewErrors.push(
        err instanceof Error ? err.message : String(err),
      );
      this.updateErrorBox();
    }
  }

  private updateErrorBox(): void {
    const el = this.container.querySelector('[data-forge-errors]');
    if (el) {
      el.textContent =
        this.previewErrors.length > 0
          ? this.previewErrors.join('\n')
          : '0 console/runtime errors.';
    }
  }

  private render(): void {
    if (this.previewRunner) {
      this.previewRunner.destroy();
      this.previewRunner = null;
    }

    const knobs = parseEditableKnobs(this.draft.entryHtml);

    this.container.innerHTML = `
      <div class="subview-scroll">
        <div class="subview-header">
          <h2 class="subview-title">Cartridge-Forge Workbench</h2>
          <p class="subview-subtitle">Remix starter cartridges, tweak live knobs or raw HTML/JS, lint in 5s, and install to Hubs.</p>
        </div>

        <div class="stat-card forge-seed-bar">
          <span class="stat-card-label">SEED PICKER</span>
          <div class="reader-row">
            <button type="button" class="btn btn-secondary" data-seed-blank>Blank HubSDK Template</button>
            <select class="buddy-input" data-seed-fork-select style="max-width: 260px;">
              <option value="">Fork Starter Cartridge…</option>
              ${STARTER_CARTRIDGES.map(
                (c) =>
                  `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)} (${escapeHtml(c.hub)})</option>`,
              ).join('')}
            </select>
            <button type="button" class="btn btn-primary" data-seed-fork-btn>View Source &amp; Remix</button>
          </div>
        </div>

        <div class="hubs-subtab-bar">
          <button type="button" class="hub-filter-pill${this.mode === 'knob' ? ' is-active' : ''}" data-forge-mode="knob">Knob &amp; Prompt</button>
          <button type="button" class="hub-filter-pill${this.mode === 'raw' ? ' is-active' : ''}" data-forge-mode="raw">Raw Code</button>
          <button type="button" class="hub-filter-pill${this.mode === 'museum' ? ' is-active' : ''}" data-forge-mode="museum">Bug-Museum</button>
        </div>

        ${this.mode === 'knob' ? this.renderKnobMode(knobs) : ''}
        ${this.mode === 'raw' ? this.renderRawMode() : ''}
        ${this.mode === 'museum' ? `<div data-bug-museum-host></div>` : ''}

        ${
          this.mode !== 'museum'
            ? `
          <div class="stat-card">
            <span class="stat-card-label">5-SECOND SANDBOX LINTER &amp; INSTALL</span>
            <div class="reader-row">
              <button type="button" class="btn btn-amber" data-forge-lint ${this.linting ? 'disabled' : ''}>
                ${this.linting ? 'Linting…' : 'Run 5s Sandbox Linter'}
              </button>
              <button type="button" class="btn btn-primary" data-forge-save ${this.lintReport?.passed ? '' : 'disabled'}>
                Save &amp; Install to Hub
              </button>
              ${
                this.rollbackSnapshot
                  ? `<button type="button" class="btn btn-secondary" data-forge-rollback>1-Tap Rollback</button>`
                  : ''
              }
            </div>
            ${this.renderLintReport()}
          </div>
        `
            : ''
        }
      </div>
    `;

    this.bindEvents(knobs);
  }

  private renderKnobMode(knobs: ParsedKnob[]): string {
    return `
      <div class="stat-card">
        <span class="stat-card-label">PROMPT-TO-PATCH GENERATOR</span>
        <div class="reader-row">
          <input type="text" class="buddy-input" data-forge-prompt placeholder="Describe a tweak or new micro-lab (e.g. Mars gravity G=3.71)…" />
          <button type="button" class="btn btn-amber" data-forge-prompt-run>Apply Prompt Patch</button>
        </div>
        ${
          this.patchSpecOut
            ? `<pre class="vault-mono-block" style="margin:0;white-space:pre-wrap;">${escapeHtml(this.patchSpecOut)}</pre>`
            : ''
        }
      </div>

      <div class="stat-card">
        <span class="stat-card-label">AUTO-DETECTED LIVE KNOBS (${knobs.length})</span>
        ${
          knobs.length === 0
            ? `<p class="buddy-empty-note">No numeric constants or hex colors detected in current draft.</p>`
            : `<div class="forge-knobs-grid">
                ${knobs
                  .map((k, idx) =>
                    k.kind === 'number'
                      ? `<label class="forge-knob-row">
                          <span>${escapeHtml(k.label)}</span>
                          <input type="number" step="any" class="buddy-input" data-knob-idx="${idx}" value="${escapeHtml(k.value)}" />
                        </label>`
                      : `<label class="forge-knob-row">
                          <span>${escapeHtml(k.label)}</span>
                          <input type="color" data-knob-idx="${idx}" value="${escapeHtml(k.value)}" />
                        </label>`,
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;
  }

  private renderRawMode(): string {
    const hubs: HubType[] = [
      'GameHub',
      'UtilHub',
      'LabHub',
      'DrillHub',
      'PackHub',
      'BossHub',
      'SkinHub',
    ];
    return `
      <div class="forge-raw-grid">
        <div class="stat-card">
          <span class="stat-card-label">MANIFEST &amp; SOURCE EDITOR</span>
          <div class="reader-row">
            <input type="text" class="buddy-input" data-raw-title value="${escapeHtml(this.draft.title)}" placeholder="Title" />
            <input type="text" class="buddy-input" data-raw-id value="${escapeHtml(this.draft.id)}" placeholder="user.my-cart" />
          </div>
          <div class="reader-row">
            <select class="buddy-input" data-raw-hub>
              ${hubs
                .map(
                  (h) =>
                    `<option value="${h}" ${this.draft.hub === h ? 'selected' : ''}>${h}</option>`,
                )
                .join('')}
            </select>
            <select class="buddy-input" data-raw-submode>
              <option value="study-game" ${this.draft.subMode === 'study-game' ? 'selected' : ''}>study-game</option>
              <option value="break-room" ${this.draft.subMode === 'break-room' ? 'selected' : ''}>break-room</option>
            </select>
          </div>
          <textarea class="forge-code-editor" data-raw-html spellcheck="false"></textarea>
          <div class="reader-row">
            <button type="button" class="btn btn-primary" data-raw-hotreload>Hot Reload Preview</button>
          </div>
        </div>

        <div class="stat-card">
          <span class="stat-card-label">SANDBOXED HOT-RELOAD PREVIEW</span>
          <div class="forge-preview-mount" data-forge-preview></div>
          <span class="stat-card-label">INTERCEPTED CONSOLE ERRORS</span>
          <pre class="vault-mono-block" data-forge-errors style="margin:0;white-space:pre-wrap;">Click Hot Reload Preview to mount.</pre>
        </div>
      </div>
    `;
  }

  private renderLintReport(): string {
    const r = this.lintReport;
    if (!r) return '';
    return `
      <div class="integrity-banner ${r.passed ? 'is-pass' : 'is-tampered'}">
        <strong>${r.passed ? 'LINT PASS' : 'LINT FAIL'}</strong>
        <span>${(r.byteLength / 1024).toFixed(1)} KB · Static: ${r.staticPassed ? 'OK' : 'ERR'} · Dynamic: ${r.dynamicPassed ? 'OK' : 'ERR'} · Ready: ${r.readyFired ? 'Yes' : 'No'} · Responsive: ${r.responsiveFit ? 'OK' : 'Overflow'} (${r.durationMs}ms)</span>
      </div>
      ${
        r.diagnostics.length > 0
          ? `<div class="vault-receipt-list">
              ${r.diagnostics
                .map(
                  (d) =>
                    `<div class="vault-receipt-row">
                      <span><strong>${escapeHtml(d.rule)}</strong>${d.line ? ` (line ${d.line})` : ''}: ${escapeHtml(d.message)}</span>
                      <span class="badge">${d.severity.toUpperCase()}</span>
                    </div>`,
                )
                .join('')}
            </div>`
          : ''
      }
    `;
  }

  private bindEvents(knobs: ParsedKnob[]): void {
    this.container
      .querySelector('[data-seed-blank]')
      ?.addEventListener('click', () => this.loadSeed(createBlankManifest(), false));

    this.container
      .querySelector('[data-seed-fork-btn]')
      ?.addEventListener('click', () => {
        const sel = this.container.querySelector(
          '[data-seed-fork-select]',
        ) as HTMLSelectElement | null;
        const found = STARTER_CARTRIDGES.find((c) => c.id === sel?.value);
        if (found) {
          this.loadSeed(found, true);
        } else {
          this.loadSeed(STARTER_CARTRIDGES[1] ?? STARTER_CARTRIDGES[0], true);
        }
      });

    this.container.querySelectorAll('[data-forge-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = (btn as HTMLElement).dataset.forgeMode as ForgeMode;
        this.render();
      });
    });

    const promptInput = this.container.querySelector(
      '[data-forge-prompt]',
    ) as HTMLInputElement | null;
    if (promptInput) {
      promptInput.value = this.promptText;
      promptInput.addEventListener('input', () => {
        this.promptText = promptInput.value;
      });
    }

    this.container
      .querySelector('[data-forge-prompt-run]')
      ?.addEventListener('click', () => this.generateFromPrompt(this.promptText));

    this.container.querySelectorAll('[data-knob-idx]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const idx = Number((e.target as HTMLElement).dataset.knobIdx);
        const knob = knobs[idx];
        const nextVal = (e.target as HTMLInputElement).value;
        if (!knob) return;
        this.rollbackSnapshot = this.cloneManifest(this.draft);
        if (knob.kind === 'number') {
          this.draft.entryHtml = this.draft.entryHtml.replace(
            knob.rawMatch,
            `${knob.prefix}${nextVal}`,
          );
        } else {
          this.draft.entryHtml = this.draft.entryHtml.split(knob.rawMatch).join(nextVal);
        }
        this.lintReport = null;
        this.onToast?.(`Patched ${knob.label} -> ${nextVal}`);
      });
    });

    const rawHtmlEl = this.container.querySelector(
      '[data-raw-html]',
    ) as HTMLTextAreaElement | null;
    if (rawHtmlEl) {
      rawHtmlEl.value = this.draft.entryHtml;
      rawHtmlEl.addEventListener('input', () => {
        this.draft.entryHtml = rawHtmlEl.value;
        this.lintReport = null;
      });
    }

    const rawTitle = this.container.querySelector('[data-raw-title]') as HTMLInputElement | null;
    rawTitle?.addEventListener('input', () => {
      this.draft.title = rawTitle.value;
    });

    const rawId = this.container.querySelector('[data-raw-id]') as HTMLInputElement | null;
    rawId?.addEventListener('input', () => {
      this.draft.id = rawId.value;
    });

    const rawHub = this.container.querySelector('[data-raw-hub]') as HTMLSelectElement | null;
    rawHub?.addEventListener('change', () => {
      this.draft.hub = rawHub.value as HubType;
    });

    const rawSub = this.container.querySelector('[data-raw-submode]') as HTMLSelectElement | null;
    rawSub?.addEventListener('change', () => {
      this.draft.subMode = rawSub.value as 'study-game' | 'break-room';
    });

    this.container
      .querySelector('[data-raw-hotreload]')
      ?.addEventListener('click', () => {
        const mountEl = this.container.querySelector('[data-forge-preview]') as HTMLElement | null;
        if (mountEl) this.hotReloadPreview(mountEl);
      });

    this.container
      .querySelector('[data-forge-lint]')
      ?.addEventListener('click', () => void this.runLinter());

    this.container
      .querySelector('[data-forge-save]')
      ?.addEventListener('click', () => void this.saveDraft());

    this.container
      .querySelector('[data-forge-rollback]')
      ?.addEventListener('click', () => {
        if (!this.rollbackSnapshot) return;
        this.draft = this.cloneManifest(this.rollbackSnapshot);
        this.rollbackSnapshot = null;
        this.lintReport = null;
        this.render();
      });

    if (this.mode === 'museum') {
      const host = this.container.querySelector('[data-bug-museum-host]') as HTMLElement | null;
      if (host) {
        new BugMuseumView(host);
      }
    }
  }
}
