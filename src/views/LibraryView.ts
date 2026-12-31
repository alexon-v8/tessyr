import { STARTER_CARTRIDGES } from '../cartridges/registry';
import { ACTIVITY_META } from '../data/concepts';
import {
  libraryStore,
  type FlashcardItem,
  type MistakeEntry,
  type NoteItem,
} from '../state/libraryStore';
import { getNoteImageUrl, saveNoteImage } from '../state/mediaStore';
import type { CartridgeManifest, ReferenceDoc } from '../types/tessyr';

type LibrarySection = 'notes' | 'flashcards' | 'formulas' | 'mistakes';
type AddSheetMode = 'note' | 'flashcard' | 'article';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTopic(tag: string): string {
  const parts = tag.split(':');
  const raw = parts[parts.length - 1] || tag;
  return raw.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface LibraryViewOptions {
  container: HTMLElement;
  onPracticeActivity: (manifest: CartridgeManifest, nodeId: string) => void;
  onToast: (msg: string) => void;
}

export class LibraryView {
  private readonly container: HTMLElement;
  private readonly onPracticeActivity: (
    manifest: CartridgeManifest,
    nodeId: string,
  ) => void;
  private readonly onToast: (msg: string) => void;

  private section: LibrarySection = 'notes';
  private searchQuery = '';
  private notes: NoteItem[] = [];
  private flashcards: FlashcardItem[] = [];
  private mistakes: MistakeEntry[] = [];
  private refs: ReferenceDoc[] = [];

  private cardIndex = 0;
  private cardFlipped = false;

  // Add / Scan Bottom Sheet state
  private sheetOpen = false;
  private sheetMode: AddSheetMode = 'note';
  private draftNoteTitle = '';
  private draftNoteTopic = 'physics:kinematics';
  private draftNoteBody = '';
  private pendingImageFile: File | null = null;
  private draftCardFront = '';
  private draftCardBack = '';
  private draftCardTopic = 'physics:kinematics';
  private draftArticleUrl =
    'https://en.wikipedia.org/api/rest_v1/page/summary/Kinematics';
  private busy = false;

  constructor(options: LibraryViewOptions) {
    this.container = options.container;
    this.onPracticeActivity = options.onPracticeActivity;
    this.onToast = options.onToast;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    try {
      const [notes, flashcards, mistakes, refs] = await Promise.all([
        libraryStore.listNotes(),
        libraryStore.listFlashcards(),
        libraryStore.listMistakes(),
        libraryStore.searchReferences(this.searchQuery),
      ]);
      this.notes = notes;
      this.flashcards = flashcards;
      this.mistakes = mistakes;
      this.refs = refs;
      if (this.cardIndex >= this.flashcards.length) {
        this.cardIndex = 0;
      }
      this.render();
    } catch (err) {
      this.onToast(
        `Could not load library: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private openAddSheet(mode: AddSheetMode): void {
    this.sheetMode = mode;
    this.sheetOpen = true;
    this.render();
  }

  private closeAddSheet(): void {
    this.sheetOpen = false;
    this.render();
  }

  private async handleSaveNote(): Promise<void> {
    if (this.busy) return;
    if (!this.draftNoteTitle.trim() && !this.draftNoteBody.trim()) {
      this.onToast('Add a title or some note text first.');
      return;
    }
    this.busy = true;
    this.render();
    try {
      let imageId: string | undefined;
      if (this.pendingImageFile) {
        imageId = await saveNoteImage(this.pendingImageFile);
      }
      await libraryStore.saveNote({
        title: this.draftNoteTitle.trim() || 'Quick Note',
        topicTag: this.draftNoteTopic.trim() || 'general',
        body: this.draftNoteBody.trim(),
        imageId,
      });
      this.draftNoteTitle = '';
      this.draftNoteBody = '';
      this.pendingImageFile = null;
      this.sheetOpen = false;
      this.section = 'notes';
      this.onToast('Note saved offline!');
      await this.refresh();
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async handleSaveFlashcard(): Promise<void> {
    if (this.busy) return;
    if (!this.draftCardFront.trim() || !this.draftCardBack.trim()) {
      this.onToast('Enter both a Front question and a Back answer.');
      return;
    }
    this.busy = true;
    this.render();
    try {
      await libraryStore.saveFlashcard({
        topicTag: this.draftCardTopic.trim() || 'general',
        front: this.draftCardFront.trim(),
        back: this.draftCardBack.trim(),
      });
      this.draftCardFront = '';
      this.draftCardBack = '';
      this.sheetOpen = false;
      this.section = 'flashcards';
      this.cardFlipped = false;
      this.cardIndex = 0;
      this.onToast('Flashcard added to your deck!');
      await this.refresh();
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async handleFetchArticle(): Promise<void> {
    if (this.busy || !this.draftArticleUrl.trim()) return;
    this.busy = true;
    this.render();
    try {
      const doc = await libraryStore.fetchReference(this.draftArticleUrl.trim());
      await libraryStore.saveNote({
        title: doc.title,
        topicTag: doc.topicTag || 'reference',
        body: doc.body,
        sourceUrl: doc.url,
      });
      this.sheetOpen = false;
      this.section = 'notes';
      this.onToast(`Saved "${doc.title}" for offline reading!`);
      await this.refresh();
    } catch (err) {
      this.onToast(
        `Could not save article: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private hydrateNoteImages(): void {
    this.container
      .querySelectorAll<HTMLImageElement>('img[data-note-image-id]')
      .forEach((img) => {
        const imageId = img.dataset.noteImageId;
        if (!imageId) return;
        void getNoteImageUrl(imageId).then((url) => {
          if (url && img.isConnected) {
            img.src = url;
            img.hidden = false;
          }
        });
      });
  }

  private findManifestForMistake(entry: MistakeEntry): CartridgeManifest {
    const tag = entry.topicTag.toLowerCase();
    const match = STARTER_CARTRIDGES.find(
      (c) =>
        !ACTIVITY_META[c.id.replace(/^devteam\./, '')]?.creatorOnly &&
        (c.topicTag.toLowerCase() === tag ||
          c.topicTag.toLowerCase().includes(tag.split(':').pop() || '___')),
    );
    return (
      match ??
      STARTER_CARTRIDGES.find((c) => c.id === 'devteam.formula-web') ??
      STARTER_CARTRIDGES[0]
    );
  }

  private renderNotes(): string {
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = this.notes.filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.topicTag.toLowerCase().includes(q),
    );

    if (filtered.length === 0) {
      return `
        <div class="empty-state">
          <p>No notes found. Tap <strong>+ Add Note / Scan</strong> to create one or snap a photo of your workbook.</p>
        </div>
      `;
    }

    return `
      <div class="notes-list">
        ${filtered
          .map(
            (n) => `
          <article class="note-card">
            <div class="note-card-head">
              <div style="min-width:0;">
                <h4 class="note-card-title">${escapeHtml(n.title)}</h4>
                <span class="badge badge-topic" style="margin-top:4px;">${escapeHtml(formatTopic(n.topicTag))}</span>
              </div>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                data-delete-note="${escapeHtml(n.id)}"
                aria-label="Delete note"
              >
                Delete
              </button>
            </div>
            ${
              n.imageId
                ? `<img class="note-photo-thumb" data-note-image-id="${escapeHtml(n.imageId)}" alt="${escapeHtml(n.title)} photo" hidden />`
                : ''
            }
            <p class="note-card-body">${escapeHtml(n.body)}</p>
          </article>`,
          )
          .join('')}
      </div>
    `;
  }

  private renderFlashcards(): string {
    if (this.flashcards.length === 0) {
      return `
        <div class="empty-state">
          <p>Your flashcard deck is empty. Create your first card to start spaced review.</p>
          <button type="button" class="btn btn-primary" data-open-sheet="flashcard">+ New Card</button>
        </div>
      `;
    }

    const dueCount = this.flashcards.filter((c) => c.dueAt <= Date.now()).length;
    const card = this.flashcards[this.cardIndex % this.flashcards.length];

    return `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <span style="font-size:13px; color:var(--text-secondary);">
          Card ${this.cardIndex + 1} of ${this.flashcards.length} · ${dueCount} due
        </span>
        <button type="button" class="btn btn-secondary btn-sm" data-open-sheet="flashcard">+ New Card</button>
      </div>

      <div class="flashcard-stage" role="button" tabindex="0" data-flip-card aria-label="Flip flashcard">
        <div class="flashcard-inner${this.cardFlipped ? ' is-flipped' : ''}">
          <div class="flashcard-face">
            <span class="badge badge-topic" style="margin-bottom:10px;">${escapeHtml(formatTopic(card.topicTag))}</span>
            <p class="flashcard-prompt">${escapeHtml(card.front)}</p>
            <span class="flashcard-hint">Tap to reveal answer</span>
          </div>
          <div class="flashcard-face is-back">
            <span class="badge badge-emerald" style="margin-bottom:10px;">Answer</span>
            <p class="flashcard-answer">${escapeHtml(card.back)}</p>
            <span class="flashcard-hint">How well did you know this?</span>
          </div>
        </div>
      </div>

      <div class="flashcard-actions">
        <button type="button" class="btn btn-danger btn-lg" data-rate-card="hard">Hard · Review Soon</button>
        <button type="button" class="btn btn-emerald btn-lg" data-rate-card="easy">Easy · Got It</button>
      </div>
    `;
  }

  private renderFormulas(): string {
    const q = this.searchQuery.trim().toLowerCase();
    const formulaEntries = Object.entries(ACTIVITY_META).filter(
      ([, meta]) => !meta.creatorOnly && meta.keyFormulas.length > 0,
    );

    const matchedFormulas = formulaEntries.filter(([id, meta]) => {
      if (!q) return true;
      return (
        meta.title.toLowerCase().includes(q) ||
        meta.subject.toLowerCase().includes(q) ||
        id.toLowerCase().includes(q) ||
        meta.keyFormulas.some((f) => f.toLowerCase().includes(q))
      );
    });

    const matchedRefs = this.refs.filter((r) => {
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        r.topicTag.toLowerCase().includes(q)
      );
    });

    return `
      <div class="notes-list">
        ${matchedFormulas
          .map(
            ([, meta]) => `
          <div class="note-card">
            <div class="note-card-head">
              <h4 class="note-card-title">${escapeHtml(meta.title)}</h4>
              <span class="badge badge-topic">${escapeHtml(meta.subject)}</span>
            </div>
            <div class="concept-formula-list">
              ${meta.keyFormulas.map((f) => `<code class="concept-formula">${escapeHtml(f)}</code>`).join('')}
            </div>
          </div>`,
          )
          .join('')}

        ${matchedRefs
          .map(
            (r) => `
          <div class="note-card">
            <div class="note-card-head">
              <h4 class="note-card-title">${escapeHtml(r.title)}</h4>
              <span class="badge">${escapeHtml(formatTopic(r.topicTag))}</span>
            </div>
            <p class="note-card-body">${escapeHtml(r.body)}</p>
          </div>`,
          )
          .join('')}
      </div>
    `;
  }

  private renderMistakes(): string {
    const open = this.mistakes.filter((m) => m.status !== 'mastered');
    const mastered = this.mistakes.filter((m) => m.status === 'mastered');

    if (this.mistakes.length === 0) {
      return `
        <div class="empty-state">
          <p>No mistakes saved yet. When a lesson feels shaky or you miss a trap, it will show up here for quick review.</p>
        </div>
      `;
    }

    const renderItem = (m: MistakeEntry) => `
      <div class="mistake-card${m.status === 'mastered' ? ' is-mastered' : ''}">
        <div class="mistake-card-head">
          <div style="min-width:0;">
            <h4 class="note-card-title">${escapeHtml(m.title)}</h4>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
              <span class="badge badge-topic">${escapeHtml(formatTopic(m.topicTag))}</span>
              <span class="badge ${m.status === 'mastered' ? 'badge-emerald' : 'badge-amber'}">
                ${m.status === 'mastered' ? 'Mastered' : escapeHtml(m.category)}
              </span>
            </div>
          </div>
        </div>
        ${m.note ? `<p class="note-card-body">${escapeHtml(m.note)}</p>` : ''}
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
          <button type="button" class="btn btn-primary btn-sm" data-practice-mistake="${escapeHtml(m.id)}">
            Practice Now
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-resolve-mistake="${escapeHtml(m.id)}">
            ${m.status === 'mastered' ? 'Reopen' : 'Mark Mastered'}
          </button>
        </div>
      </div>
    `;

    return `
      <div class="notes-list">
        ${open.map(renderItem).join('')}
        ${mastered.map(renderItem).join('')}
      </div>
    `;
  }

  private renderAddSheet(): string {
    if (!this.sheetOpen) return '';
    return `
      <div class="sheet-backdrop is-open" data-close-add-sheet></div>
      <aside class="bottom-sheet is-open" aria-label="Add to Library">
        <div class="sheet-handle"></div>
        <div class="buddy-drawer-title-row" style="margin-bottom:10px;">
          <h3 style="margin:0; font-size:18px;">Add to Library</h3>
          <button type="button" class="topbar-icon-btn" data-close-add-sheet aria-label="Close">✕</button>
        </div>

        <div class="segmented-control" style="margin-bottom:14px;">
          <button type="button" class="segmented-btn${this.sheetMode === 'note' ? ' is-active' : ''}" data-sheet-mode="note">Note / Scan</button>
          <button type="button" class="segmented-btn${this.sheetMode === 'flashcard' ? ' is-active' : ''}" data-sheet-mode="flashcard">Flashcard</button>
          <button type="button" class="segmented-btn${this.sheetMode === 'article' ? ' is-active' : ''}" data-sheet-mode="article">Web Article</button>
        </div>

        ${
          this.sheetMode === 'note'
            ? `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <label class="form-field">
              <span class="form-label">Title</span>
              <input type="text" class="form-input" data-draft-note-title value="${escapeHtml(this.draftNoteTitle)}" placeholder="e.g. Projectile Motion Notes" />
            </label>
            <label class="form-field">
              <span class="form-label">Topic</span>
              <input type="text" class="form-input" data-draft-note-topic value="${escapeHtml(this.draftNoteTopic)}" placeholder="physics:kinematics" />
            </label>
            <label class="form-field">
              <span class="form-label">Note</span>
              <textarea class="form-textarea" data-draft-note-body rows="4" placeholder="Write key takeaways, steps, or formulas…">${escapeHtml(this.draftNoteBody)}</textarea>
            </label>
            <label class="form-field">
              <span class="form-label">Attach photo or scan page (stored offline)</span>
              <input type="file" accept="image/*" capture="environment" class="form-input" data-note-photo-input style="padding:8px;" />
              ${
                this.pendingImageFile
                  ? `<span style="font-size:12px; color:var(--accent-emerald);">Attached: ${escapeHtml(this.pendingImageFile.name)}</span>`
                  : ''
              }
            </label>
            <button type="button" class="btn btn-primary btn-lg btn-block" data-save-note ${this.busy ? 'disabled' : ''}>
              ${this.busy ? 'Saving…' : 'Save Note Offline'}
            </button>
          </div>`
            : ''
        }

        ${
          this.sheetMode === 'flashcard'
            ? `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <label class="form-field">
              <span class="form-label">Topic</span>
              <input type="text" class="form-input" data-draft-card-topic value="${escapeHtml(this.draftCardTopic)}" placeholder="physics:kinematics" />
            </label>
            <label class="form-field">
              <span class="form-label">Front (Question)</span>
              <textarea class="form-textarea" data-draft-card-front rows="2" placeholder="What is Newton's second law?">${escapeHtml(this.draftCardFront)}</textarea>
            </label>
            <label class="form-field">
              <span class="form-label">Back (Answer)</span>
              <textarea class="form-textarea" data-draft-card-back rows="2" placeholder="F = m · a">${escapeHtml(this.draftCardBack)}</textarea>
            </label>
            <button type="button" class="btn btn-primary btn-lg btn-block" data-save-card ${this.busy ? 'disabled' : ''}>
              ${this.busy ? 'Saving…' : 'Add Flashcard'}
            </button>
          </div>`
            : ''
        }

        ${
          this.sheetMode === 'article'
            ? `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <p style="margin:0; font-size:13px; color:var(--text-secondary);">
              Paste a Wikipedia or OpenStax summary URL to save a clean copy for offline reading.
            </p>
            <label class="form-field">
              <span class="form-label">Article URL</span>
              <input type="url" class="form-input" data-draft-article-url value="${escapeHtml(this.draftArticleUrl)}" />
            </label>
            <button type="button" class="btn btn-primary btn-lg btn-block" data-fetch-article ${this.busy ? 'disabled' : ''}>
              ${this.busy ? 'Fetching…' : 'Save Article Offline'}
            </button>
          </div>`
            : ''
        }
      </aside>
    `;
  }

  private render(): void {
    const openMistakes = this.mistakes.filter((m) => m.status !== 'mastered').length;

    let bodyHtml = '';
    if (this.section === 'notes') bodyHtml = this.renderNotes();
    else if (this.section === 'flashcards') bodyHtml = this.renderFlashcards();
    else if (this.section === 'formulas') bodyHtml = this.renderFormulas();
    else bodyHtml = this.renderMistakes();

    this.container.innerHTML = `
      <div class="scroll-area">
        <div class="page-container">
          <div class="section-head" style="align-items:flex-end;">
            <div>
              <h2 class="subview-title">Library</h2>
              <p class="subview-subtitle">Your offline notes, flashcards, formulas, and mistakes.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-open-sheet="note">
              + Add Note / Scan
            </button>
          </div>

          <div class="segmented-control" role="tablist" aria-label="Library sections">
            <button type="button" class="segmented-btn${this.section === 'notes' ? ' is-active' : ''}" data-lib-section="notes">Notes</button>
            <button type="button" class="segmented-btn${this.section === 'flashcards' ? ' is-active' : ''}" data-lib-section="flashcards">Flashcards</button>
            <button type="button" class="segmented-btn${this.section === 'formulas' ? ' is-active' : ''}" data-lib-section="formulas">Formulas</button>
            <button type="button" class="segmented-btn${this.section === 'mistakes' ? ' is-active' : ''}" data-lib-section="mistakes">
              Mistakes${openMistakes > 0 ? ` (${openMistakes})` : ''}
            </button>
          </div>

          ${
            this.section === 'notes' || this.section === 'formulas'
              ? `
            <input
              type="search"
              class="form-input"
              data-lib-search
              placeholder="Search ${this.section}…"
              value="${escapeHtml(this.searchQuery)}"
              aria-label="Search library"
            />`
              : ''
          }

          ${bodyHtml}
        </div>
      </div>

      ${this.renderAddSheet()}
    `;

    this.hydrateNoteImages();

    this.container.querySelectorAll('[data-lib-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.section = (btn as HTMLElement).dataset.libSection as LibrarySection;
        this.cardFlipped = false;
        this.render();
      });
    });

    const searchInput = this.container.querySelector(
      '[data-lib-search]',
    ) as HTMLInputElement | null;
    searchInput?.addEventListener('input', () => {
      this.searchQuery = searchInput.value;
      if (this.section === 'formulas') {
        void libraryStore.searchReferences(this.searchQuery).then((refs) => {
          this.refs = refs;
          this.render();
          const el = this.container.querySelector('[data-lib-search]') as HTMLInputElement | null;
          el?.focus();
          if (el) el.setSelectionRange(el.value.length, el.value.length);
        });
      } else {
        this.render();
        const el = this.container.querySelector('[data-lib-search]') as HTMLInputElement | null;
        el?.focus();
        if (el) el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    this.container.querySelectorAll('[data-open-sheet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = ((btn as HTMLElement).dataset.openSheet || 'note') as AddSheetMode;
        this.openAddSheet(mode);
      });
    });

    this.container.querySelectorAll('[data-close-add-sheet]').forEach((el) => {
      el.addEventListener('click', () => this.closeAddSheet());
    });

    this.container.querySelectorAll('[data-sheet-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sheetMode = (btn as HTMLElement).dataset.sheetMode as AddSheetMode;
        this.render();
      });
    });

    this.container
      .querySelector('[data-draft-note-title]')
      ?.addEventListener('input', (e) => {
        this.draftNoteTitle = (e.target as HTMLInputElement).value;
      });
    this.container
      .querySelector('[data-draft-note-topic]')
      ?.addEventListener('input', (e) => {
        this.draftNoteTopic = (e.target as HTMLInputElement).value;
      });
    this.container
      .querySelector('[data-draft-note-body]')
      ?.addEventListener('input', (e) => {
        this.draftNoteBody = (e.target as HTMLTextAreaElement).value;
      });
    this.container
      .querySelector('[data-note-photo-input]')
      ?.addEventListener('change', (e) => {
        const files = (e.target as HTMLInputElement).files;
        this.pendingImageFile = files && files[0] ? files[0] : null;
        this.render();
      });
    this.container
      .querySelector('[data-save-note]')
      ?.addEventListener('click', () => void this.handleSaveNote());

    this.container
      .querySelector('[data-draft-card-topic]')
      ?.addEventListener('input', (e) => {
        this.draftCardTopic = (e.target as HTMLInputElement).value;
      });
    this.container
      .querySelector('[data-draft-card-front]')
      ?.addEventListener('input', (e) => {
        this.draftCardFront = (e.target as HTMLTextAreaElement).value;
      });
    this.container
      .querySelector('[data-draft-card-back]')
      ?.addEventListener('input', (e) => {
        this.draftCardBack = (e.target as HTMLTextAreaElement).value;
      });
    this.container
      .querySelector('[data-save-card]')
      ?.addEventListener('click', () => void this.handleSaveFlashcard());

    this.container
      .querySelector('[data-draft-article-url]')
      ?.addEventListener('input', (e) => {
        this.draftArticleUrl = (e.target as HTMLInputElement).value;
      });
    this.container
      .querySelector('[data-fetch-article]')
      ?.addEventListener('click', () => void this.handleFetchArticle());

    this.container.querySelectorAll('[data-delete-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.deleteNote;
        if (!id) return;
        void libraryStore.deleteNote(id).then(() => {
          this.onToast('Note deleted.');
          void this.refresh();
        });
      });
    });

    const flipStage = this.container.querySelector('[data-flip-card]');
    flipStage?.addEventListener('click', () => {
      this.cardFlipped = !this.cardFlipped;
      this.render();
    });
    flipStage?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        this.cardFlipped = !this.cardFlipped;
        this.render();
      }
    });

    this.container.querySelectorAll('[data-rate-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rating = (btn as HTMLElement).dataset.rateCard as 'hard' | 'easy';
        const card = this.flashcards[this.cardIndex % this.flashcards.length];
        if (!card) return;
        void libraryStore.reviewFlashcard(card.id, rating).then(() => {
          this.cardFlipped = false;
          this.cardIndex = (this.cardIndex + 1) % Math.max(1, this.flashcards.length);
          this.onToast(
            rating === 'easy'
              ? 'Nice! Scheduled further out.'
              : 'Saved for quick review soon.',
          );
          void this.refresh();
        });
      });
    });

    this.container.querySelectorAll('[data-resolve-mistake]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.resolveMistake;
        if (!id) return;
        void libraryStore.resolveMistake(id).then(() => {
          this.onToast('Mistake status updated.');
          void this.refresh();
        });
      });
    });

    this.container.querySelectorAll('[data-practice-mistake]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.practiceMistake;
        const entry = this.mistakes.find((m) => m.id === id);
        if (!entry) return;
        const manifest = this.findManifestForMistake(entry);
        this.onPracticeActivity(manifest, 'n1_sdk_selftest');
      });
    });
  }
}
