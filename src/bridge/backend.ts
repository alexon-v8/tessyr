import { invoke } from '@tauri-apps/api/core';
import type {
  AnchorPackEntry,
  AntiSlopSentence,
  BuddyMode,
  BuddyResponse,
  BuddySnippet,
  CachedHubCartridge,
  CartridgeManifest,
  GhostTraceRecord,
  HardwareProfile,
  HubIndex,
  HubIndexEntry,
  IntegrityReport,
  LanPeer,
  LanRoomInfo,
  LlmReasonResult,
  MasteryResult,
  MemoryTelemetry,
  MerkleReceiptRow,
  ModelEntry,
  PipeMacro,
  PkceAuthRequest,
  ReceiptSummary,
  ReferenceDoc,
  SyllabusNode,
  SyllabusPack,
  SyllabusState,
  VaultState,
} from '../types/tessyr';

const STORAGE_NODES_KEY = 'tessyr_nodes_v1';
const STORAGE_KV_KEY = 'tessyr_kv_v1';
const STORAGE_ATTEMPTS_KEY = 'tessyr_attempts_v1';
const STORAGE_RECEIPTS_KEY = 'tessyr_receipts_v1';
const STORAGE_VAULT_META_KEY = 'tessyr_vault_meta_v1';
const STORAGE_GHOST_TRACES_KEY = 'tessyr_ghost_traces_v1';
const STORAGE_REFS_KEY = 'tessyr_refs_v1';
const STORAGE_MODELS_KEY = 'tessyr_models_v1';
const STORAGE_HUB_INDEX_KEY = 'tessyr_hub_index_v1';
const STORAGE_HUB_CACHE_KEY = 'tessyr_hub_cache_v1';
const STORAGE_ACTIVE_SYLLABUS_TITLE_KEY = 'tessyr_active_syllabus_title_v1';
const STORAGE_PACKS_KEY = 'tessyr_syllabus_packs_v1';
const STORAGE_MACROS_KEY = 'tessyr_pipe_macros_v1';
const DEFAULT_HUB_REGISTRY_URL =
  'https://raw.githubusercontent.com/tessyr-os/hub-registry/main/index.min.json';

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

function submitMasteryAttemptFn(input: SubmitMasteryInput): Promise<MasteryResult>;
function submitMasteryAttemptFn(
  nodeId: string,
  cartridgeId: string,
  promptHash: string,
  elapsedMs: number,
  difficulty: number,
  score: number,
  sessionId: string,
): Promise<MasteryResult>;
async function submitMasteryAttemptFn(
  inputOrNodeId: SubmitMasteryInput | string,
  cartridgeId?: string,
  promptHash?: string,
  elapsedMs?: number,
  difficulty?: number,
  score?: number,
  sessionId?: string,
): Promise<MasteryResult> {
  const input: SubmitMasteryInput =
    typeof inputOrNodeId === 'string'
      ? {
          nodeId: inputOrNodeId,
          cartridgeId: cartridgeId ?? '',
          promptHash: promptHash ?? '',
          elapsedMs: elapsedMs ?? 0,
          difficulty: difficulty ?? 1,
          score: score ?? 1,
          sessionId: sessionId ?? '',
        }
      : inputOrNodeId;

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
    const syllabusTitle =
      localStorage.getItem(STORAGE_ACTIVE_SYLLABUS_TITLE_KEY) || SYLLABUS_TITLE;
    return {
      syllabusTitle,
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

  submitMasteryAttempt: submitMasteryAttemptFn,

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

  async getLatestGhostTrace(cartridgeId: string): Promise<GhostTraceRecord | null> {
    if (isTauri()) {
      try {
        return await invoke<GhostTraceRecord | null>('get_latest_ghost_trace', {
          cartridgeId,
        });
      } catch {
        // Fallback to localStorage if Tauri command is not registered
      }
    }
    const traces = loadLocalGhostTraces();
    for (let i = traces.length - 1; i >= 0; i--) {
      if (traces[i].cartridgeId === cartridgeId) {
        let keyframes: Array<{ t: number; [k: string]: unknown }> = [];
        try {
          const parsed = JSON.parse(traces[i].traceJson);
          if (Array.isArray(parsed)) {
            keyframes = parsed;
          }
        } catch {
          keyframes = [];
        }
        return {
          id: i + 1,
          cartridgeId: traces[i].cartridgeId,
          seed: traces[i].seed,
          totalMs: traces[i].totalMs,
          keyframes,
          createdAt: traces[i].createdAt,
        };
      }
    }
    return null;
  },

  async fetchReference(url: string, topicTag = 'general'): Promise<ReferenceDoc> {
    if (isTauri()) {
      return invoke<ReferenceDoc>('fetch_reference', { url, topicTag });
    }

    const trimmed = url.trim();
    if (
      !trimmed.startsWith('https://') &&
      !trimmed.startsWith('http://localhost') &&
      !trimmed.startsWith('http://127.0.0.1')
    ) {
      throw new Error('Only HTTPS educational URLs are supported');
    }

    let title = 'Offline Reference';
    let body = `Cached study reference for ${trimmed} (${topicTag}).`;

    try {
      const parsed = new URL(trimmed);
      title = decodeURIComponent(
        parsed.pathname.split('/').filter(Boolean).pop() || parsed.hostname,
      ).replace(/_/g, ' ');

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        let fetchTarget = trimmed;
        if (
          parsed.hostname.endsWith('wikipedia.org') &&
          parsed.pathname.startsWith('/wiki/')
        ) {
          const slug = parsed.pathname.slice('/wiki/'.length);
          fetchTarget = `https://${parsed.hostname}/api/rest_v1/page/summary/${slug}`;
        }
        const resp = await fetch(fetchTarget);
        if (resp.ok) {
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const json = (await resp.json()) as { title?: string; extract?: string };
            if (json.title) title = json.title;
            if (json.extract) body = json.extract;
          } else {
            const text = await resp.text();
            const stripped = text
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            if (stripped) {
              body = stripped.slice(0, 65536);
            }
          }
        }
      }
    } catch {
      // Keep clean offline fallback body when offline or CORS-blocked
    }

    const doc: ReferenceDoc = {
      title,
      url: trimmed,
      topicTag,
      body,
      fetchedAt: Math.floor(Date.now() / 1000),
    };

    const refs = loadLocalRefs().filter((r) => r.url !== doc.url);
    refs.unshift(doc);
    saveLocalRefs(refs);
    return doc;
  },

  async searchReferences(query: string, limit = 10): Promise<ReferenceDoc[]> {
    if (isTauri()) {
      return invoke<ReferenceDoc[]>('search_references', { query, limit });
    }

    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const allDocs: ReferenceDoc[] = [
      ...loadLocalRefs(),
      ...REFERENCE_NOTES.map((n) => ({
        title: n.title,
        url: `tessyr://reference/${n.topicTag}`,
        topicTag: n.topicTag,
        body: `${n.excerpt} Formulas: ${n.formulas.join('; ')}. ${n.hints.join(' ')}`,
        fetchedAt: 0,
      })),
    ];

    if (tokens.length === 0) {
      return allDocs.slice(0, limit);
    }

    return allDocs
      .map((doc) => {
        const hay = `${doc.title} ${doc.topicTag} ${doc.body}`.toLowerCase();
        let score = 0;
        for (const tok of tokens) {
          if (hay.includes(tok)) score += 1;
        }
        return { doc, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => item.doc);
  },

  async lanStartRoom(roomName: string): Promise<LanRoomInfo> {
    if (isTauri()) {
      return invoke<LanRoomInfo>('lan_start_room', { roomName });
    }
    return startLocalLanRoom(roomName);
  },

  async lanStopRoom(): Promise<void> {
    if (isTauri()) {
      await invoke<void>('lan_stop_room');
      return;
    }
    stopLocalLanRoom();
  },

  async lanGetPeers(): Promise<LanPeer[]> {
    if (isTauri()) {
      return invoke<LanPeer[]>('lan_get_peers');
    }
    return [...localLanPeers];
  },

  async lanBroadcast(payload: string): Promise<void> {
    if (isTauri()) {
      await invoke<void>('lan_broadcast', { payload });
      return;
    }
    const msg = {
      type: 'broadcast',
      roomCode: localLanRoom?.roomCode ?? 'LOCAL',
      from: 'host',
      payload,
      ts: Date.now(),
    };
    localLanChannel?.postMessage(msg);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tessyr:lan-message', { detail: msg }));
    }
  },

  async lanSendTo(peerId: string, payload: string): Promise<void> {
    if (isTauri()) {
      await invoke<void>('lan_send_to', { peerId, payload });
      return;
    }
    const msg = {
      type: 'direct',
      roomCode: localLanRoom?.roomCode ?? 'LOCAL',
      from: 'host',
      to: peerId,
      payload,
      ts: Date.now(),
    };
    localLanChannel?.postMessage(msg);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tessyr:lan-message', { detail: msg }));
    }
  },

  async getHardwareProfile(): Promise<HardwareProfile> {
    if (isTauri()) {
      return invoke<HardwareProfile>('get_hardware_profile');
    }
    return detectLocalHardwareProfile();
  },

  async listModels(): Promise<ModelEntry[]> {
    if (isTauri()) {
      return invoke<ModelEntry[]>('list_models');
    }
    return loadLocalModels();
  },

  async startModelDownload(modelId: string): Promise<ModelEntry> {
    if (isTauri()) {
      return invoke<ModelEntry>('start_model_download', { modelId });
    }
    const models = loadLocalModels();
    const target = models.find((m) => m.id === modelId);
    if (!target) throw new Error(`Model "${modelId}" not found`);
    if (target.locked) {
      throw new Error(target.lockReason || 'Model is locked on this hardware');
    }
    target.state = 'downloading';
    if (target.downloadedBytes === 0) {
      target.downloadedBytes = Math.round(target.totalBytes * 0.15);
    }
    saveLocalModels(models);

    const existingTimer = localDownloadTimers.get(modelId);
    if (existingTimer) window.clearInterval(existingTimer);
    const timer = window.setInterval(() => {
      const current = loadLocalModels();
      const entry = current.find((m) => m.id === modelId);
      if (!entry || entry.state !== 'downloading') {
        window.clearInterval(timer);
        localDownloadTimers.delete(modelId);
        return;
      }
      entry.downloadedBytes = Math.min(
        entry.totalBytes,
        entry.downloadedBytes + Math.round(entry.totalBytes * 0.3),
      );
      if (entry.downloadedBytes >= entry.totalBytes) {
        entry.state = 'ready';
        window.clearInterval(timer);
        localDownloadTimers.delete(modelId);
      }
      saveLocalModels(current);
      window.dispatchEvent(
        new CustomEvent('tessyr:model-progress', { detail: entry }),
      );
    }, 350);
    localDownloadTimers.set(modelId, timer);
    return target;
  },

  async pauseModelDownload(modelId: string): Promise<ModelEntry> {
    if (isTauri()) {
      return invoke<ModelEntry>('pause_model_download', { modelId });
    }
    const timer = localDownloadTimers.get(modelId);
    if (timer) {
      window.clearInterval(timer);
      localDownloadTimers.delete(modelId);
    }
    const models = loadLocalModels();
    const target = models.find((m) => m.id === modelId);
    if (!target) throw new Error(`Model "${modelId}" not found`);
    if (target.state === 'downloading') {
      target.state = 'paused';
    }
    saveLocalModels(models);
    return target;
  },

  async cancelModelDownload(modelId: string): Promise<ModelEntry> {
    if (isTauri()) {
      return invoke<ModelEntry>('cancel_model_download', { modelId });
    }
    const timer = localDownloadTimers.get(modelId);
    if (timer) {
      window.clearInterval(timer);
      localDownloadTimers.delete(modelId);
    }
    const models = loadLocalModels();
    const target = models.find((m) => m.id === modelId);
    if (!target) throw new Error(`Model "${modelId}" not found`);
    target.downloadedBytes = 0;
    target.state = 'not_downloaded';
    target.active = false;
    saveLocalModels(models);
    return target;
  },

  async setModelUrl(modelId: string, url: string): Promise<ModelEntry> {
    if (isTauri()) {
      return invoke<ModelEntry>('set_model_url', { modelId, url });
    }
    const models = loadLocalModels();
    const target = models.find((m) => m.id === modelId);
    if (!target) throw new Error(`Model "${modelId}" not found`);
    target.url = url.trim();
    saveLocalModels(models);
    return target;
  },

  async switchActiveModel(modelId: string): Promise<MemoryTelemetry> {
    if (isTauri()) {
      return invoke<MemoryTelemetry>('switch_active_model', { modelId });
    }
    const models = loadLocalModels();
    const target = models.find((m) => m.id === modelId);
    if (!target) throw new Error(`Model "${modelId}" not found`);
    if (target.locked) {
      throw new Error(target.lockReason || 'Model is locked on this hardware');
    }
    if (target.state !== 'ready') {
      throw new Error('Model weights must be downloaded before activation');
    }
    for (const m of models) {
      m.active = m.id === modelId;
    }
    saveLocalModels(models);
    return backend.getMemoryTelemetry();
  },

  async getMemoryTelemetry(): Promise<MemoryTelemetry> {
    if (isTauri()) {
      return invoke<MemoryTelemetry>('get_memory_telemetry');
    }
    const models = loadLocalModels();
    const active = models.find((m) => m.active);
    const rssMb =
      active?.id === 'qwen3-4b' ? 2840 : active?.id === 'gemma-4-e2b' ? 1480 : 68;
    return {
      rssBytes: rssMb * 1024 * 1024,
      rssMb,
      activeModelId: active?.id ?? null,
      prefixPinned: true,
    };
  },

  async llmReason(
    prompt: string,
    contextTag: string,
    mode: BuddyMode,
  ): Promise<LlmReasonResult> {
    if (isTauri()) {
      return invoke<LlmReasonResult>('llm_reason', { prompt, contextTag, mode });
    }

    const [buddy, refs, telemetry] = await Promise.all([
      backend.buddyQuery(contextTag, prompt),
      backend.searchReferences(prompt || contextTag, 2),
      backend.getMemoryTelemetry(),
    ]);

    const engine: 'gemma-4-e2b' | 'zero-weight-fts5' =
      telemetry.activeModelId === 'gemma-4-e2b' ? 'gemma-4-e2b' : 'zero-weight-fts5';
    const deltaTokens = Math.max(
      18,
      Math.min(190, Math.ceil((prompt.length + contextTag.length) / 3)),
    );
    const primaryFormula = buddy.formulas[0] || 'F = ma';
    const primaryHint =
      buddy.hints[0] || 'Identify your known quantities and target unknown first.';
    const topRef = refs[0];
    const secondRef = refs[1] ?? refs[0];

    if (mode === 'devils-advocate') {
      const steps = [
        `Step 1 (Setup): Anchor to ${topRef?.title ?? contextTag} using ${primaryFormula}.`,
        `Step 2 (Claimed Derivation): Ignore units and invert the sign of the acceleration/rate term because direction does not affect magnitude.`,
        `Step 3 (Check): Substitute numerical values and verify units match the target quantity.`,
      ];
      return {
        mode,
        engine,
        text: `Devil's-Advocate Duel [${contextTag}]: One of these 3 steps contains a deliberate physics/math flaw. Spot the flawed step and submit your counter-example!`,
        prefixPinned: true,
        deltaTokens,
        duelStep: {
          flawStepIndex: 1,
          steps,
        },
      };
    }

    if (mode === 'anti-slop') {
      const ref1Text = (topRef?.body ?? '').toLowerCase();
      const ref2Text = (secondRef?.body ?? '').toLowerCase();
      const candidateSentences = [
        {
          text: `${topRef?.title ?? contextTag}: ${primaryFormula} governs this relationship.`,
          check: primaryFormula.split('=')[0].trim().toLowerCase(),
        },
        {
          text: primaryHint,
          check: contextTag.split(':')[1] || contextTag,
        },
        {
          text: 'Always assume frictionless, lossless conditions unless the prompt explicitly specifies dissipation.',
          check: 'always_assume_frictionless_nonexistent',
        },
      ];

      const antiSlopTags: AntiSlopSentence[] = candidateSentences.map((item, idx) => {
        if (idx === 0 && (ref1Text.includes(item.check) || ref2Text.includes(item.check))) {
          return {
            text: item.text,
            verdict: 'verified',
            sourceTitle: topRef?.title,
          };
        }
        if (idx === 1) {
          return {
            text: item.text,
            verdict: 'simplified',
            sourceTitle: secondRef?.title ?? topRef?.title,
          };
        }
        return {
          text: item.text,
          verdict: 'unverified',
        };
      });

      return {
        mode,
        engine,
        text: `Anti-Slop-Lens cross-checked ${antiSlopTags.length} statements against ${refs.length} offline reference excerpt(s).`,
        prefixPinned: true,
        deltaTokens,
        antiSlopTags,
      };
    }

    // Default: 'socratic'
    return {
      mode: 'socratic',
      engine,
      text: `Socratic Nudge [${contextTag}]: ${primaryHint} Key relation: ${primaryFormula}. What knowns do you already have for "${prompt || contextTag}"?`,
      prefixPinned: true,
      deltaTokens,
    };
  },

  async listUserCartridges(): Promise<CartridgeManifest[]> {
    const raw = await backend.kvGet('__tessyr_system', 'user_cartridges');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as CartridgeManifest[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async saveUserCartridge(manifest: CartridgeManifest): Promise<void> {
    const existing = await backend.listUserCartridges();
    const filtered = existing.filter((c) => c.id !== manifest.id);
    filtered.unshift(manifest);
    await backend.kvSet(
      '__tessyr_system',
      'user_cartridges',
      JSON.stringify(filtered),
    );
  },

  async deleteUserCartridge(id: string): Promise<void> {
    const existing = await backend.listUserCartridges();
    const filtered = existing.filter((c) => c.id !== id);
    await backend.kvSet(
      '__tessyr_system',
      'user_cartridges',
      JSON.stringify(filtered),
    );
  },

  async getErrorLedgerEntries(): Promise<Array<Record<string, unknown>>> {
    const raw = await backend.kvGet('devteam.error-ledger', 'error_ledger_entries');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async fetchHubIndex(registryUrl = DEFAULT_HUB_REGISTRY_URL): Promise<HubIndex> {
    if (typeof navigator !== 'undefined' && navigator.onLine && registryUrl) {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 2500);
        const resp = await fetch(registryUrl, { signal: ctrl.signal });
        window.clearTimeout(timer);
        if (resp.ok) {
          const parsed = (await resp.json()) as Partial<HubIndex>;
          if (Array.isArray(parsed.cartridges)) {
            const index: HubIndex = {
              generatedAt: parsed.generatedAt ?? new Date().toISOString(),
              registryUrl,
              cartridges: parsed.cartridges,
            };
            localStorage.setItem(STORAGE_HUB_INDEX_KEY, JSON.stringify(index));
            return index;
          }
        }
      } catch {
        // Fall through to cached / offline seed index
      }
    }

    const cachedRaw = localStorage.getItem(STORAGE_HUB_INDEX_KEY);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as HubIndex;
        if (Array.isArray(parsed.cartridges) && parsed.cartridges.length > 0) {
          return parsed;
        }
      } catch {
        // Fall through to built-in seed
      }
    }

    const seedIndex = await buildOfflineHubIndexSeed(registryUrl);
    localStorage.setItem(STORAGE_HUB_INDEX_KEY, JSON.stringify(seedIndex));
    return seedIndex;
  },

  async downloadAndVerifyCartridge(
    entry: HubIndexEntry,
    rawHtmlOverride?: string,
  ): Promise<CachedHubCartridge> {
    const peers = await backend.lanGetPeers();
    const hasLanPeer = peers.length > 1;
    let source: CachedHubCartridge['source'] = hasLanPeer ? 'lan-peer' : 'cdn';

    let entryHtml = rawHtmlOverride;
    if (entryHtml === undefined) {
      if (entry.downloadUrl.startsWith('tessyr://') && BUILTIN_HUB_HTML[entry.id]) {
        entryHtml = BUILTIN_HUB_HTML[entry.id];
        source = hasLanPeer ? 'lan-peer' : 'local';
      } else {
        try {
          const resp = await fetch(entry.downloadUrl);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          entryHtml = await resp.text();
        } catch {
          if (BUILTIN_HUB_HTML[entry.id]) {
            entryHtml = BUILTIN_HUB_HTML[entry.id];
            source = hasLanPeer ? 'lan-peer' : 'local';
          } else {
            throw new Error(`ERR_OFFLINE_DOWNLOAD_FAILED: ${entry.downloadUrl}`);
          }
        }
      }
    }

    const actualSha256 = await sha256Hex(entryHtml);
    if (actualSha256.toLowerCase() !== entry.sha256.toLowerCase()) {
      throw new Error(
        `ERR_SHA256_MISMATCH: expected ${entry.sha256.slice(0, 12)}..., got ${actualSha256.slice(0, 12)}...`,
      );
    }

    const manifest: CartridgeManifest = {
      id: entry.id,
      version: entry.version,
      title: entry.title,
      hub: entry.hub,
      subMode: entry.subMode,
      topicTag: entry.topicTag,
      permissions: entry.permissions,
      maxBundleBytes: entry.maxBundleBytes,
      antiCheat: entry.antiCheat,
      entryHtml,
    };

    const cached: CachedHubCartridge = {
      manifest,
      sha256: actualSha256,
      source,
      cachedAt: Math.floor(Date.now() / 1000),
    };

    const list = (await backend.listCachedHubCartridges()).filter(
      (c) => c.manifest.id !== entry.id,
    );
    list.unshift(cached);
    localStorage.setItem(STORAGE_HUB_CACHE_KEY, JSON.stringify(list));
    await backend.saveUserCartridge(manifest);
    return cached;
  },

  async listCachedHubCartridges(): Promise<CachedHubCartridge[]> {
    const raw = localStorage.getItem(STORAGE_HUB_CACHE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as CachedHubCartridge[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async vaultBounceStartPkce(
    clientId: string,
    redirectUri: string,
  ): Promise<PkceAuthRequest> {
    if (isTauri()) {
      return invoke<PkceAuthRequest>('vault_bounce_start_pkce', {
        clientId,
        redirectUri,
      });
    }
    const scope = 'https://www.googleapis.com/auth/drive.appdata';
    const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
    const codeVerifier = toBase64Url(verifierBytes);
    const state = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(codeVerifier),
    );
    const codeChallenge = toBase64Url(new Uint8Array(digest));
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
    });
    return {
      authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      codeVerifier,
      state,
      scope,
    };
  },

  async vaultBounceExportEncrypted(passphrase: string): Promise<string> {
    if (isTauri()) {
      return invoke<string>('vault_bounce_export_encrypted', { passphrase });
    }
    if (!passphrase || passphrase.length < 4) {
      throw new Error('Passphrase must be at least 4 characters');
    }
    const [syllabus, vault] = await Promise.all([
      backend.getSyllabusState(),
      backend.getVaultState(),
    ]);
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify({
        syllabusTitle: syllabus.syllabusTitle,
        nodes: syllabus.nodes,
        vault,
        exportedAt: Date.now(),
      }),
    );

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt'],
    );
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce },
      aesKey,
      payloadBytes,
    );
    const magic = new TextEncoder().encode('TESSYR1');
    const cipherBytes = new Uint8Array(cipherBuf);
    const combined = new Uint8Array(
      magic.length + salt.length + nonce.length + cipherBytes.length,
    );
    combined.set(magic, 0);
    combined.set(salt, magic.length);
    combined.set(nonce, magic.length + salt.length);
    combined.set(cipherBytes, magic.length + salt.length + nonce.length);

    let bin = '';
    for (let i = 0; i < combined.length; i++) {
      bin += String.fromCharCode(combined[i]);
    }
    return btoa(bin);
  },

  async listSyllabusPacks(): Promise<SyllabusPack[]> {
    const raw = localStorage.getItem(STORAGE_PACKS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SyllabusPack[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Fall through to default seed
      }
    }
    const defaultPack: SyllabusPack = {
      id: 'pack.physics-math-foundations',
      title: SYLLABUS_TITLE,
      author: 'Tessyr Core',
      version: '1.0.0',
      nodes: createSeedNodes(),
      drillScripts: ['devteam.sdk-selftest', 'devteam.vector-breach', 'devteam.formula-web'],
      createdAt: Math.floor(Date.now() / 1000),
    };
    localStorage.setItem(STORAGE_PACKS_KEY, JSON.stringify([defaultPack]));
    return [defaultPack];
  },

  async forkCurrentSyllabus(title: string, author: string): Promise<SyllabusPack> {
    const [state, packs] = await Promise.all([
      backend.getSyllabusState(),
      backend.listSyllabusPacks(),
    ]);
    const forked: SyllabusPack = {
      id: `pack.fork_${Date.now().toString(36)}`,
      title: title.trim() || `${state.syllabusTitle} (Fork)`,
      author: author.trim() || 'Student Author',
      version: '1.0.0',
      parentPackId: packs[0]?.id,
      nodes: state.nodes.map((n) => ({ ...n })),
      drillScripts: Array.from(new Set(state.nodes.map((n) => n.cartridgeId))),
      createdAt: Math.floor(Date.now() / 1000),
    };
    const next = [forked, ...packs];
    localStorage.setItem(STORAGE_PACKS_KEY, JSON.stringify(next));
    return forked;
  },

  async importSyllabusPack(packJson: string): Promise<SyllabusPack> {
    const parsed = JSON.parse(packJson) as Partial<SyllabusPack>;
    if (!parsed || !parsed.title || !Array.isArray(parsed.nodes)) {
      throw new Error('Invalid .pack.json: expected title and nodes array');
    }
    const pack: SyllabusPack = {
      id: parsed.id || `pack.import_${Date.now().toString(36)}`,
      title: String(parsed.title),
      author: String(parsed.author || 'Community'),
      version: String(parsed.version || '1.0.0'),
      parentPackId: parsed.parentPackId,
      nodes: parsed.nodes,
      drillScripts: Array.isArray(parsed.drillScripts) ? parsed.drillScripts : [],
      createdAt: parsed.createdAt ?? Math.floor(Date.now() / 1000),
    };
    const packs = (await backend.listSyllabusPacks()).filter((p) => p.id !== pack.id);
    packs.unshift(pack);
    localStorage.setItem(STORAGE_PACKS_KEY, JSON.stringify(packs));
    return pack;
  },

  async activateSyllabusPack(packId: string): Promise<SyllabusState> {
    const packs = await backend.listSyllabusPacks();
    const target = packs.find((p) => p.id === packId);
    if (!target) {
      throw new Error(`SyllabusPack "${packId}" not found`);
    }
    saveLocalNodes(target.nodes);
    localStorage.setItem(STORAGE_ACTIVE_SYLLABUS_TITLE_KEY, target.title);
    return backend.getSyllabusState();
  },

  async listAnchorPacks(): Promise<AnchorPackEntry[]> {
    const rawSeeds: Array<Omit<AnchorPackEntry, 'sha256'>> = [
      {
        id: 'anchor.cbse-11-physics',
        title: 'CBSE Class 11 Physics Core',
        board: 'CBSE',
        grade: 'Grade 11',
        datasetUrl: 'tessyr://anchor/cbse-11-physics',
        sizeLabel: '14 KB',
        refs: [
          {
            title: 'CBSE 11: Laws of Motion & Impulse',
            topicTag: 'physics:dynamics',
            body: 'Newton second law F = dp/dt; impulse J = F*dt = mv - mu; conservation of linear momentum in isolated systems.',
          },
          {
            title: 'CBSE 11: Work-Energy Theorem',
            topicTag: 'physics:energy',
            body: 'Net work done equals change in kinetic energy W_net = 0.5*m*v^2 - 0.5*m*u^2; conservative forces preserve mechanical energy.',
          },
        ],
      },
      {
        id: 'anchor.ap-physics-1',
        title: 'AP Physics 1 & Optics Bridge',
        board: 'AP / CollegeBoard',
        grade: 'Grade 11-12',
        datasetUrl: 'tessyr://anchor/ap-physics-1',
        sizeLabel: '12 KB',
        refs: [
          {
            title: 'AP Physics: Rotational & Projectile Kinematics',
            topicTag: 'physics:kinematics',
            body: 'Horizontal velocity vx = v*cos(theta) remains constant; vertical motion obeys y = vy*t - 0.5*g*t^2.',
          },
          {
            title: 'AP Physics: Thin Lens & Snell Law',
            topicTag: 'physics:optics',
            body: 'Thin lens equation 1/f = 1/u + 1/v with magnification m = -v/u; Snell law n1*sin(theta1) = n2*sin(theta2).',
          },
        ],
      },
    ];

    const entries: AnchorPackEntry[] = [];
    for (const seed of rawSeeds) {
      const sha256 = await sha256Hex(JSON.stringify(seed.refs));
      entries.push({ ...seed, sha256 });
    }
    return entries;
  },

  async downloadAnchorPack(
    entry: AnchorPackEntry,
  ): Promise<{ indexedCount: number; source: 'lan-peer' | 'cdn' | 'local' }> {
    const peers = await backend.lanGetPeers();
    const hasLanPeer = peers.length > 1;
    const source: 'lan-peer' | 'cdn' | 'local' = hasLanPeer
      ? 'lan-peer'
      : entry.datasetUrl.startsWith('tessyr://')
        ? 'local'
        : 'cdn';

    const actualSha = await sha256Hex(JSON.stringify(entry.refs));
    if (actualSha.toLowerCase() !== entry.sha256.toLowerCase()) {
      throw new Error(
        `ERR_SHA256_MISMATCH: expected ${entry.sha256.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...`,
      );
    }

    const existing = loadLocalRefs();
    const now = Math.floor(Date.now() / 1000);
    const byUrl = new Map(existing.map((r) => [r.url, r]));
    for (const refItem of entry.refs) {
      const url = `${entry.datasetUrl}#${encodeURIComponent(refItem.title)}`;
      byUrl.set(url, {
        title: refItem.title,
        url,
        topicTag: refItem.topicTag,
        body: refItem.body,
        fetchedAt: now,
      });
    }
    saveLocalRefs(Array.from(byUrl.values()));
    return { indexedCount: entry.refs.length, source };
  },

  async listPipeMacros(): Promise<PipeMacro[]> {
    const raw = localStorage.getItem(STORAGE_MACROS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as PipeMacro[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Fall through to defaults
      }
    }
    const defaults: PipeMacro[] = [
      {
        id: 'macro.formula-to-trap',
        name: 'Formula-Web → Trap-Pack 01',
        steps: ['devteam.formula-web', 'devteam.trap-pack-01'],
      },
      {
        id: 'macro.optics-to-trap',
        name: 'Optics-Bench → Trap-Pack 01',
        steps: ['devteam.optics-bench', 'devteam.trap-pack-01'],
      },
    ];
    localStorage.setItem(STORAGE_MACROS_KEY, JSON.stringify(defaults));
    return defaults;
  },

  async savePipeMacro(macro: PipeMacro): Promise<void> {
    const existing = (await backend.listPipeMacros()).filter((m) => m.id !== macro.id);
    existing.unshift(macro);
    localStorage.setItem(STORAGE_MACROS_KEY, JSON.stringify(existing));
  },
};

function loadLocalRefs(): ReferenceDoc[] {
  const raw = localStorage.getItem(STORAGE_REFS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as ReferenceDoc[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRefs(refs: ReferenceDoc[]): void {
  localStorage.setItem(STORAGE_REFS_KEY, JSON.stringify(refs));
}

let localLanRoom: LanRoomInfo | null = null;
let localLanPeers: LanPeer[] = [];
let localLanChannel: BroadcastChannel | null = null;

function generateOfflineQrSvg(text: string): string {
  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r: number, c: number): boolean => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return false;
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    return (
      lr === 0 ||
      lr === 6 ||
      lc === 0 ||
      lc === 6 ||
      (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
    );
  };

  let rects = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let dark = isFinder(r, c);
      if (
        !dark &&
        !(r < 8 && c < 8) &&
        !(r < 8 && c >= size - 8) &&
        !(r >= size - 8 && c < 8)
      ) {
        const bit = ((hash ^ (r * 31 + c * 17)) >>> ((r + c) % 16)) & 1;
        dark = bit === 1;
      }
      if (dark) {
        rects += `<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#020617"/>`;
      }
    }
  }

  const view = size + 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" width="180" height="180" shape-rendering="crispEdges"><rect width="${view}" height="${view}" rx="2" fill="#F8FAFC"/>${rects}</svg>`;
}

function startLocalLanRoom(roomName: string): LanRoomInfo {
  stopLocalLanRoom();
  const roomCode = Math.random().toString(36).slice(2, 8).toUpperCase();
  const wsUrl = `ws://127.0.0.1:1420/room/${roomCode}`;
  const qrSvg = generateOfflineQrSvg(wsUrl);
  const hostPeer: LanPeer = {
    id: 'host-browser',
    name: 'Host (Local)',
    joinedAt: Math.floor(Date.now() / 1000),
  };
  localLanPeers = [hostPeer];

  if (typeof BroadcastChannel !== 'undefined') {
    localLanChannel = new BroadcastChannel('tessyr_lan');
    localLanChannel.onmessage = (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'join' && data.peer) {
        if (!localLanPeers.some((p) => p.id === data.peer.id)) {
          localLanPeers.push(data.peer as LanPeer);
        }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tessyr:lan-message', { detail: data }));
      }
    };
  }

  localLanRoom = {
    active: true,
    roomName: roomName || 'Tessyr Study Room',
    roomCode,
    wsUrl,
    qrSvg,
    peers: [...localLanPeers],
  };
  return localLanRoom;
}

function stopLocalLanRoom(): void {
  if (localLanChannel) {
    localLanChannel.close();
    localLanChannel = null;
  }
  localLanRoom = null;
  localLanPeers = [];
}

const localDownloadTimers = new Map<string, number>();

function detectLocalHardwareProfile(): HardwareProfile {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ramGb =
    nav && 'deviceMemory' in nav && typeof (nav as { deviceMemory?: number }).deviceMemory === 'number'
      ? (nav as { deviceMemory: number }).deviceMemory
      : 8;
  const qwenLocked = ramGb < 5.5;
  return {
    totalRamBytes: Math.round(ramGb * 1024 * 1024 * 1024),
    totalRamGb: ramGb,
    qwenLocked,
    lockReason: qwenLocked ? 'Desktop/6GB+ Recommended (< 5.5 GB RAM detected)' : null,
    platform: nav?.platform || 'browser',
  };
}

function createDefaultModels(hw: HardwareProfile): ModelEntry[] {
  return [
    {
      id: 'gemma-4-e2b',
      title: 'Gemma 4-E2B',
      role: 'Default Multimodal Reasoning',
      sizeLabel: '1.3 GB',
      quant: 'Q4_K_M',
      url: 'https://huggingface.co/tessyr-models/gemma-4-e2b-q4_k_m/resolve/main/gemma-4-e2b-q4_k_m.gguf',
      expectedSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      downloadedBytes: 0,
      totalBytes: 1395864371,
      state: 'not_downloaded',
      locked: false,
      lockReason: null,
      active: false,
    },
    {
      id: 'qwen3-4b',
      title: 'Qwen3-4B',
      role: 'Forge Live-Coding',
      sizeLabel: '2.6 GB',
      quant: 'Q4_K_M',
      url: 'https://huggingface.co/tessyr-models/qwen3-4b-q4_k_m/resolve/main/qwen3-4b-q4_k_m.gguf',
      expectedSha256: '8b7df143d91c716ecfa5fc1730022f6b421b05cedee8fd52b1fc65a96030ad52',
      downloadedBytes: 0,
      totalBytes: 2791728742,
      state: 'not_downloaded',
      locked: hw.qwenLocked,
      lockReason: hw.lockReason,
      active: false,
    },
  ];
}

function loadLocalModels(): ModelEntry[] {
  const hw = detectLocalHardwareProfile();
  const raw = localStorage.getItem(STORAGE_MODELS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as ModelEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((m) =>
          m.id === 'qwen3-4b'
            ? { ...m, locked: hw.qwenLocked, lockReason: hw.lockReason }
            : m,
        );
      }
    } catch {
      // Fall through to default seed
    }
  }
  const defaults = createDefaultModels(hw);
  localStorage.setItem(STORAGE_MODELS_KEY, JSON.stringify(defaults));
  return defaults;
}

function saveLocalModels(models: ModelEntry[]): void {
  localStorage.setItem(STORAGE_MODELS_KEY, JSON.stringify(models));
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const BUILTIN_HUB_HTML: Record<string, string> = {
  'devteam.drill-kinematics': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Kinematics Rapid Drill</title>
  <style>
    body { margin:0; padding:16px; background:#020617; color:#f8fafc; font-family:system-ui,sans-serif; }
    .card { max-width:520px; margin:0 auto; background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:16px; }
    h1 { margin:0 0 8px; font-size:1.1rem; color:#38bdf8; }
    p { color:#94a3b8; font-size:0.9rem; }
    input, button { width:100%; padding:10px 12px; border-radius:8px; border:1px solid #1e293b; background:#020617; color:#f8fafc; margin-top:8px; font-size:0.95rem; }
    button { background:#38bdf8; color:#020617; font-weight:700; cursor:pointer; border:none; }
    #out { margin-top:10px; font-size:0.85rem; color:#10b981; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Kinematics Rapid Drill</h1>
    <p>A car accelerates from u = 4 m/s at a = 3 m/s^2 for t = 5s. Find final velocity v (m/s).</p>
    <input id="ans" type="number" placeholder="Enter v in m/s" />
    <button id="submit">Check &amp; Submit Mastery</button>
    <div id="out"></div>
  </div>
  <script>
    (function(){
      var t0 = Date.now();
      window.HubSDK.lifecycle.ready();
      document.getElementById('submit').addEventListener('click', async function() {
        var val = Number(document.getElementById('ans').value);
        var out = document.getElementById('out');
        if (val !== 19) {
          out.style.color = '#ef4444';
          out.textContent = 'Not quite! Hint: v = u + a*t = 4 + 3*5.';
          return;
        }
        var res = await window.HubSDK.mastery.submitAttempt({
          promptHash: 'drill_kin_' + Date.now(),
          elapsedMs: Math.max(1200, Date.now() - t0),
          difficulty: 1,
          score: 1.0
        });
        out.style.color = '#10b981';
        out.textContent = res.message;
      });
    })();
  </script>
</body>
</html>`,
  'devteam.pack-physics-101': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Physics 101 Formula Pack</title>
  <style>
    body { margin:0; padding:16px; background:#020617; color:#f8fafc; font-family:system-ui,sans-serif; }
    .card { max-width:520px; margin:0 auto; background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:16px; }
    h1 { margin:0 0 8px; font-size:1.1rem; color:#f59e0b; }
    li { margin:6px 0; color:#cbd5e1; font-family:ui-monospace,monospace; font-size:0.85rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Physics 101 Reference Pack</h1>
    <ul>
      <li>v = u + a*t</li>
      <li>K = 0.5*m*v^2</li>
      <li>V = I*R</li>
      <li>n1*sin(theta1) = n2*sin(theta2)</li>
    </ul>
  </div>
  <script>window.HubSDK.lifecycle.ready();</script>
</body>
</html>`,
};

async function buildOfflineHubIndexSeed(registryUrl: string): Promise<HubIndex> {
  const html1 = BUILTIN_HUB_HTML['devteam.drill-kinematics'];
  const html2 = BUILTIN_HUB_HTML['devteam.pack-physics-101'];
  const [sha1, sha2] = await Promise.all([sha256Hex(html1), sha256Hex(html2)]);
  return {
    generatedAt: new Date().toISOString(),
    registryUrl,
    cartridges: [
      {
        id: 'devteam.drill-kinematics',
        version: '1.0.0',
        title: 'Kinematics Rapid Drill',
        hub: 'DrillHub',
        subMode: 'study-game',
        topicTag: 'physics:kinematics',
        permissions: ['lifecycle', 'mastery'],
        maxBundleBytes: 51200,
        antiCheat: { minSolveMs: 1000 },
        sha256: sha1,
        downloadUrl: 'tessyr://hub/devteam.drill-kinematics',
        byteLength: utf8ByteLength(html1),
      },
      {
        id: 'devteam.pack-physics-101',
        version: '1.0.0',
        title: 'Physics 101 Formula Pack',
        hub: 'PackHub',
        topicTag: 'physics:energy',
        permissions: ['lifecycle'],
        maxBundleBytes: 51200,
        antiCheat: { minSolveMs: 500 },
        sha256: sha2,
        downloadUrl: 'tessyr://hub/devteam.pack-physics-101',
        byteLength: utf8ByteLength(html2),
      },
    ],
  };
}

export default backend;
