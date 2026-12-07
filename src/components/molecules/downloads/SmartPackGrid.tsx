'use client';
import React from 'react';
import {
  FaBolt,
  FaFire,
  FaStar,
  FaDatabase,
  FaCloudArrowDown,
  FaCircleCheck,
} from 'react-icons/fa6';
import {
  ClipDiffItem,
  SMART_PACK_ID,
  SmartPackId,
  SmartPackSummary,
} from '@/types/audioDownloads';
import { formatBytes } from '@/utils/commuteOfflineStore';

interface SmartPackGridProps {
  packs: SmartPackSummary[];
  isBusy: boolean;
  onDownloadPack: (items: ClipDiffItem[], label: string) => void;
}

const PACK_ICONS: Record<SmartPackId, React.ComponentType<{ className?: string }>> = {
  [SMART_PACK_ID.DUE_TODAY]: FaBolt,
  [SMART_PACK_ID.HARD_AND_RETRY]: FaFire,
  [SMART_PACK_ID.NEW_CARDS_50]: FaStar,
  [SMART_PACK_ID.ALL_AUDIO]: FaDatabase,
};

export const SmartPackGrid: React.FC<SmartPackGridProps> = ({
  packs,
  isBusy,
  onDownloadPack,
}) => {
  return (
    <section
      className='rounded-2xl border p-4 sm:p-5 shadow-sm space-y-3.5'
      style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <div>
        <h2 className='text-sm sm:text-base font-bold text-foreground'>
          Paket Download Cepat (Siap Berangkat)
        </h2>
        <p className='text-xs text-muted-foreground mt-0.5'>
          Download cepat di Wi-Fi rumah sebelum berangkat — atau unduh Full Library untuk 100% offline.
        </p>
      </div>

      <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
        {packs.map((pack) => {
          const Icon = PACK_ICONS[pack.id] ?? FaDatabase;
          const remaining = pack.actionableClips.length;
          const isComplete = pack.totalClips > 0 && remaining === 0;
          const pct =
            pack.totalClips > 0
              ? Math.round((pack.upToDateCount / pack.totalClips) * 100)
              : 0;

          return (
            <div
              key={pack.id}
              className='rounded-xl border p-3.5 flex flex-col justify-between gap-3'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <div className='space-y-1.5'>
                <div className='flex items-start justify-between gap-2'>
                  <div className='flex items-center gap-2 min-w-0'>
                    <span
                      className='flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-foreground'
                      style={{
                        background: 'var(--card)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <Icon className='h-3.5 w-3.5' />
                    </span>
                    <div className='min-w-0'>
                      <h3 className='text-xs sm:text-sm font-bold text-foreground truncate'>
                        {pack.title}
                      </h3>
                      <p className='text-[11px] text-muted-foreground line-clamp-1'>
                        {pack.subtitle}
                      </p>
                    </div>
                  </div>
                </div>

                <div className='flex items-center justify-between text-[11px] text-muted-foreground tabular-nums pt-1'>
                  <span>
                    {pack.cardCount.toLocaleString('id-ID')} kartu ·{' '}
                    {pack.upToDateCount.toLocaleString('id-ID')}/
                    {pack.totalClips.toLocaleString('id-ID')} klip ({pct}%)
                  </span>
                  {remaining > 0 && (
                    <span className='font-semibold text-foreground'>
                      ≈ {formatBytes(pack.estimatedDownloadBytes)}
                    </span>
                  )}
                </div>
              </div>

              <button
                type='button'
                disabled={isBusy || remaining === 0}
                onClick={() => onDownloadPack(pack.actionableClips, pack.title)}
                className={`min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-opacity disabled:opacity-50 ${
                  isComplete ? 'border text-emerald-600 dark:text-emerald-400' : ''
                }`}
                style={
                  isComplete
                    ? {
                        background: 'var(--card)',
                        borderColor: 'var(--border)',
                      }
                    : {
                        background: 'var(--foreground)',
                        color: 'var(--background)',
                      }
                }
              >
                {isComplete ? (
                  <>
                    <FaCircleCheck className='h-3.5 w-3.5' />
                    <span>Siap Offline (100%)</span>
                  </>
                ) : pack.totalClips === 0 ? (
                  <span>Belum Ada Audio</span>
                ) : (
                  <>
                    <FaCloudArrowDown className='h-3.5 w-3.5' />
                    <span>
                      Download {remaining.toLocaleString('id-ID')} Klip
                    </span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default SmartPackGrid;
