'use client';
import React, { useMemo, useState, useEffect } from 'react';
import {
  FaMagnifyingGlass,
  FaCloudArrowDown,
  FaTrashCan,
  FaChevronLeft,
  FaChevronRight,
} from 'react-icons/fa6';
import {
  AUDIO_CLIP_SYNC_STATUS,
  AudioClipSyncStatus,
  CardAudioDiffRow,
  ClipDiffItem,
  DOWNLOAD_FILTER_TAB,
  DOWNLOAD_FILTER_TAB_LABELS,
  DownloadFilterTab,
  OFFLINE_DOWNLOAD_CONFIG,
} from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface ClipDiffInspectorProps {
  rows: CardAudioDiffRow[];
  activeTab: DownloadFilterTab;
  isBusy: boolean;
  onChangeTab: (tab: DownloadFilterTab) => void;
  onDownloadClips: (items: ClipDiffItem[], label: string) => void;
  onDeleteClips: (clipKeys: string[]) => void;
}

const FILTER_TABS: readonly DownloadFilterTab[] = [
  DOWNLOAD_FILTER_TAB.NEED_UPDATE,
  DOWNLOAD_FILTER_TAB.NEED_DELETE,
  DOWNLOAD_FILTER_TAB.NEED_DOWNLOAD,
  DOWNLOAD_FILTER_TAB.UP_TO_DATE,
  DOWNLOAD_FILTER_TAB.ALL,
];

const FIELD_STATUS_STYLE: Record<AudioClipSyncStatus, string> = {
  [AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE]:
    'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  [AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE]:
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  [AUDIO_CLIP_SYNC_STATUS.NEED_DELETE]:
    'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  [AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD]:
    'bg-slate-500/10 text-muted-foreground border-transparent',
};

function matchesTab(row: CardAudioDiffRow, tab: DownloadFilterTab): boolean {
  if (tab === DOWNLOAD_FILTER_TAB.ALL) return true;
  if (tab === DOWNLOAD_FILTER_TAB.NEED_UPDATE) return row.needUpdateCount > 0;
  if (tab === DOWNLOAD_FILTER_TAB.NEED_DELETE) return row.needDeleteCount > 0;
  if (tab === DOWNLOAD_FILTER_TAB.NEED_DOWNLOAD)
    return row.needDownloadCount > 0;
  return row.upToDateCount > 0;
}

export const ClipDiffInspector: React.FC<ClipDiffInspectorProps> = ({
  rows,
  activeTab,
  isBusy,
  onChangeTab,
  onDownloadClips,
  onDeleteClips,
}) => {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [activeTab, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesTab(row, activeTab)) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.subtitle.toLowerCase().includes(q) ||
        row.cardId.toLowerCase().includes(q)
      );
    });
  }, [rows, activeTab, query]);

  const pageSize = OFFLINE_DOWNLOAD_CONFIG.INSPECTOR_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  return (
    <section
      className='rounded-2xl border p-4 sm:p-5 shadow-sm space-y-4'
      style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-3'>
        <div>
          <h2 className='text-sm sm:text-base font-bold text-foreground'>
            Inspeksi Detail per Kartu ({filtered.length.toLocaleString('id-ID')})
          </h2>
          <p className='text-xs text-muted-foreground mt-0.5'>
            Lihat status setiap klip (word, answer, meaning, example, collocations, tips).
          </p>
        </div>

        <div className='relative w-full sm:w-64'>
          <FaMagnifyingGlass className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground' />
          <input
            type='text'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Cari kata atau ID kartu...'
            className='w-full min-h-[40px] rounded-xl border pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none'
            style={{
              background: 'var(--secondary)',
              borderColor: 'var(--border)',
            }}
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        className='flex flex-wrap items-center gap-1 rounded-xl p-1'
        style={{ background: 'var(--secondary)' }}
      >
        {FILTER_TABS.map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type='button'
              onClick={() => onChangeTab(tab)}
              className={`min-h-[36px] flex-1 sm:flex-none rounded-lg px-2.5 sm:px-3 text-[11px] sm:text-xs transition-all ${
                active
                  ? 'font-bold text-foreground shadow-sm border'
                  : 'font-medium text-muted-foreground'
              }`}
              style={{
                background: active ? 'var(--card)' : 'transparent',
                borderColor: active ? 'var(--border)' : 'transparent',
              }}
            >
              {DOWNLOAD_FILTER_TAB_LABELS[tab]}
            </button>
          );
        })}
      </div>

      {/* Rows */}
      {pageItems.length === 0 ? (
        <div
          className='rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground'
          style={{ borderColor: 'var(--border)' }}
        >
          Tidak ada kartu dengan status{' '}
          <strong>{DOWNLOAD_FILTER_TAB_LABELS[activeTab]}</strong>
          {query ? ` untuk pencarian "${query}"` : ''}.
        </div>
      ) : (
        <div className='divide-y' style={{ borderColor: 'var(--border)' }}>
          {pageItems.map((row) => {
            const actionable = row.clips.filter(
              (c) =>
                c.status === AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD ||
                c.status === AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE
            );
            const deletableKeys = row.clips
              .filter(
                (c) =>
                  c.status === AUDIO_CLIP_SYNC_STATUS.NEED_DELETE ||
                  c.status === AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE ||
                  c.status === AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE
              )
              .map((c) => c.clipKey);

            return (
              <div
                key={row.cardId}
                className='py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5'
              >
                <div className='min-w-0 space-y-1.5'>
                  <div className='flex items-center gap-2 min-w-0'>
                    <span className='text-xs sm:text-sm font-bold text-foreground truncate'>
                      {row.title}
                    </span>
                    {row.localBytes > 0 && (
                      <span className='text-[11px] text-muted-foreground tabular-nums shrink-0'>
                        {formatBytes(row.localBytes)}
                      </span>
                    )}
                  </div>
                  <div className='flex flex-wrap gap-1.5'>
                    {row.clips.map((clip) => (
                      <span
                        key={clip.clipKey}
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${FIELD_STATUS_STYLE[clip.status]}`}
                      >
                        {clip.field}
                      </span>
                    ))}
                  </div>
                </div>

                <div className='flex items-center gap-2 shrink-0'>
                  {actionable.length > 0 && (
                    <button
                      type='button'
                      disabled={isBusy}
                      onClick={() =>
                        onDownloadClips(actionable, `Kartu: ${row.title}`)
                      }
                      className='min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold text-foreground hover:opacity-80 disabled:opacity-40'
                      style={{
                        background: 'var(--secondary)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <FaCloudArrowDown className='h-3 w-3' />
                      <span>
                        {row.needUpdateCount > 0 ? 'Update' : 'Unduh'}
                      </span>
                    </button>
                  )}
                  {deletableKeys.length > 0 && (
                    <button
                      type='button'
                      disabled={isBusy}
                      onClick={() => onDeleteClips(deletableKeys)}
                      aria-label={`Hapus audio lokal kartu ${row.title}`}
                      className='min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:opacity-80 disabled:opacity-40'
                    >
                      <FaTrashCan className='h-3 w-3' />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className='flex items-center justify-between pt-2 border-t text-xs text-muted-foreground' style={{ borderColor: 'var(--border)' }}>
          <span className='tabular-nums'>
            Halaman {safePage} / {totalPages}
          </span>
          <div className='flex items-center gap-1.5'>
            <button
              type='button'
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className='min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border disabled:opacity-40'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
              aria-label='Halaman sebelumnya'
            >
              <FaChevronLeft className='h-3 w-3' />
            </button>
            <button
              type='button'
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className='min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border disabled:opacity-40'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
              aria-label='Halaman berikutnya'
            >
              <FaChevronRight className='h-3 w-3' />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default ClipDiffInspector;
