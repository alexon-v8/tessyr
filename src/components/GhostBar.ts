export class GhostBar {
  private readonly hostEl: HTMLElement;
  private barEl: HTMLElement | null = null;
  private rafId: number | null = null;
  private startPerfMs = 0;
  private penaltyMs = 0;
  private targetTotalMs = 0;
  private penaltyFlashUntil = 0;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  public start(targetTotalMs: number, seed = 'default'): void {
    this.stop();
    this.targetTotalMs = Math.max(500, targetTotalMs);
    this.startPerfMs = performance.now();
    this.penaltyMs = 0;
    this.penaltyFlashUntil = 0;

    const bar = document.createElement('div');
    bar.className = 'ghost-bar';
    bar.innerHTML = `
      <span class="ghost-bar-badge">GHOST PACE · ${seed}</span>
      <span class="ghost-bar-delta is-ahead">0.0s</span>
      <span class="ghost-bar-target">Target ${(this.targetTotalMs / 1000).toFixed(1)}s</span>
      <span class="ghost-bar-penalty"></span>
    `;
    this.hostEl.appendChild(bar);
    this.barEl = bar;

    const tick = () => {
      this.updateDisplay();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public applyPenalty(ms = 5000): void {
    this.penaltyMs += ms;
    this.penaltyFlashUntil = performance.now() + 2200;
    this.updateDisplay();
  }

  private updateDisplay(): void {
    if (!this.barEl) return;
    const elapsed = performance.now() - this.startPerfMs + this.penaltyMs;
    const deltaSec = (elapsed - this.targetTotalMs) / 1000;
    const deltaEl = this.barEl.querySelector('.ghost-bar-delta');
    const penaltyEl = this.barEl.querySelector('.ghost-bar-penalty');

    if (deltaEl) {
      const sign = deltaSec > 0 ? '+' : '';
      deltaEl.textContent = `${sign}${deltaSec.toFixed(1)}s`;
      deltaEl.classList.toggle('is-ahead', deltaSec <= 0);
      deltaEl.classList.toggle('is-behind', deltaSec > 0);
    }

    if (penaltyEl) {
      if (performance.now() < this.penaltyFlashUntil) {
        penaltyEl.textContent = '+5.0s penalty';
        penaltyEl.classList.add('is-flashing');
      } else {
        penaltyEl.textContent =
          this.penaltyMs > 0 ? `(+${(this.penaltyMs / 1000).toFixed(0)}s)` : '';
        penaltyEl.classList.remove('is-flashing');
      }
    }
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }

  public destroy(): void {
    this.stop();
  }
}
