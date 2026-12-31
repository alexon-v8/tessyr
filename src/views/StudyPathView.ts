import { getActivityMeta } from '../data/concepts';
import type { StudyStats } from '../state/profileStore';
import { toStudentNode } from '../state/studyStore';
import type { SyllabusNode } from '../types/tessyr';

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

interface ChapterGroup {
  id: string;
  title: string;
  subtitle: string;
  nodes: SyllabusNode[];
}

function assignChapter(node: SyllabusNode): string {
  const tag = node.topicTag.toLowerCase();
  if (
    tag.includes('kinematics') ||
    tag.includes('vector') ||
    tag.includes('energy') ||
    tag.includes('force') ||
    tag.includes('motion')
  ) {
    return 'ch1';
  }
  if (
    tag.includes('algebra') ||
    tag.includes('optics') ||
    tag.includes('wave') ||
    tag.includes('chem') ||
    tag.includes('stoich') ||
    tag.includes('chrono')
  ) {
    return 'ch2';
  }
  return 'ch3';
}

function groupIntoChapters(nodes: SyllabusNode[]): ChapterGroup[] {
  const buckets: Record<string, SyllabusNode[]> = { ch1: [], ch2: [], ch3: [] };
  for (const n of nodes) {
    buckets[assignChapter(n)].push(n);
  }
  const chapters: ChapterGroup[] = [
    {
      id: 'ch1',
      title: 'Chapter 1 · Motion & Forces',
      subtitle: 'Vectors, kinematics, and energy essentials',
      nodes: buckets.ch1,
    },
    {
      id: 'ch2',
      title: 'Chapter 2 · Algebra & Waves',
      subtitle: 'Equations, light rays, and problem patterns',
      nodes: buckets.ch2,
    },
    {
      id: 'ch3',
      title: 'Chapter 3 · Circuits & Logic',
      subtitle: 'DC circuits, digital gates, and focus labs',
      nodes: buckets.ch3,
    },
  ];
  return chapters.filter((c) => c.nodes.length > 0);
}

export interface StudyPathViewOptions {
  container: HTMLElement;
  onStartLesson: (node: SyllabusNode, opts?: { speedRun?: boolean }) => void;
  onAskHelp: (topicTag: string, query?: string) => void;
}

export class StudyPathView {
  private readonly container: HTMLElement;
  private readonly onStartLesson: (
    node: SyllabusNode,
    opts?: { speedRun?: boolean },
  ) => void;
  private readonly onAskHelp: (topicTag: string, query?: string) => void;

  private rawNodes: SyllabusNode[] = [];
  private creatorMode = false;
  private stats: StudyStats = {
    streakDays: 0,
    xp: 0,
    level: 1,
    todayMinutes: 0,
    weeklyMinutes: [],
    topicsMastered: 0,
  };
  private dailyGoalMinutes = 30;
  private selectedSubject = 'All';
  private activeSheetNode: SyllabusNode | null = null;

  constructor(options: StudyPathViewOptions) {
    this.container = options.container;
    this.onStartLesson = options.onStartLesson;
    this.onAskHelp = options.onAskHelp;
  }

  public setData(params: {
    nodes: SyllabusNode[];
    creatorMode: boolean;
    stats: StudyStats;
    dailyGoalMinutes: number;
  }): void {
    this.rawNodes = params.nodes;
    this.creatorMode = params.creatorMode;
    this.stats = params.stats;
    this.dailyGoalMinutes = Math.max(15, params.dailyGoalMinutes || 30);

    if (this.activeSheetNode) {
      const updated = params.nodes.find((n) => n.id === this.activeSheetNode?.id);
      this.activeSheetNode = updated ? toStudentNode(updated, this.creatorMode) : null;
    }

    this.render();
  }

  private getDisplayNodes(): SyllabusNode[] {
    return this.rawNodes.map((n) => toStudentNode(n, this.creatorMode));
  }

  private getResumeNode(nodes: SyllabusNode[]): SyllabusNode | null {
    return (
      nodes.find((n) => n.state === 'frontier') ??
      nodes.find((n) => n.state === 'cleared') ??
      nodes[0] ??
      null
    );
  }

  private renderGoalRing(): string {
    const goal = Math.max(1, this.dailyGoalMinutes);
    const done = Math.max(0, this.stats.todayMinutes);
    const ratio = Math.min(1, done / goal);
    const r = 34;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - ratio);

    return `
      <div class="goal-ring-wrap" aria-label="Daily goal progress">
        <svg class="goal-ring-svg" width="84" height="84" viewBox="0 0 84 84">
          <circle class="goal-ring-track" cx="42" cy="42" r="${r}" stroke-width="7" fill="none" />
          <circle
            class="goal-ring-fill"
            cx="42"
            cy="42"
            r="${r}"
            stroke-width="7"
            fill="none"
            stroke-dasharray="${circ.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
          />
        </svg>
        <div class="goal-ring-label">
          <span class="goal-ring-val">${done}/${goal}</span>
          <span class="goal-ring-sub">min</span>
        </div>
      </div>
    `;
  }

  private renderNodeCard(node: SyllabusNode, index: number): string {
    const meta = getActivityMeta(node.cartridgeId);
    const stateClass =
      node.state === 'cleared'
        ? 'is-mastered'
        : node.state === 'frontier'
          ? 'is-ready'
          : 'is-locked';
    const statusLabel =
      node.state === 'cleared'
        ? 'Mastered'
        : node.state === 'frontier'
          ? 'Ready'
          : 'Locked';
    const orbIcon =
      node.state === 'cleared' ? '✓' : node.state === 'frontier' ? '▶' : '🔒';
    const starsCount =
      node.state === 'cleared' ? Math.max(1, Math.min(3, node.masteryLevel || 3)) : 0;
    const stars =
      node.state === 'cleared'
        ? '★'.repeat(starsCount) + '☆'.repeat(3 - starsCount)
        : '';

    const connector =
      index > 0
        ? `
      <div class="chapter-connector" aria-hidden="true">
        <svg class="chapter-path-svg" viewBox="0 0 60 28" width="60" height="28">
          <path
            d="M 30 0 C 30 14, ${index % 2 === 0 ? '48' : '12'} 14, 30 28"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-dasharray="${node.state === 'fogged' ? '4 4' : 'none'}"
          />
        </svg>
      </div>`
        : '';

    return `
      ${connector}
      <button type="button" class="path-node ${stateClass}" data-node-id="${escapeHtml(node.id)}">
        <div class="path-node-row">
          <div class="path-node-orb">${orbIcon}</div>
          <div class="path-node-info">
            <div class="path-node-title">${escapeHtml(node.title)}</div>
            <div class="path-node-sub">
              <span>${escapeHtml(meta.subject)}</span>
              <span>·</span>
              <span>${meta.estMinutes} min</span>
              <span>·</span>
              <span>${statusLabel}</span>
            </div>
          </div>
          ${stars ? `<div class="path-node-stars" aria-label="${starsCount} of 3 stars">${stars}</div>` : ''}
        </div>
      </button>
    `;
  }

  private renderSheet(): string {
    const node = this.activeSheetNode;
    if (!node) return '';
    const meta = getActivityMeta(node.cartridgeId);
    const isLocked = node.state === 'fogged';
    const statusBadge =
      node.state === 'cleared'
        ? '<span class="badge badge-emerald">Mastered</span>'
        : node.state === 'frontier'
          ? '<span class="badge badge-cyan">Ready to play</span>'
          : '<span class="badge">Locked</span>';

    return `
      <div class="sheet-backdrop is-open" data-study-sheet-close></div>
      <aside class="bottom-sheet is-open" aria-label="Lesson details">
        <div class="sheet-handle"></div>
        <div class="buddy-drawer-title-row" style="margin-bottom: 10px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-topic">${escapeHtml(meta.subject)}</span>
            ${statusBadge}
          </div>
          <button type="button" class="topbar-icon-btn" data-study-sheet-close aria-label="Close">✕</button>
        </div>

        <h3 style="margin:0 0 6px; font-size:20px;">${escapeHtml(node.title)}</h3>
        <p style="margin:0 0 12px; color:var(--text-secondary); font-size:14px; line-height:1.45;">
          ${escapeHtml(meta.summary)}
        </p>

        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px; font-size:12px; color:var(--text-muted);">
          <span>⏱ ${meta.estMinutes} min</span>
          <span>•</span>
          <span>Topic: ${escapeHtml(formatTopic(node.topicTag))}</span>
          <span>•</span>
          <span>Difficulty: ${'●'.repeat(meta.difficulty)}${'○'.repeat(3 - meta.difficulty)}</span>
        </div>

        ${
          meta.keyFormulas.length > 0
            ? `
          <div class="concept-box" style="margin-bottom:14px;">
            <span class="concept-label">Key Formulas</span>
            <div class="concept-formula-list">
              ${meta.keyFormulas.map((f) => `<code class="concept-formula">${escapeHtml(f)}</code>`).join('')}
            </div>
          </div>`
            : ''
        }

        ${
          isLocked
            ? `
          <div class="node-sheet-lock-note" style="margin-bottom:14px;">
            Finish the earlier lesson in this chapter first to unlock this topic.
          </div>`
            : ''
        }

        <div style="display:flex; flex-direction:column; gap:8px;">
          <button type="button" class="btn btn-primary btn-lg btn-block" data-sheet-start ${isLocked ? 'disabled' : ''}>
            ${node.state === 'cleared' ? 'Practice Again' : 'Start Lesson'}
          </button>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <button type="button" class="btn btn-amber" data-sheet-speed ${isLocked ? 'disabled' : ''}>
              ⚡ Speed Run
            </button>
            <button type="button" class="btn btn-secondary" data-sheet-help>
              ? Smart Help
            </button>
          </div>
        </div>
      </aside>
    `;
  }

  private render(): void {
    const allNodes = this.getDisplayNodes();
    const subjects = ['All'];
    for (const n of allNodes) {
      const s = getActivityMeta(n.cartridgeId).subject;
      if (!subjects.includes(s)) subjects.push(s);
    }

    const filteredNodes =
      this.selectedSubject === 'All'
        ? allNodes
        : allNodes.filter(
            (n) => getActivityMeta(n.cartridgeId).subject === this.selectedSubject,
          );

    const chapters = groupIntoChapters(filteredNodes);
    const resumeNode = this.getResumeNode(allNodes);
    const resumeMeta = resumeNode ? getActivityMeta(resumeNode.cartridgeId) : null;
    const masteredCount = allNodes.filter((n) => n.state === 'cleared').length;

    this.container.innerHTML = `
      <div class="scroll-area">
        <div class="page-container">
          ${
            resumeNode && resumeMeta
              ? `
            <section class="hero-resume-card" aria-label="Continue studying">
              <div class="hero-resume-main">
                <div style="flex:1; min-width:0;">
                  <span class="hero-kicker">Continue where you left off</span>
                  <h2 class="hero-title">${escapeHtml(resumeNode.title)}</h2>
                  <div class="hero-meta">
                    <span class="badge badge-cyan">${escapeHtml(resumeMeta.subject)}</span>
                    <span>${resumeMeta.estMinutes} min</span>
                    <span>•</span>
                    <span>${masteredCount}/${allNodes.length} mastered</span>
                  </div>
                </div>
                ${this.renderGoalRing()}
              </div>
              <div class="hero-cta-row">
                <button type="button" class="btn btn-primary btn-lg" data-hero-resume style="flex:1;">
                  Resume Lesson
                </button>
                <button type="button" class="btn btn-secondary btn-lg" data-hero-help aria-label="Open Smart Help">
                  ?
                </button>
              </div>
            </section>`
              : ''
          }

          <div class="subject-strip" role="tablist" aria-label="Filter by subject">
            ${subjects
              .map(
                (subj) => `
              <button
                type="button"
                class="pill-tab${this.selectedSubject === subj ? ' is-active' : ''}"
                data-subject-filter="${escapeHtml(subj)}"
              >
                ${escapeHtml(subj)}
              </button>`,
              )
              .join('')}
          </div>

          ${
            chapters.length === 0
              ? `
            <div class="empty-state">
              <p>No lessons match this subject filter yet.</p>
            </div>`
              : chapters
                  .map(
                    (ch) => `
              <section class="chapter-path" aria-label="${escapeHtml(ch.title)}">
                <div class="section-head">
                  <div>
                    <h3 class="section-title">${escapeHtml(ch.title)}</h3>
                    <p style="margin:2px 0 0; font-size:12px; color:var(--text-muted);">${escapeHtml(ch.subtitle)}</p>
                  </div>
                  <span class="badge">${ch.nodes.filter((n) => n.state === 'cleared').length}/${ch.nodes.length}</span>
                </div>
                ${ch.nodes.map((n, i) => this.renderNodeCard(n, i)).join('')}
              </section>`,
                  )
                  .join('')
          }
        </div>
      </div>

      ${this.renderSheet()}
    `;

    this.container
      .querySelector('[data-hero-resume]')
      ?.addEventListener('click', () => {
        if (resumeNode) {
          this.onStartLesson(resumeNode);
        }
      });

    this.container
      .querySelector('[data-hero-help]')
      ?.addEventListener('click', () => {
        if (resumeNode) {
          this.onAskHelp(
            resumeNode.topicTag,
            `Help me understand ${resumeNode.title}`,
          );
        }
      });

    this.container.querySelectorAll('[data-subject-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSubject = (btn as HTMLElement).dataset.subjectFilter || 'All';
        this.render();
      });
    });

    this.container.querySelectorAll('[data-node-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.nodeId;
        const found = allNodes.find((n) => n.id === id) ?? null;
        this.activeSheetNode = found;
        this.render();
      });
    });

    this.container.querySelectorAll('[data-study-sheet-close]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeSheetNode = null;
        this.render();
      });
    });

    this.container
      .querySelector('[data-sheet-start]')
      ?.addEventListener('click', () => {
        if (this.activeSheetNode && this.activeSheetNode.state !== 'fogged') {
          const target = this.activeSheetNode;
          this.activeSheetNode = null;
          this.render();
          this.onStartLesson(target);
        }
      });

    this.container
      .querySelector('[data-sheet-speed]')
      ?.addEventListener('click', () => {
        if (this.activeSheetNode && this.activeSheetNode.state !== 'fogged') {
          const target = this.activeSheetNode;
          this.activeSheetNode = null;
          this.render();
          this.onStartLesson(target, { speedRun: true });
        }
      });

    this.container
      .querySelector('[data-sheet-help]')
      ?.addEventListener('click', () => {
        if (this.activeSheetNode) {
          const target = this.activeSheetNode;
          this.activeSheetNode = null;
          this.render();
          this.onAskHelp(target.topicTag, `Key concepts for ${target.title}`);
        }
      });
  }
}
