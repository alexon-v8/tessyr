import { getActivityMeta, type ActivityMeta } from '../data/concepts';
import { CartridgeRunner } from '../runtime/cartridgeRunner';
import { libraryStore } from '../state/libraryStore';
import { profileStore } from '../state/profileStore';
import type {
  CartridgeManifest,
  MasteryResult,
  WatchdogStatus,
} from '../types/tessyr';

export interface StudyLaunchOptions {
  speedRun?: boolean;
  ghostMode?: boolean;
  pipeInput?: { mimeType: string; data: unknown };
  onPipeEmit?: (payload: { mimeType: string; data: unknown }) => void;
  onNextTopic?: () => void;
}

export interface StudyWrapperOptions {
  overlayEl: HTMLElement;
  onOpenHelp: (contextTag: string, query?: string) => void;
  onMasteryUpdate: (result: MasteryResult) => void;
  onSessionComplete?: () => void;
  onClose: () => void;
}

type StudyStep = 'concept' | 'play' | 'review' | 'raw';
type ConfidenceChoice = 'got-it' | 'shaky' | 'missed';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class StudyWrapper {
  private readonly overlayEl: HTMLElement;
  private readonly onOpenHelp: (contextTag: string, query?: string) => void;
  private readonly onMasteryUpdate: (result: MasteryResult) => void;
  private readonly onSessionComplete?: () => void;
  private readonly onClose: () => void;

  private step: StudyStep = 'concept';
  private activeManifest: CartridgeManifest | null = null;
  private activeNodeId: string | null = null;
  private activeMeta: ActivityMeta | null = null;
  private activeOpts: StudyLaunchOptions = {};

  private runner: CartridgeRunner | null = null;
  private watchdogStatus: WatchdogStatus = 'starting';
  private sessionStartedAt = 0;
  private timerIntervalId: number | null = null;
  private lastResult: MasteryResult | null = null;
  private confidence: ConfidenceChoice | null = null;
  private earnedXp = 0;
  private earnedMinutes = 1;
  private sessionRecorded = false;
  private mistakeLogged = false;
  private haltMessage: string | null = null;

  constructor(options: StudyWrapperOptions) {
    this.overlayEl = options.overlayEl;
    this.onOpenHelp = options.onOpenHelp;
    this.onMasteryUpdate = options.onMasteryUpdate;
    this.onSessionComplete = options.onSessionComplete;
    this.onClose = options.onClose;
    this.overlayEl.classList.add('study-overlay');
  }

  public isOpen(): boolean {
    return this.overlayEl.classList.contains('is-open');
  }

  public open(
    manifest: CartridgeManifest,
    nodeId: string,
    opts?: StudyLaunchOptions,
  ): void {
    this.teardownRunner();
    this.activeManifest = manifest;
    this.activeNodeId = nodeId;
    this.activeMeta = getActivityMeta(manifest.id);
    this.activeOpts = opts ?? {};
    this.lastResult = null;
    this.confidence = null;
    this.sessionRecorded = false;
    this.mistakeLogged = false;
    this.haltMessage = null;
    this.sessionStartedAt = Date.now();
    this.step = 'concept';
    this.overlayEl.classList.add('is-open');
    this.render();
  }

  public openRaw(
    manifest: CartridgeManifest,
    nodeId: string,
    opts?: StudyLaunchOptions,
  ): void {
    this.teardownRunner();
    this.activeManifest = manifest;
    this.activeNodeId = nodeId;
    this.activeMeta = getActivityMeta(manifest.id);
    this.activeOpts = opts ?? {};
    this.lastResult = null;
    this.haltMessage = null;
    this.sessionStartedAt = Date.now();
    this.step = 'raw';
    this.overlayEl.classList.add('is-open');
    this.render();
  }

  public close(): void {
    this.teardownRunner();
    this.activeManifest = null;
    this.activeNodeId = null;
    this.activeMeta = null;
    this.overlayEl.classList.remove('is-open');
    this.overlayEl.innerHTML = '';
    this.onClose();
  }

  private enterPlay(): void {
    this.sessionStartedAt = Date.now();
    this.haltMessage = null;
    this.step = 'play';
    this.render();
  }

  private enterReview(result?: MasteryResult): void {
    const elapsedMs = Date.now() - this.sessionStartedAt;
    this.earnedMinutes = Math.max(1, Math.round(elapsedMs / 60000));
    if (result) {
      this.lastResult = result;
    }
    const accepted = Boolean(this.lastResult?.accepted);
    const stars = this.lastResult?.masteryLevel ?? 0;
    this.earnedXp = accepted ? 25 + stars * 15 : 10;

    if (!this.sessionRecorded) {
      this.sessionRecorded = true;
      try {
        profileStore.recordStudySession(
          this.earnedMinutes,
          this.earnedXp,
          this.activeManifest?.topicTag,
        );
      } catch {
        // Non-fatal if store isn't ready
      }
      this.onSessionComplete?.();
    }

    this.teardownRunner();
    this.step = 'review';
    this.render();
  }

  private handleConfidence(choice: ConfidenceChoice): void {
    this.confidence = choice;
    if (
      (choice === 'shaky' || choice === 'missed') &&
      !this.mistakeLogged &&
      this.activeManifest &&
      this.activeMeta
    ) {
      this.mistakeLogged = true;
      try {
        libraryStore.logMistake({
          topicTag: this.activeManifest.topicTag,
          title: this.activeMeta.title,
          category: choice === 'missed' ? 'Concept Gap' : 'Shaky',
          note:
            choice === 'missed'
              ? `Flagged during review after ${this.activeMeta.title}. Revisit key formulas before next try.`
              : `Marked shaky after ${this.activeMeta.title}. Do a quick refresher soon.`,
        });
      } catch {
        // Non-fatal
      }
    }
    this.render();
  }

  private teardownRunner(): void {
    if (this.timerIntervalId !== null) {
      window.clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    if (this.runner) {
      this.runner.destroy();
      this.runner = null;
    }
  }

  private mountRunnerInto(container: HTMLElement): void {
    if (!this.activeManifest || !this.activeNodeId) return;
    this.teardownRunner();
    this.watchdogStatus = 'starting';

    const manifest = this.activeManifest;
    const nodeId = this.activeNodeId;

    this.runner = new CartridgeRunner({
      container,
      manifest,
      nodeId,
      pipeInput: this.activeOpts.pipeInput,
      onPipeEmit: (payload) => this.activeOpts.onPipeEmit?.(payload),
      onMasteryUpdate: (result) => {
        this.lastResult = result;
        this.onMasteryUpdate(result);
        // Brief pause so the student sees the win state inside the activity
        if (this.step === 'play') {
          window.setTimeout(() => {
            if (this.step === 'play' && this.activeManifest?.id === manifest.id) {
              this.enterReview(result);
            }
          }, 900);
        }
      },
      onWatchdogStatus: (status) => {
        this.watchdogStatus = status;
        const pill = this.overlayEl.querySelector('.watchdog-pill');
        const label = this.overlayEl.querySelector('.watchdog-label');
        if (pill) pill.className = `watchdog-pill status-${status}`;
        if (label) label.textContent = status;
      },
      onWatchdogHalt: (msg) => {
        this.haltMessage = msg || 'This activity stopped responding and was safely paused.';
        const overlay = this.overlayEl.querySelector('.cartridge-halt-overlay');
        const desc = this.overlayEl.querySelector('.halt-title');
        if (desc) desc.textContent = this.haltMessage;
        overlay?.classList.add('is-visible');
      },
    });
  }

  private render(): void {
    if (this.step === 'concept') {
      this.renderConceptStep();
    } else if (this.step === 'play') {
      this.renderPlayStep();
    } else if (this.step === 'review') {
      this.renderReviewStep();
    } else {
      this.renderRawStep();
    }
  }

  private renderConceptStep(): void {
    const meta = this.activeMeta;
    const manifest = this.activeManifest;
    if (!meta || !manifest) return;

    const diffDots = [1, 2, 3]
      .map(
        (d) =>
          `<span class="difficulty-dot${d <= meta.difficulty ? ' is-on' : ''}"></span>`,
      )
      .join('');

    this.overlayEl.innerHTML = `
      <div class="study-step-scroll">
        <div class="study-step-card">
          <div class="study-step-header">
            <button type="button" class="node-sheet-close" data-action="close" aria-label="Close">✕</button>
            <div class="study-progress-dots" aria-label="Step 1 of 3">
              <span class="study-progress-dot is-active"></span>
              <span class="study-progress-dot"></span>
              <span class="study-progress-dot"></span>
            </div>
            <span class="badge badge-cyan">${meta.estMinutes} min</span>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px; margin-top:4px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="badge badge-topic">${meta.subject}</span>
              <span class="difficulty-dots" title="Difficulty ${meta.difficulty}/3">${diffDots}</span>
              ${
                this.activeOpts.speedRun || this.activeOpts.ghostMode
                  ? `<span class="badge badge-amber">Speed Run</span>`
                  : ''
              }
            </div>
            <h1 class="hero-title" style="font-size:24px;">${meta.title}</h1>
            <p class="subview-subtitle" style="font-size:14px;">${meta.summary}</p>
          </div>

          ${
            meta.keyFormulas.length > 0
              ? `
            <div class="concept-box">
              <span class="concept-label">Key Formulas</span>
              <div class="concept-formula-list">
                ${meta.keyFormulas
                  .map((f) => `<code class="concept-formula">${f}</code>`)
                  .join('')}
              </div>
            </div>
          `
              : ''
          }

          ${
            meta.intuition.length > 0
              ? `
            <div class="concept-box">
              <span class="concept-label">Quick Intuition</span>
              <ul class="concept-bullets">
                ${meta.intuition.map((b) => `<li>${b}</li>`).join('')}
              </ul>
            </div>
          `
              : ''
          }

          <div style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
            <button type="button" class="btn btn-primary btn-lg btn-block" data-action="start">
              Start Activity
            </button>
            <button type="button" class="btn btn-ghost btn-block" data-action="skip">
              Skip to Activity
            </button>
          </div>
        </div>
      </div>
    `;

    this.overlayEl
      .querySelector('[data-action="close"]')
      ?.addEventListener('click', () => this.close());
    this.overlayEl
      .querySelector('[data-action="start"]')
      ?.addEventListener('click', () => this.enterPlay());
    this.overlayEl
      .querySelector('[data-action="skip"]')
      ?.addEventListener('click', () => this.enterPlay());
  }

  private renderPlayStep(): void {
    const manifest = this.activeManifest;
    if (!manifest) return;

    const showTimer = Boolean(this.activeOpts.speedRun || this.activeOpts.ghostMode);

    this.overlayEl.innerHTML = `
      <div class="study-play-stage">
        <button type="button" class="study-float-pill is-close" data-action="exit-play" aria-label="Finish or close activity">×</button>
        ${showTimer ? `<div class="study-timer-chip" data-timer>0:00</div>` : ''}
        <button type="button" class="study-float-pill is-help" data-action="help" aria-label="Smart Help">?</button>
        <div class="study-play-mount"></div>
        <div class="cartridge-halt-overlay">
          <div class="halt-card">
            <span class="halt-badge">PAUSED</span>
            <h3 class="halt-title">Activity stopped responding</h3>
            <p class="halt-desc">You can restart it safely or return to your study plan.</p>
            <div class="halt-actions">
              <button type="button" class="btn btn-primary" data-action="restart">Restart</button>
              <button type="button" class="btn btn-secondary" data-action="close">Exit</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const mountEl = this.overlayEl.querySelector('.study-play-mount') as HTMLElement;
    this.mountRunnerInto(mountEl);

    if (showTimer) {
      const timerEl = this.overlayEl.querySelector('[data-timer]') as HTMLElement | null;
      this.timerIntervalId = window.setInterval(() => {
        if (timerEl) {
          timerEl.textContent = formatElapsed(Date.now() - this.sessionStartedAt);
        }
      }, 250);
    }

    this.overlayEl
      .querySelector('[data-action="exit-play"]')
      ?.addEventListener('click', () => this.enterReview());
    this.overlayEl
      .querySelector('[data-action="help"]')
      ?.addEventListener('click', () => {
        this.onOpenHelp(manifest.topicTag);
      });
    this.overlayEl
      .querySelector('[data-action="restart"]')
      ?.addEventListener('click', () => this.enterPlay());
    this.overlayEl
      .querySelector('[data-action="close"]')
      ?.addEventListener('click', () => this.close());
  }

  private renderReviewStep(): void {
    const meta = this.activeMeta;
    const stars = this.lastResult?.masteryLevel ?? 0;
    const starText = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars)) : 'Done';

    this.overlayEl.innerHTML = `
      <div class="study-step-scroll">
        <div class="study-step-card">
          <div class="study-step-header">
            <button type="button" class="node-sheet-close" data-action="close" aria-label="Close">✕</button>
            <div class="study-progress-dots" aria-label="Step 3 of 3">
              <span class="study-progress-dot is-done"></span>
              <span class="study-progress-dot is-done"></span>
              <span class="study-progress-dot is-active"></span>
            </div>
            <span class="badge badge-emerald">Saved</span>
          </div>

          <div class="review-hero">
            <div class="review-score-badge">${stars > 0 ? `${stars}★` : '✓'}</div>
            <h1 class="hero-title" style="font-size:22px;">
              ${stars > 0 ? 'Great Session!' : 'Session Saved'}
            </h1>
            <div class="hero-meta">${meta?.title ?? 'Activity'} · ${starText}</div>
            <div class="review-stats" style="margin-top:8px;">
              <div class="mini-stat-card">
                <span class="mini-stat-val" style="color:var(--cyan);">+${this.earnedXp} XP</span>
                <span class="mini-stat-label">Earned</span>
              </div>
              <div class="mini-stat-card">
                <span class="mini-stat-val" style="color:var(--emerald);">${this.earnedMinutes} min</span>
                <span class="mini-stat-label">Logged Today</span>
              </div>
            </div>
          </div>

          <div class="concept-box">
            <span class="concept-label">Confidence Check</span>
            <p class="subview-subtitle" style="margin:0;">
              How did that feel? Shaky or missed topics are added to your Mistake Bank so you can review them quickly.
            </p>
            <div class="confidence-grid">
              <button type="button" class="confidence-btn is-got-it${this.confidence === 'got-it' ? ' is-selected' : ''}" data-conf="got-it">
                <span style="font-size:18px;">✓</span>
                <span>Got it</span>
              </button>
              <button type="button" class="confidence-btn is-shaky${this.confidence === 'shaky' ? ' is-selected' : ''}" data-conf="shaky">
                <span style="font-size:18px;">~</span>
                <span>Shaky</span>
              </button>
              <button type="button" class="confidence-btn is-missed${this.confidence === 'missed' ? ' is-selected' : ''}" data-conf="missed">
                <span style="font-size:18px;">!</span>
                <span>Missed one</span>
              </button>
            </div>
            ${
              this.mistakeLogged
                ? `<span class="badge badge-amber" style="align-self:flex-start;">Saved to Mistake Bank</span>`
                : ''
            }
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            ${
              this.activeOpts.onNextTopic
                ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-action="next">Next Topic</button>`
                : ''
            }
            <button type="button" class="btn ${this.activeOpts.onNextTopic ? 'btn-secondary' : 'btn-primary'} btn-lg btn-block" data-action="done">
              Done
            </button>
          </div>
        </div>
      </div>
    `;

    this.overlayEl
      .querySelector('[data-action="close"]')
      ?.addEventListener('click', () => this.close());
    this.overlayEl
      .querySelector('[data-action="done"]')
      ?.addEventListener('click', () => this.close());
    this.overlayEl
      .querySelector('[data-action="next"]')
      ?.addEventListener('click', () => {
        const nextFn = this.activeOpts.onNextTopic;
        this.close();
        nextFn?.();
      });
    this.overlayEl.querySelectorAll('[data-conf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const choice = (btn as HTMLElement).dataset.conf as ConfidenceChoice;
        this.handleConfidence(choice);
      });
    });
  }

  private renderRawStep(): void {
    const manifest = this.activeManifest;
    if (!manifest) return;

    this.overlayEl.innerHTML = `
      <div class="cartridge-topbar">
        <div class="cartridge-topbar-left">
          <button type="button" class="btn btn-secondary btn-sm" data-action="close">← Back</button>
          <span class="cartridge-title">${manifest.title}</span>
        </div>
        <div class="cartridge-topbar-right">
          <div class="watchdog-pill status-${this.watchdogStatus}">
            <span class="watchdog-dot"></span>
            <span class="watchdog-label">${this.watchdogStatus}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="reset">Reset</button>
        </div>
      </div>
      <div class="cartridge-stage">
        <div class="cartridge-mount"></div>
        <div class="cartridge-halt-overlay">
          <div class="halt-card">
            <span class="halt-badge">WATCHDOG RECOVERY</span>
            <h3 class="halt-title">Cartridge Halted (Infinite Loop Detected)</h3>
            <p class="halt-desc">The guest cartridge stopped responding for over 2.5s and was safely terminated.</p>
            <div class="halt-actions">
              <button type="button" class="btn btn-primary" data-action="reset">Reset Cartridge</button>
              <button type="button" class="btn btn-secondary" data-action="close">Return</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const mountEl = this.overlayEl.querySelector('.cartridge-mount') as HTMLElement;
    this.mountRunnerInto(mountEl);

    this.overlayEl
      .querySelectorAll('[data-action="close"]')
      .forEach((btn) => btn.addEventListener('click', () => this.close()));
    this.overlayEl
      .querySelectorAll('[data-action="reset"]')
      .forEach((btn) => btn.addEventListener('click', () => this.renderRawStep()));
  }
}
