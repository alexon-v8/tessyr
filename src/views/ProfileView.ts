import {
  profileStore,
  type AppSettings,
  type StudyStats,
} from '../state/profileStore';
import type { IntegrityReport, VaultState } from '../types/tessyr';
import {
  formatDna,
  parseDna,
  renderDnaAvatar,
  type DnaParts,
} from '../utils/dnaAvatar';

export type CreatorToolId =
  | 'forge'
  | 'pipehub'
  | 'packhub'
  | 'models'
  | 'hubs'
  | 'selftest';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ProfileViewOptions {
  container: HTMLElement;
  onSettingsChanged: (settings: AppSettings) => void;
  onOpenCreatorTool: (tool: CreatorToolId) => void;
  onToast: (msg: string) => void;
}

export class ProfileView {
  private readonly container: HTMLElement;
  private readonly onSettingsChanged: (settings: AppSettings) => void;
  private readonly onOpenCreatorTool: (tool: CreatorToolId) => void;
  private readonly onToast: (msg: string) => void;

  private settings: AppSettings = profileStore.getSettings();
  private stats: StudyStats = profileStore.getStudyStats();
  private vault: VaultState | null = null;
  private integrity: IntegrityReport | null = null;
  private avatarEditorOpen = false;
  private showTechProof = false;

  constructor(options: ProfileViewOptions) {
    this.container = options.container;
    this.onSettingsChanged = options.onSettingsChanged;
    this.onOpenCreatorTool = options.onOpenCreatorTool;
    this.onToast = options.onToast;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    this.settings = profileStore.getSettings();
    this.stats = profileStore.getStudyStats();
    try {
      const [vault, integrity] = await Promise.all([
        profileStore.getVaultState(),
        profileStore.verifyMerkleChain(),
      ]);
      this.vault = vault;
      this.integrity = integrity;
    } catch {
      this.integrity = null;
    }
    this.render();
  }

  private async updateDna(parts: DnaParts): Promise<void> {
    const dna = formatDna(parts);
    await profileStore.setAvatarDna(dna);
    if (this.vault) {
      this.vault.avatarDna = dna;
    }
    this.render();
  }

  private renderWeeklyChart(): string {
    const data =
      this.stats.weeklyMinutes.length === 7
        ? this.stats.weeklyMinutes
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({
            day,
            minutes: 0,
          }));
    const maxVal = Math.max(20, ...data.map((d) => d.minutes));
    const width = 320;
    const height = 112;
    const barW = 28;
    const gap = (width - barW * 7) / 6;

    const bars = data
      .map((d, i) => {
        const x = i * (barW + gap);
        const h = Math.max(4, Math.round((d.minutes / maxVal) * 70));
        const y = 84 - h;
        const active = d.minutes > 0 ? ' is-today' : '';
        return `
          <rect class="weekly-bar${active}" x="${x.toFixed(1)}" y="${y}" width="${barW}" height="${h}" rx="6" />
          <text class="weekly-day-label" x="${(x + barW / 2).toFixed(1)}" y="102" text-anchor="middle">${escapeHtml(d.day)}</text>
        `;
      })
      .join('');

    return `
      <section class="weekly-chart-card" aria-label="Weekly study minutes">
        <div class="section-head" style="margin-bottom:8px;">
          <h3 class="section-title">Weekly Study Chart</h3>
          <span class="badge">${this.stats.todayMinutes} min today</span>
        </div>
        <svg class="weekly-chart-svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}">
          ${bars}
        </svg>
      </section>
    `;
  }

  private renderCreatorStudio(): string {
    if (!this.settings.creatorMode) return '';
    const tools: Array<{ id: CreatorToolId; title: string; desc: string }> = [
      { id: 'forge', title: 'Forge Editor', desc: 'Build & lint custom cartridges' },
      { id: 'pipehub', title: 'PipeHub', desc: 'Chain activity macros together' },
      { id: 'packhub', title: 'PackHub', desc: 'Fork & share syllabus packs' },
      { id: 'models', title: 'Model Manager', desc: 'Local AI weights & RAM telemetry' },
      { id: 'hubs', title: 'Hubs Browser', desc: 'Registry, LAN rooms & reference tools' },
      { id: 'selftest', title: 'SDK Self-Test', desc: 'Verify lifecycle, KV & mastery' },
    ];

    return `
      <section class="settings-card" aria-label="Creator Studio">
        <div class="section-head">
          <h3 class="section-title">Creator Studio</h3>
          <span class="badge badge-amber">Developer Tools</span>
        </div>
        <div class="creator-studio-grid">
          ${tools
            .map(
              (t) => `
            <button type="button" class="creator-tool-card" data-creator-tool="${t.id}">
              <strong>${escapeHtml(t.title)}</strong>
              <span style="font-size:12px; color:var(--text-muted);">${escapeHtml(t.desc)}</span>
            </button>`,
            )
            .join('')}
        </div>
      </section>
    `;
  }

  private render(): void {
    const avatarDna = this.vault?.avatarDna || 'v1:bg04:sh02:ey05:ac01:rm03';
    const dnaParts = parseDna(avatarDna);
    const totalWeeklyMinutes = this.stats.weeklyMinutes.reduce(
      (sum, d) => sum + d.minutes,
      0,
    );
    const xpInLevel = this.stats.xp % 100;
    const isVerified = this.integrity?.status === 'PASS';

    const sliderConfigs: Array<{ key: keyof DnaParts; label: string }> = [
      { key: 'bg', label: 'Backdrop' },
      { key: 'sh', label: 'Shape' },
      { key: 'ey', label: 'Eyes' },
      { key: 'ac', label: 'Accent' },
      { key: 'rm', label: 'Frame' },
    ];

    this.container.innerHTML = `
      <div class="scroll-area">
        <div class="page-container">
          <section class="profile-hero" aria-label="Student profile">
            <div class="profile-avatar">${renderDnaAvatar(avatarDna, 72)}</div>
            <div class="profile-hero-info">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <h2 class="profile-name">Level ${this.stats.level} Learner</h2>
                <button type="button" class="btn btn-secondary btn-sm" data-toggle-avatar>
                  ${this.avatarEditorOpen ? 'Done' : 'Customize'}
                </button>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                <span class="badge badge-amber">🔥 ${this.stats.streakDays} day streak</span>
                <span class="badge badge-cyan">${this.stats.xp} XP</span>
              </div>
              <div class="mastery-bar-track" style="margin-top:8px;" title="${xpInLevel}/100 XP to next level">
                <div class="mastery-bar-fill" style="width:${xpInLevel}%;"></div>
              </div>
            </div>
          </section>

          ${
            this.avatarEditorOpen
              ? `
            <section class="settings-card" aria-label="Avatar customizer">
              <div class="vault-dna-controls">
                ${sliderConfigs
                  .map(
                    (c) => `
                  <label class="dna-control-row">
                    <span>${c.label}</span>
                    <input type="range" min="0" max="7" step="1" value="${dnaParts[c.key]}" data-dna-slider="${c.key}" />
                    <code>${dnaParts[c.key]}</code>
                  </label>`,
                  )
                  .join('')}
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-randomize-avatar>
                Shuffle Look
              </button>
            </section>`
              : ''
          }

          <div class="profile-stats-row">
            <div class="mini-stat-card">
              <span class="mini-stat-val">${totalWeeklyMinutes}m</span>
              <span class="mini-stat-label">This week</span>
            </div>
            <div class="mini-stat-card">
              <span class="mini-stat-val">${this.stats.topicsMastered}</span>
              <span class="mini-stat-label">Topics mastered</span>
            </div>
            <div class="mini-stat-card">
              <span class="mini-stat-val">${this.stats.streakDays}</span>
              <span class="mini-stat-label">Day streak</span>
            </div>
          </div>

          ${this.renderWeeklyChart()}

          <section class="parent-summary-card" aria-label="Parent Summary">
            <div class="section-head" style="margin-bottom:6px;">
              <div>
                <h3 class="section-title">Parent Summary</h3>
                <p style="margin:2px 0 0; font-size:12px; color:var(--text-muted);">
                  Verified record of completed study sessions
                </p>
              </div>
              <span class="badge ${isVerified ? 'badge-emerald' : 'badge-amber'}">
                ${isVerified ? '✓ Verified' : 'Checking…'}
              </span>
            </div>
            <p style="margin:0; font-size:14px; color:var(--text-secondary); line-height:1.45;">
              ${totalWeeklyMinutes} ${totalWeeklyMinutes === 1 ? 'minute' : 'minutes'} focused this week across ${this.stats.topicsMastered} mastered ${this.stats.topicsMastered === 1 ? 'topic' : 'topics'}.
              All saved progress is stored privately on this device.
            </p>
            <div style="margin-top:8px;">
              <button type="button" class="btn btn-ghost btn-sm" data-toggle-tech-proof>
                ${this.showTechProof ? 'Hide technical proof' : 'Show technical proof'}
              </button>
              ${
                this.showTechProof && this.vault
                  ? `
                <pre class="vault-mono-block" style="margin-top:8px;">Status: ${this.integrity?.status ?? 'UNKNOWN'}
Receipts: ${this.vault.receiptCount}
Root: ${escapeHtml(this.vault.merkleRoot)}</pre>`
                  : ''
              }
            </div>
          </section>

          <section class="settings-card" aria-label="Settings">
            <h3 class="section-title">Settings</h3>

            <div class="settings-row">
              <div class="settings-label-wrap">
                <span class="settings-label">Light Mode</span>
                <span class="settings-desc">Switch between Dark Obsidian and crisp Light theme</span>
              </div>
              <label class="switch">
                <input type="checkbox" data-setting-theme ${this.settings.theme === 'light' ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="settings-row" style="flex-direction:column; align-items:stretch; gap:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="settings-label">Daily Study Goal</span>
                <span class="badge badge-cyan" data-goal-label>${this.settings.dailyGoalMinutes} min</span>
              </div>
              <input
                type="range"
                min="15"
                max="90"
                step="5"
                value="${this.settings.dailyGoalMinutes}"
                data-setting-goal
                aria-label="Daily study goal in minutes"
              />
            </div>

            <div class="settings-row">
              <div class="settings-label-wrap">
                <span class="settings-label">Smart Help</span>
                <span class="settings-desc">Hints and formulas available without internet</span>
              </div>
              <span class="badge badge-emerald">Offline Ready</span>
            </div>

            <div class="settings-row">
              <div class="settings-label-wrap">
                <span class="settings-label">Creator Mode</span>
                <span class="settings-desc">Show advanced authoring and diagnostic tools</span>
              </div>
              <label class="switch">
                <input type="checkbox" data-setting-creator ${this.settings.creatorMode ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>
          </section>

          ${this.renderCreatorStudio()}
        </div>
      </div>
    `;

    this.container
      .querySelector('[data-toggle-avatar]')
      ?.addEventListener('click', () => {
        this.avatarEditorOpen = !this.avatarEditorOpen;
        this.render();
      });

    this.container.querySelectorAll('[data-dna-slider]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = (input as HTMLInputElement).dataset.dnaSlider as keyof DnaParts;
        const val = Number((input as HTMLInputElement).value);
        void this.updateDna({ ...dnaParts, [key]: val });
      });
    });

    this.container
      .querySelector('[data-randomize-avatar]')
      ?.addEventListener('click', () => {
        const r = () => Math.floor(Math.random() * 8);
        void this.updateDna({ bg: r(), sh: r(), ey: r(), ac: r(), rm: r() });
      });

    this.container
      .querySelector('[data-toggle-tech-proof]')
      ?.addEventListener('click', () => {
        this.showTechProof = !this.showTechProof;
        this.render();
      });

    this.container
      .querySelector('[data-setting-theme]')
      ?.addEventListener('change', (e) => {
        const light = (e.target as HTMLInputElement).checked;
        const next = profileStore.updateSettings({
          theme: light ? 'light' : 'dark',
        });
        this.settings = next;
        document.documentElement.dataset.theme = next.theme;
        this.onSettingsChanged(next);
        this.onToast(`Switched to ${next.theme === 'light' ? 'Light' : 'Dark'} mode`);
      });

    const goalSlider = this.container.querySelector(
      '[data-setting-goal]',
    ) as HTMLInputElement | null;
    goalSlider?.addEventListener('input', () => {
      const val = Number(goalSlider.value);
      const label = this.container.querySelector('[data-goal-label]');
      if (label) label.textContent = `${val} min`;
    });
    goalSlider?.addEventListener('change', () => {
      const val = Number(goalSlider.value);
      const next = profileStore.updateSettings({ dailyGoalMinutes: val });
      this.settings = next;
      this.onSettingsChanged(next);
      this.onToast(`Daily goal set to ${val} min`);
    });

    this.container
      .querySelector('[data-setting-creator]')
      ?.addEventListener('change', (e) => {
        const enabled = (e.target as HTMLInputElement).checked;
        const next = profileStore.updateSettings({ creatorMode: enabled });
        this.settings = next;
        this.onSettingsChanged(next);
        this.onToast(enabled ? 'Creator Mode enabled' : 'Creator Mode turned off');
        this.render();
      });

    this.container.querySelectorAll('[data-creator-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tool = (btn as HTMLElement).dataset.creatorTool as CreatorToolId;
        this.onOpenCreatorTool(tool);
      });
    });
  }
}
