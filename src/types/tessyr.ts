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
  entryHtml: string;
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

export interface BuddyStubResponse {
  mode: 'ZERO_WEIGHT_MODE';
  contextTag: string;
  message: string;
}

export type WatchdogStatus = 'starting' | 'alive' | 'halted' | 'stopped';
