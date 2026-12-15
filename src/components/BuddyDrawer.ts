import backend from '../bridge/backend';
import type {
  BuddyMode,
  BuddyResponse,
  LlmReasonResult,
} from '../types/tessyr';

export interface BuddyDrawerOptions {
  onNavigateToModels?: () => void;
}

export class BuddyDrawer {
  private readonly fabEl: HTMLButtonElement;
  private readonly backdropEl: HTMLElement;
  private readonly drawerEl: HTMLElement;
  private readonly onNavigateToModels?: () => void;

  private isOpen = false;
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
    this.onNavigateToModels = options?.onNavigateToModels;

    this.fabEl = document.createElement('button');
    this.fabEl.type = 'button';
    this.fabEl.className = 'buddy-fab';
    this.fabEl.title = 'Ask Buddy';
    this.fabEl.setAttribute('aria-label', 'Open Buddy Drawer');
    this.fabEl.innerHTML = `<span class="buddy-fab-icon">✦</span>`;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'buddy-drawer-backdrop';

    this.drawerEl = document.createElement('aside');
    this.drawerEl.className = 'buddy-drawer';
    this.drawerEl.setAttribute('aria-label', 'Buddy Drawer');

    root.appendChild(this.fabEl);
    root.appendChild(this.backdropEl);
    root.appendChild(this.drawerEl);

    this.fabEl.addEventListener('click', () => this.open());
    this.backdropEl.addEventListener('click', () => this.close());
    this.render();
  }

  public setContextTag(tag: string): void {
    if (tag) {
      this.contextTag = tag;
      if (this.isOpen) {
        this.render();
      }
    }
  }

  public open(contextTag?: string, initialQuery?: string): void {
    if (contextTag) {
      this.contextTag = contextTag;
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
      this.duelVerdictMsg = 'Select the step that contains the deliberate flaw first.';
      this.render();
      return;
    }
    if (this.counterExampleText.trim().length < 4) {
      this.duelVerdictMsg = 'Enter a brief counter-example or correction to win the duel.';
      this.render();
      return;
    }
    if (this.selectedFlawStep === duel.flawStepIndex) {
      this.duelVerdictMsg = `Duel Won! You spotted Step ${duel.flawStepIndex + 1} as the deliberate flaw.`;
    } else {
      this.duelVerdictMsg = `Not quite — Step ${this.selectedFlawStep + 1} is valid. Re-check the units/signs in the other steps!`;
    }
    this.render();
  }

  private render(): void {
    const engineLabel =
      this.llmResult?.engine === 'gemma-4-e2b'
        ? 'Gemma 4-E2B (Local)'
        : 'Buddy · Fast Offline Mode (0 MB)';

    this.drawerEl.innerHTML = `
      <div class="buddy-drawer-header">
        <div class="buddy-drawer-title-row">
          <span class="buddy-status-badge">${engineLabel}</span>
          <button type="button" class="node-sheet-close" data-action="close" aria-label="Close Buddy">✕</button>
        </div>
        <div class="buddy-drawer-meta">
          <span class="badge badge-topic" data-context-pill></span>
          <button type="button" class="buddy-upgrade-btn" data-action="upgrade-models">
            Upgrade: Gemma 4-E2B
          </button>
        </div>
        <div class="buddy-mode-tabs">
          <button type="button" class="hub-filter-pill${this.mode === 'socratic' ? ' is-active' : ''}" data-buddy-mode="socratic">Socratic Co-Pilot</button>
          <button type="button" class="hub-filter-pill${this.mode === 'devils-advocate' ? ' is-active' : ''}" data-buddy-mode="devils-advocate">Devil's-Advocate</button>
          <button type="button" class="hub-filter-pill${this.mode === 'anti-slop' ? ' is-active' : ''}" data-buddy-mode="anti-slop">Anti-Slop-Lens</button>
        </div>
      </div>

      <form class="buddy-query-form">
        <input
          type="text"
          class="buddy-input"
          placeholder="Ask a formula, concept, or challenge Buddy…"
          aria-label="Ask Buddy"
        />
        <div class="buddy-query-actions">
          <button type="submit" class="btn btn-amber" ${this.loading ? 'disabled' : ''}>
            ${this.loading ? 'Thinking…' : 'Ask Buddy'}
          </button>
          <button type="button" class="btn btn-secondary" data-action="quick-hint" ${this.loading ? 'disabled' : ''}>
            Quick Hint
          </button>
        </div>
      </form>

      <div class="buddy-results"></div>
    `;

    const contextPill = this.drawerEl.querySelector('[data-context-pill]');
    if (contextPill) contextPill.textContent = this.contextTag;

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
        this.onNavigateToModels?.();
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

    this.drawerEl
      .querySelector('[data-action="quick-hint"]')
      ?.addEventListener('click', () => {
        void this.runQuery(`quick hint ${this.contextTag}`);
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
      this.renderFtsSnippets(resultsEl, this.buddyResponse);
    }
  }

  private renderLlmResult(resultsEl: HTMLElement, res: LlmReasonResult): void {
    const headerCard = document.createElement('div');
    headerCard.className = 'buddy-section-card is-route';
    headerCard.innerHTML = `
      <div class="buddy-drawer-meta">
        <span class="buddy-section-label">${res.mode.toUpperCase()}</span>
        <span class="badge">${res.prefixPinned ? 'Prefix Pinned' : 'Cold'} · Δ${res.deltaTokens} tok</span>
      </div>
      <div class="buddy-section-text"></div>
    `;
    headerCard.querySelector('.buddy-section-text')!.textContent = res.text;
    resultsEl.appendChild(headerCard);

    if (res.mode === 'devils-advocate' && res.duelStep) {
      const duelCard = document.createElement('div');
      duelCard.className = 'buddy-section-card';
      duelCard.innerHTML = `<span class="buddy-section-label">SPOT THE DELIBERATE FLAW (3-STEP DUEL)</span>`;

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
      counterInput.placeholder = 'State your counter-example or fix…';
      counterInput.value = this.counterExampleText;
      counterInput.addEventListener('input', () => {
        this.counterExampleText = counterInput.value;
      });
      duelCard.appendChild(counterInput);

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'btn btn-amber';
      submitBtn.textContent = 'Submit Counter-Example';
      submitBtn.addEventListener('click', () => this.verifyDuel());
      duelCard.appendChild(submitBtn);

      if (this.duelVerdictMsg) {
        const verdict = document.createElement('div');
        verdict.className = `integrity-banner ${
          this.duelVerdictMsg.startsWith('Duel Won') ? 'is-pass' : 'is-tampered'
        }`;
        verdict.textContent = this.duelVerdictMsg;
        duelCard.appendChild(verdict);
      }

      resultsEl.appendChild(duelCard);
    }

    if (res.mode === 'anti-slop' && res.antiSlopTags) {
      const slopCard = document.createElement('div');
      slopCard.className = 'buddy-section-card';
      slopCard.innerHTML = `<span class="buddy-section-label">ANTI-SLOP-LENS VERIFICATION</span>`;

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
          item.text + (item.sourceTitle ? ` [${item.sourceTitle}]` : '');
        slopCard.appendChild(row);
      }
      resultsEl.appendChild(slopCard);
    }
  }

  private renderFtsSnippets(resultsEl: HTMLElement, r: BuddyResponse): void {
    if (r.nextNodeSuggestion) {
      const nextCard = document.createElement('div');
      nextCard.className = 'buddy-section-card is-route';
      nextCard.innerHTML = `
        <span class="buddy-section-label">NEXT ROUTE SUGGESTION</span>
        <div class="buddy-section-text"></div>
      `;
      nextCard.querySelector('.buddy-section-text')!.textContent = r.nextNodeSuggestion;
      resultsEl.appendChild(nextCard);
    }

    if (r.formulas.length > 0) {
      const formulaCard = document.createElement('div');
      formulaCard.className = 'buddy-section-card';
      formulaCard.innerHTML = `<span class="buddy-section-label">KEY FORMULAS</span><div class="buddy-formula-list"></div>`;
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
      snipWrap.innerHTML = `<span class="buddy-section-label">LOCAL REFERENCE NOTES (FTS5)</span>`;
      for (const s of r.snippets) {
        const item = document.createElement('div');
        item.className = 'buddy-snippet';
        item.innerHTML = `
          <div class="buddy-snippet-head"><strong></strong><span class="badge badge-topic"></span></div>
          <p class="buddy-snippet-excerpt"></p>
        `;
        item.querySelector('strong')!.textContent = s.title;
        item.querySelector('.badge-topic')!.textContent = s.topicTag;
        item.querySelector('.buddy-snippet-excerpt')!.textContent = s.excerpt;
        snipWrap.appendChild(item);
      }
      resultsEl.appendChild(snipWrap);
    }
  }
}
