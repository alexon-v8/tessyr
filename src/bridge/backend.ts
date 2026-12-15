import { invoke } from '@tauri-apps/api/core';
import type {
  BuddyStubResponse,
  MasteryResult,
  SyllabusNode,
  SyllabusState,
} from '../types/tessyr';

const STORAGE_NODES_KEY = 'tessyr_nodes_v1';
const STORAGE_KV_KEY = 'tessyr_kv_v1';
const STORAGE_ATTEMPTS_KEY = 'tessyr_attempts_v1';
const KV_QUOTA_BYTES = 256 * 1024;
const SYLLABUS_TITLE = 'Physics & Math Foundations';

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

type KvStoreMap = Record<string, Record<string, string>>;

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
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
      hub: 'LabHub',
      cartridgeId: 'devteam.kinematics-1d',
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
      hub: 'LabHub',
      cartridgeId: 'devteam.vectors-2d',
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
      title: "Newton's Laws & Force Diagrams",
      topicTag: 'physics:dynamics',
      hub: 'DrillHub',
      cartridgeId: 'devteam.newtons-laws',
      hexQ: 1,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n2_kinematics_1d', 'n3_vectors_2d'],
      shortcuts: [],
    },
    {
      id: 'n5_energy_work',
      title: 'Work, Energy & Conservation',
      topicTag: 'physics:energy',
      hub: 'GameHub',
      cartridgeId: 'devteam.energy-work',
      hexQ: 2,
      hexR: 0,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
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
      title: 'Quadratics & Parabolic Roots',
      topicTag: 'math:algebra',
      hub: 'DrillHub',
      cartridgeId: 'devteam.algebra-quadratics',
      hexQ: -1,
      hexR: 1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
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
      title: "Ohm's Law & DC Circuits",
      topicTag: 'physics:circuits',
      hub: 'UtilHub',
      cartridgeId: 'devteam.ohms-circuits',
      hexQ: 1,
      hexR: -1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
      prerequisites: ['n5_energy_work', 'n7_algebra_quadratics'],
      shortcuts: [],
    },
    {
      id: 'n11_logic_gates',
      title: 'Boolean Logic & Digital Gates',
      topicTag: 'cs:logic',
      hub: 'GameHub',
      cartridgeId: 'devteam.logic-gates',
      hexQ: 2,
      hexR: -1,
      state: 'fogged',
      masteryLevel: 0,
      minSolveMs: 1500,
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
    const clearedCount = nodes.filter((n) => n.state === 'cleared').length;
    const masteryPercent =
      nodes.length > 0 ? Math.round((clearedCount / nodes.length) * 1000) / 10 : 0;
    return {
      syllabusTitle: SYLLABUS_TITLE,
      nodes,
      masteryPercent,
      receiptCount: attempts.length,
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

  async buddyQuery(contextTag: string, query: string): Promise<BuddyStubResponse> {
    if (isTauri()) {
      return invoke<BuddyStubResponse>('buddy_query', { contextTag, query });
    }
    return {
      mode: 'ZERO_WEIGHT_MODE',
      contextTag,
      message: `Buddy (Zero-Weight Mode) [${contextTag}]: Local heuristic hint for "${query}" — break the problem into knowns, units, and conservation laws before solving.`,
    };
  },
};

export default backend;
