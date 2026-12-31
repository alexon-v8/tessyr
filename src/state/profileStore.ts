import type {
  AntiSlopSentence,
  BuddyMode,
  HardwareProfile,
  IntegrityReport,
  LanPeer,
  LanRoomInfo,
  LlmReasonResult,
  MemoryTelemetry,
  ModelEntry,
  PkceAuthRequest,
  ReceiptSummary,
  VaultState,
} from '../types/tessyr';
import {
  GENESIS_HASH,
  computeMerkleRoot,
  detectLocalHardwareProfile,
  invoke,
  isTauri,
  loadLocalModels,
  loadLocalNodes,
  loadLocalReceipts,
  loadLocalVaultMeta,
  readStorageJson,
  saveLocalModels,
  saveLocalVaultMeta,
  sha256Hex,
  toBase64Url,
  writeStorageJson,
} from './adapter';
import { buddyQuery, searchReferences } from './libraryStore';
import { getSyllabusState } from './studyStore';

const STORAGE_SETTINGS_KEY = 'tessyr_settings_v1';
const STORAGE_STUDY_STATS_KEY = 'tessyr_study_stats_v1';

export interface AppSettings {
  theme: 'dark' | 'light';
  creatorMode: boolean;
  dailyGoalMinutes: number;
}

export interface StudyStats {
  streakDays: number;
  xp: number;
  level: number;
  todayMinutes: number;
  weeklyMinutes: Array<{ day: string; minutes: number }>;
  topicsMastered: number;
}

interface StoredStudyStats extends StudyStats {
  lastActiveDate: string;
  masteredTopics: string[];
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  creatorMode: false,
  dailyGoalMinutes: 30,
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultWeeklyMinutes(): Array<{ day: string; minutes: number }> {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return days.map((day) => ({ day, minutes: 0 }));
}

function currentWeekdayLabel(): string {
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return labels[new Date().getDay()];
}

function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(xp / 100) + 1);
}

// ---------- Settings & Study Stats ----------

export function getSettings(): AppSettings {
  const parsed = readStorageJson<Partial<AppSettings>>(STORAGE_SETTINGS_KEY);
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  return {
    theme: parsed.theme === 'light' ? 'light' : 'dark',
    creatorMode: Boolean(parsed.creatorMode),
    dailyGoalMinutes:
      typeof parsed.dailyGoalMinutes === 'number' && parsed.dailyGoalMinutes > 0
        ? Math.round(parsed.dailyGoalMinutes)
        : DEFAULT_SETTINGS.dailyGoalMinutes,
  };
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const next: AppSettings = {
    ...getSettings(),
    ...partial,
  };
  writeStorageJson(STORAGE_SETTINGS_KEY, next);
  return next;
}

function loadStoredStudyStats(): StoredStudyStats {
  const parsed = readStorageJson<Partial<StoredStudyStats>>(STORAGE_STUDY_STATS_KEY);
  const today = todayIsoDate();
  if (parsed && typeof parsed === 'object') {
    const weekly =
      Array.isArray(parsed.weeklyMinutes) && parsed.weeklyMinutes.length === 7
        ? parsed.weeklyMinutes
        : defaultWeeklyMinutes();
    const isSameDay = parsed.lastActiveDate === today;
    const masteredTopics = Array.isArray(parsed.masteredTopics) ? parsed.masteredTopics : [];
    const xp = typeof parsed.xp === 'number' ? parsed.xp : 0;
    return {
      streakDays: typeof parsed.streakDays === 'number' ? parsed.streakDays : 0,
      xp,
      level: computeLevelFromXp(xp),
      todayMinutes: isSameDay && typeof parsed.todayMinutes === 'number' ? parsed.todayMinutes : 0,
      weeklyMinutes: weekly,
      topicsMastered:
        typeof parsed.topicsMastered === 'number'
          ? Math.max(parsed.topicsMastered, masteredTopics.length)
          : masteredTopics.length,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      masteredTopics,
    };
  }
  return {
    streakDays: 0,
    xp: 0,
    level: 1,
    todayMinutes: 0,
    weeklyMinutes: defaultWeeklyMinutes(),
    topicsMastered: 0,
    lastActiveDate: '',
    masteredTopics: [],
  };
}

export function getStudyStats(): StudyStats {
  const s = loadStoredStudyStats();
  const nodes = loadLocalNodes();
  const clearedTopics = new Set(
    nodes.filter((n) => n.state === 'cleared').map((n) => n.topicTag),
  );
  for (const tag of s.masteredTopics) clearedTopics.add(tag);

  return {
    streakDays: s.streakDays,
    xp: s.xp,
    level: s.level,
    todayMinutes: s.todayMinutes,
    weeklyMinutes: s.weeklyMinutes.map((w) => ({ ...w })),
    topicsMastered: Math.max(s.topicsMastered, clearedTopics.size),
  };
}

export function recordStudySession(
  minutes: number,
  xp: number,
  topicTag?: string,
): StudyStats {
  const s = loadStoredStudyStats();
  const today = todayIsoDate();
  const safeMinutes = Math.max(0, Math.round(minutes));
  const safeXp = Math.max(0, Math.round(xp));

  if (s.lastActiveDate !== today) {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    s.streakDays = s.lastActiveDate === yesterday ? s.streakDays + 1 : 1;
    s.todayMinutes = 0;
    s.lastActiveDate = today;
  }

  s.todayMinutes += safeMinutes;
  s.xp += safeXp;
  s.level = computeLevelFromXp(s.xp);

  const dayLabel = currentWeekdayLabel();
  const dayBucket = s.weeklyMinutes.find((w) => w.day === dayLabel);
  if (dayBucket) {
    dayBucket.minutes += safeMinutes;
  }

  if (topicTag && !s.masteredTopics.includes(topicTag)) {
    s.masteredTopics.push(topicTag);
  }
  const clearedTopics = new Set(
    loadLocalNodes().filter((n) => n.state === 'cleared').map((n) => n.topicTag),
  );
  for (const tag of s.masteredTopics) clearedTopics.add(tag);
  s.topicsMastered = clearedTopics.size;

  writeStorageJson(STORAGE_STUDY_STATS_KEY, s);
  return {
    streakDays: s.streakDays,
    xp: s.xp,
    level: s.level,
    todayMinutes: s.todayMinutes,
    weeklyMinutes: s.weeklyMinutes.map((w) => ({ ...w })),
    topicsMastered: s.topicsMastered,
  };
}

// ---------- Vault & Integrity ----------

export async function getVaultState(): Promise<VaultState> {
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
}

export async function verifyMerkleChain(): Promise<IntegrityReport> {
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
}

export async function deductBreakRoomCredit(minutes: number): Promise<number> {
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
}

export async function setAvatarDna(dna: string): Promise<void> {
  if (isTauri()) {
    await invoke<void>('set_avatar_dna', { dna });
    return;
  }
  const nodes = loadLocalNodes();
  const meta = loadLocalVaultMeta(nodes);
  meta.avatarDna = dna;
  saveLocalVaultMeta(meta);
}

// ---------- Hardware & Local AI Models ----------

const localDownloadTimers = new Map<string, number>();

export async function getHardwareProfile(): Promise<HardwareProfile> {
  if (isTauri()) {
    return invoke<HardwareProfile>('get_hardware_profile');
  }
  return detectLocalHardwareProfile();
}

export async function listModels(): Promise<ModelEntry[]> {
  if (isTauri()) {
    return invoke<ModelEntry[]>('list_models');
  }
  return loadLocalModels();
}

export async function startModelDownload(modelId: string): Promise<ModelEntry> {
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
    window.dispatchEvent(new CustomEvent('tessyr:model-progress', { detail: entry }));
  }, 350);
  localDownloadTimers.set(modelId, timer);
  return target;
}

export async function pauseModelDownload(modelId: string): Promise<ModelEntry> {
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
}

export async function cancelModelDownload(modelId: string): Promise<ModelEntry> {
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
}

export async function setModelUrl(modelId: string, url: string): Promise<ModelEntry> {
  if (isTauri()) {
    return invoke<ModelEntry>('set_model_url', { modelId, url });
  }
  const models = loadLocalModels();
  const target = models.find((m) => m.id === modelId);
  if (!target) throw new Error(`Model "${modelId}" not found`);
  target.url = url.trim();
  saveLocalModels(models);
  return target;
}

export async function getMemoryTelemetry(): Promise<MemoryTelemetry> {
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
}

export async function switchActiveModel(modelId: string): Promise<MemoryTelemetry> {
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
  return getMemoryTelemetry();
}

export async function llmReason(
  prompt: string,
  contextTag: string,
  mode: BuddyMode,
): Promise<LlmReasonResult> {
  if (isTauri()) {
    return invoke<LlmReasonResult>('llm_reason', { prompt, contextTag, mode });
  }

  const [buddy, refs, telemetry] = await Promise.all([
    buddyQuery(contextTag, prompt),
    searchReferences(prompt || contextTag, 2),
    getMemoryTelemetry(),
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
}

// ---------- LAN Rooms ----------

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

function stopLocalLanRoom(): void {
  if (localLanChannel) {
    localLanChannel.close();
    localLanChannel = null;
  }
  localLanRoom = null;
  localLanPeers = [];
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

export async function lanStartRoom(roomName: string): Promise<LanRoomInfo> {
  if (isTauri()) {
    return invoke<LanRoomInfo>('lan_start_room', { roomName });
  }
  return startLocalLanRoom(roomName);
}

export async function lanStopRoom(): Promise<void> {
  if (isTauri()) {
    await invoke<void>('lan_stop_room');
    return;
  }
  stopLocalLanRoom();
}

export async function lanGetPeers(): Promise<LanPeer[]> {
  if (isTauri()) {
    return invoke<LanPeer[]>('lan_get_peers');
  }
  return [...localLanPeers];
}

export async function lanBroadcast(payload: string): Promise<void> {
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
}

export async function lanSendTo(peerId: string, payload: string): Promise<void> {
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
}

// ---------- Cloud Backup (Vault Bounce) ----------

export async function vaultBounceStartPkce(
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
}

export async function vaultBounceExportEncrypted(passphrase: string): Promise<string> {
  if (isTauri()) {
    return invoke<string>('vault_bounce_export_encrypted', { passphrase });
  }
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters');
  }
  const [syllabus, vault] = await Promise.all([getSyllabusState(), getVaultState()]);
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
}

export const profileStore = {
  getVaultState,
  verifyMerkleChain,
  deductBreakRoomCredit,
  setAvatarDna,
  getHardwareProfile,
  listModels,
  startModelDownload,
  pauseModelDownload,
  cancelModelDownload,
  setModelUrl,
  switchActiveModel,
  getMemoryTelemetry,
  llmReason,
  lanStartRoom,
  lanStopRoom,
  lanGetPeers,
  lanBroadcast,
  lanSendTo,
  vaultBounceStartPkce,
  vaultBounceExportEncrypted,
  getSettings,
  updateSettings,
  getStudyStats,
  recordStudySession,
};
