import backend from '../bridge/backend';
import type { BuddyStubResponse, SyllabusNode } from '../types/tessyr';

export interface NodeSheetOptions {
  backdropEl: HTMLElement;
  sheetEl: HTMLElement;
  onLaunchCartridge: (node: SyllabusNode) => void;
  onGhostRun: (node: SyllabusNode) => void;
  onClose: () => void;
}

export class NodeSheet {
  private readonly backdropEl: HTMLElement;
  private readonly sheetEl: HTMLElement;
  private readonly onLaunchCartridge: (node: SyllabusNode) => void;
  private readonly onGhostRun: (node: SyllabusNode) => void;
  private readonly onClose: () => void;

  private currentNode: SyllabusNode | null = null;
  private buddyResponse: BuddyStubResponse | null = null;
  private buddyLoading = false;

  constructor(options: NodeSheetOptions) {
    this.backdropEl = options.backdropEl;
    this.sheetEl = options.sheetEl;
    this.onLaunchCartridge = options.onLaunchCartridge;
    this.onGhostRun = options.onGhostRun;
    this.onClose = options.onClose;

    this.backdropEl.addEventListener('click', () => this.close());
    this.render();
  }

  public open(node: SyllabusNode): void {
    const changedNode = this.currentNode?.id !== node.id;
    this.currentNode = node;
    if (changedNode) {
      this.buddyResponse = null;
      this.buddyLoading = false;
    }
    this.backdropEl.classList.add('is-open');
    this.sheetEl.classList.add('is-open');
    this.render();
  }

  public updateNode(node: SyllabusNode): void {
    if (this.currentNode?.id === node.id) {
      this.currentNode = node;
      this.render();
    }
  }

  public close(): void {
    this.currentNode = null;
    this.buddyResponse = null;
    this.buddyLoading = false;
    this.backdropEl.classList.remove('is-open');
    this.sheetEl.classList.remove('is-open');
    this.render();
    this.onClose();
  }

  private async handleAskBuddy(): Promise<void> {
    if (!this.currentNode || this.buddyLoading) return;
    const node = this.currentNode;
    this.buddyLoading = true;
    this.render();
    try {
      const res = await backend.buddyQuery(
        node.topicTag,
        `Key concepts and strategy for ${node.title}`,
      );
      if (this.currentNode?.id === node.id) {
        this.buddyResponse = res;
      }
    } finally {
      this.buddyLoading = false;
      this.render();
    }
  }

  private render(): void {
    const node = this.currentNode;
    if (!node) {
      this.sheetEl.classList.add('is-empty');
      this.sheetEl.innerHTML = `
        <div class="node-sheet-empty">
          <div style="font-size: 24px; color: var(--accent-cyan);">⬡</div>
          <strong style="color: var(--text-primary);">No Node Selected</strong>
          <span>Tap any hex node on the Fog-of-War map to inspect its cartridge, mastery stars, and Buddy hints.</span>
        </div>
      `;
      return;
    }

    this.sheetEl.classList.remove('is-empty');
    const isFogged = node.state === 'fogged';
    const starsHtml = Array.from({ length: 5 }, (_, i) => {
      const filled = i < node.masteryLevel;
      return `<span class="mastery-star${filled ? '' : ' is-empty'}">★</span>`;
    }).join('');

    const stateLabel =
      node.state === 'cleared'
        ? 'CLEARED'
        : node.state === 'frontier'
          ? 'FRONTIER'
          : 'FOGGED';

    this.sheetEl.innerHTML = `
      <div class="node-sheet-handle"></div>
      <div class="node-sheet-header">
        <h2 class="node-sheet-title"></h2>
        <button type="button" class="node-sheet-close" aria-label="Close">✕</button>
      </div>
      <div class="node-sheet-badges">
        <span class="badge badge-topic"></span>
        <span class="badge badge-hub"></span>
        <span class="badge badge-state-${node.state}">${stateLabel}</span>
      </div>
      <div class="mastery-row">
        <span class="mastery-row-label">Mastery Level (${node.masteryLevel}/5)</span>
        <div class="mastery-stars">${starsHtml}</div>
      </div>
      ${
        isFogged
          ? `<div class="node-sheet-lock-note">Locked by Fog-of-War. Clear prerequisite node(s) (${node.prerequisites.join(', ') || 'none'}) to unlock this cartridge.</div>`
          : ''
      }
      <div class="node-sheet-actions">
        <button type="button" class="btn btn-primary" data-action="launch" ${isFogged ? 'disabled' : ''}>
          ${isFogged ? 'Cartridge Locked' : 'Launch Cartridge'}
        </button>
        <button type="button" class="btn btn-secondary" data-action="ghost">
          Ghost-Run
        </button>
        <button type="button" class="btn btn-amber" data-action="buddy" ${this.buddyLoading ? 'disabled' : ''}>
          ${this.buddyLoading ? 'Asking Buddy…' : 'Ask Buddy'}
        </button>
      </div>
      <div class="buddy-slot"></div>
    `;

    const titleEl = this.sheetEl.querySelector('.node-sheet-title');
    if (titleEl) titleEl.textContent = node.title;

    const topicEl = this.sheetEl.querySelector('.badge-topic');
    if (topicEl) topicEl.textContent = node.topicTag;

    const hubEl = this.sheetEl.querySelector('.badge-hub');
    if (hubEl) hubEl.textContent = node.hub;

    this.sheetEl
      .querySelector('.node-sheet-close')
      ?.addEventListener('click', () => this.close());

    this.sheetEl
      .querySelector('[data-action="launch"]')
      ?.addEventListener('click', () => {
        if (!isFogged) this.onLaunchCartridge(node);
      });

    this.sheetEl
      .querySelector('[data-action="ghost"]')
      ?.addEventListener('click', () => this.onGhostRun(node));

    this.sheetEl
      .querySelector('[data-action="buddy"]')
      ?.addEventListener('click', () => {
        void this.handleAskBuddy();
      });

    const buddySlot = this.sheetEl.querySelector('.buddy-slot');
    if (buddySlot && this.buddyResponse) {
      const card = document.createElement('div');
      card.className = 'buddy-card';
      card.innerHTML = `
        <div class="buddy-card-head">
          <span>${this.buddyResponse.mode}</span>
          <span></span>
        </div>
        <p class="buddy-card-body"></p>
      `;
      const tagSpan = card.querySelector('.buddy-card-head span:last-child');
      if (tagSpan) tagSpan.textContent = this.buddyResponse.contextTag;
      const bodyEl = card.querySelector('.buddy-card-body');
      if (bodyEl) bodyEl.textContent = this.buddyResponse.message;
      buddySlot.appendChild(card);
    }
  }
}
