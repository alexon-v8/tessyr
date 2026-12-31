import './styles/theme.css';
import { getCartridgeForNode, STARTER_CARTRIDGES } from './cartridges/registry';
import { BuddyDrawer } from './components/BuddyDrawer';
import { ModelManager } from './components/ModelManager';
import { StudyWrapper } from './components/StudyWrapper';
import { libraryStore } from './state/libraryStore';
import { profileStore, type AppSettings } from './state/profileStore';
import { studyStore, toStudentNode } from './state/studyStore';
import type {
  CartridgeManifest,
  MasteryResult,
  SyllabusNode,
} from './types/tessyr';
import { ForgeView } from './views/Forge';
import { HubsView } from './views/Hubs';
import { LibraryView } from './views/LibraryView';
import { PackHubView } from './views/PackHub';
import { PipeHubView } from './views/PipeHub';
import { PracticeView } from './views/PracticeView';
import { ProfileView, type CreatorToolId } from './views/ProfileView';
import { StudyPathView } from './views/StudyPathView';

type TabKey = 'study' | 'practice' | 'library' | 'profile';

const ICON_STUDY = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
const ICON_PRACTICE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
const ICON_LIBRARY = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/></svg>`;
const ICON_PROFILE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackNodeManifest(node: SyllabusNode): CartridgeManifest {
  const safeTitle = escapeHtml(node.title);
  const minSolveMs = Math.max(1000, node.minSolveMs);

  const entryHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 18px; background: #090e1a; color: #f8fafc; font-family: system-ui, sans-serif; }
    .card { max-width: 560px; margin: 0 auto; padding: 18px; border-radius: 14px; background: #131c31; border: 1px solid #24324f; display: flex; flex-direction: column; gap: 12px; }
    button { padding: 12px 16px; border-radius: 10px; border: 0; background: #38bdf8; color: #090e1a; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0;">${safeTitle}</h2>
    <p style="margin:0;color:#94a3b8;font-size:14px;">Complete this lesson to unlock the next topic on your study path.</p>
    <button id="btn-complete">Mark Lesson Complete</button>
  </div>
  <script>
    (function () {
      window.HubSDK.lifecycle.ready().catch(function () {});
      document.getElementById('btn-complete').addEventListener('click', function () {
        window.HubSDK.mastery.submitAttempt({
          promptHash: 'lesson_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
          elapsedMs: ${minSolveMs + 250},
          difficulty: 1,
          score: 1.0
        }).catch(function () {});
      });
    })();
  </script>
</body>
</html>`;

  return {
    id: node.cartridgeId,
    version: '1.0.0',
    title: node.title,
    hub: node.hub,
    subMode: 'study-game',
    topicTag: node.topicTag,
    permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
    maxBundleBytes: 153600,
    antiCheat: { minSolveMs },
    entryHtml,
  };
}

class TessyrApp {
  private readonly root: HTMLElement;
  private settings: AppSettings;
  private rawNodes: SyllabusNode[] = [];
  private userCartridges: CartridgeManifest[] = [];
  private activeContextTag = 'physics:kinematics';
  private toastTimer: number | null = null;

  private topTitleEl!: HTMLElement;
  private topStreakEl!: HTMLElement;
  private topOnlineEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private creatorOverlayEl!: HTMLElement;

  private studyPathView!: StudyPathView;
  private practiceView!: PracticeView;
  private libraryView!: LibraryView;
  private profileView!: ProfileView;
  private studyWrapper!: StudyWrapper;
  private buddyDrawer!: BuddyDrawer;

  constructor(root: HTMLElement) {
    this.root = root;
    this.settings = profileStore.getSettings();
    document.documentElement.dataset.theme = this.settings.theme;

    this.renderShell();
    this.bindOnlineListeners();
    void this.refreshState();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <header class="app-topbar">
        <div class="hud-brand">
          <div class="hud-logo">T</div>
          <span class="hud-syllabus-title" style="font-size:15px; font-weight:700;">Tessyr</span>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="topbar-chip" data-top-streak>🔥 0</span>
          <span class="topbar-chip" data-top-online>Online</span>
        </div>
      </header>

      <main class="workspace-shell">
        <section class="primary-viewport">
          <div class="tab-panel is-active" data-panel="study"></div>
          <div class="tab-panel" data-panel="practice"></div>
          <div class="tab-panel" data-panel="library"></div>
          <div class="tab-panel" data-panel="profile"></div>
        </section>
      </main>

      <nav class="bottom-nav" aria-label="Main navigation">
        <button type="button" class="nav-tab is-active" data-tab="study">
          <span class="nav-tab-icon">${ICON_STUDY}</span>
          <span>Study</span>
        </button>
        <button type="button" class="nav-tab" data-tab="practice">
          <span class="nav-tab-icon">${ICON_PRACTICE}</span>
          <span>Practice</span>
        </button>
        <button type="button" class="nav-tab" data-tab="library">
          <span class="nav-tab-icon">${ICON_LIBRARY}</span>
          <span>Library</span>
        </button>
        <button type="button" class="nav-tab" data-tab="profile">
          <span class="nav-tab-icon">${ICON_PROFILE}</span>
          <span>Profile</span>
        </button>
      </nav>

      <div class="study-overlay" role="dialog" aria-modal="true" aria-label="Study Session"></div>
      <div class="study-overlay" data-creator-overlay role="dialog" aria-modal="true" aria-label="Creator Studio Tool"></div>
      <div class="toast" role="status" aria-live="polite"></div>
    `;

    this.topTitleEl = this.root.querySelector('.hud-syllabus-title') as HTMLElement;
    this.topStreakEl = this.root.querySelector('[data-top-streak]') as HTMLElement;
    this.topOnlineEl = this.root.querySelector('[data-top-online]') as HTMLElement;
    this.toastEl = this.root.querySelector('.toast') as HTMLElement;
    this.creatorOverlayEl = this.root.querySelector(
      '[data-creator-overlay]',
    ) as HTMLElement;

    const studyPanel = this.root.querySelector('[data-panel="study"]') as HTMLElement;
    const practicePanel = this.root.querySelector('[data-panel="practice"]') as HTMLElement;
    const libraryPanel = this.root.querySelector('[data-panel="library"]') as HTMLElement;
    const profilePanel = this.root.querySelector('[data-panel="profile"]') as HTMLElement;

    this.buddyDrawer = new BuddyDrawer(this.root, {
      getContextTag: () => this.activeContextTag,
      isCreatorMode: () => this.settings.creatorMode,
      onOpenModelManager: () => this.openCreatorTool('models'),
    });

    this.studyWrapper = new StudyWrapper({
      overlayEl: this.root.querySelector('.study-overlay') as HTMLElement,
      onOpenHelp: (contextTag, query) => {
        this.activeContextTag = contextTag;
        this.buddyDrawer.open(contextTag, query);
      },
      onMasteryUpdate: (result) => {
        void this.handleMasteryUpdate(result);
      },
      onSessionComplete: () => {
        void this.refreshState();
        void this.libraryView.refresh();
        void this.profileView.refresh();
      },
      onClose: () => {
        void this.refreshState();
      },
    });

    this.studyPathView = new StudyPathView({
      container: studyPanel,
      onStartLesson: (node, opts) => {
        const manifest = this.resolveNodeManifest(node);
        this.activeContextTag = manifest.topicTag;
        this.buddyDrawer.setContextTag(manifest.topicTag);
        this.studyWrapper.open(manifest, node.id, {
          speedRun: opts?.speedRun,
          onNextTopic: () => {
            const display = this.rawNodes.map((n) =>
              toStudentNode(n, this.settings.creatorMode),
            );
            const next = display.find(
              (n) => n.state === 'frontier' && n.id !== node.id,
            );
            if (next) {
              this.studyWrapper.open(this.resolveNodeManifest(next), next.id);
            } else {
              this.studyWrapper.close();
            }
          },
        });
      },
      onAskHelp: (topicTag, query) => {
        this.activeContextTag = topicTag;
        this.buddyDrawer.open(topicTag, query);
      },
    });

    this.practiceView = new PracticeView({
      container: practicePanel,
      onLaunchActivity: (manifest, nodeId, opts) => {
        this.activeContextTag = manifest.topicTag;
        this.buddyDrawer.setContextTag(manifest.topicTag);
        this.studyWrapper.open(manifest, nodeId, { speedRun: opts?.speedRun });
      },
      onSessionComplete: () => {
        void this.refreshState();
        void this.profileView.refresh();
      },
      onToast: (msg) => this.showToast(msg),
    });

    this.libraryView = new LibraryView({
      container: libraryPanel,
      onPracticeActivity: (manifest, nodeId) => {
        this.activeContextTag = manifest.topicTag;
        this.buddyDrawer.setContextTag(manifest.topicTag);
        this.studyWrapper.open(manifest, nodeId);
      },
      onToast: (msg) => this.showToast(msg),
    });

    this.profileView = new ProfileView({
      container: profilePanel,
      onSettingsChanged: (nextSettings) => {
        this.settings = nextSettings;
        document.documentElement.dataset.theme = nextSettings.theme;
        this.buddyDrawer.setCreatorMode(nextSettings.creatorMode);
        void this.refreshState();
      },
      onOpenCreatorTool: (tool) => this.openCreatorTool(tool),
      onToast: (msg) => this.showToast(msg),
    });

    this.root.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as TabKey | undefined;
        if (tab) this.switchTab(tab);
      });
    });

    this.updateOnlineStatus();
  }

  private resolveNodeManifest(node: SyllabusNode): CartridgeManifest {
    return (
      getCartridgeForNode(node.cartridgeId) ??
      this.userCartridges.find((u) => u.id === node.cartridgeId) ??
      buildFallbackNodeManifest(node)
    );
  }

  private openCreatorTool(tool: CreatorToolId): void {
    if (tool === 'selftest') {
      const selftest = getCartridgeForNode('devteam.sdk-selftest');
      if (selftest) {
        this.studyWrapper.openRaw(selftest, 'n1_sdk_selftest');
      }
      return;
    }

    const titles: Record<Exclude<CreatorToolId, 'selftest'>, string> = {
      forge: 'Forge Editor',
      pipehub: 'PipeHub Macro Runner',
      packhub: 'PackHub Syllabus Packs',
      models: 'Local Model Manager',
      hubs: 'Hubs Browser',
    };

    this.creatorOverlayEl.innerHTML = `
      <div class="study-step-header">
        <button type="button" class="study-float-pill" data-close-creator aria-label="Close">✕</button>
        <strong style="font-size:15px;">${escapeHtml(titles[tool])}</strong>
        <span style="width:38px;"></span>
      </div>
      <div class="study-step-scroll">
        <div class="page-container" data-creator-mount style="max-width:960px;"></div>
      </div>
    `;
    this.creatorOverlayEl.classList.add('is-open');

    this.creatorOverlayEl
      .querySelector('[data-close-creator]')
      ?.addEventListener('click', () => {
        this.creatorOverlayEl.classList.remove('is-open');
        this.creatorOverlayEl.innerHTML = '';
        void this.refreshState();
      });

    const mount = this.creatorOverlayEl.querySelector(
      '[data-creator-mount]',
    ) as HTMLElement;

    if (tool === 'forge') {
      new ForgeView({
        container: mount,
        onSaved: () => void this.refreshState(),
        onToast: (msg) => this.showToast(msg),
      });
    } else if (tool === 'pipehub') {
      new PipeHubView({
        container: mount,
        onRunMacro: (steps) => {
          this.creatorOverlayEl.classList.remove('is-open');
          this.runPipeMacroChain(steps, 0, undefined);
        },
        onToast: (msg) => this.showToast(msg),
      });
    } else if (tool === 'packhub') {
      new PackHubView({
        container: mount,
        onSyllabusActivated: () => void this.refreshState(),
        onToast: (msg) => this.showToast(msg),
      });
    } else if (tool === 'models') {
      new ModelManager(mount);
    } else if (tool === 'hubs') {
      const hv = new HubsView({
        container: mount,
        onLaunchCartridge: (manifest, nodeId) => {
          this.creatorOverlayEl.classList.remove('is-open');
          this.studyWrapper.openRaw(manifest, nodeId);
        },
        onRunPipeMacro: (steps) => {
          this.creatorOverlayEl.classList.remove('is-open');
          this.runPipeMacroChain(steps, 0, undefined);
        },
        onSyllabusActivated: () => void this.refreshState(),
        onVaultUpdate: () => void this.profileView.refresh(),
        onToast: (msg) => this.showToast(msg),
      });
      hv.setData(this.rawNodes, this.userCartridges);
    }
  }

  private runPipeMacroChain(
    steps: CartridgeManifest[],
    index: number,
    pipeInput: { mimeType: string; data: unknown } | undefined,
  ): void {
    const manifest = steps[index] ?? STARTER_CARTRIDGES[0];
    if (!manifest) return;
    this.studyWrapper.openRaw(manifest, 'n1_sdk_selftest', {
      pipeInput,
      onPipeEmit: (payload) => {
        const nextIdx = index + 1;
        if (nextIdx < steps.length) {
          this.runPipeMacroChain(steps, nextIdx, payload);
        } else {
          this.showToast('Macro finished.');
        }
      },
    });
  }

  private bindOnlineListeners(): void {
    window.addEventListener('online', () => this.updateOnlineStatus());
    window.addEventListener('offline', () => this.updateOnlineStatus());
  }

  private updateOnlineStatus(): void {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.topOnlineEl.textContent = online ? 'Online' : 'Offline';
    this.topOnlineEl.classList.toggle('is-offline', !online);
  }

  private switchTab(tab: TabKey): void {
    this.root.querySelectorAll('.nav-tab').forEach((el) => {
      el.classList.toggle('is-active', (el as HTMLElement).dataset.tab === tab);
    });
    this.root.querySelectorAll('.tab-panel').forEach((el) => {
      el.classList.toggle('is-active', (el as HTMLElement).dataset.panel === tab);
    });
    if (tab === 'library') {
      void this.libraryView.refresh();
    } else if (tab === 'profile') {
      void this.profileView.refresh();
    }
  }

  private async handleMasteryUpdate(result: MasteryResult): Promise<void> {
    await this.refreshState();
    void this.profileView.refresh();
    if (result.accepted) {
      if (result.unlockedNodes.length > 0) {
        this.showToast('New lesson unlocked on your study path!');
      } else {
        this.showToast('Progress saved!');
      }
    }
  }

  private async refreshState(): Promise<void> {
    const [state, userCarts] = await Promise.all([
      studyStore.getSyllabusState(),
      libraryStore.listUserCartridges().catch(() => [] as CartridgeManifest[]),
    ]);
    this.rawNodes = state.nodes;
    this.userCartridges = userCarts;

    const stats = profileStore.getStudyStats();
    this.topTitleEl.textContent = this.settings.creatorMode
      ? `${state.syllabusTitle} · Creator`
      : 'Tessyr';
    this.topStreakEl.textContent = `🔥 ${stats.streakDays}`;

    this.studyPathView.setData({
      nodes: state.nodes,
      creatorMode: this.settings.creatorMode,
      stats,
      dailyGoalMinutes: this.settings.dailyGoalMinutes,
    });

    this.practiceView.setData({
      nodes: state.nodes,
      creatorMode: this.settings.creatorMode,
    });
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 3200);
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new TessyrApp(appRoot);
}
