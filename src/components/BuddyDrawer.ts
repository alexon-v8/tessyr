import backend from '../bridge/backend';
import type { BuddyResponse } from '../types/tessyr';

export class BuddyDrawer {
  private readonly fabEl: HTMLButtonElement;
  private readonly backdropEl: HTMLElement;
  private readonly drawerEl: HTMLElement;

  private isOpen = false;
  private contextTag = 'physics:kinematics';
  private queryText = '';
  private loading = false;
  private response: BuddyResponse | null = null;
  private errorMsg: string | null = null;

  constructor(root: HTMLElement) {
    this.fabEl = document.createElement('button');
    this.fabEl.type = 'button';
    this.fabEl.className = 'buddy-fab';
    this.fabEl.title = 'Ask Buddy (Zero-Weight Mode)';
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
    } else if (!this.response) {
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
    this.render();
    try {
      this.response = await backend.buddyQuery(this.contextTag, trimmed);
    } catch (err) {
      this.errorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      this.loading = false;
      this.render();
    }
  }

  private render(): void {
    this.drawerEl.innerHTML = `
      <div class="buddy-drawer-header">
        <div class="buddy-drawer-title-row">
          <span class="buddy-status-badge">Buddy · Fast Offline Mode (0 MB)</span>
          <button type="button" class="node-sheet-close" data-action="close" aria-label="Close Buddy">✕</button>
        </div>
        <div class="buddy-drawer-meta">
          <span class="badge badge-topic" data-context-pill></span>
          <button type="button" class="buddy-upgrade-slot" disabled title="On-device local LLM arrives in Phase 4">
            Upgrade: Gemma 4-E2B (Phase 4)
          </button>
        </div>
      </div>

      <form class="buddy-query-form">
        <input
          type="text"
          class="buddy-input"
          placeholder="Ask a formula, concept, or next-step question…"
          aria-label="Ask Buddy"
        />
        <div class="buddy-query-actions">
          <button type="submit" class="btn btn-amber" ${this.loading ? 'disabled' : ''}>
            ${this.loading ? 'Searching…' : 'Ask Buddy'}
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

    if (!this.response) {
      resultsEl.innerHTML = `<p class="buddy-empty-note">Zero-Weight Buddy searches local FTS5 study notes and suggests your next unlocked route with 0 MB model RAM.</p>`;
      return;
    }

    const r = this.response;

    if (r.nextNodeSuggestion) {
      const nextCard = document.createElement('div');
      nextCard.className = 'buddy-section-card is-route';
      nextCard.innerHTML = `
        <span class="buddy-section-label">NEXT ROUTE SUGGESTION</span>
        <div class="buddy-section-text"></div>
      `;
      const textEl = nextCard.querySelector('.buddy-section-text');
      if (textEl) textEl.textContent = r.nextNodeSuggestion;
      resultsEl.appendChild(nextCard);
    }

    if (r.hints.length > 0) {
      const hintsCard = document.createElement('div');
      hintsCard.className = 'buddy-section-card';
      hintsCard.innerHTML = `<span class="buddy-section-label">HEURISTIC HINTS</span><ul class="buddy-list"></ul>`;
      const ul = hintsCard.querySelector('.buddy-list')!;
      for (const h of r.hints) {
        const li = document.createElement('li');
        li.textContent = h;
        ul.appendChild(li);
      }
      resultsEl.appendChild(hintsCard);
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
