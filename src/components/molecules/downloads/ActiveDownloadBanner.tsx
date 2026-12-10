'use client';
import React from 'react';
import {
  FaPause,
  FaPlay,
  FaXmark,
  FaRotateRight,
  FaCircleCheck,
  FaCircleExclamation,
} from 'react-icons/fa6';
import { DOWNLOAD_JOB_STATUS, DownloadJobState } from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface ActiveDownloadBannerProps {
  job: DownloadJobState;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onRetryFailed: () => void;
  onDismiss: () => void;
}

export const ActiveDownloadBanner: React.FC<ActiveDownloadBannerProps> = ({
  job,
  onPause,
  onResume,
  onCancel,
  onRetryFailed,
  onDismiss,
}) => {
  if (job.status === DOWNLOAD_JOB_STATUS.IDLE) return null;

  const pct =
    job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : 0;
  const isRunning = job.status === DOWNLOAD_JOB_STATUS.RUNNING;
  const isPaused = job.status === DOWNLOAD_JOB_STATUS.PAUSED;
  const isCompleted = job.status === DOWNLOAD_JOB_STATUS.COMPLETED;

  return (
    <section
      className='rounded-2xl border p-4 shadow-sm space-y-3'
      style={{ background: 'var(--card)', borderColor: 'var(--foreground)' }}
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2 min-w-0'>
          {isCompleted ? (
            <FaCircleCheck className='h-4 w-4 text-emerald-500 shrink-0' />
          ) : job.failedCount > 0 && !isRunning ? (
            <FaCircleExclamation className='h-4 w-4 text-amber-500 shrink-0' />
          ) : (
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
          )}
          <div className='min-w-0'>
            <p className='text-sm font-bold text-foreground truncate'>
              {job.label || 'Mengunduh Audio Offline'}
            </p>
            <p className='text-xs text-muted-foreground tabular-nums'>
              {isRunning && 'Sedang mengunduh (layar dijaga tetap nyala)...'}
              {isPaused && 'Dijeda — progres tersimpan, siap dilanjutkan.'}
              {isCompleted && 'Selesai diunduh ke penyimpanan offline.'}
              {job.status === DOWNLOAD_JOB_STATUS.CANCELLED &&
                'Dibatalkan — klip yang sudah selesai tetap tersimpan.'}
            </p>
          </div>
        </div>

        <div className='flex items-center gap-2'>
          {isRunning && (
            <button
              type='button'
              onClick={onPause}
              className='min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <FaPause className='h-3 w-3' />
              <span>Jeda</span>
            </button>
          )}
          {isPaused && (
            <button
              type='button'
              onClick={onResume}
              className='min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold'
              style={{
                background: 'var(--foreground)',
                color: 'var(--background)',
              }}
            >
              <FaPlay className='h-3 w-3' />
              <span>Lanjutkan</span>
            </button>
          )}
          {(isRunning || isPaused) && (
            <button
              type='button'
              onClick={onCancel}
              className='min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-600 dark:text-rose-400'
            >
              <FaXmark className='h-3.5 w-3.5' />
              <span>Batal</span>
            </button>
          )}
          {!isRunning && !isPaused && job.failedCount > 0 && (
            <button
              type='button'
              onClick={onRetryFailed}
              className='min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold'
              style={{
                background: 'var(--foreground)',
                color: 'var(--background)',
              }}
            >
              <FaRotateRight className='h-3 w-3' />
              <span>Retry {job.failedCount} Gagal</span>
            </button>
          )}
          {!isRunning && !isPaused && (
            <button
              type='button'
              onClick={onDismiss}
              aria-label='Tutup ringkasan unduhan'
              className='min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border text-muted-foreground hover:text-foreground'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <FaXmark className='h-3.5 w-3.5' />
            </button>
          )}
        </div>
      </div>

      {/* Progress track (fixed-height rows to prevent mobile wrap jitter) */}
      <div className='space-y-1.5'>
        <div
          className='h-2.5 w-full overflow-hidden rounded-full'
          style={{ background: 'var(--secondary)' }}
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              isPaused ? 'bg-amber-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className='space-y-1'>
          <div className='flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums'>
            <span className='truncate'>
              <strong className='text-foreground'>{pct}%</strong> ·{' '}
              {job.completed.toLocaleString('id-ID')} /{' '}
              {job.total.toLocaleString('id-ID')} klip ·{' '}
              {formatBytes(job.bytesDownloaded)}
            </span>
            {job.failedCount > 0 && (
              <span className='shrink-0 font-semibold text-amber-600 dark:text-amber-400'>
                {job.failedCount} gagal
              </span>
            )}
          </div>
          {(isRunning || isPaused) && (
            <p className='h-4 leading-4 text-[11px] font-mono text-muted-foreground truncate'>
              {job.currentClipLabel || '\u00A0'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default ActiveDownloadBanner;
