import { invoke } from '@tauri-apps/api/core';
import type {
  HardwareProfile,
  MerkleReceiptRow,
  ModelEntry,
  ReferenceDoc,
  SyllabusNode,
} from '../types/tessyr';

export { invoke };

export const STORAGE_NODES_KEY = 'tessyr_nodes_v1';
export const STORAGE_KV_KEY = 'tessyr_kv_v1';
export const STORAGE_ATTEMPTS_KEY = 'tessyr_attempts_v1';
export const STORAGE_RECEIPTS_KEY = 'tessyr_receipts_v1';
export const STORAGE_VAULT_META_KEY = 'tessyr_vault_meta_v1';
export const STORAGE_GHOST_TRACES_KEY = 'tessyr_ghost_traces_v1';
export const STORAGE_REFS_KEY = 'tessyr_refs_v1';
export const STORAGE_MODELS_KEY = 'tessyr_models_v1';
export const STORAGE_HUB_INDEX_KEY = 'tessyr_hub_index_v1';
export const STORAGE_HUB_CACHE_KEY = 'tessyr_hub_cache_v1';
export const STORAGE_ACTIVE_SYLLABUS_TITLE_KEY = 'tessyr_active_syllabus_title_v1';
export const STORAGE_PACKS_KEY = 'tessyr_syllabus_packs_v1';
export const STORAGE_MACROS_KEY = 'tessyr_pipe_macros_v1';

export const DEFAULT_HUB_REGISTRY_URL =
  'https://raw.githubusercontent.com/tessyr-os/hub-registry/main/index.min.json';

export const KV_QUOTA_BYTES = 256 * 1024;
export const SYLLABUS_TITLE = 'Physics & Math Foundations';
export const GENESIS_HASH = '0'.repeat(64);
export const DEFAULT_AVATAR_DNA = 'v1:bg04:sh02:ey05:ac01:rm03';

export interface AttemptRecord {
  nodeId: string;
  cartridgeId: string;
  promptHash: string;
  elapsedMs: number;
  difficulty: number;
  score: number;
  sessionId: string;
  createdAt: number;
}

export interface LocalVaultMeta {
  merkleRoot: string;
  unlockedBitmask: string;
  breakRoomCredits: number;
  avatarDna: string;
}

export interface LocalGhostTrace {
  cartridgeId: string;
  seed: string;
  totalMs: number;
  traceJson: string;
  createdAt: number;
}

export interface ReferenceNote {
  title: string;
  topicTag: string;
  excerpt: string;
  hints: string[];
  formulas: string[];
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

export type KvStoreMap = Record<string, Record<string, string>>;

export const SEEDED_REFS: ReferenceNote[] = [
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

export const NODE_CARTRIDGE_MIGRATION: Record<string, string> = {
  n2_kinematics_1d: 'devteam.vector-breach',
  n3_vectors_2d: 'devteam.vector-breach',
  n4_newtons_laws: 'devteam.error-ledger',
  n5_energy_work: 'devteam.formula-web',
  n7_algebra_quadratics: 'devteam.formula-web',
  n10_ohms_circuits: 'devteam.circuit-zero',
  n11_logic_gates: 'devteam.circuit-zero',
};

export const SEEDED_NODES: SyllabusNode[] = [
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

export function createSeedNodes(): SyllabusNode[] {
  return SEEDED_NODES.map((n) => ({
    ...n,
    prerequisites: [...n.prerequisites],
    shortcuts: [...n.shortcuts],
  }));
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeMerkleRoot(receipts: MerkleReceiptRow[]): Promise<string> {
  const allHashes = receipts.map((r) => r.hash).join('');
  const latestHash = receipts.length > 0 ? receipts[receipts.length - 1].hash : GENESIS_HASH;
  const [p1, p2] = await Promise.all([
    sha256Hex(allHashes),
    sha256Hex(`root:${latestHash}:${receipts.length}`),
  ]);
  return p1 + p2;
}

export function computeUnlockedBitmask(nodes: SyllabusNode[]): string {
  let mask = 0;
  nodes.forEach((node, idx) => {
    if (node.state !== 'fogged') {
      mask |= 1 << idx;
    }
  });
  return '0x' + mask.toString(16).padStart(4, '0');
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function readStorageJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeStorageJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadLocalNodes(): SyllabusNode[] {
  const parsed = readStorageJson<SyllabusNode[]>(STORAGE_NODES_KEY);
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
      saveLocalNodes(parsed);
    }
    return parsed;
  }
  const seeded = createSeedNodes();
  saveLocalNodes(seeded);
  return seeded;
}

export function saveLocalNodes(nodes: SyllabusNode[]): void {
  writeStorageJson(STORAGE_NODES_KEY, nodes);
}

export function loadLocalKv(): KvStoreMap {
  const parsed = readStorageJson<KvStoreMap>(STORAGE_KV_KEY);
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export function saveLocalKv(kv: KvStoreMap): void {
  writeStorageJson(STORAGE_KV_KEY, kv);
}

export function loadLocalAttempts(): AttemptRecord[] {
  const parsed = readStorageJson<AttemptRecord[]>(STORAGE_ATTEMPTS_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLocalAttempts(attempts: AttemptRecord[]): void {
  writeStorageJson(STORAGE_ATTEMPTS_KEY, attempts);
}

export function loadLocalReceipts(): MerkleReceiptRow[] {
  const parsed = readStorageJson<MerkleReceiptRow[]>(STORAGE_RECEIPTS_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLocalReceipts(receipts: MerkleReceiptRow[]): void {
  writeStorageJson(STORAGE_RECEIPTS_KEY, receipts);
}

export function loadLocalVaultMeta(nodes: SyllabusNode[]): LocalVaultMeta {
  const parsed = readStorageJson<Partial<LocalVaultMeta>>(STORAGE_VAULT_META_KEY);
  if (parsed && typeof parsed === 'object') {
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
  }
  const initial: LocalVaultMeta = {
    merkleRoot: '0'.repeat(128),
    unlockedBitmask: computeUnlockedBitmask(nodes),
    breakRoomCredits: 5,
    avatarDna: DEFAULT_AVATAR_DNA,
  };
  saveLocalVaultMeta(initial);
  return initial;
}

export function saveLocalVaultMeta(meta: LocalVaultMeta): void {
  writeStorageJson(STORAGE_VAULT_META_KEY, meta);
}

export function loadLocalGhostTraces(): LocalGhostTrace[] {
  const parsed = readStorageJson<LocalGhostTrace[]>(STORAGE_GHOST_TRACES_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLocalGhostTraces(traces: LocalGhostTrace[]): void {
  writeStorageJson(STORAGE_GHOST_TRACES_KEY, traces);
}

export function loadLocalRefs(): ReferenceDoc[] {
  const parsed = readStorageJson<ReferenceDoc[]>(STORAGE_REFS_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLocalRefs(refs: ReferenceDoc[]): void {
  writeStorageJson(STORAGE_REFS_KEY, refs);
}

export function detectLocalHardwareProfile(): HardwareProfile {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ramGb =
    nav &&
    'deviceMemory' in nav &&
    typeof (nav as { deviceMemory?: number }).deviceMemory === 'number'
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

export function loadLocalModels(): ModelEntry[] {
  const hw = detectLocalHardwareProfile();
  const parsed = readStorageJson<ModelEntry[]>(STORAGE_MODELS_KEY);
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed.map((m) =>
      m.id === 'qwen3-4b'
        ? { ...m, locked: hw.qwenLocked, lockReason: hw.lockReason }
        : m,
    );
  }
  const defaults = createDefaultModels(hw);
  saveLocalModels(defaults);
  return defaults;
}

export function saveLocalModels(models: ModelEntry[]): void {
  writeStorageJson(STORAGE_MODELS_KEY, models);
}
