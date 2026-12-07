/**
 * Offline Commute Audio Download Manager Constants
 * Single Source of Truth for CacheStorage/IndexedDB identifiers, sync statuses,
 * smart pack identifiers, and download tuning parameters.
 */

export const OFFLINE_AUDIO_CACHE_NAME = 'commute-audio-offline-v1';
export const OFFLINE_AUDIO_DB_NAME = 'flashcards-commute-audio-db';
export const OFFLINE_AUDIO_DB_VERSION = 1;
export const OFFLINE_CLIP_CACHE_PATH_PREFIX = '/__offline_commute_audio';

export const OFFLINE_AUDIO_STORES = {
  CLIPS: 'clips',
  META: 'meta',
} as const;

export type OfflineAudioStoreName =
  (typeof OFFLINE_AUDIO_STORES)[keyof typeof OFFLINE_AUDIO_STORES];

export const OFFLINE_AUDIO_META_KEYS = {
  MANIFEST: 'manifest',
} as const;

export const AUDIO_CLIP_SYNC_STATUS = {
  UP_TO_DATE: 'up-to-date',
  NEED_UPDATE: 'need-update',
  NEED_DOWNLOAD: 'need-download',
  NEED_DELETE: 'need-delete',
} as const;

export type AudioClipSyncStatus =
  (typeof AUDIO_CLIP_SYNC_STATUS)[keyof typeof AUDIO_CLIP_SYNC_STATUS];

export const DOWNLOAD_JOB_STATUS = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  ERROR: 'error',
} as const;

export type DownloadJobStatus =
  (typeof DOWNLOAD_JOB_STATUS)[keyof typeof DOWNLOAD_JOB_STATUS];

export const SMART_PACK_ID = {
  DUE_TODAY: 'due-today',
  HARD_AND_RETRY: 'hard-and-retry',
  NEW_CARDS_50: 'new-cards-50',
  ALL_AUDIO: 'all-audio',
} as const;

export type SmartPackId = (typeof SMART_PACK_ID)[keyof typeof SMART_PACK_ID];

export const DOWNLOAD_FILTER_TAB = {
  ALL: 'all',
  NEED_UPDATE: 'need-update',
  NEED_DELETE: 'need-delete',
  NEED_DOWNLOAD: 'need-download',
  UP_TO_DATE: 'up-to-date',
} as const;

export type DownloadFilterTab =
  (typeof DOWNLOAD_FILTER_TAB)[keyof typeof DOWNLOAD_FILTER_TAB];

export const OFFLINE_DOWNLOAD_CONFIG = {
  CONCURRENCY: 6,
  DIRECT_MAX_ATTEMPTS: 2,
  PROXY_MAX_ATTEMPTS: 2,
  ESTIMATED_AVG_CLIP_BYTES: 50_000, // ~50 KB avg (869 MB / 17,515 clips)
  DELETE_BATCH_SIZE: 100,
  NEW_CARDS_PACK_LIMIT: 50,
  INSPECTOR_PAGE_SIZE: 25,
  UI_FLUSH_INTERVAL_MS: 350,
} as const;

export const AUDIO_SYNC_STATUS_LABELS: Record<AudioClipSyncStatus, string> = {
  [AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE]: 'Up to Date',
  [AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE]: 'Need Update',
  [AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD]: 'Need Download',
  [AUDIO_CLIP_SYNC_STATUS.NEED_DELETE]: 'Need Delete',
};

export const DOWNLOAD_FILTER_TAB_LABELS: Record<DownloadFilterTab, string> = {
  [DOWNLOAD_FILTER_TAB.ALL]: 'Semua',
  [DOWNLOAD_FILTER_TAB.NEED_UPDATE]: 'Need Update',
  [DOWNLOAD_FILTER_TAB.NEED_DELETE]: 'Need Delete',
  [DOWNLOAD_FILTER_TAB.NEED_DOWNLOAD]: 'Need Download',
  [DOWNLOAD_FILTER_TAB.UP_TO_DATE]: 'Up to Date',
};
