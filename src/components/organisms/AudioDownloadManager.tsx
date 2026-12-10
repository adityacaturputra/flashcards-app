'use client';
import React, { useState, useCallback } from 'react';
import { FaArrowsRotate } from 'react-icons/fa6';
import { useAppContext } from '@/context/appContext';
import {
  DOWNLOAD_FILTER_TAB,
  DownloadFilterTab,
} from '@/types/audioDownloads';
import { useAudioDownloadManager } from '@/hooks/useAudioDownloadManager';
import ActiveDownloadBanner from '@/components/molecules/downloads/ActiveDownloadBanner';
import StorageQuotaCard from '@/components/molecules/downloads/StorageQuotaCard';
import SyncStatusSummaryGrid from '@/components/molecules/downloads/SyncStatusSummaryGrid';
import SmartPackGrid from '@/components/molecules/downloads/SmartPackGrid';
import CategoryDownloadList from '@/components/molecules/downloads/CategoryDownloadList';
import ClipDiffInspector from '@/components/molecules/downloads/ClipDiffInspector';
import DangerResetCard from '@/components/molecules/downloads/DangerResetCard';

export const AudioDownloadManager: React.FC = () => {
  const { flashcards, categories, loading: loadingDeck } = useAppContext();
  const [activeFilter, setActiveFilter] = useState<DownloadFilterTab>(
    DOWNLOAD_FILTER_TAB.NEED_UPDATE
  );

  const manager = useAudioDownloadManager(flashcards, categories);
  const isBusy = manager.isJobActive || manager.isDeleting;

  const handleClearAll = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Hapus seluruh ${manager.diff.totalLocalClips.toLocaleString('id-ID')} file audio offline dari perangkat ini?`
      )
    ) {
      return;
    }
    void manager.clearAllDownloads();
  }, [manager]);

  const handleCleanOrphans = useCallback(() => {
    void manager.deleteClipsByKeys(
      manager.diff.needDelete.map((item) => item.clipKey)
    );
  }, [manager]);

  if (loadingDeck || manager.isLoading) {
    return (
      <div
        className='rounded-2xl border p-8 text-center text-sm text-muted-foreground'
        style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
      >
        Memindai status audio offline &amp; manifest...
      </div>
    );
  }

  return (
    <div className='space-y-5'>
      {/* Refresh manifest bar */}
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-xs text-muted-foreground'>
          Semua file yang sudah diunduh otomatis diprioritaskan oleh{' '}
          <strong className='text-foreground'>/commute</strong> &amp; tombol
          speaker Flashcard/Anki tanpa internet.
        </p>
        <button
          type='button'
          disabled={manager.isRefreshing || manager.isJobActive}
          onClick={() => void manager.refreshManifest()}
          className='min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80 disabled:opacity-40'
          style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
        >
          <FaArrowsRotate
            className={`h-3 w-3 ${manager.isRefreshing ? 'animate-spin' : ''}`}
          />
          <span>
            {manager.isRefreshing ? 'Mengecek...' : 'Cek Update Manifest'}
          </span>
        </button>
      </div>

      {manager.error && (
        <div className='rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300'>
          {manager.error}
        </div>
      )}

      {/* Primary Action Top: Live Download Progress */}
      <ActiveDownloadBanner
        job={manager.job}
        onPause={manager.pauseDownload}
        onResume={() => void manager.resumeDownload()}
        onCancel={manager.cancelDownload}
        onRetryFailed={() => void manager.retryFailedDownloads()}
        onDismiss={manager.dismissJobBanner}
      />

      {/* Storage Quota & Persistence Status */}
      <StorageQuotaCard
        storageInfo={manager.storageInfo}
        localAudioBytes={manager.diff.localTotalBytes}
        localClipCount={manager.diff.totalLocalClips}
        totalRemoteClips={manager.diff.totalRemoteClips}
        manifestGeneratedAt={manager.manifest?.generatedAt}
        onRequestPersistence={() => void manager.requestPersistence()}
      />

      {/* 4-Status Diff Summary (Up to Date, Need Update, Need Delete, Need Download) */}
      <SyncStatusSummaryGrid
        diff={manager.diff}
        activeFilter={activeFilter}
        isBusy={isBusy}
        onSelectFilter={setActiveFilter}
        onSyncUpdatesAndCleanOrphans={() =>
          void manager.syncUpdatesAndCleanOrphans()
        }
        onCleanOrphansOnly={handleCleanOrphans}
      />

      {/* Quick Ready-to-Commute Packs */}
      <SmartPackGrid
        packs={manager.smartPacks}
        isBusy={isBusy}
        onDownloadPack={(items, label) => void manager.startDownload(items, label)}
      />

      {/* Selective Per-Category Download & Delete */}
      <CategoryDownloadList
        categories={manager.categoryStats}
        isBusy={isBusy}
        onDownloadCategory={(items, label) =>
          void manager.startDownload(items, label)
        }
        onDeleteCategory={(keys) => void manager.deleteClipsByKeys(keys)}
      />

      {/* Reference Bottom: Detailed Card & Clip Inspector */}
      <ClipDiffInspector
        rows={manager.cardRows}
        activeTab={activeFilter}
        isBusy={isBusy}
        onChangeTab={setActiveFilter}
        onDownloadClips={(items, label) =>
          void manager.startDownload(items, label)
        }
        onDeleteClips={(keys) => void manager.deleteClipsByKeys(keys)}
      />

      {/* Collapsed Danger Zone (prevents accidental tap while scrolling) */}
      <DangerResetCard
        localClipCount={manager.diff.totalLocalClips}
        localAudioBytes={manager.diff.localTotalBytes}
        isDeleting={manager.isDeleting}
        isJobActive={manager.isJobActive}
        onClearAll={handleClearAll}
      />
    </div>
  );
};

export default AudioDownloadManager;
