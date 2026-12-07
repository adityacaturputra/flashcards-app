'use client';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Flashcard, FlashcardCategory } from '@/types/flashcard';
import { CommuteAudioManifest } from '@/types/commute';
import {
  AUDIO_CLIP_SYNC_STATUS,
  ClipDiffItem,
  DOWNLOAD_JOB_STATUS,
  DownloadFailureItem,
  DownloadJobState,
  OFFLINE_DOWNLOAD_CONFIG,
  OfflineClipRecord,
  StorageQuotaInfo,
} from '@/types/audioDownloads';
import { loadCommuteManifest } from '@/utils/neuralAudioCache';
import {
  clearAllOfflineAudio,
  deleteOfflineClips,
  getAllOfflineClipRecords,
  getStorageQuotaInfo,
  requestPersistentStorage,
  saveOfflineClip,
} from '@/utils/commuteOfflineStore';
import { fetchStaticClipFromNetwork } from '@/utils/commuteClipFetcher';
import {
  buildCardAudioDiffRows,
  computeAudioDiff,
  computeCategoryAudioStats,
  computeSmartPacks,
} from '@/utils/commuteAudioDiff';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const INITIAL_JOB_STATE: DownloadJobState = {
  status: DOWNLOAD_JOB_STATUS.IDLE,
  label: '',
  completed: 0,
  total: 0,
  bytesDownloaded: 0,
  failedCount: 0,
  failures: [],
  startedAt: null,
  currentClipLabel: null,
};

const INITIAL_STORAGE_INFO: StorageQuotaInfo = {
  supported: true,
  usageBytes: 0,
  quotaBytes: 0,
  persisted: null,
  isIosSafari: false,
  isStandalonePwa: false,
};

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.message.toLowerCase().includes('quota')
  );
}

export function useAudioDownloadManager(
  flashcards: Flashcard[],
  categories: FlashcardCategory[]
) {
  const [manifest, setManifest] = useState<CommuteAudioManifest | null>(null);
  const [localRecords, setLocalRecords] = useState<OfflineClipRecord[]>([]);
  const [storageInfo, setStorageInfo] =
    useState<StorageQuotaInfo>(INITIAL_STORAGE_INFO);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<DownloadJobState>(INITIAL_JOB_STATE);

  // Refs for resumable worker pool & throttled UI updates across 17k+ clips
  const localMapRef = useRef<Map<string, OfflineClipRecord>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);
  const pauseRequestedRef = useRef(false);
  const quotaExceededRef = useRef(false);
  const pendingQueueRef = useRef<ClipDiffItem[]>([]);
  const jobMetaRef = useRef({
    label: '',
    completed: 0,
    total: 0,
    bytesDownloaded: 0,
    failures: [] as DownloadFailureItem[],
    startedAt: null as number | null,
    currentClipLabel: null as string | null,
  });
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const lastUiFlushRef = useRef(0);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore wake lock release failures
      }
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const nav = window.navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
    } catch {
      // Optional feature; ignore if browser denies wake lock
    }
  }, []);

  const refreshStorageInfo = useCallback(async () => {
    const info = await getStorageQuotaInfo();
    setStorageInfo(info);
  }, []);

  const syncLocalMapState = useCallback(() => {
    setLocalRecords(Array.from(localMapRef.current.values()));
  }, []);

  const flushJobProgress = useCallback(
    (status: DownloadJobState['status'], forceRecordsSync = false) => {
      const meta = jobMetaRef.current;
      setJob({
        status,
        label: meta.label,
        completed: meta.completed,
        total: meta.total,
        bytesDownloaded: meta.bytesDownloaded,
        failedCount: meta.failures.length,
        failures: [...meta.failures],
        startedAt: meta.startedAt,
        currentClipLabel: meta.currentClipLabel,
      });
      if (forceRecordsSync) {
        syncLocalMapState();
      }
    },
    [syncLocalMapState]
  );

  // Initial load: IndexedDB local index + browser storage estimate + manifest
  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [records, quota, loadedManifest] = await Promise.all([
          getAllOfflineClipRecords(),
          getStorageQuotaInfo(),
          loadCommuteManifest(),
        ]);
        if (!active) return;

        const map = new Map<string, OfflineClipRecord>();
        for (const rec of records) {
          map.set(rec.clipKey, rec);
        }
        localMapRef.current = map;
        setLocalRecords(records);
        setStorageInfo(quota);
        setManifest(loadedManifest);
        if (!loadedManifest) {
          setError(
            'Gagal memuat manifest audio. Pastikan internet aktif untuk sinkronisasi awal.'
          );
        }
      } catch {
        if (active) {
          setError('Gagal membaca status penyimpanan offline browser.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
      abortControllerRef.current?.abort();
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  const diff = useMemo(
    () => computeAudioDiff(manifest, localRecords),
    [manifest, localRecords]
  );

  const smartPacks = useMemo(
    () => computeSmartPacks(flashcards, diff),
    [flashcards, diff]
  );

  const categoryStats = useMemo(
    () => computeCategoryAudioStats(flashcards, categories, diff),
    [flashcards, categories, diff]
  );

  const cardRows = useMemo(
    () => buildCardAudioDiffRows(flashcards, diff),
    [flashcards, diff]
  );

  const refreshManifest = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const [freshManifest, records, quota] = await Promise.all([
        loadCommuteManifest({ forceRefresh: true }),
        getAllOfflineClipRecords(),
        getStorageQuotaInfo(),
      ]);
      const map = new Map<string, OfflineClipRecord>();
      for (const rec of records) {
        map.set(rec.clipKey, rec);
      }
      localMapRef.current = map;
      setLocalRecords(records);
      setStorageInfo(quota);
      if (freshManifest) {
        setManifest(freshManifest);
      } else {
        setError('Tidak bisa menyegarkan manifest (periksa koneksi internet).');
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const drainDownloadQueue = useCallback(async () => {
    if (pendingQueueRef.current.length === 0) {
      flushJobProgress(DOWNLOAD_JOB_STATUS.COMPLETED, true);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    pauseRequestedRef.current = false;
    quotaExceededRef.current = false;
    setError(null);

    await acquireWakeLock();
    flushJobProgress(DOWNLOAD_JOB_STATUS.RUNNING);

    const worker = async () => {
      while (pendingQueueRef.current.length > 0) {
        if (controller.signal.aborted) return;

        const item = pendingQueueRef.current.shift();
        if (!item || !item.remoteHash) continue;

        jobMetaRef.current.currentClipLabel = `${item.cardId.slice(0, 8)}…/${item.field}`;

        try {
          const fetched = await fetchStaticClipFromNetwork({
            cardId: item.cardId,
            field: item.field,
            staticVersion: item.remoteHash,
            directMaxAttempts: OFFLINE_DOWNLOAD_CONFIG.DIRECT_MAX_ATTEMPTS,
            proxyMaxAttempts: OFFLINE_DOWNLOAD_CONFIG.PROXY_MAX_ATTEMPTS,
            signal: controller.signal,
          });

          if (!fetched) {
            jobMetaRef.current.failures.push({
              clipKey: item.clipKey,
              cardId: item.cardId,
              field: item.field,
              reason: 'Klip tidak ditemukan / jaringan gagal',
            });
          } else {
            const record = await saveOfflineClip(
              item.cardId,
              item.field,
              item.remoteHash,
              fetched.bytes
            );
            localMapRef.current.set(record.clipKey, record);
            jobMetaRef.current.bytesDownloaded += record.sizeBytes;
          }

          jobMetaRef.current.completed += 1;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) {
            // Re-queue interrupted clip so Pause/Resume never skips a single file
            if (pauseRequestedRef.current) {
              pendingQueueRef.current.unshift(item);
            }
            return;
          }

          if (isQuotaError(err)) {
            quotaExceededRef.current = true;
            pauseRequestedRef.current = true;
            pendingQueueRef.current.unshift(item);
            controller.abort();
            return;
          }

          jobMetaRef.current.failures.push({
            clipKey: item.clipKey,
            cardId: item.cardId,
            field: item.field,
            reason: err instanceof Error ? err.message : 'Gagal menyimpan klip',
          });
          jobMetaRef.current.completed += 1;
        }

        const now = Date.now();
        if (now - lastUiFlushRef.current >= OFFLINE_DOWNLOAD_CONFIG.UI_FLUSH_INTERVAL_MS) {
          lastUiFlushRef.current = now;
          flushJobProgress(DOWNLOAD_JOB_STATUS.RUNNING, true);
        }
      }
    };

    const workerCount = Math.min(
      OFFLINE_DOWNLOAD_CONFIG.CONCURRENCY,
      pendingQueueRef.current.length
    );
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    await releaseWakeLock();

    if (quotaExceededRef.current) {
      setError(
        'Ruang penyimpanan browser/HP penuh (QuotaExceeded). Hapus beberapa kategori atau kosongkan storage HP lalu klik Lanjutkan.'
      );
      flushJobProgress(DOWNLOAD_JOB_STATUS.PAUSED, true);
    } else if (pauseRequestedRef.current) {
      flushJobProgress(DOWNLOAD_JOB_STATUS.PAUSED, true);
    } else if (controller.signal.aborted) {
      flushJobProgress(DOWNLOAD_JOB_STATUS.CANCELLED, true);
    } else {
      jobMetaRef.current.currentClipLabel = null;
      flushJobProgress(DOWNLOAD_JOB_STATUS.COMPLETED, true);
    }

    await refreshStorageInfo();
  }, [acquireWakeLock, flushJobProgress, refreshStorageInfo, releaseWakeLock]);

  const startDownload = useCallback(
    async (items: ClipDiffItem[], label: string) => {
      const actionable = items.filter(
        (item) =>
          item.remoteHash &&
          (item.status === AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD ||
            item.status === AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE)
      );
      if (actionable.length === 0) return;

      pendingQueueRef.current = [...actionable];
      jobMetaRef.current = {
        label,
        completed: 0,
        total: actionable.length,
        bytesDownloaded: 0,
        failures: [],
        startedAt: Date.now(),
        currentClipLabel: null,
      };
      lastUiFlushRef.current = 0;

      await drainDownloadQueue();
    },
    [drainDownloadQueue]
  );

  const pauseDownload = useCallback(() => {
    pauseRequestedRef.current = true;
    abortControllerRef.current?.abort();
  }, []);

  const resumeDownload = useCallback(async () => {
    if (pendingQueueRef.current.length === 0) return;
    await drainDownloadQueue();
  }, [drainDownloadQueue]);

  const cancelDownload = useCallback(() => {
    pauseRequestedRef.current = false;
    pendingQueueRef.current = [];
    abortControllerRef.current?.abort();
    jobMetaRef.current.currentClipLabel = null;
    flushJobProgress(DOWNLOAD_JOB_STATUS.CANCELLED, true);
  }, [flushJobProgress]);

  const retryFailedDownloads = useCallback(async () => {
    const failedItems = jobMetaRef.current.failures
      .map((f) => diff.byClipKey.get(f.clipKey))
      .filter((item): item is ClipDiffItem => Boolean(item));
    if (failedItems.length === 0) return;
    await startDownload(failedItems, `Retry ${failedItems.length} klip gagal`);
  }, [diff.byClipKey, startDownload]);

  const dismissJobBanner = useCallback(() => {
    setJob(INITIAL_JOB_STATE);
  }, []);

  const deleteClipsByKeys = useCallback(
    async (clipKeys: string[]) => {
      if (clipKeys.length === 0) return;
      setIsDeleting(true);
      setError(null);
      try {
        await deleteOfflineClips(clipKeys);
        for (const key of clipKeys) {
          localMapRef.current.delete(key);
        }
        syncLocalMapState();
        await refreshStorageInfo();
      } catch {
        setError('Gagal menghapus sebagian file audio lokal.');
      } finally {
        setIsDeleting(false);
      }
    },
    [refreshStorageInfo, syncLocalMapState]
  );

  const syncUpdatesAndCleanOrphans = useCallback(async () => {
    if (diff.needDeleteCount > 0) {
      await deleteClipsByKeys(diff.needDelete.map((d) => d.clipKey));
    }
    if (diff.needUpdateCount > 0) {
      await startDownload(
        diff.needUpdate,
        `Update ${diff.needUpdateCount} klip berubah`
      );
    }
  }, [
    deleteClipsByKeys,
    diff.needDelete,
    diff.needDeleteCount,
    diff.needUpdate,
    diff.needUpdateCount,
    startDownload,
  ]);

  const clearAllDownloads = useCallback(async () => {
    cancelDownload();
    setIsDeleting(true);
    setError(null);
    try {
      await clearAllOfflineAudio();
      localMapRef.current.clear();
      syncLocalMapState();
      setJob(INITIAL_JOB_STATE);
      await refreshStorageInfo();
    } catch {
      setError('Gagal membersihkan seluruh cache audio offline.');
    } finally {
      setIsDeleting(false);
    }
  }, [cancelDownload, refreshStorageInfo, syncLocalMapState]);

  const handleRequestPersistence = useCallback(async () => {
    await requestPersistentStorage();
    await refreshStorageInfo();
  }, [refreshStorageInfo]);

  const isJobActive =
    job.status === DOWNLOAD_JOB_STATUS.RUNNING ||
    job.status === DOWNLOAD_JOB_STATUS.PAUSED;

  return {
    manifest,
    diff,
    smartPacks,
    categoryStats,
    cardRows,
    storageInfo,
    job,
    isJobActive,
    isLoading,
    isRefreshing,
    isDeleting,
    error,
    refreshManifest,
    startDownload,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryFailedDownloads,
    dismissJobBanner,
    deleteClipsByKeys,
    syncUpdatesAndCleanOrphans,
    clearAllDownloads,
    requestPersistence: handleRequestPersistence,
  };
}
