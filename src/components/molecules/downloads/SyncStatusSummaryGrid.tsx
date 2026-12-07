'use client';
import React from 'react';
import {
  FaCircleCheck,
  FaArrowsRotate,
  FaCloudArrowDown,
  FaTrashCan,
  FaWandMagicSparkles,
} from 'react-icons/fa6';
import {
  AudioDiffSummary,
  DOWNLOAD_FILTER_TAB,
  DownloadFilterTab,
} from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface SyncStatusSummaryGridProps {
  diff: AudioDiffSummary;
  activeFilter: DownloadFilterTab;
  isBusy: boolean;
  onSelectFilter: (tab: DownloadFilterTab) => void;
  onSyncUpdatesAndCleanOrphans: () => void;
  onCleanOrphansOnly: () => void;
}

export const SyncStatusSummaryGrid: React.FC<SyncStatusSummaryGridProps> = ({
  diff,
  activeFilter,
  isBusy,
  onSelectFilter,
  onSyncUpdatesAndCleanOrphans,
  onCleanOrphansOnly,
}) => {
  const cards = [
    {
      tab: DOWNLOAD_FILTER_TAB.UP_TO_DATE,
      label: 'Up to Date',
      count: diff.upToDateCount,
      sub: formatBytes(diff.localTotalBytes - diff.reclaimableBytes),
      icon: FaCircleCheck,
      accentClass: 'text-emerald-600 dark:text-emerald-400',
      badgeBg: 'bg-emerald-500/10',
    },
    {
      tab: DOWNLOAD_FILTER_TAB.NEED_UPDATE,
      label: 'Need Update',
      count: diff.needUpdateCount,
      sub:
        diff.needUpdateCount > 0
          ? `≈ ${formatBytes(diff.estimatedUpdateBytes)}`
          : 'Semua hash cocok',
      icon: FaArrowsRotate,
      accentClass: 'text-amber-600 dark:text-amber-400',
      badgeBg: 'bg-amber-500/10',
    },
    {
      tab: DOWNLOAD_FILTER_TAB.NEED_DELETE,
      label: 'Need Delete',
      count: diff.needDeleteCount,
      sub:
        diff.needDeleteCount > 0
          ? `Hemat ${formatBytes(diff.reclaimableBytes)}`
          : 'Tidak ada orphan',
      icon: FaTrashCan,
      accentClass: 'text-rose-600 dark:text-rose-400',
      badgeBg: 'bg-rose-500/10',
    },
    {
      tab: DOWNLOAD_FILTER_TAB.NEED_DOWNLOAD,
      label: 'Need Download',
      count: diff.needDownloadCount,
      sub:
        diff.needDownloadCount > 0
          ? `≈ ${formatBytes(diff.estimatedRemainingBytes - diff.estimatedUpdateBytes)}`
          : 'Lengkap 100%',
      icon: FaCloudArrowDown,
      accentClass: 'text-sky-600 dark:text-sky-400',
      badgeBg: 'bg-sky-500/10',
    },
  ] as const;

  const hasMaintenance = diff.needUpdateCount > 0 || diff.needDeleteCount > 0;

  return (
    <div className='space-y-3'>
      <div className='grid grid-cols-2 sm:grid-cols-4 gap-2.5'>
        {cards.map((card) => {
          const Icon = card.icon;
          const isSelected = activeFilter === card.tab;
          return (
            <button
              key={card.tab}
              type='button'
              onClick={() => onSelectFilter(card.tab)}
              className={`w-full min-w-0 overflow-hidden rounded-2xl border p-3.5 transition-all ${
                isSelected ? 'shadow-sm ring-1 ring-foreground/20' : 'hover:opacity-90'
              }`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                justifyContent: 'space-between',
                textAlign: 'left',
                whiteSpace: 'normal',
                background: isSelected ? 'var(--card)' : 'var(--secondary)',
                borderColor: isSelected ? 'var(--foreground)' : 'var(--border)',
              }}
            >
              <div className='flex items-center justify-between gap-2 w-full'>
                <span className='text-[11px] font-semibold text-muted-foreground truncate'>
                  {card.label}
                </span>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${card.badgeBg} ${card.accentClass}`}
                >
                  <Icon className='h-3.5 w-3.5' />
                </span>
              </div>
              <div className='mt-2 text-xl sm:text-2xl font-bold tabular-nums text-foreground leading-tight'>
                {card.count.toLocaleString('id-ID')}
              </div>
              <div className='mt-1 text-[11px] text-muted-foreground truncate'>
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* 1-Tap Maintenance Banner whenever Need Update or Need Delete exists */}
      {hasMaintenance && (
        <div
          className='flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-3.5 sm:p-4'
          style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
        >
          <div className='flex items-start gap-2.5 min-w-0'>
            <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400'>
              <FaWandMagicSparkles className='h-4 w-4' />
            </div>
            <div className='min-w-0'>
              <p className='text-xs sm:text-sm font-bold text-foreground'>
                Sinkronisasi Audio Diperlukan
              </p>
              <p className='text-xs text-muted-foreground'>
                {diff.needUpdateCount > 0 &&
                  `${diff.needUpdateCount.toLocaleString('id-ID')} klip berubah hash`}
                {diff.needUpdateCount > 0 && diff.needDeleteCount > 0 && ' · '}
                {diff.needDeleteCount > 0 &&
                  `${diff.needDeleteCount.toLocaleString('id-ID')} file orphan (${formatBytes(diff.reclaimableBytes)}) siap dihapus`}
              </p>
            </div>
          </div>

          <div className='flex flex-wrap items-center gap-2 shrink-0'>
            {diff.needDeleteCount > 0 && diff.needUpdateCount > 0 && (
              <button
                type='button'
                disabled={isBusy}
                onClick={onCleanOrphansOnly}
                className='min-h-[44px] rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80 disabled:opacity-40'
                style={{
                  background: 'var(--secondary)',
                  borderColor: 'var(--border)',
                }}
              >
                Hapus Orphan Saja
              </button>
            )}
            <button
              type='button'
              disabled={isBusy}
              onClick={onSyncUpdatesAndCleanOrphans}
              className='min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 text-xs font-bold shadow-sm transition-opacity hover:opacity-90 disabled:opacity-40'
              style={{
                background: 'var(--foreground)',
                color: 'var(--background)',
              }}
            >
              <FaArrowsRotate className='h-3.5 w-3.5' />
              <span>
                {diff.needUpdateCount > 0 && diff.needDeleteCount > 0
                  ? 'Update & Bersihkan Sekarang'
                  : diff.needUpdateCount > 0
                    ? `Update ${diff.needUpdateCount} Klip`
                    : `Hapus ${diff.needDeleteCount} Orphan`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SyncStatusSummaryGrid;
