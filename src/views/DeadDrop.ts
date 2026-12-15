import backend from '../bridge/backend';

interface TrapQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
}

const TRAP_PACK_01: TrapQuestion[] = [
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

type SprintPhase = 'idle' | 'running' | 'aborted' | 'recall' | 'completed';

export interface DeadDropOptions {
  container: HTMLElement;
  onVaultUpdate?: () => void;
  onToast?: (msg: string) => void;
}

export class DeadDrop {
  private readonly container: HTMLElement;
  private readonly onVaultUpdate?: () => void;
  private readonly onToast?: (msg: string) => void;

  private durationSec = 15 * 60;
  private remainingSec = 15 * 60;
  private phase: SprintPhase = 'idle';
  private timerId: number | null = null;
  private mode: 'solo' | 'lan-coop' = 'solo';
  private abortReason = '';
  private recallQuestions: TrapQuestion[] = [];
  private recallAnswers: Array<number | null> = [null, null];
  private statusMsg = '';

  private readonly boundVisHandler: () => void;
  private readonly boundBlurHandler: () => void;

  constructor(options: DeadDropOptions) {
    this.container = options.container;
    this.onVaultUpdate = options.onVaultUpdate;
    this.onToast = options.onToast;

    this.boundVisHandler = () => {
      if (this.phase === 'running' && document.visibilityState === 'hidden') {
        this.triggerSealBreak('Tab/app hidden (visibilityState=hidden)');
      }
    };
    this.boundBlurHandler = () => {
      if (this.phase === 'running') {
        this.triggerSealBreak('Window lost focus (blur)');
      }
    };

    document.addEventListener('visibilitychange', this.boundVisHandler);
    window.addEventListener('blur', this.boundBlurHandler);
    this.render();
  }

  public destroy(): void {
    this.clearTimer();
    document.removeEventListener('visibilitychange', this.boundVisHandler);
    window.removeEventListener('blur', this.boundBlurHandler);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private startSprint(seconds: number): void {
    this.clearTimer();
    this.durationSec = seconds;
    this.remainingSec = seconds;
    this.phase = 'running';
    this.abortReason = '';
    this.statusMsg = '';

    this.timerId = window.setInterval(() => {
      this.remainingSec -= 1;
      if (this.remainingSec <= 0) {
        this.clearTimer();
        this.remainingSec = 0;
        this.enterRecallCheck();
      } else {
        this.renderTimerOnly();
      }
    }, 1000);

    this.render();
  }

  private triggerSealBreak(reason: string): void {
    this.clearTimer();
    this.phase = 'aborted';
    this.abortReason = reason;
    this.statusMsg = `Squad seal broken: ${reason}`;
    if (this.mode === 'lan-coop') {
      void backend.lanBroadcast(
        JSON.stringify({ type: 'dead_drop_abort', reason }),
      );
    }
    this.onToast?.(`Dead-Drop aborted: ${reason}`);
    this.render();
  }

  private enterRecallCheck(): void {
    const startIdx = Math.floor(Math.random() * TRAP_PACK_01.length);
    this.recallQuestions = [
      TRAP_PACK_01[startIdx],
      TRAP_PACK_01[(startIdx + 1) % TRAP_PACK_01.length],
    ];
    this.recallAnswers = [null, null];
    this.phase = 'recall';
    this.render();
  }

  private async submitRecall(): Promise<void> {
    if (this.recallAnswers[0] === null || this.recallAnswers[1] === null) {
      this.statusMsg = 'Answer both Trap-Pack 01 questions to unlock the raid reward.';
      this.render();
      return;
    }

    const allCorrect = this.recallQuestions.every(
      (q, idx) => this.recallAnswers[idx] === q.correctIndex,
    );

    if (!allCorrect) {
      this.statusMsg = 'Trap-Pack 01 recall check failed. Try again to mint proof!';
      this.render();
      return;
    }

    try {
      const res = await backend.submitMasteryAttempt({
        nodeId: 'n1_sdk_selftest',
        cartridgeId: 'devteam.dead-drop',
        promptHash: `deaddrop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        elapsedMs: Math.max(1500, this.durationSec * 1000),
        difficulty: 2,
        score: 1.0,
        sessionId: `deaddrop_${Date.now()}`,
      });
      this.phase = 'completed';
      this.statusMsg = res.accepted
        ? 'Focus proof minted to Receipt-Vault (+5 Break-Room credits)!'
        : res.message;
      this.onVaultUpdate?.();
      this.onToast?.(this.statusMsg);
    } catch (err) {
      this.statusMsg = err instanceof Error ? err.message : String(err);
    }
    this.render();
  }

  private formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private renderTimerOnly(): void {
    const clockEl = this.container.querySelector('.deaddrop-clock');
    if (clockEl) {
      clockEl.textContent = this.formatTime(this.remainingSec);
    }
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="stat-card deaddrop-card">
        <div class="deaddrop-head">
          <div>
            <span class="stat-card-label">DEAD-DROP FOCUS LOCK-IN</span>
            <h3 style="margin: 2px 0 0; font-size: 16px;">Zero-Distraction Sprint</h3>
          </div>
          <div class="deaddrop-mode-toggle">
            <button type="button" class="hub-filter-pill${this.mode === 'solo' ? ' is-active' : ''}" data-dd-mode="solo">Solo</button>
            <button type="button" class="hub-filter-pill${this.mode === 'lan-coop' ? ' is-active' : ''}" data-dd-mode="lan-coop">LAN Co-op</button>
          </div>
        </div>

        <div class="deaddrop-clock">${this.formatTime(this.remainingSec)}</div>

        ${
          this.phase === 'idle' || this.phase === 'aborted' || this.phase === 'completed'
            ? `
          <div class="deaddrop-presets">
            <button type="button" class="btn btn-secondary" data-dd-start="10">Test 10s Sprint</button>
            <button type="button" class="btn btn-primary" data-dd-start="900">15m Focus</button>
            <button type="button" class="btn btn-primary" data-dd-start="1500">25m Focus</button>
            <button type="button" class="btn btn-primary" data-dd-start="2700">45m Deep</button>
          </div>
        `
            : ''
        }

        ${
          this.phase === 'running'
            ? `
          <div class="integrity-banner is-pass" style="border-color: rgba(56,189,248,0.45); color: var(--accent-cyan); background: rgba(56,189,248,0.08);">
            <strong>SEAL ACTIVE</strong>
            <span>Stay in Tessyr until the timer hits 00:00. Switching tabs or blurring breaks the seal.</span>
          </div>
          <button type="button" class="btn btn-danger" data-dd-abort>Abort Sprint</button>
        `
            : ''
        }

        ${
          this.phase === 'aborted'
            ? `
          <div class="integrity-banner is-tampered">
            <strong>SEAL BROKEN</strong>
            <span>${this.abortReason}</span>
          </div>
        `
            : ''
        }

        ${
          this.phase === 'recall'
            ? `
          <div class="deaddrop-recall">
            <span class="buddy-section-label">TRAP-PACK 01 · PROCEDURAL RECALL CHECK</span>
            ${this.recallQuestions
              .map(
                (q, qi) => `
              <div class="deaddrop-q">
                <p style="margin: 0 0 6px; font-size: 13px;">${qi + 1}. ${q.prompt}</p>
                <div class="deaddrop-opts">
                  ${q.options
                    .map(
                      (opt, oi) => `
                    <button type="button" class="hub-filter-pill${this.recallAnswers[qi] === oi ? ' is-active' : ''}" data-q="${qi}" data-o="${oi}">
                      ${opt}
                    </button>`,
                    )
                    .join('')}
                </div>
              </div>`,
              )
              .join('')}
            <button type="button" class="btn btn-amber" data-dd-submit-recall>Unlock Raid Reward &amp; Mint Proof</button>
          </div>
        `
            : ''
        }

        ${
          this.statusMsg
            ? `<p class="stat-card-note" style="color: var(--accent-amber); margin: 0;">${this.statusMsg}</p>`
            : ''
        }
      </div>
    `;

    this.container.querySelectorAll('[data-dd-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = (btn as HTMLElement).dataset.ddMode as 'solo' | 'lan-coop';
        this.render();
      });
    });

    this.container.querySelectorAll('[data-dd-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const secs = Number((btn as HTMLElement).dataset.ddStart || 900);
        this.startSprint(secs);
      });
    });

    this.container
      .querySelector('[data-dd-abort]')
      ?.addEventListener('click', () => {
        this.triggerSealBreak('Manual abort');
      });

    this.container.querySelectorAll('[data-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qi = Number((btn as HTMLElement).dataset.q);
        const oi = Number((btn as HTMLElement).dataset.o);
        this.recallAnswers[qi] = oi;
        this.render();
      });
    });

    this.container
      .querySelector('[data-dd-submit-recall]')
      ?.addEventListener('click', () => {
        void this.submitRecall();
      });
  }
}
