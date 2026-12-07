'use client';
import React, { useState } from 'react';
import {
  FaFolder,
  FaCloudArrowDown,
  FaTrashCan,
  FaCircleCheck,
  FaChevronDown,
  FaChevronUp,
} from 'react-icons/fa6';
import { CategoryAudioStats, ClipDiffItem } from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface CategoryDownloadListProps {
  categories: CategoryAudioStats[];
  isBusy: boolean;
  onDownloadCategory: (items: ClipDiffItem[], label: string) => void;
  onDeleteCategory: (clipKeys: string[]) => void;
}

const INITIAL_VISIBLE_COUNT = 8;

export const CategoryDownloadList: React.FC<CategoryDownloadListProps> = ({
  categories,
  isBusy,
  onDownloadCategory,
  onDeleteCategory,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (categories.length === 0) return null;

  const visible = expanded
    ? categories
    : categories.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section
      className='rounded-2xl border p-4 sm:p-5 shadow-sm space-y-3.5'
      style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <div className='flex items-center justify-between gap-2'>
        <div>
          <h2 className='text-sm sm:text-base font-bold text-foreground'>
            Kelola per Kategori ({categories.length})
          </h2>
          <p className='text-xs text-muted-foreground mt-0.5'>
            Unduh atau hapus audio kategori tertentu sesuai kebutuhan ruang HP.
          </p>
        </div>
      </div>

      <div className='divide-y' style={{ borderColor: 'var(--border)' }}>
        {visible.map((cat) => {
          const pct =
            cat.totalClips > 0
              ? Math.round((cat.upToDateCount / cat.totalClips) * 100)
              : 0;
          const remaining = cat.actionableClips.length;
          const hasLocal = cat.localClipKeys.length > 0;

          return (
            <div
              key={cat.categoryId}
              className='py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5'
            >
              <div className='min-w-0 flex-1 space-y-1'>
                <div className='flex flex-wrap items-center gap-2'>
                  <FaFolder className='h-3.5 w-3.5 text-muted-foreground shrink-0' />
                  <span className='text-xs sm:text-sm font-semibold text-foreground truncate'>
                    {cat.categoryName}
                  </span>
                  {cat.needUpdateCount > 0 && (
                    <span className='rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300'>
                      {cat.needUpdateCount} update
                    </span>
                  )}
                  {remaining === 0 && (
                    <span className='inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400'>
                      <FaCircleCheck className='h-2.5 w-2.5' />
                      Offline
                    </span>
                  )}
                </div>

                <div className='flex items-center gap-2'>
                  <div
                    className='h-1.5 flex-1 max-w-[180px] overflow-hidden rounded-full'
                    style={{ background: 'var(--secondary)' }}
                  >
                    <div
                      className='h-full rounded-full bg-emerald-500'
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className='text-[11px] text-muted-foreground tabular-nums'>
                    {cat.upToDateCount}/{cat.totalClips} klip ({cat.cardCount}{' '}
                    kartu)
                    {cat.localBytes > 0 && ` · ${formatBytes(cat.localBytes)}`}
                  </span>
                </div>
              </div>

              <div className='flex items-center gap-2 shrink-0'>
                {remaining > 0 && (
                  <button
                    type='button'
                    disabled={isBusy}
                    onClick={() =>
                      onDownloadCategory(
                        cat.actionableClips,
                        `Kategori: ${cat.categoryName}`
                      )
                    }
                    className='min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80 disabled:opacity-40'
                    style={{
                      background: 'var(--secondary)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <FaCloudArrowDown className='h-3 w-3' />
                    <span>
                      {cat.needUpdateCount > 0 && cat.needDownloadCount === 0
                        ? `Update (${remaining})`
                        : `Unduh (${formatBytes(cat.estimatedMissingBytes)})`}
                    </span>
                  </button>
                )}
                {hasLocal && (
                  <button
                    type='button'
                    disabled={isBusy}
                    onClick={() => onDeleteCategory(cat.localClipKeys)}
                    aria-label={`Hapus audio lokal kategori ${cat.categoryName}`}
                    className='min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:opacity-80 disabled:opacity-40'
                  >
                    <FaTrashCan className='h-3 w-3' />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {categories.length > INITIAL_VISIBLE_COUNT && (
        <button
          type='button'
          onClick={() => setExpanded((prev) => !prev)}
          className='min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors'
          style={{
            background: 'var(--secondary)',
            borderColor: 'var(--border)',
          }}
        >
          {expanded ? (
            <>
              <FaChevronUp className='h-3 w-3' />
              <span>Tampilkan Lebih Sedikit</span>
            </>
          ) : (
            <>
              <FaChevronDown className='h-3 w-3' />
              <span>
                Lihat Semua {categories.length} Kategori (
                {categories.length - INITIAL_VISIBLE_COUNT} lainnya)
              </span>
            </>
          )}
        </button>
      )}
    </section>
  );
};

export default CategoryDownloadList;
