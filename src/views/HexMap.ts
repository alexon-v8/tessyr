import type { SyllabusNode } from '../types/tessyr';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HEX_SPACING = 84;
const HEX_RADIUS = 44;

interface Point {
  x: number;
  y: number;
}

function axialToPixel(q: number, r: number): Point {
  return {
    x: HEX_SPACING * Math.sqrt(3) * (q + r / 2),
    y: HEX_SPACING * 1.5 * r,
  };
}

function hexPolygonPoints(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angleRad = ((60 * i - 30) * Math.PI) / 180;
    const x = cx + radius * Math.cos(angleRad);
    const y = cy + radius * Math.sin(angleRad);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

function wrapTitle(title: string): [string, string] {
  if (title.length <= 14) {
    return [title, ''];
  }
  const words = title.split(' ');
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 13) {
      line1 = (line1 + ' ' + w).trim();
    } else {
      line2 = (line2 + ' ' + w).trim();
    }
  }
  if (line2.length > 14) {
    line2 = line2.slice(0, 12) + '…';
  }
  return [line1 || title.slice(0, 13), line2];
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export interface HexMapOptions {
  container: HTMLElement;
  onSelectNode: (node: SyllabusNode) => void;
}

export class HexMap {
  private readonly container: HTMLElement;
  private readonly onSelectNode: (node: SyllabusNode) => void;
  private readonly svg: SVGSVGElement;
  private readonly viewportGroup: SVGGElement;

  private nodes: SyllabusNode[] = [];
  private selectedNodeId: string | null = null;

  private panX = 0;
  private panY = 0;
  private scale = 1;
  private hasInitialFit = false;

  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private panStartX = 0;
  private panStartY = 0;
  private dragMoved = false;

  constructor(options: HexMapOptions) {
    this.container = options.container;
    this.onSelectNode = options.onSelectNode;

    this.container.classList.add('hexmap-container');

    this.svg = createSvgEl('svg', { class: 'hexmap-svg' });
    this.buildDefs();

    this.viewportGroup = createSvgEl('g');
    this.svg.appendChild(this.viewportGroup);
    this.container.appendChild(this.svg);

    this.buildControls();
    this.buildLegend();
    this.bindEvents();
  }

  private buildDefs(): void {
    const defs = createSvgEl('defs');

    const clearedFill = createSvgEl('linearGradient', {
      id: 'clearedHexFill',
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
    });
    clearedFill.appendChild(
      createSvgEl('stop', { offset: '0%', 'stop-color': '#0f2942' }),
    );
    clearedFill.appendChild(
      createSvgEl('stop', { offset: '100%', 'stop-color': '#272013' }),
    );

    const clearedStroke = createSvgEl('linearGradient', {
      id: 'clearedHexStroke',
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
    });
    clearedStroke.appendChild(
      createSvgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }),
    );
    clearedStroke.appendChild(
      createSvgEl('stop', { offset: '100%', 'stop-color': '#f59e0b' }),
    );

    const shortcutGrad = createSvgEl('linearGradient', {
      id: 'shortcutGrad',
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '0%',
    });
    shortcutGrad.appendChild(
      createSvgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }),
    );
    shortcutGrad.appendChild(
      createSvgEl('stop', { offset: '100%', 'stop-color': '#f59e0b' }),
    );

    defs.appendChild(clearedFill);
    defs.appendChild(clearedStroke);
    defs.appendChild(shortcutGrad);
    this.svg.appendChild(defs);
  }

  private buildControls(): void {
    const controls = document.createElement('div');
    controls.className = 'hexmap-controls';

    const zoomIn = document.createElement('button');
    zoomIn.type = 'button';
    zoomIn.className = 'hexmap-ctrl-btn';
    zoomIn.title = 'Zoom in';
    zoomIn.textContent = '+';
    zoomIn.addEventListener('click', () => this.zoomBy(1.2));

    const zoomOut = document.createElement('button');
    zoomOut.type = 'button';
    zoomOut.className = 'hexmap-ctrl-btn';
    zoomOut.title = 'Zoom out';
    zoomOut.textContent = '−';
    zoomOut.addEventListener('click', () => this.zoomBy(1 / 1.2));

    const recenter = document.createElement('button');
    recenter.type = 'button';
    recenter.className = 'hexmap-ctrl-btn';
    recenter.title = 'Reset view';
    recenter.textContent = '⌖';
    recenter.addEventListener('click', () => this.fitToNodes());

    controls.appendChild(zoomIn);
    controls.appendChild(zoomOut);
    controls.appendChild(recenter);
    this.container.appendChild(controls);
  }

  private buildLegend(): void {
    const legend = document.createElement('div');
    legend.className = 'hexmap-legend';
    legend.innerHTML = `
      <span class="legend-item"><span class="legend-dot is-cleared"></span>Cleared</span>
      <span class="legend-item"><span class="legend-dot is-frontier"></span>Frontier</span>
      <span class="legend-item"><span class="legend-dot is-fogged"></span>Fogged</span>
    `;
    this.container.appendChild(legend);
  }

  private bindEvents(): void {
    this.svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.panStartX = this.panX;
      this.panStartY = this.panY;
    });

    this.svg.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (!this.dragMoved && Math.hypot(dx, dy) > 6) {
        this.dragMoved = true;
        this.container.classList.add('is-dragging');
        if (!this.svg.hasPointerCapture(e.pointerId)) {
          this.svg.setPointerCapture(e.pointerId);
        }
      }
      if (!this.dragMoved) return;
      this.panX = this.panStartX + dx;
      this.panY = this.panStartY + dy;
      this.applyTransform();
    });

    const endDrag = (e: PointerEvent) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.container.classList.remove('is-dragging');
      if (this.svg.hasPointerCapture(e.pointerId)) {
        this.svg.releasePointerCapture(e.pointerId);
      }
    };

    this.svg.addEventListener('pointerup', endDrag);
    this.svg.addEventListener('pointercancel', endDrag);

    this.svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        const rect = this.svg.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        this.zoomAt(factor, cx, cy);
      },
      { passive: false },
    );
  }

  private zoomBy(factor: number): void {
    const rect = this.svg.getBoundingClientRect();
    this.zoomAt(factor, rect.width / 2, rect.height / 2);
  }

  private zoomAt(factor: number, cx: number, cy: number): void {
    const nextScale = Math.min(2.4, Math.max(0.42, this.scale * factor));
    const ratio = nextScale / this.scale;
    this.panX = cx - (cx - this.panX) * ratio;
    this.panY = cy - (cy - this.panY) * ratio;
    this.scale = nextScale;
    this.applyTransform();
  }

  private applyTransform(): void {
    this.viewportGroup.setAttribute(
      'transform',
      `translate(${this.panX.toFixed(1)}, ${this.panY.toFixed(1)}) scale(${this.scale.toFixed(3)})`,
    );
  }

  public fitToNodes(): void {
    const rect = this.container.getBoundingClientRect();
    const width = rect.width || 360;
    const height = rect.height || 520;

    if (this.nodes.length === 0) {
      this.panX = width / 2;
      this.panY = height / 2;
      this.scale = 1;
      this.applyTransform();
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const node of this.nodes) {
      const p = axialToPixel(node.hexQ, node.hexR);
      minX = Math.min(minX, p.x - HEX_RADIUS * 1.4);
      maxX = Math.max(maxX, p.x + HEX_RADIUS * 1.4);
      minY = Math.min(minY, p.y - HEX_RADIUS * 1.4);
      maxY = Math.max(maxY, p.y + HEX_RADIUS * 1.4);
    }

    const spanX = Math.max(120, maxX - minX);
    const spanY = Math.max(120, maxY - minY);
    const pad = 48;
    const fitScale = Math.min(
      1.15,
      Math.max(0.5, Math.min((width - pad) / spanX, (height - pad) / spanY)),
    );

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    this.scale = fitScale;
    this.panX = width / 2 - centerX * fitScale;
    this.panY = height / 2 - centerY * fitScale;
    this.applyTransform();
  }

  public setSelectedNode(nodeId: string | null): void {
    this.selectedNodeId = nodeId;
    this.render();
  }

  public update(nodes: SyllabusNode[], selectedNodeId?: string | null): void {
    this.nodes = nodes;
    if (selectedNodeId !== undefined) {
      this.selectedNodeId = selectedNodeId;
    }
    this.render();
    if (!this.hasInitialFit && nodes.length > 0) {
      this.hasInitialFit = true;
      requestAnimationFrame(() => this.fitToNodes());
    }
  }

  private render(): void {
    this.viewportGroup.innerHTML = '';
    const byId = new Map<string, SyllabusNode>();
    const posById = new Map<string, Point>();

    for (const node of this.nodes) {
      byId.set(node.id, node);
      posById.set(node.id, axialToPixel(node.hexQ, node.hexR));
    }

    const edgesLayer = createSvgEl('g');
    const shortcutsLayer = createSvgEl('g');
    const nodesLayer = createSvgEl('g');

    // Prerequisite edges
    for (const node of this.nodes) {
      const targetPos = posById.get(node.id);
      if (!targetPos) continue;
      for (const prereqId of node.prerequisites) {
        const src = byId.get(prereqId);
        const srcPos = posById.get(prereqId);
        if (!src || !srcPos) continue;

        let edgeClass = 'hex-edge';
        if (src.state === 'cleared' && node.state === 'cleared') {
          edgeClass += ' is-cleared';
        } else if (src.state === 'cleared' || node.state !== 'fogged') {
          edgeClass += ' is-unlocked';
        }

        edgesLayer.appendChild(
          createSvgEl('line', {
            x1: srcPos.x.toFixed(1),
            y1: srcPos.y.toFixed(1),
            x2: targetPos.x.toFixed(1),
            y2: targetPos.y.toFixed(1),
            class: edgeClass,
          }),
        );
      }
    }

    // Glowing shortcut tunnels
    for (const node of this.nodes) {
      const srcPos = posById.get(node.id);
      if (!srcPos) continue;
      for (const targetId of node.shortcuts) {
        const targetPos = posById.get(targetId);
        if (!targetPos) continue;
        const midX = (srcPos.x + targetPos.x) / 2;
        const midY = (srcPos.y + targetPos.y) / 2 - 42;
        const isActive = node.state === 'cleared';

        shortcutsLayer.appendChild(
          createSvgEl('path', {
            d: `M ${srcPos.x.toFixed(1)} ${srcPos.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${targetPos.x.toFixed(1)} ${targetPos.y.toFixed(1)}`,
            class: `hex-shortcut${isActive ? ' is-active' : ''}`,
          }),
        );
      }
    }

    // Hex nodes
    for (const node of this.nodes) {
      const pos = posById.get(node.id);
      if (!pos) continue;

      const isSelected = node.id === this.selectedNodeId;
      const g = createSvgEl('g', {
        class: `hex-node state-${node.state}${isSelected ? ' is-selected' : ''}`,
        transform: `translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`,
        'data-node-id': node.id,
        tabindex: '0',
        role: 'button',
        'aria-label': `${node.title} (${node.state})`,
      });

      g.appendChild(
        createSvgEl('polygon', {
          points: hexPolygonPoints(0, 0, HEX_RADIUS),
          class: 'hex-node-poly',
        }),
      );

      g.appendChild(
        createSvgEl('polygon', {
          points: hexPolygonPoints(0, 0, HEX_RADIUS + 5),
          class: 'hex-node-ring',
        }),
      );

      // State badge / icon at top of hex
      const badgeText =
        node.state === 'fogged'
          ? 'LOCKED'
          : node.state === 'cleared'
            ? `★ ${node.masteryLevel}/5`
            : 'OPEN';
      const badgeColor =
        node.state === 'fogged'
          ? '#64748b'
          : node.state === 'cleared'
            ? '#f59e0b'
            : '#38bdf8';

      const stateEl = createSvgEl('text', {
        x: 0,
        y: -18,
        class: 'hex-node-sub',
        fill: badgeColor,
      });
      stateEl.textContent = badgeText;
      g.appendChild(stateEl);

      const [line1, line2] = wrapTitle(node.title);
      const t1 = createSvgEl('text', {
        x: 0,
        y: line2 ? 0 : 4,
        class: 'hex-node-label',
      });
      t1.textContent = line1;
      g.appendChild(t1);

      if (line2) {
        const t2 = createSvgEl('text', {
          x: 0,
          y: 13,
          class: 'hex-node-label',
        });
        t2.textContent = line2;
        g.appendChild(t2);
      }

      const hubEl = createSvgEl('text', {
        x: 0,
        y: 28,
        class: 'hex-node-sub',
      });
      hubEl.textContent = node.hub;
      g.appendChild(hubEl);

      g.addEventListener('click', (e) => {
        if (this.dragMoved) {
          e.stopPropagation();
          return;
        }
        this.onSelectNode(node);
      });

      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.onSelectNode(node);
        }
      });

      nodesLayer.appendChild(g);
    }

    this.viewportGroup.appendChild(edgesLayer);
    this.viewportGroup.appendChild(shortcutsLayer);
    this.viewportGroup.appendChild(nodesLayer);
  }
}
