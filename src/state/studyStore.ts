import type {
  GhostTraceRecord,
  MasteryResult,
  PipeMacro,
  SyllabusPack,
  SyllabusState,
  SyllabusNode,
} from '../types/tessyr';
import {
  GENESIS_HASH,
  KV_QUOTA_BYTES,
  STORAGE_ACTIVE_SYLLABUS_TITLE_KEY,
  STORAGE_MACROS_KEY,
  STORAGE_PACKS_KEY,
  SYLLABUS_TITLE,
  computeMerkleRoot,
  computeUnlockedBitmask,
  createSeedNodes,
  invoke,
  isTauri,
  loadLocalAttempts,
  loadLocalGhostTraces,
  loadLocalKv,
  loadLocalNodes,
  loadLocalReceipts,
  loadLocalVaultMeta,
  readStorageJson,
  saveLocalAttempts,
  saveLocalGhostTraces,
  saveLocalKv,
  saveLocalNodes,
  saveLocalReceipts,
  saveLocalVaultMeta,
  sha256Hex,
  utf8ByteLength,
  writeStorageJson,
  type SubmitMasteryInput,
} from './adapter';

export type { SubmitMasteryInput };

export function toStudentNode(node: SyllabusNode, creatorMode: boolean): SyllabusNode {
  if (!creatorMode && node.id === 'n1_sdk_selftest') {
    return {
      ...node,
      title: 'Kinematics Basics',
      cartridgeId: 'devteam.vector-breach',
    };
  }
  return node;
}

export async function getSyllabusState(): Promise<SyllabusState> {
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
}

export async function kvGet(cartridgeId: string, key: string): Promise<string | null> {
  if (isTauri()) {
    return invoke<string | null>('kv_get', { cartridgeId, key });
  }
  const store = loadLocalKv();
  const bucket = store[cartridgeId];
  if (!bucket || !(key in bucket)) return null;
  return bucket[key];
}

export async function kvSet(
  cartridgeId: string,
  key: string,
  value: string,
): Promise<void> {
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
}

export async function kvRemove(cartridgeId: string, key: string): Promise<void> {
  if (isTauri()) {
    await invoke<void>('kv_remove', { cartridgeId, key });
    return;
  }
  const store = loadLocalKv();
  if (store[cartridgeId] && key in store[cartridgeId]) {
    delete store[cartridgeId][key];
    saveLocalKv(store);
  }
}

export async function kvKeys(cartridgeId: string): Promise<string[]> {
  if (isTauri()) {
    return invoke<string[]>('kv_keys', { cartridgeId });
  }
  const store = loadLocalKv();
  return Object.keys(store[cartridgeId] ?? {});
}

export function submitMasteryAttempt(input: SubmitMasteryInput): Promise<MasteryResult>;
export function submitMasteryAttempt(
  nodeId: string,
  cartridgeId: string,
  promptHash: string,
  elapsedMs: number,
  difficulty: number,
  score: number,
  sessionId: string,
): Promise<MasteryResult>;
export async function submitMasteryAttempt(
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

export async function saveGhostTrace(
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
}

export async function getLatestGhostTrace(
  cartridgeId: string,
): Promise<GhostTraceRecord | null> {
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
}

export async function listSyllabusPacks(): Promise<SyllabusPack[]> {
  const parsed = readStorageJson<SyllabusPack[]>(STORAGE_PACKS_KEY);
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed;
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
  writeStorageJson(STORAGE_PACKS_KEY, [defaultPack]);
  return [defaultPack];
}

export async function forkCurrentSyllabus(
  title: string,
  author: string,
): Promise<SyllabusPack> {
  const [state, packs] = await Promise.all([getSyllabusState(), listSyllabusPacks()]);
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
  writeStorageJson(STORAGE_PACKS_KEY, [forked, ...packs]);
  return forked;
}

export async function importSyllabusPack(packJson: string): Promise<SyllabusPack> {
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
  const packs = (await listSyllabusPacks()).filter((p) => p.id !== pack.id);
  packs.unshift(pack);
  writeStorageJson(STORAGE_PACKS_KEY, packs);
  return pack;
}

export async function activateSyllabusPack(packId: string): Promise<SyllabusState> {
  const packs = await listSyllabusPacks();
  const target = packs.find((p) => p.id === packId);
  if (!target) {
    throw new Error(`SyllabusPack "${packId}" not found`);
  }
  saveLocalNodes(target.nodes);
  localStorage.setItem(STORAGE_ACTIVE_SYLLABUS_TITLE_KEY, target.title);
  return getSyllabusState();
}

export async function listPipeMacros(): Promise<PipeMacro[]> {
  const parsed = readStorageJson<PipeMacro[]>(STORAGE_MACROS_KEY);
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed;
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
  writeStorageJson(STORAGE_MACROS_KEY, defaults);
  return defaults;
}

export async function savePipeMacro(macro: PipeMacro): Promise<void> {
  const existing = (await listPipeMacros()).filter((m) => m.id !== macro.id);
  existing.unshift(macro);
  writeStorageJson(STORAGE_MACROS_KEY, existing);
}

export const studyStore = {
  toStudentNode,
  getSyllabusState,
  kvGet,
  kvSet,
  kvRemove,
  kvKeys,
  submitMasteryAttempt,
  saveGhostTrace,
  getLatestGhostTrace,
  listSyllabusPacks,
  forkCurrentSyllabus,
  importSyllabusPack,
  activateSyllabusPack,
  listPipeMacros,
  savePipeMacro,
};
