import backend from '../bridge/backend';
import type {
  BuddyMode,
  BuddyResponse,
  LlmReasonResult,
} from '../types/tessyr';

export interface BuddyDrawerOptions {
  getContextTag?: () => string;
  onOpenModelManager?: () => void;
  /** Backwards-compatible alias for onOpenModelManager */
  onNavigateToModels?: () => void;
  isCreatorMode?: () => boolean;
}

const FRIENDLY_CHIPS: Array<{ label: string; query: string; mode: BuddyMode }> = [
  { label: 'Give me a hint', query: 'quick step-by-step hint', mode: 'socratic' },
  { label: 'Key formula', query: 'key formulas and units', mode: 'socratic' },
  { label: 'Spot the trap', query: 'common mistake to avoid', mode: 'devils-advocate' },
];

function formatTopicLabel(tag: string): string {
  const parts = tag.split(':');
  const raw = parts[parts.length - 1] || tag;
  return raw
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export class BuddyDrawer {
  private readonly fabEl: HTMLButtonElement;
  private readonly backdropEl: HTMLElement;
  private readonly drawerEl: HTMLElement;
  private readonly getContextTag?: () => string;
  private readonly onOpenModelManager?: () => void;
  private readonly isCreatorModeFn?: () => boolean;

  private isOpen = false;
  private creatorMode = false;
  private mode: BuddyMode = 'socratic';
  private contextTag = 'physics:kinematics';
  private queryText = '';
  private loading = false;
  private buddyResponse: BuddyResponse | null = null;
  private llmResult: LlmReasonResult | null = null;
  private selectedFlawStep: number | null = null;
  private counterExampleText = '';
  private duelVerdictMsg = '';
  private errorMsg: string | null = null;

  constructor(root: HTMLElement, options?: BuddyDrawerOptions) {
    this.getContextTag = options?.getContextTag;
    this.onOpenModelManager =
      options?.onOpenModelManager ?? options?.onNavigateToModels;
    this.isCreatorModeFn = options?.isCreatorMode;
    this.creatorMode = Boolean(this.isCreatorModeFn?.());

    this.fabEl = document.createElement('button');
    this.fabEl.type = 'button';
    this.fabEl.className = 'buddy-fab';
    this.fabEl.title = 'Smart Help';
    this.fabEl.setAttribute('aria-label', 'Open Smart Help');
    this.fabEl.innerHTML = `<span class="buddy-fab-icon">?</span>`;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'sheet-backdrop buddy-drawer-backdrop';

    this.drawerEl = document.createElement('aside');
    this.drawerEl.className = 'bottom-sheet buddy-drawer';
    this.drawerEl.setAttribute('aria-label', 'Smart Help');

    root.appendChild(this.fabEl);
    root.appendChild(this.backdropEl);
    root.appendChild(this.drawerEl);

    this.fabEl.addEventListener('click', () => {
      const liveTag = this.getContextTag?.();
      this.open(liveTag);
    });
    this.backdropEl.addEventListener('click', () => this.close());
    this.render();
  }

  public setCreatorMode(on: boolean): void {
    this.creatorMode = Boolean(on);
    if (this.isOpen) {
      this.render();
    }
  }

  public setContextTag(tag: string): void {
    if (tag) {
      this.contextTag = tag;
      if (this.isOpen) {
        this.render();
      }
    }
  }

  public askWithQuery(q: string): void {
    const liveTag = this.getContextTag?.();
    this.open(liveTag, q);
  }

  public open(contextTag?: string, initialQuery?: string): void {
    if (this.isCreatorModeFn) {
      this.creatorMode = Boolean(this.isCreatorModeFn());
    }
    if (contextTag) {
      this.contextTag = contextTag;
    } else if (this.getContextTag) {
      const liveTag = this.getContextTag();
      if (liveTag) this.contextTag = liveTag;
    }
    this.isOpen = true;
    this.backdropEl.classList.add('is-open');
    this.drawerEl.classList.add('is-open');
    this.render();
    if (initialQuery) {
      this.queryText = initialQuery;
      void this.runQuery(initialQuery);
    } else if (!this.llmResult) {
      void this.runQuery('key formulas and strategy');
    }
  }

  public close(): void {
    this.isOpen = false;
    this.backdropEl.classList.remove('is-open');
    this.drawerEl.classList.remove('is-open');
  }

  private async runQuery(query: string): Promise<void> {
    const trimmed = query.trim() || 'key concepts';
    this.queryText = trimmed;
    this.loading = true;
    this.errorMsg = null;
    this.selectedFlawStep = null;
    this.duelVerdictMsg = '';
    this.render();
    try {
      const [llm, fts] = await Promise.all([
        backend.llmReason(trimmed, this.contextTag, this.mode),
        backend.buddyQuery(this.contextTag, trimmed),
      ]);
      this.llmResult = llm;
      this.buddyResponse = fts;
    } catch (err) {
      this.errorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      this.loading = false;
      this.render();
    }
  }

  private verifyDuel(): void {
    const duel = this.llmResult?.duelStep;
    if (!duel) return;
    if (this.selectedFlawStep === null) {
      this.duelVerdictMsg = 'Tap the step that looks wrong first.';
      this.render();
      return;
    }
    if (this.counterExampleText.trim().length < 3) {
      this.duelVerdictMsg = 'Add a short note explaining why it is wrong.';
      this.render();
      return;
    }
    if (this.selectedFlawStep === duel.flawStepIndex) {
      this.duelVerdictMsg = `Nice catch! Step ${duel.flawStepIndex + 1} has the trap.`;
    } else {
      this.duelVerdictMsg = `Not quite — Step ${this.selectedFlawStep + 1} is valid. Double-check the signs and units in the other steps.`;
    }
    this.render();
  }

  private render(): void {
    const topicLabel = formatTopicLabel(this.contextTag);
    const engineLabel = this.creatorMode
      ? this.llmResult?.engine === 'gemma-4-e2b'
        ? 'Smart Help · Local AI (Gemma 4-E2B)'
        : 'Smart Help · Fast Offline Engine (0 MB)'
      : this.llmResult?.engine === 'gemma-4-e2b'
        ? 'Smart Help · Enhanced Offline'
        : 'Smart Help · Instant Offline';

    this.drawerEl.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="buddy-drawer-header">
        <div class="buddy-drawer-title-row">
          <span class="buddy-status-badge">${engineLabel}</span>
          <button type="button" class="node-sheet-close" data-action="close" aria-label="Close Smart Help">✕</button>
        </div>
        <div class="buddy-drawer-meta">
          <span class="badge badge-topic" data-context-pill></span>
          ${
            this.creatorMode && this.onOpenModelManager
              ? `<button type="button" class="buddy-upgrade-btn" data-action="upgrade-models">Manage Local Models (GGUF)</button>`
              : ''
          }
        </div>
        <div class="buddy-chip-row">
          ${FRIENDLY_CHIPS.map(
            (chip, i) =>
              `<button type="button" class="buddy-prompt-chip" data-chip-idx="${i}">${chip.label}</button>`,
          ).join('')}
        </div>
        ${
          this.creatorMode
            ? `
          <div class="buddy-mode-tabs">
            <button type="button" class="hub-filter-pill${this.mode === 'socratic' ? ' is-active' : ''}" data-buddy-mode="socratic">Socratic</button>
            <button type="button" class="hub-filter-pill${this.mode === 'devils-advocate' ? ' is-active' : ''}" data-buddy-mode="devils-advocate">Devil's Advocate</button>
            <button type="button" class="hub-filter-pill${this.mode === 'anti-slop' ? ' is-active' : ''}" data-buddy-mode="anti-slop">Fact Check</button>
          </div>
        `
            : ''
        }
      </div>

      <form class="buddy-query-form">
        <div class="buddy-query-actions">
          <input
            type="text"
            class="buddy-input"
            placeholder="Ask a question about ${topicLabel}…"
            aria-label="Ask Smart Help"
          />
          <button type="submit" class="btn btn-primary btn-sm" ${this.loading ? 'disabled' : ''}>
            ${this.loading ? '…' : 'Ask'}
          </button>
        </div>
      </form>

      <div class="buddy-results"></div>
    `;

    const contextPill = this.drawerEl.querySelector('[data-context-pill]');
    if (contextPill) {
      contextPill.textContent = this.creatorMode ? this.contextTag : topicLabel;
    }

    const inputEl = this.drawerEl.querySelector('.buddy-input') as HTMLInputElement | null;
    if (inputEl) {
      inputEl.value = this.queryText;
      inputEl.addEventListener('input', () => {
        this.queryText = inputEl.value;
      });
    }

    this.drawerEl
      .querySelector('[data-action="close"]')
      ?.addEventListener('click', () => this.close());

    this.drawerEl
      .querySelector('[data-action="upgrade-models"]')
      ?.addEventListener('click', () => {
        this.close();
        this.onOpenModelManager?.();
      });

    this.drawerEl.querySelectorAll('[data-chip-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.chipIdx);
        const chip = FRIENDLY_CHIPS[idx];
        if (!chip) return;
        this.mode = chip.mode;
        void this.runQuery(`${chip.query} (${topicLabel})`);
      });
    });

    this.drawerEl.querySelectorAll('[data-buddy-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = (btn as HTMLElement).dataset.buddyMode as BuddyMode;
        if (nextMode !== this.mode) {
          this.mode = nextMode;
          void this.runQuery(this.queryText || 'key formulas and strategy');
        }
      });
    });

    this.drawerEl
      .querySelector('.buddy-query-form')
      ?.addEventListener('submit', (e) => {
        e.preventDefault();
        void this.runQuery(this.queryText || 'key formulas');
      });

    const resultsEl = this.drawerEl.querySelector('.buddy-results') as HTMLElement;
    if (this.errorMsg) {
      const errDiv = document.createElement('div');
      errDiv.className = 'node-sheet-lock-note';
      errDiv.textContent = this.errorMsg;
      resultsEl.appendChild(errDiv);
      return;
    }

    if (this.llmResult) {
      this.renderLlmResult(resultsEl, this.llmResult);
    }

    if (this.buddyResponse && this.mode === 'socratic') {
      this.renderReferenceNotes(resultsEl, this.buddyResponse);
    }
  }

  private renderLlmResult(resultsEl: HTMLElement, res: LlmReasonResult): void {
    const modeLabel =
      res.mode === 'devils-advocate'
        ? 'Spot the Trap'
        : res.mode === 'anti-slop'
          ? 'Fact Check'
          : 'Hint & Guidance';

    const headerCard = document.createElement('div');
    headerCard.className = 'buddy-section-card is-route';
    headerCard.innerHTML = `
      <div class="buddy-drawer-meta">
        <span class="buddy-section-label">${modeLabel}</span>
        ${
          this.creatorMode
            ? `<span class="badge">${res.prefixPinned ? 'Pinned' : 'Cold'} · Δ${res.deltaTokens} tok</span>`
            : ''
        }
      </div>
      <div class="buddy-section-text"></div>
    `;
    headerCard.querySelector('.buddy-section-text')!.textContent = res.text;
    resultsEl.appendChild(headerCard);

    if (res.mode === 'devils-advocate' && res.duelStep) {
      const duelCard = document.createElement('div');
      duelCard.className = 'buddy-section-card';
      duelCard.innerHTML = `<span class="buddy-section-label">Find the mistake</span>`;

      res.duelStep.steps.forEach((stepText, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `duel-step-btn${this.selectedFlawStep === idx ? ' is-selected' : ''}`;
        btn.textContent = `Step ${idx + 1}: ${stepText}`;
        btn.addEventListener('click', () => {
          this.selectedFlawStep = idx;
          this.render();
        });
        duelCard.appendChild(btn);
      });

      const counterInput = document.createElement('input');
      counterInput.type = 'text';
      counterInput.className = 'buddy-input';
      counterInput.placeholder = 'Briefly explain what went wrong…';
      counterInput.value = this.counterExampleText;
      counterInput.addEventListener('input', () => {
        this.counterExampleText = counterInput.value;
      });
      duelCard.appendChild(counterInput);

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'btn btn-amber btn-sm';
      submitBtn.textContent = 'Check My Answer';
      submitBtn.addEventListener('click', () => this.verifyDuel());
      duelCard.appendChild(submitBtn);

      if (this.duelVerdictMsg) {
        const verdict = document.createElement('div');
        verdict.className = `integrity-banner ${
          this.duelVerdictMsg.startsWith('Nice catch') ? 'is-pass' : 'is-tampered'
        }`;
        verdict.textContent = this.duelVerdictMsg;
        duelCard.appendChild(verdict);
      }

      resultsEl.appendChild(duelCard);
    }

    if (res.mode === 'anti-slop' && res.antiSlopTags) {
      const slopCard = document.createElement('div');
      slopCard.className = 'buddy-section-card';
      slopCard.innerHTML = `<span class="buddy-section-label">Source Verification</span>`;

      for (const item of res.antiSlopTags) {
        const row = document.createElement('div');
        row.className = 'antislop-row';
        const pillClass =
          item.verdict === 'verified'
            ? 'is-verified'
            : item.verdict === 'simplified'
              ? 'is-simplified'
              : 'is-unverified';
        row.innerHTML = `
          <span class="antislop-pill ${pillClass}">${item.verdict.toUpperCase()}</span>
          <span class="antislop-text"></span>
        `;
        row.querySelector('.antislop-text')!.textContent =
          item.text + (item.sourceTitle ? ` (${item.sourceTitle})` : '');
        slopCard.appendChild(row);
      }
      resultsEl.appendChild(slopCard);
    }
  }

  private renderReferenceNotes(resultsEl: HTMLElement, r: BuddyResponse): void {
    if (r.formulas.length > 0) {
      const formulaCard = document.createElement('div');
      formulaCard.className = 'buddy-section-card';
      formulaCard.innerHTML = `<span class="buddy-section-label">Key Formulas</span><div class="buddy-formula-list"></div>`;
      const box = formulaCard.querySelector('.buddy-formula-list')!;
      for (const f of r.formulas) {
        const code = document.createElement('code');
        code.className = 'buddy-formula-pill';
        code.textContent = f;
        box.appendChild(code);
      }
      resultsEl.appendChild(formulaCard);
    }

    if (r.snippets.length > 0) {
      const snipWrap = document.createElement('div');
      snipWrap.className = 'buddy-section-card';
      snipWrap.innerHTML = `<span class="buddy-section-label">${
        this.creatorMode ? 'Local Notes (FTS5)' : 'Quick Notes'
      }</span>`;
      for (const s of r.snippets) {
        const item = document.createElement('div');
        item.className = 'buddy-snippet';
        item.innerHTML = `
          <div class="buddy-snippet-head"><strong></strong><span class="badge badge-topic"></span></div>
          <p class="buddy-snippet-excerpt"></p>
        `;
        item.querySelector('strong')!.textContent = s.title;
        item.querySelector('.badge-topic')!.textContent = this.creatorMode
          ? s.topicTag
          : formatTopicLabel(s.topicTag);
        item.querySelector('.buddy-snippet-excerpt')!.textContent = s.excerpt;
        snipWrap.appendChild(item);
      }
      resultsEl.appendChild(snipWrap);
    }
  }
}
