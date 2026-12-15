import { invoke } from '@tauri-apps/api/core';
import type {
  BuddyResponse,
  BuddySnippet,
  IntegrityReport,
  MasteryResult,
  MerkleReceiptRow,
  ReceiptSummary,
  SyllabusNode,
  SyllabusState,
  VaultState,
} from '../types/tessyr';

const STORAGE_NODES_KEY = 'tessyr_nodes_v1';
const STORAGE_KV_KEY = 'tessyr_kv_v1';
const STORAGE_ATTEMPTS_KEY = 'tessyr_attempts_v1';
const STORAGE_RECEIPTS_KEY = 'tessyr_receipts_v1';
const STORAGE_VAULT_META_KEY = 'tessyr_vault_meta_v1';
const STORAGE_GHOST_TRACES_KEY = 'tessyr_ghost_traces_v1';

const KV_QUOTA_BYTES = 256 * 1024;
const SYLLABUS_TITLE = 'Physics & Math Foundations';
const GENESIS_HASH = '0'.repeat(64);
const DEFAULT_AVATAR_DNA = 'v1:bg04:sh02:ey05:ac01:rm03';

interface AttemptRecord {
  nodeId: string;
  cartridgeId: string;
  promptHash: string;
  elapsedMs: number;
  difficulty: number;
  score: number;
  sessionId: string;
  createdAt: number;
}

interface LocalVaultMeta {
  merkleRoot: string;
  unlockedBitmask: string;
  breakRoomCredits: number;
  avatarDna: string;
}

interface LocalGhostTrace {
  cartridgeId: string;
  seed: string;
  totalMs: number;
  traceJson: string;
  createdAt: number;
}

interface ReferenceNote {
  title: string;
  topicTag: string;
  excerpt: string;
  hints: string[];
  formulas: string[];
}

type KvStoreMap = Record<string, Record<string, string>>;

const REFERENCE_NOTES: ReferenceNote[] = [
  {
    title: '1D Kinematics & Constant Acceleration',
    topicTag: 'physics:kinematics',
    excerpt:
      'Relate displacement, initial/final velocity, acceleration, and time without needing mass.',
    hints: [
      'List knowns (u, v, a, s, t) and pick the kinematic equation missing the unknown you do not have.',
      'Check sign conventions: upward velocity is positive while gravity g = -9.8 m/s^2.',
    ],
    formulas: ['v = u + at', 's = ut + 0.5at^2', 'v^2 = u^2 + 2as'],
  },
  {
    title: '2D Vectors & Projectile Motion',
    topicTag: 'physics:vectors',
    excerpt:
      'Decompose velocity into independent horizontal (constant vx) and vertical (ay = -g) axes.',
    hints: [
      'Horizontal range depends on vx * t_flight; vertical apex occurs when vy = 0.',
      'Use cos(theta) for horizontal and sin(theta) for vertical components.',
    ],
    formulas: ['vx = v*cos(theta)', 'vy = v*sin(theta)', 'R = (v^2 * sin(2*theta)) / g'],
  },
  {
    title: "Newton's Laws & Free-Body Diagrams",
    topicTag: 'physics:dynamics',
    excerpt:
      'Net force equals mass times acceleration; isolate each body and resolve forces along axes.',
    hints: [
      'Draw normal, gravity, tension, and friction vectors before writing F_net = ma.',
      'Action-reaction pairs act on different objects and never cancel on the same FBD.',
    ],
    formulas: ['F = ma', 'f_k = mu_k * N', 'W = mg'],
  },
  {
    title: 'Work, Energy & Conservation',
    topicTag: 'physics:energy',
    excerpt:
      'Mechanical energy is conserved when only conservative forces (gravity, springs) do work.',
    hints: [
      'Compare initial (K_i + U_i) and final (K_f + U_f) states to skip intermediate time steps.',
      'Work is zero when force is perpendicular to displacement (cos 90° = 0).',
    ],
    formulas: ['K = 0.5mv^2', 'U = mgh', 'W = Fd*cos(theta)'],
  },
  {
    title: 'Impulse & Linear Momentum',
    topicTag: 'physics:momentum',
    excerpt:
      'Total momentum is conserved in isolated collisions; kinetic energy is only conserved in elastic ones.',
    hints: [
      'Track vector signs (+ / -) for opposite directions before and after impact.',
      'Impulse equals area under the Force-Time curve.',
    ],
    formulas: ['p = mv', 'J = F*dt = dp', 'm1*u1 + m2*u2 = m1*v1 + m2*v2'],
  },
  {
    title: 'Quadratics & Parabolic Roots',
    topicTag: 'math:algebra',
    excerpt:
      'Solve ax^2 + bx + c = 0 via factoring, completing the square, or the discriminant.',
    hints: [
      'Check discriminant b^2 - 4ac first: >0 two real roots, =0 one repeated root, <0 complex.',
      'Watch sign flips when substituting negative b into -b +/- sqrt(...).',
    ],
    formulas: ['x = (-b +/- sqrt(b^2 - 4ac)) / (2a)', 'x_vertex = -b / (2a)'],
  },
  {
    title: 'Trigonometry & Harmonic Waves',
    topicTag: 'math:trigonometry',
    excerpt:
      'Periodic oscillations link angular frequency, period, wavelength, and wave speed.',
    hints: [
      'Ensure calculator/code is in radians when using omega*t, or convert degrees * pi/180.',
      'Wave speed v depends on medium; frequency f stays constant across boundaries.',
    ],
    formulas: ['v = f*lambda', 'T = 1/f', 'sin^2(theta) + cos^2(theta) = 1'],
  },
  {
    title: "Optics & Snell's Law",
    topicTag: 'physics:optics',
    excerpt:
      'Light bends toward the normal when entering a higher refractive index medium.',
    hints: [
      'Measure angles theta_1 and theta_2 from the surface normal, not the surface itself.',
      'Total internal reflection only occurs when n1 > n2 and theta_1 > theta_c.',
    ],
    formulas: ['n1*sin(theta1) = n2*sin(theta2)', '1/f = 1/u + 1/v'],
  },
  {
    title: "Ohm's Law & DC Circuits",
    topicTag: 'physics:circuits',
    excerpt:
      'Current is proportional to voltage and inversely proportional to equivalent resistance.',
    hints: [
      'Series resistors add (R_eq = R1 + R2); parallel resistors add reciprocals.',
      'Never short a voltage source directly (R -> 0 causes current spike).',
    ],
    formulas: ['V = IR', 'P = IV = I^2*R', '1/R_eq = 1/R1 + 1/R2'],
  },
  {
    title: 'Boolean Logic & Digital Gates',
    topicTag: 'cs:logic',
    excerpt:
      'Combine AND, OR, XOR, and NOT gates to evaluate combinational truth tables.',
    hints: [
      'XOR outputs 1 only when inputs differ (A != B).',
      "Use De Morgan's Laws to convert NAND/NOR forms: !(A & B) = !A | !B.",
    ],
    formulas: ['AND: A & B', 'OR: A | B', 'XOR: A ^ B', 'NOT: !A'],
  },
];

const NODE_CARTRIDGE_MIGRATION: Record<string, string> = {
  n2_kinematics_1d: 'devteam.vector-breach',
  n3_vectors_2d: 'devteam.vector-breach',
  n4_newtons_laws: 'devteam.error-ledger',
  n5_energy_work: 'devteam.formula-web',
  n7_algebra_quadratics: 'devteam.formula-web',
  n10_ohms_circuits: 'devteam.circuit-zero',
  n11_logic_gates: 'devteam.circuit-zero',
};

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeMerkleRoot(receipts: MerkleReceiptRow[]): Promise<string> {
  const allHashes = receipts.map((r) => r.hash).join('');
  const latestHash = receipts.length > 0 ? receipts[receipts.length - 1].hash : GENESIS_HASH;
  const [p1, p2] = await Promise.all([
    sha256Hex(allHashes),
    sha256Hex(`root:${latestHash}:${receipts.length}`),
  ]);
  return p1 + p2;
}

function computeUnlockedBitmask(nodes: SyllabusNode[]): string {
  let mask = 0;
  nodes.forEach((node, idx) => {
    if (node.state !== 'fogged') {
      mask |= 1 << idx;
    }
  });
  return '0x' + mask.toString(16).padStart(4, '0');
}

function createSeedNodes(): SyllabusNode[] {
  return [
    {
      id: 'n1_sdk_selftest',
      title: 'SDK Self-Test & Kinematics I',
      topicTag: 'physics:kinematics',
      hub: 'GameHub',
      cartridgeId: 'devteam.sdk-selftest',
      hexQ: 0,
      hexR: 0,
      state: 'frontier',
      masteryLevel: 0,
      minSolveMs: 1000,
      prerequisites: [],
      shortcuts: ['n5_energy_work'],
    },
    {
      id: 'n2_kinematics_1d',
      title: '1D Kinematics & Free Fall',
      topicTag: 'physics:kinematics',
      hub: 'GameHub',
      cartridgeId: 'devteam.vector-breach',
      hexQ: 1,
      hexR: 0,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n1_sdk_selftest'],
      shortcuts: [],
    },
    {
      id: 'n3_vectors_2d',
      title: '2D Vectors & Projectiles',
      topicTag: 'physics:vectors',
      hub: 'GameHub',
      cartridgeId: 'devteam.vector-breach',
      hexQ: 0,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n1_sdk_selftest'],
      shortcuts: [],
    },
    {
      id: 'n4_newtons_laws',
      title: "Newton's Laws & Error Ledger",
      topicTag: 'physics:dynamics',
      hub: 'UtilHub',
      cartridgeId: 'devteam.error-ledger',
      hexQ: 1,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1000,
      prerequisites: ['n2_kinematics_1d', 'n3_vectors_2d'],
      shortcuts: [],
    },
    {
      id: 'n5_energy_work',
      title: 'Work, Energy & Formula Web',
      topicTag: 'physics:energy',
      hub: 'UtilHub',
      cartridgeId: 'devteam.formula-web',
      hexQ: 2,
      hexR: 0,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1000,
      prerequisites: ['n4_newtons_laws'],
      shortcuts: [],
    },
    {
      id: 'n6_momentum',
      title: 'Impulse & Collisions',
      topicTag: 'physics:momentum',
      hub: 'LabHub',
      cartridgeId: 'devteam.momentum',
      hexQ: 2,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n4_newtons_laws'],
      shortcuts: [],
    },
    {
      id: 'n7_algebra_quadratics',
      title: 'Quadratics & Formula Web',
      topicTag: 'math:algebra',
      hub: 'UtilHub',
      cartridgeId: 'devteam.formula-web',
      hexQ: -1,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1000,
      prerequisites: ['n1_sdk_selftest'],
      shortcuts: [],
    },
    {
      id: 'n8_trig_waves',
      title: 'Trigonometry & Harmonic Waves',
      topicTag: 'math:trigonometry',
      hub: 'LabHub',
      cartridgeId: 'devteam.trig-waves',
      hexQ: -1,
      hexR: 2,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n7_algebra_quadratics'],
      shortcuts: [],
    },
    {
      id: 'n9_optics_refraction',
      title: "Optics & Snell's Law",
      topicTag: 'physics:optics',
      hub: 'LabHub',
      cartridgeId: 'devteam.optics-refraction',
      hexQ: 0,
      hexR: 2,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n8_trig_waves'],
      shortcuts: [],
    },
    {
      id: 'n10_ohms_circuits',
      title: "Ohm's Law & Circuit Zero",
      topicTag: 'physics:circuits',
      hub: 'LabHub',
      cartridgeId: 'devteam.circuit-zero',
      hexQ: 1,
      hexR: -1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1200,
      prerequisites: ['n5_energy_work', 'n7_algebra_quadratics'],
      shortcuts: [],
    },
    {
      id: 'n11_logic_gates',
      title: 'Boolean Logic & Circuit Zero',
      topicTag: 'cs:logic',
      hub: 'LabHub',
      cartridgeId: 'devteam.circuit-zero',
      hexQ: 2,
      hexR: -1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1200,
      prerequisites: ['n10_ohms_circuits'],
      shortcuts: [],
    },
    {
      id: 'n12_capstone_mechanics',
      title: 'Capstone: Orbital & Wave Gauntlet',
      topicTag: 'physics:capstone',
      hub: 'BossHub',
      cartridgeId: 'devteam.capstone-mechanics',
      hexQ: 1,
      hexR: 2,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 2000,
      prerequisites: ['n5_energy_work', 'n6_momentum', 'n9_optics_refraction'],
      shortcuts: [],
    },
  ];
}

function loadLocalNodes(): SyllabusNode[] {
  const raw = localStorage.getItem(STORAGE_NODES_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as SyllabusNode[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        let migrated = false;
        for (const node of parsed) {
          const targetId = NODE_CARTRIDGE_MIGRATION[node.id];
          if (targetId && node.cartridgeId !== targetId) {
            node.cartridgeId = targetId;
            migrated = true;
          }
        }
        if (migrated) {
          localStorage.setItem(STORAGE_NODES_KEY, JSON.stringify(parsed));
        }
        return parsed;
      }
    } catch {
      // Re-seed if corrupted
    }
  }
  const seeded = createSeedNodes();
  localStorage.setItem(STORAGE_NODES_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveLocalNodes(nodes: SyllabusNode[]): void {
  localStorage.setItem(STORAGE_NODES_KEY, JSON.stringify(nodes));
}

function loadLocalKv(): KvStoreMap {
  const raw = localStorage.getItem(STORAGE_KV_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as KvStoreMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalKv(kv: KvStoreMap): void {
  localStorage.setItem(STORAGE_KV_KEY, JSON.stringify(kv));
}

function loadLocalAttempts(): AttemptRecord[] {
  const raw = localStorage.getItem(STORAGE_ATTEMPTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as AttemptRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalAttempts(attempts: AttemptRecord[]): void {
  localStorage.setItem(STORAGE_ATTEMPTS_KEY, JSON.stringify(attempts));
}

function loadLocalReceipts(): MerkleReceiptRow[] {
  const raw = localStorage.getItem(STORAGE_RECEIPTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as MerkleReceiptRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalReceipts(receipts: MerkleReceiptRow[]): void {
  localStorage.setItem(STORAGE_RECEIPTS_KEY, JSON.stringify(receipts));
}

function loadLocalVaultMeta(nodes: SyllabusNode[]): LocalVaultMeta {
  const raw = localStorage.getItem(STORAGE_VAULT_META_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<LocalVaultMeta>;
      return {
        merkleRoot: typeof parsed.merkleRoot === 'string' ? parsed.merkleRoot : '0'.repeat(128),
        unlockedBitmask:
          typeof parsed.unlockedBitmask === 'string'
            ? parsed.unlockedBitmask
            : computeUnlockedBitmask(nodes),
        breakRoomCredits:
          typeof parsed.breakRoomCredits === 'number' ? parsed.breakRoomCredits : 5,
        avatarDna:
          typeof parsed.avatarDna === 'string' ? parsed.avatarDna : DEFAULT_AVATAR_DNA,
      };
    } catch {
      // Fall through to defaults
    }
  }
  const initial: LocalVaultMeta = {
    merkleRoot: '0'.repeat(128),
    unlockedBitmask: computeUnlockedBitmask(nodes),
    breakRoomCredits: 5,
    avatarDna: DEFAULT_AVATAR_DNA,
  };
  localStorage.setItem(STORAGE_VAULT_META_KEY, JSON.stringify(initial));
  return initial;
}

function saveLocalVaultMeta(meta: LocalVaultMeta): void {
  localStorage.setItem(STORAGE_VAULT_META_KEY, JSON.stringify(meta));
}

function loadLocalGhostTraces(): LocalGhostTrace[] {
  const raw = localStorage.getItem(STORAGE_GHOST_TRACES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as LocalGhostTrace[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalGhostTraces(traces: LocalGhostTrace[]): void {
  localStorage.setItem(STORAGE_GHOST_TRACES_KEY, JSON.stringify(traces));
}

export interface SubmitMasteryInput {
  nodeId: string;
  cartridgeId: string;
  promptHash: string;
  elapsedMs: number;
  difficulty: number;
  score: number;
  sessionId: string;
}

export const backend = {
  async getSyllabusState(): Promise<SyllabusState> {
    if (isTauri()) {
      return invoke<SyllabusState>('get_syllabus_state');
    }
    const nodes = loadLocalNodes();
    const attempts = loadLocalAttempts();
    const receipts = loadLocalReceipts();
    const clearedCount = nodes.filter((n) => n.state === 'cleared').length;
    const masteryPercent =
      nodes.length > 0 ? Math.round((clearedCount / nodes.length) * 1000) / 10 : 0;
    return {
      syllabusTitle: SYLLABUS_TITLE,
      nodes,
      masteryPercent,
      receiptCount: Math.max(attempts.length, receipts.length),
    };
  },

  async kvGet(cartridgeId: string, key: string): Promise<string | null> {
    if (isTauri()) {
      return invoke<string | null>('kv_get', { cartridgeId, key });
    }
    const store = loadLocalKv();
    const bucket = store[cartridgeId];
    if (!bucket || !(key in bucket)) return null;
    return bucket[key];
  },

  async kvSet(cartridgeId: string, key: string, value: string): Promise<void> {
    if (isTauri()) {
      await invoke<void>('kv_set', { cartridgeId, key, value });
      return;
    }
    const store = loadLocalKv();
    const bucket = { ...(store[cartridgeId] ?? {}) };
    bucket[key] = value;

    let totalBytes = 0;
    for (const [k, v] of Object.entries(bucket)) {
      totalBytes += utf8ByteLength(k) + utf8ByteLength(v);
    }
    if (totalBytes > KV_QUOTA_BYTES) {
      throw new Error('ERR_QUOTA_EXCEEDED: 256 KB limit reached');
    }

    store[cartridgeId] = bucket;
    saveLocalKv(store);
  },

  async kvRemove(cartridgeId: string, key: string): Promise<void> {
    if (isTauri()) {
      await invoke<void>('kv_remove', { cartridgeId, key });
      return;
    }
    const store = loadLocalKv();
    if (store[cartridgeId] && key in store[cartridgeId]) {
      delete store[cartridgeId][key];
      saveLocalKv(store);
    }
  },

  async kvKeys(cartridgeId: string): Promise<string[]> {
    if (isTauri()) {
      return invoke<string[]>('kv_keys', { cartridgeId });
    }
    const store = loadLocalKv();
    return Object.keys(store[cartridgeId] ?? {});
  },

  async submitMasteryAttempt(input: SubmitMasteryInput): Promise<MasteryResult> {
    if (isTauri()) {
      return invoke<MasteryResult>('submit_mastery_attempt', {
        nodeId: input.nodeId,
        cartridgeId: input.cartridgeId,
        promptHash: input.promptHash,
        elapsedMs: input.elapsedMs,
        difficulty: input.difficulty,
        score: input.score,
        sessionId: input.sessionId,
      });
    }

    const nodes = loadLocalNodes();
    const target = nodes.find((n) => n.id === input.nodeId);
    if (!target) {
      return {
        accepted: false,
        code: 'NODE_NOT_FOUND',
        message: `Node "${input.nodeId}" not found`,
        unlockedNodes: [],
        nodeState: 'fogged',
        masteryLevel: 0,
      };
    }

    if (input.elapsedMs < target.minSolveMs) {
      return {
        accepted: false,
        code: 'TOO_FAST',
        message: `Solve time ${input.elapsedMs}ms is below minimum ${target.minSolveMs}ms`,
        unlockedNodes: [],
        nodeState: target.state,
        masteryLevel: target.masteryLevel,
      };
    }

    const attempts = loadLocalAttempts();
    const duplicate = attempts.some(
      (a) => a.sessionId === input.sessionId && a.promptHash === input.promptHash,
    );
    if (duplicate) {
      return {
        accepted: false,
        code: 'DUPLICATE_HASH',
        message: 'Duplicate promptHash for this session',
        unlockedNodes: [],
        nodeState: target.state,
        masteryLevel: target.masteryLevel,
      };
    }

    attempts.push({
      nodeId: input.nodeId,
      cartridgeId: input.cartridgeId,
      promptHash: input.promptHash,
      elapsedMs: input.elapsedMs,
      difficulty: input.difficulty,
      score: input.score,
      sessionId: input.sessionId,
      createdAt: Date.now(),
    });
    saveLocalAttempts(attempts);

    target.state = 'cleared';
    target.masteryLevel = Math.min(5, target.masteryLevel + 1);

    const clearedIds = new Set(
      nodes.filter((n) => n.state === 'cleared').map((n) => n.id),
    );
    const unlockedNodes: string[] = [];
    for (const node of nodes) {
      if (
        node.state === 'fogged' &&
        node.prerequisites.every((prereq) => clearedIds.has(prereq))
      ) {
        node.state = 'frontier';
        unlockedNodes.push(node.id);
      }
    }

    saveLocalNodes(nodes);

    // Append SHA-256 Merkle Receipt & update Vault Meta
    const receipts = loadLocalReceipts();
    const id = receipts.length > 0 ? receipts[receipts.length - 1].id + 1 : 1;
    const prevHash = receipts.length > 0 ? receipts[receipts.length - 1].hash : GENESIS_HASH;
    const timestamp = Math.floor(Date.now() / 1000);
    const hash = await sha256Hex(
      `${prevHash}${input.nodeId}${input.promptHash}${input.elapsedMs}${input.difficulty}${timestamp}`,
    );
    receipts.push({
      id,
      prevHash,
      nodeId: input.nodeId,
      promptHash: input.promptHash,
      elapsedMs: input.elapsedMs,
      difficulty: input.difficulty,
      timestamp,
      hash,
    });
    saveLocalReceipts(receipts);

    const meta = loadLocalVaultMeta(nodes);
    meta.merkleRoot = await computeMerkleRoot(receipts);
    meta.unlockedBitmask = computeUnlockedBitmask(nodes);
    meta.breakRoomCredits += 5;
    saveLocalVaultMeta(meta);

    return {
      accepted: true,
      code: 'ACCEPTED',
      message:
        unlockedNodes.length > 0
          ? `Mastery accepted! Unlocked ${unlockedNodes.length} node(s).`
          : 'Mastery accepted!',
      unlockedNodes,
      nodeState: target.state,
      masteryLevel: target.masteryLevel,
    };
  },

  async buddyQuery(contextTag: string, query: string): Promise<BuddyResponse> {
    if (isTauri()) {
      return invoke<BuddyResponse>('buddy_query', { contextTag, query });
    }

    const nodes = loadLocalNodes();
    const qLower = query.trim().toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);

    const scored = REFERENCE_NOTES.map((note) => {
      let score = 0;
      if (contextTag && note.topicTag === contextTag) score += 5;
      else if (contextTag && note.topicTag.split(':')[0] === contextTag.split(':')[0]) {
        score += 2;
      }
      const haystack = `${note.title} ${note.topicTag} ${note.excerpt} ${note.formulas.join(' ')}`.toLowerCase();
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 3;
      }
      return { note, score };
    }).sort((a, b) => b.score - a.score);

    const topNotes = scored.filter((s) => s.score > 0).slice(0, 2);
    const selected = topNotes.length > 0 ? topNotes.map((s) => s.note) : [REFERENCE_NOTES[0]];

    const snippets: BuddySnippet[] = selected.map((n) => ({
      title: n.title,
      topicTag: n.topicTag,
      excerpt: n.excerpt,
    }));

    const hints = selected.flatMap((n) => n.hints).slice(0, 4);
    const formulas = selected.flatMap((n) => n.formulas).slice(0, 5);
    const nextFrontier = nodes.find((n) => n.state === 'frontier');
    const nextNodeSuggestion = nextFrontier
      ? `${nextFrontier.title} (${nextFrontier.id})`
      : null;

    return {
      mode: 'ZERO_WEIGHT_MODE',
      badge: 'Buddy · Fast Offline Mode (0 MB)',
      contextTag,
      hints,
      formulas,
      nextNodeSuggestion,
      snippets,
    };
  },

  async getVaultState(): Promise<VaultState> {
    if (isTauri()) {
      return invoke<VaultState>('get_vault_state');
    }
    const nodes = loadLocalNodes();
    const rawReceipts = loadLocalReceipts();
    const meta = loadLocalVaultMeta(nodes);
    const titleById = new Map(nodes.map((n) => [n.id, n.title]));

    const receipts: ReceiptSummary[] = [...rawReceipts].reverse().map((r) => ({
      id: r.id,
      nodeId: r.nodeId,
      summary: `Cleared ${titleById.get(r.nodeId) ?? r.nodeId} (Diff ${r.difficulty})`,
      elapsedMs: r.elapsedMs,
      timestamp: r.timestamp,
    }));

    return {
      merkleRoot: meta.merkleRoot,
      unlockedBitmask: meta.unlockedBitmask,
      breakRoomCredits: meta.breakRoomCredits,
      avatarDna: meta.avatarDna,
      receiptCount: rawReceipts.length,
      receipts,
      rawReceipts,
    };
  },

  async verifyMerkleChain(): Promise<IntegrityReport> {
    if (isTauri()) {
      return invoke<IntegrityReport>('verify_merkle_chain');
    }
    const nodes = loadLocalNodes();
    const rawReceipts = loadLocalReceipts();
    const meta = loadLocalVaultMeta(nodes);

    if (rawReceipts.length === 0) {
      const emptyRoot = await computeMerkleRoot([]);
      return {
        status: 'PASS',
        totalReceipts: 0,
        brokenAtId: null,
        recomputedRoot: emptyRoot,
        storedRoot: meta.merkleRoot,
        message: 'Genesis vault intact (0 receipts).',
      };
    }

    for (let i = 0; i < rawReceipts.length; i++) {
      const r = rawReceipts[i];
      const expectedPrev = i === 0 ? GENESIS_HASH : rawReceipts[i - 1].hash;
      if (r.prevHash !== expectedPrev) {
        return {
          status: 'TAMPERED',
          totalReceipts: rawReceipts.length,
          brokenAtId: r.id,
          recomputedRoot: '',
          storedRoot: meta.merkleRoot,
          message: `Previous hash mismatch at receipt #${r.id}`,
        };
      }
      const expectedHash = await sha256Hex(
        `${r.prevHash}${r.nodeId}${r.promptHash}${r.elapsedMs}${r.difficulty}${r.timestamp}`,
      );
      if (r.hash !== expectedHash) {
        return {
          status: 'TAMPERED',
          totalReceipts: rawReceipts.length,
          brokenAtId: r.id,
          recomputedRoot: '',
          storedRoot: meta.merkleRoot,
          message: `SHA-256 hash mismatch at receipt #${r.id}`,
        };
      }
    }

    const recomputedRoot = await computeMerkleRoot(rawReceipts);
    if (meta.merkleRoot && recomputedRoot !== meta.merkleRoot) {
      return {
        status: 'TAMPERED',
        totalReceipts: rawReceipts.length,
        brokenAtId: rawReceipts[rawReceipts.length - 1].id,
        recomputedRoot,
        storedRoot: meta.merkleRoot,
        message: 'Stored Merkle root does not match recomputed chain root',
      };
    }

    return {
      status: 'PASS',
      totalReceipts: rawReceipts.length,
      brokenAtId: null,
      recomputedRoot,
      storedRoot: meta.merkleRoot,
      message: `Verified ${rawReceipts.length} Merkle receipt(s) from genesis.`,
    };
  },

  async deductBreakRoomCredit(minutes: number): Promise<number> {
    if (isTauri()) {
      return invoke<number>('deduct_break_room_credit', { minutes });
    }
    const nodes = loadLocalNodes();
    const meta = loadLocalVaultMeta(nodes);
    if (meta.breakRoomCredits < minutes) {
      throw new Error('INSUFFICIENT_BREAK_CREDITS');
    }
    meta.breakRoomCredits -= minutes;
    saveLocalVaultMeta(meta);
    return meta.breakRoomCredits;
  },

  async setAvatarDna(dna: string): Promise<void> {
    if (isTauri()) {
      await invoke<void>('set_avatar_dna', { dna });
      return;
    }
    const nodes = loadLocalNodes();
    const meta = loadLocalVaultMeta(nodes);
    meta.avatarDna = dna;
    saveLocalVaultMeta(meta);
  },

  async saveGhostTrace(
    cartridgeId: string,
    seed: string,
    totalMs: number,
    traceJson: string,
  ): Promise<void> {
    if (isTauri()) {
      await invoke<void>('save_ghost_trace', {
        cartridgeId,
        seed,
        totalMs,
        traceJson,
      });
      return;
    }
    const traces = loadLocalGhostTraces();
    traces.push({
      cartridgeId,
      seed,
      totalMs,
      traceJson,
      createdAt: Date.now(),
    });
    saveLocalGhostTraces(traces);
  },
};

export default backend;
