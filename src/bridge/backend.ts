import { libraryStore } from '../state/libraryStore';
import { profileStore } from '../state/profileStore';
import { studyStore, type SubmitMasteryInput } from '../state/studyStore';

export type { SubmitMasteryInput };

export const backend = {
  // Study & Syllabus
  getSyllabusState: studyStore.getSyllabusState,
  kvGet: studyStore.kvGet,
  kvSet: studyStore.kvSet,
  kvRemove: studyStore.kvRemove,
  kvKeys: studyStore.kvKeys,
  submitMasteryAttempt: studyStore.submitMasteryAttempt,
  saveGhostTrace: studyStore.saveGhostTrace,
  getLatestGhostTrace: studyStore.getLatestGhostTrace,
  listSyllabusPacks: studyStore.listSyllabusPacks,
  forkCurrentSyllabus: studyStore.forkCurrentSyllabus,
  importSyllabusPack: studyStore.importSyllabusPack,
  activateSyllabusPack: studyStore.activateSyllabusPack,
  listPipeMacros: studyStore.listPipeMacros,
  savePipeMacro: studyStore.savePipeMacro,

  // Library, References, Hub & Cartridges
  buddyQuery: libraryStore.buddyQuery,
  fetchReference: libraryStore.fetchReference,
  searchReferences: libraryStore.searchReferences,
  listUserCartridges: libraryStore.listUserCartridges,
  saveUserCartridge: libraryStore.saveUserCartridge,
  deleteUserCartridge: libraryStore.deleteUserCartridge,
  getErrorLedgerEntries: libraryStore.getErrorLedgerEntries,
  fetchHubIndex: libraryStore.fetchHubIndex,
  downloadAndVerifyCartridge: libraryStore.downloadAndVerifyCartridge,
  listCachedHubCartridges: libraryStore.listCachedHubCartridges,
  listAnchorPacks: libraryStore.listAnchorPacks,
  downloadAnchorPack: libraryStore.downloadAnchorPack,

  // Profile, Vault, AI, LAN & Backup
  getVaultState: profileStore.getVaultState,
  verifyMerkleChain: profileStore.verifyMerkleChain,
  deductBreakRoomCredit: profileStore.deductBreakRoomCredit,
  setAvatarDna: profileStore.setAvatarDna,
  lanStartRoom: profileStore.lanStartRoom,
  lanStopRoom: profileStore.lanStopRoom,
  lanGetPeers: profileStore.lanGetPeers,
  lanBroadcast: profileStore.lanBroadcast,
  lanSendTo: profileStore.lanSendTo,
  getHardwareProfile: profileStore.getHardwareProfile,
  listModels: profileStore.listModels,
  startModelDownload: profileStore.startModelDownload,
  pauseModelDownload: profileStore.pauseModelDownload,
  cancelModelDownload: profileStore.cancelModelDownload,
  setModelUrl: profileStore.setModelUrl,
  switchActiveModel: profileStore.switchActiveModel,
  getMemoryTelemetry: profileStore.getMemoryTelemetry,
  llmReason: profileStore.llmReason,
  vaultBounceStartPkce: profileStore.vaultBounceStartPkce,
  vaultBounceExportEncrypted: profileStore.vaultBounceExportEncrypted,
};

export default backend;
