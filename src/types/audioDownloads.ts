/**
 * Offline Commute Audio Download Manager Type Definitions
 */
import { CommuteAudioField } from '@/types/commute';
import {
  AudioClipSyncStatus,
  DownloadJobStatus,
  SmartPackId,
} from '@/constants/audioDownloads';

export * from '@/constants/audioDownloads';

export interface OfflineClipRecord {
  clipKey: string; // `${cardId}/${field}`
  cardId: string;
  field: CommuteAudioField;
  hash: string;
  sizeBytes: number;
  downloadedAt: number;
}

export interface ClipManifestItem {
  clipKey: string;
  cardId: string;
  field: CommuteAudioField;
  hash: string;
}

export interface ClipDiffItem {
  clipKey: string;
  cardId: string;
  field: CommuteAudioField;
  status: AudioClipSyncStatus;
  remoteHash: string | null;
  localHash: string | null;
  localSizeBytes: number;
}

export interface AudioDiffSummary {
  totalRemoteClips: number;
  totalLocalClips: number;
  upToDateCount: number;
  needUpdateCount: number;
  needDownloadCount: number;
  needDeleteCount: number;
  localTotalBytes: number;
  estimatedRemainingBytes: number;
  estimatedUpdateBytes: number;
  reclaimableBytes: number;
  upToDate: ClipDiffItem[];
  needUpdate: ClipDiffItem[];
  needDownload: ClipDiffItem[];
  needDelete: ClipDiffItem[];
  byClipKey: Map<string, ClipDiffItem>;
}

export interface CategoryAudioStats {
  categoryId: string;
  categoryName: string;
  cardCount: number;
  totalClips: number;
  upToDateCount: number;
  needUpdateCount: number;
  needDownloadCount: number;
  localBytes: number;
  estimatedMissingBytes: number;
  actionableClips: ClipDiffItem[];
  localClipKeys: string[];
}

export interface SmartPackSummary {
  id: SmartPackId;
  title: string;
  subtitle: string;
  cardCount: number;
  totalClips: number;
  upToDateCount: number;
  actionableClips: ClipDiffItem[];
  estimatedDownloadBytes: number;
}

export interface CardAudioDiffRow {
  cardId: string;
  title: string;
  subtitle: string;
  isOrphanCard: boolean;
  clips: ClipDiffItem[];
  upToDateCount: number;
  needUpdateCount: number;
  needDownloadCount: number;
  needDeleteCount: number;
  localBytes: number;
}

export interface StorageQuotaInfo {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean | null;
  isIosSafari: boolean;
  isStandalonePwa: boolean;
}

export interface DownloadFailureItem {
  clipKey: string;
  cardId: string;
  field: CommuteAudioField;
  reason: string;
}

export interface DownloadJobState {
  status: DownloadJobStatus;
  label: string;
  completed: number;
  total: number;
  bytesDownloaded: number;
  failedCount: number;
  failures: DownloadFailureItem[];
  startedAt: number | null;
  currentClipLabel: string | null;
}

export interface OfflineClipReadResult {
  bytes: Uint8Array;
  hash: string;
  matchedHash: boolean;
}

export interface OfflineClipBlobResult {
  blob: Blob;
  hash: string;
  matchedHash: boolean;
}
