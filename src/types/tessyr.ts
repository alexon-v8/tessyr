export type HubType =
  | 'GameHub'
  | 'UtilHub'
  | 'LabHub'
  | 'DrillHub'
  | 'PackHub'
  | 'BossHub'
  | 'SkinHub';

export type NodeState = 'fogged' | 'frontier' | 'cleared';

export interface SyllabusNode {
  id: string;
  title: string;
  topicTag: string;
  hub: HubType;
  cartridgeId: string;
  hexQ: number;
  hexR: number;
  state: NodeState;
  masteryLevel: number;
  minSolveMs: number;
  prerequisites: string[];
  shortcuts: string[];
}

export interface SyllabusState {
  syllabusTitle: string;
  nodes: SyllabusNode[];
  masteryPercent: number;
  receiptCount: number;
}

export interface CartridgeManifest {
  id: string;
  version: string;
  title: string;
  hub: HubType;
  subMode?: 'study-game' | 'break-room';
  topicTag: string;
  permissions: string[];
  maxBundleBytes: number;
  antiCheat: {
    minSolveMs: number;
  };
  pipe?: {
    accepts?: string[];
    emits?: string[];
  };
  entryHtml: string;
}

export interface SessionContext {
  nodeId: string;
  cartridgeId: string;
  topicTag: string;
  seed: string;
  subMode: 'study-game' | 'break-room';
  pipeInput?: {
    mimeType: string;
    data: unknown;
  };
}

export interface MasteryAttemptParams {
  promptHash: string;
  elapsedMs: number;
  difficulty: number;
  score: number;
}

export interface MasteryResult {
  accepted: boolean;
  code: string;
  message: string;
  unlockedNodes: string[];
  nodeState: NodeState;
  masteryLevel: number;
}

export interface MerkleReceiptRow {
  id: number;
  prevHash: string;
  nodeId: string;
  promptHash: string;
  elapsedMs: number;
  difficulty: number;
  timestamp: number;
  hash: string;
}

export interface ReceiptSummary {
  id: number;
  nodeId: string;
  summary: string;
  elapsedMs: number;
  timestamp: number;
}

export interface VaultState {
  merkleRoot: string;
  unlockedBitmask: string;
  breakRoomCredits: number;
  avatarDna: string;
  receiptCount: number;
  receipts: ReceiptSummary[];
  rawReceipts: MerkleReceiptRow[];
}

export interface IntegrityReport {
  status: 'PASS' | 'TAMPERED';
  totalReceipts: number;
  brokenAtId: number | null;
  recomputedRoot: string;
  storedRoot: string;
  message: string;
}

export interface BuddySnippet {
  title: string;
  topicTag: string;
  excerpt: string;
}

export interface BuddyResponse {
  mode: 'ZERO_WEIGHT_MODE';
  badge: string;
  contextTag: string;
  hints: string[];
  formulas: string[];
  nextNodeSuggestion: string | null;
  snippets: BuddySnippet[];
}

export type BuddyStubResponse = BuddyResponse;

export interface ReferenceDoc {
  title: string;
  url: string;
  topicTag: string;
  body: string;
  fetchedAt: number;
}

export interface LanPeer {
  id: string;
  name: string;
  joinedAt: number;
}

export interface LanRoomInfo {
  active: boolean;
  roomName: string;
  roomCode: string;
  wsUrl: string;
  qrSvg: string;
  peers: LanPeer[];
}

export interface GhostTraceRecord {
  id: number;
  cartridgeId: string;
  seed: string;
  totalMs: number;
  keyframes: Array<{ t: number; [k: string]: unknown }>;
  createdAt: number;
}

export type BuddyMode = 'socratic' | 'devils-advocate' | 'anti-slop';

export interface HardwareProfile {
  totalRamBytes: number;
  totalRamGb: number;
  qwenLocked: boolean;
  lockReason: string | null;
  platform: string;
}

export interface ModelEntry {
  id: string;
  title: string;
  role: string;
  sizeLabel: string;
  quant: string;
  url: string;
  expectedSha256: string;
  downloadedBytes: number;
  totalBytes: number;
  state:
    | 'not_downloaded'
    | 'downloading'
    | 'paused'
    | 'verifying'
    | 'ready'
    | 'error';
  locked: boolean;
  lockReason: string | null;
  active: boolean;
}

export interface MemoryTelemetry {
  rssBytes: number;
  rssMb: number;
  activeModelId: string | null;
  prefixPinned: boolean;
}

export interface AntiSlopSentence {
  text: string;
  verdict: 'verified' | 'simplified' | 'unverified';
  sourceTitle?: string;
}

export interface LlmReasonResult {
  mode: BuddyMode;
  engine: 'gemma-4-e2b' | 'zero-weight-fts5';
  text: string;
  prefixPinned: boolean;
  deltaTokens: number;
  antiSlopTags?: AntiSlopSentence[];
  duelStep?: {
    flawStepIndex: number;
    steps: string[];
  };
}

export interface LintDiagnostic {
  rule: string;
  severity: 'error' | 'warn';
  message: string;
  line?: number;
}

export interface LintReport {
  passed: boolean;
  durationMs: number;
  byteLength: number;
  staticPassed: boolean;
  dynamicPassed: boolean;
  readyFired: boolean;
  errorCount: number;
  responsiveFit: boolean;
  diagnostics: LintDiagnostic[];
}

export interface BugMuseumItem {
  id: string;
  category: 'Sign Flip' | 'Concept Gap' | 'Misread' | 'Time Crunch';
  topicTag: string;
  sourceNote: string;
  question: string;
  expectedAnswer: string;
  hint: string;
  intervalDays: 1 | 3 | 7;
  dueAt: number;
  status: 'due' | 'mastered';
  workerVerified: boolean;
}

export interface HubIndexEntry {
  id: string;
  version: string;
  title: string;
  hub: HubType;
  subMode?: 'study-game' | 'break-room';
  topicTag: string;
  permissions: string[];
  maxBundleBytes: number;
  antiCheat: {
    minSolveMs: number;
  };
  sha256: string;
  downloadUrl: string;
  byteLength: number;
}

export interface HubIndex {
  generatedAt: string;
  registryUrl: string;
  cartridges: HubIndexEntry[];
}

export interface CachedHubCartridge {
  manifest: CartridgeManifest;
  sha256: string;
  source: 'lan-peer' | 'cdn' | 'local';
  cachedAt: number;
}

export interface PkceAuthRequest {
  authUrl: string;
  codeVerifier: string;
  state: string;
  scope: string;
}

export interface SyllabusPack {
  id: string;
  title: string;
  author: string;
  version: string;
  parentPackId?: string;
  nodes: SyllabusNode[];
  drillScripts: string[];
  createdAt: number;
}

export interface AnchorPackEntry {
  id: string;
  title: string;
  board: string;
  grade: string;
  datasetUrl: string;
  sha256: string;
  sizeLabel: string;
  refs: Array<{
    title: string;
    topicTag: string;
    body: string;
  }>;
}

export interface PipeMacro {
  id: string;
  name: string;
  steps: string[];
}

export type WatchdogStatus = 'starting' | 'alive' | 'halted' | 'stopped';
