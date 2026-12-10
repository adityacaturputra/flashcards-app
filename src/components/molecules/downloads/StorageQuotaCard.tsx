'use client';
import React from 'react';
import {
  FaHardDrive,
  FaLock,
  FaShieldHalved,
  FaTriangleExclamation,
} from 'react-icons/fa6';
import { StorageQuotaInfo } from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface StorageQuotaCardProps {
  storageInfo: StorageQuotaInfo;
  localAudioBytes: number;
  localClipCount: number;
  totalRemoteClips: number;
  manifestGeneratedAt?: string;
  onRequestPersistence: () => void;
}

export const StorageQuotaCard: React.FC<StorageQuotaCardProps> = ({
  storageInfo,
  localAudioBytes,
  localClipCount,
  totalRemoteClips,
  manifestGeneratedAt,
  onRequestPersistence,
}) => {
  const coveragePct =
    totalRemoteClips > 0
      ? Math.min(100, Math.round((localClipCount / totalRemoteClips) * 100))
      : 0;
  const quotaPct =
    storageInfo.quotaBytes > 0
      ? Math.min(
          100,
          Math.round((storageInfo.usageBytes / storageInfo.quotaBytes) * 100)
        )
      : 0;

  return (
    <section
      className='rounded-2xl border p-4 sm:p-5 shadow-sm space-y-4'
      style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='flex items-start gap-3 min-w-0'>
          <div className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'>
            <FaHardDrive className='h-4 w-4' />
          </div>
          <div className='min-w-0'>
            <h2 className='text-sm sm:text-base font-bold text-foreground'>
              Penyimpanan Audio Offline (CacheStorage + IndexedDB)
            </h2>
            <p className='text-xs text-muted-foreground mt-0.5 tabular-nums'>
              {localClipCount.toLocaleString('id-ID')} /{' '}
              {totalRemoteClips.toLocaleString('id-ID')} klip tersimpan (
              {coveragePct}%) ·{' '}
              <strong className='text-foreground'>
                {formatBytes(localAudioBytes)}
              </strong>
            </p>
          </div>
        </div>

        <div className='flex items-center gap-2 shrink-0'>
          {storageInfo.persisted ? (
            <span
              className='inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300'
              title='Storage terkunci — browser tidak akan otomatis menghapus audio offline saat ruang perangkat penuh'
            >
              <FaLock className='h-3 w-3' />
              <span>Storage Terkunci</span>
            </span>
          ) : (
            storageInfo.persisted === false && (
              <button
                type='button'
                onClick={onRequestPersistence}
                title='Minta izin Persistent Storage agar browser/iOS tidak otomatis menghapus audio offline'
                className='min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80 transition-opacity'
                style={{
                  background: 'var(--secondary)',
                  borderColor: 'var(--border)',
                }}
              >
                <FaShieldHalved className='h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400' />
                <span>Kunci Storage</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Quota progress bar */}
      <div className='space-y-1.5'>
        <div
          className='h-2 w-full overflow-hidden rounded-full'
          style={{ background: 'var(--secondary)' }}
        >
          <div
            className='h-full rounded-full bg-emerald-500 transition-all duration-300'
            style={{ width: `${coveragePct}%` }}
          />
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums'>
          <span>
            {storageInfo.quotaBytes > 0
              ? `Terpakai browser: ${formatBytes(storageInfo.usageBytes)} dari kuota ${formatBytes(storageInfo.quotaBytes)} (${quotaPct}%)`
              : 'Estimasi kuota browser tersedia setelah izin storage'}
          </span>
          <span className='inline-flex items-center gap-1.5'>
            {storageInfo.persisted ? (
              <span className='text-emerald-600 dark:text-emerald-400 font-semibold'>
                Persistent Active · Aman dari hapus otomatis
              </span>
            ) : (
              <span>Mode Best-Effort</span>
            )}
            {manifestGeneratedAt && (
              <span>
                · Manifest:{' '}
                {new Date(manifestGeneratedAt).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'short',
                })}
              </span>
            )}
          </span>
        </div>
      </div>

      {/* iOS Safari 7-day ITP eviction tip */}
      {storageInfo.isIosSafari && !storageInfo.isStandalonePwa && (
        <div className='flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300'>
          <FaTriangleExclamation className='h-4 w-4 shrink-0 mt-0.5' />
          <p className='leading-relaxed'>
            <strong>Tips iPhone (iOS Safari):</strong> Tambahkan halaman ini ke{' '}
            <strong>Home Screen (Share → Add to Home Screen)</strong> agar
            Apple tidak otomatis menghapus audio yang sudah diunduh setelah 7
            hari tidak dibuka, dan kuota penyimpanan meningkat hingga ~80% sisa
            storage HP.
          </p>
        </div>
      )}
    </section>
  );
};

export default StorageQuotaCard;
