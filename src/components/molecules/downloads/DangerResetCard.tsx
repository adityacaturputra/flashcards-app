'use client';
import React, { useState } from 'react';
import { FaChevronDown, FaChevronUp, FaTrashCan } from 'react-icons/fa6';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface DangerResetCardProps {
  localClipCount: number;
  localAudioBytes: number;
  isDeleting: boolean;
  isJobActive: boolean;
  onClearAll: () => void;
}

export const DangerResetCard: React.FC<DangerResetCardProps> = ({
  localClipCount,
  localAudioBytes,
  isDeleting,
  isJobActive,
  onClearAll,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (localClipCount === 0) return null;

  return (
    <section
      className='rounded-2xl border p-3.5 sm:p-4'
      style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <button
        type='button'
        onClick={() => setIsExpanded((prev) => !prev)}
        className='w-full text-xs font-medium text-muted-foreground hover:text-foreground transition-colors'
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          textAlign: 'left',
          whiteSpace: 'normal',
        }}
      >
        <span>Opsi Lanjutan · Reset Cache Audio Offline</span>
        {isExpanded ? (
          <FaChevronUp className='h-3 w-3 shrink-0' />
        ) : (
          <FaChevronDown className='h-3 w-3 shrink-0' />
        )}
      </button>

      {isExpanded && (
        <div
          className='mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-3'
          style={{ borderColor: 'var(--border)' }}
        >
          <p className='text-xs text-muted-foreground leading-relaxed max-w-md'>
            Menghapus seluruh{' '}
            <strong className='text-foreground tabular-nums'>
              {localClipCount.toLocaleString('id-ID')} klip (
              {formatBytes(localAudioBytes)})
            </strong>{' '}
            dari perangkat ini. Kamu perlu mengunduh ulang jika ingin memutar
            offline.
          </p>
          <button
            type='button'
            disabled={isDeleting || isJobActive}
            onClick={onClearAll}
            className='min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:opacity-85 transition-opacity disabled:opacity-40 shrink-0'
          >
            <FaTrashCan className='h-3 w-3' />
            <span>{isDeleting ? 'Menghapus...' : 'Hapus Semua Audio'}</span>
          </button>
        </div>
      )}
    </section>
  );
};

export default DangerResetCard;
