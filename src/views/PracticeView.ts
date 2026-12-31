import { STARTER_CARTRIDGES } from '../cartridges/registry';
import { getActivityMeta } from '../data/concepts';
import { profileStore } from '../state/profileStore';
import type { CartridgeManifest, SyllabusNode } from '../types/tessyr';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface RecallQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
}

const RECALL_QUESTIONS: RecallQuestion[] = [
  {
    prompt: 'A ball is dropped from rest (g = 10 m/s²). How far does it fall in 2.0 s?',
    options: ['10 m', '20 m', '40 m'],
    correctIndex: 1,
  },
  {
    prompt: 'If V = 12 V across a 4 Ω resistor, what is the current I?',
    options: ['0.33 A', '3.0 A', '48 A'],
    correctIndex: 1,
  },
  {
    prompt: 'Solve for x: 2x − 6 = 10',
    options: ['x = 2', 'x = 8', 'x = 16'],
    correctIndex: 1,
  },
  {
    prompt: 'What is sin(30°)?',
    options: ['0.5', '0.866', '1.0'],
    correctIndex: 0,
  },
];

type SprintPhase = 'idle' | 'running' | 'recall' | 'done' | 'interrupted';

export interface PracticeViewOptions {
  container: HTMLElement;
  onLaunchActivity: (
    manifest: CartridgeManifest,
    nodeId: string,
    opts?: { speedRun?: boolean },
  ) => void;
  onSessionComplete: () => void;
  onToast: (msg: string) => void;
}

export class PracticeView {
  private readonly container: HTMLElement;
  private readonly onLaunchActivity: (
    manifest: CartridgeManifest,
    nodeId: string,
    opts?: { speedRun?: boolean },
  ) => void;
  private readonly onSessionComplete: () => void;
  private readonly onToast: (msg: string) => void;

  private nodes: SyllabusNode[] = [];
  private creatorMode = false;

  // Focus Sprint state (student-friendly DeadDrop)
  private sprintPhase: SprintPhase = 'idle';
  private sprintDurationSec = 15 * 60;
  private sprintRemainingSec = 15 * 60;
  private timerId: number | null = null;
  private recallQs: RecallQuestion[] = [];
  private recallAnswers: Array<number | null> = [null, null];
  private sprintNote = '';

  constructor(options: PracticeViewOptions) {
    this.container = options.container;
    this.onLaunchActivity = options.onLaunchActivity;
    this.onSessionComplete = options.onSessionComplete;
    this.onToast = options.onToast;
    this.render();
  }

  public setData(params: { nodes: SyllabusNode[]; creatorMode: boolean }): void {
    this.nodes = params.nodes;
    this.creatorMode = params.creatorMode;
    this.render();
  }

  public destroy(): void {
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private startSprint(seconds: number): void {
    this.clearTimer();
    this.sprintDurationSec = seconds;
    this.sprintRemainingSec = seconds;
    this.sprintPhase = 'running';
    this.sprintNote = '';

    this.timerId = window.setInterval(() => {
      this.sprintRemainingSec -= 1;
      if (this.sprintRemainingSec <= 0) {
        this.clearTimer();
        this.sprintRemainingSec = 0;
        const start = Math.floor(Math.random() * RECALL_QUESTIONS.length);
        this.recallQs = [
          RECALL_QUESTIONS[start],
          RECALL_QUESTIONS[(start + 1) % RECALL_QUESTIONS.length],
        ];
        this.recallAnswers = [null, null];
        this.sprintPhase = 'recall';
        this.render();
      } else {
        const el = this.container.querySelector('.deaddrop-clock');
        if (el) el.textContent = this.formatClock(this.sprintRemainingSec);
      }
    }, 1000);

    this.render();
  }

  private formatClock(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private submitRecall(): void {
    if (this.recallAnswers[0] === null || this.recallAnswers[1] === null) {
      this.sprintNote = 'Answer both quick questions to finish your focus sprint.';
      this.render();
      return;
    }
    const allRight = this.recallQs.every(
      (q, i) => this.recallAnswers[i] === q.correctIndex,
    );
    if (!allRight) {
      this.sprintNote = 'One answer missed — check your work and try again.';
      this.render();
      return;
    }
    const mins = Math.max(1, Math.round(this.sprintDurationSec / 60));
    profileStore.recordStudySession(mins, 25, 'focus:sprint');
    this.sprintPhase = 'done';
    this.sprintNote = `Great focus! Logged ${mins} min and +25 XP.`;
    this.onToast(this.sprintNote);
    this.onSessionComplete();
    this.render();
  }

  private getNodeForCartridge(cartridgeId: string): SyllabusNode | undefined {
    return this.nodes.find((n) => n.cartridgeId === cartridgeId);
  }

  private renderActivityCard(
    manifest: CartridgeManifest,
    options?: { speedRun?: boolean },
  ): string {
    const meta = getActivityMeta(manifest.id);
    const node = this.getNodeForCartridge(manifest.id);
    const masteryPct =
      node?.state === 'cleared'
        ? Math.min(100, Math.max(40, (node.masteryLevel || 1) * 33))
        : node?.state === 'frontier'
          ? 20
          : 0;

    const dots = [1, 2, 3]
      .map(
        (lvl) =>
          `<span class="difficulty-dot${lvl <= meta.difficulty ? ' is-filled' : ''}"></span>`,
      )
      .join('');

    return `
      <button
        type="button"
        class="practice-card"
        data-practice-id="${escapeHtml(manifest.id)}"
        data-speed-run="${options?.speedRun ? '1' : '0'}"
      >
        <div class="practice-card-top">
          <span class="badge badge-topic">${escapeHtml(meta.subject)}</span>
          <span class="difficulty-dots" aria-label="Difficulty ${meta.difficulty} of 3">${dots}</span>
        </div>
        <div class="practice-card-title">${options?.speedRun ? '⚡ ' : ''}${escapeHtml(meta.title)}</div>
        <p class="practice-card-desc">${escapeHtml(
          options?.speedRun
            ? `Beat the clock in ${meta.title} with quick problem solving.`
            : meta.summary,
        )}</p>
        <div class="practice-card-footer">
          <span style="font-size:12px; color:var(--text-muted);">${meta.estMinutes} min</span>
          <div class="mastery-bar-track" style="flex:1; max-width:96px;" title="${masteryPct}% mastered">
            <div class="mastery-bar-fill" style="width:${masteryPct}%;"></div>
          </div>
        </div>
      </button>
    `;
  }

  private renderFocusSprint(): string {
    return `
      <section class="stat-card" aria-label="Focus Sprint timer" style="gap:12px;">
        <div class="deaddrop-head">
          <div>
            <span class="stat-card-label">Focus Sprint</span>
            <h3 style="margin:2px 0 0; font-size:17px;">Distraction-Free Study Timer</h3>
          </div>
          <span class="badge badge-emerald">Offline</span>
        </div>

        <div class="deaddrop-clock">${this.formatClock(this.sprintRemainingSec)}</div>

        ${
          this.sprintPhase === 'idle' ||
          this.sprintPhase === 'done' ||
          this.sprintPhase === 'interrupted'
            ? `
          <div class="deaddrop-presets">
            <button type="button" class="btn btn-primary" data-sprint-sec="900">15 min</button>
            <button type="button" class="btn btn-primary" data-sprint-sec="1500">25 min</button>
            <button type="button" class="btn btn-primary" data-sprint-sec="2700">45 min</button>
            <button type="button" class="btn btn-secondary" data-sprint-sec="10">10s Quick Test</button>
          </div>`
            : ''
        }

        ${
          this.sprintPhase === 'running'
            ? `
          <p style="margin:0; text-align:center; font-size:13px; color:var(--text-secondary);">
            Stay focused until the timer hits 00:00, then answer 2 quick recall questions.
          </p>
          <button type="button" class="btn btn-secondary" data-sprint-stop>End Early</button>`
            : ''
        }

        ${
          this.sprintPhase === 'recall'
            ? `
          <div class="deaddrop-recall">
            <span class="concept-label">Quick Recall Check</span>
            ${this.recallQs
              .map(
                (q, qi) => `
              <div>
                <p style="margin:0 0 6px; font-size:13px; font-weight:600;">${qi + 1}. ${escapeHtml(q.prompt)}</p>
                <div class="deaddrop-opts">
                  ${q.options
                    .map(
                      (opt, oi) => `
                    <button
                      type="button"
                      class="pill-tab${this.recallAnswers[qi] === oi ? ' is-active' : ''}"
                      data-recall-q="${qi}"
                      data-recall-o="${oi}"
                    >
                      ${escapeHtml(opt)}
                    </button>`,
                    )
                    .join('')}
                </div>
              </div>`,
              )
              .join('')}
            <button type="button" class="btn btn-amber" data-recall-submit>
              Finish &amp; Claim XP
            </button>
          </div>`
            : ''
        }

        ${
          this.sprintNote
            ? `<p style="margin:0; text-align:center; font-size:13px; color:var(--accent-emerald);">${escapeHtml(this.sprintNote)}</p>`
            : ''
        }
      </section>
    `;
  }

  private render(): void {
    const visibleCartridges = STARTER_CARTRIDGES.filter((c) => {
      const meta = getActivityMeta(c.id);
      return this.creatorMode || !meta.creatorOnly;
    });

    const games = visibleCartridges.filter((c) => {
      const cat = getActivityMeta(c.id).category;
      return cat === 'game' || cat === 'lab';
    });

    const drills = visibleCartridges.filter((c) => {
      const cat = getActivityMeta(c.id).category;
      return cat === 'drill' || cat === 'tool';
    });

    const speedRuns = games.slice(0, 3);

    this.container.innerHTML = `
      <div class="scroll-area">
        <div class="page-container">
          <header class="subview-header" style="margin-bottom:4px;">
            <h2 class="subview-title">Practice</h2>
            <p class="subview-subtitle">Interactive games, quick drills, and focused study sprints.</p>
          </header>

          ${this.renderFocusSprint()}

          <section aria-label="Study Games">
            <div class="section-head">
              <h3 class="section-title">Study Games</h3>
              <span class="badge">${games.length}</span>
            </div>
            <div class="practice-grid">
              ${games.map((m) => this.renderActivityCard(m)).join('')}
            </div>
          </section>

          <section aria-label="Quick Drills">
            <div class="section-head">
              <h3 class="section-title">Quick Drills &amp; Tools</h3>
              <span class="badge">${drills.length}</span>
            </div>
            <div class="practice-grid">
              ${drills.map((m) => this.renderActivityCard(m)).join('')}
            </div>
          </section>

          <section aria-label="Speed Runs">
            <div class="section-head">
              <h3 class="section-title">Speed Runs</h3>
              <span class="badge badge-amber">Timed</span>
            </div>
            <div class="practice-grid">
              ${speedRuns.map((m) => this.renderActivityCard(m, { speedRun: true })).join('')}
            </div>
          </section>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-practice-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = (card as HTMLElement).dataset.practiceId;
        const speedRun = (card as HTMLElement).dataset.speedRun === '1';
        const manifest = visibleCartridges.find((c) => c.id === id);
        if (!manifest) return;
        const node = this.getNodeForCartridge(manifest.id);
        this.onLaunchActivity(manifest, node?.id ?? 'n1_sdk_selftest', {
          speedRun,
        });
      });
    });

    this.container.querySelectorAll('[data-sprint-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const secs = Number((btn as HTMLElement).dataset.sprintSec || 900);
        this.startSprint(secs);
      });
    });

    this.container
      .querySelector('[data-sprint-stop]')
      ?.addEventListener('click', () => {
        this.clearTimer();
        this.sprintPhase = 'interrupted';
        this.sprintNote = 'Sprint stopped early. Ready whenever you want to restart.';
        this.render();
      });

    this.container.querySelectorAll('[data-recall-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qi = Number((btn as HTMLElement).dataset.recallQ);
        const oi = Number((btn as HTMLElement).dataset.recallO);
        this.recallAnswers[qi] = oi;
        this.render();
      });
    });

    this.container
      .querySelector('[data-recall-submit]')
      ?.addEventListener('click', () => this.submitRecall());
  }
}
