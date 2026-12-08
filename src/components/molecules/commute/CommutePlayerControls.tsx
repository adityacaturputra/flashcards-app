'use client';
import React from 'react';
import {
  FaPlay,
  FaPause,
  FaBackwardStep,
  FaForwardStep,
  FaRotateLeft,
  FaRotateRight,
  FaRepeat,
} from 'react-icons/fa6';
import {
  COMMUTE_PLAYBACK_SPEEDS,
  CommutePlaybackSpeed,
  CommuteSoftSyncSummary,
} from '@/types/commute';
import { formatAudioClock } from '@/utils/audioPlaybackProgress';
import CommuteSoftSyncBadge from '@/components/molecules/commute/CommuteSoftSyncBadge';

interface CommutePlayerControlsProps {
  isPlaying: boolean;
  currentTime: number;
  totalSec: number;
  playbackSpeed: CommutePlaybackSpeed;
  isLooping: boolean;
  activeChapterIndex: number;
  totalChapters: number;
  softSync?: CommuteSoftSyncSummary;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onSkip: (deltaSec: number) => void;
  onJumpToChapter: (index: number) => void;
  onSetPlaybackSpeed: (speed: CommutePlaybackSpeed) => void;
  onToggleLoop: () => void;
}

export const CommutePlayerControls: React.FC<CommutePlayerControlsProps> = ({
  isPlaying,
  currentTime,
  totalSec,
  playbackSpeed,
  isLooping,
  activeChapterIndex,
  totalChapters,
  softSync,
  onTogglePlay,
  onSeek,
  onSkip,
  onJumpToChapter,
  onSetPlaybackSpeed,
  onToggleLoop,
}) => {
  return (
    <div
      className='shrink-0 border-t px-4 sm:px-6 pt-3 space-y-3'
      style={{
        background: 'var(--card)',
        borderColor: 'var(--border)',
        paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Precision Scrubber */}
      <div className='space-y-1'>
        <input
          type='range'
          min={0}
          max={Math.max(totalSec, 1)}
          step={0.5}
          value={Math.min(currentTime, totalSec)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label='Audio timeline scrubber'
          className='w-full accent-foreground cursor-pointer h-2'
        />
        <div className='flex justify-between text-[11px] font-medium text-muted-foreground tabular-nums'>
          <span>{formatAudioClock(currentTime)}</span>
          <span>{formatAudioClock(totalSec)}</span>
        </div>
      </div>

      {/* Large Thumb-Zone Transport Row */}
      <div className='flex items-center justify-center gap-3 sm:gap-5'>
        <button
          type='button'
          onClick={() => onJumpToChapter(Math.max(0, activeChapterIndex - 1))}
          aria-label='Kartu sebelumnya'
          className='min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border text-foreground hover:opacity-80 transition-opacity'
          style={{ borderColor: 'var(--border)', background: 'var(--secondary)' }}
        >
          <FaBackwardStep className='h-4 w-4' />
        </button>

        <button
          type='button'
          onClick={() => onSkip(-10)}
          aria-label='Mundur 10 detik'
          className='min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-full border text-foreground hover:opacity-80 transition-opacity'
          style={{
            borderColor: 'var(--border)',
            background: 'var(--secondary)',
            flexDirection: 'column',
          }}
        >
          <FaRotateLeft className='h-3.5 w-3.5' />
          <span className='text-[9px] font-bold leading-none mt-0.5'>10s</span>
        </button>

        <button
          type='button'
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
          className='h-14 w-14 inline-flex items-center justify-center rounded-full shadow-md transition-transform active:scale-95'
          style={{
            background: 'var(--foreground)',
            color: 'var(--background)',
          }}
        >
          {isPlaying ? (
            <FaPause className='h-5 w-5' />
          ) : (
            <FaPlay className='h-5 w-5 ml-0.5' />
          )}
        </button>

        <button
          type='button'
          onClick={() => onSkip(10)}
          aria-label='Maju 10 detik'
          className='min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-full border text-foreground hover:opacity-80 transition-opacity'
          style={{
            borderColor: 'var(--border)',
            background: 'var(--secondary)',
            flexDirection: 'column',
          }}
        >
          <FaRotateRight className='h-3.5 w-3.5' />
          <span className='text-[9px] font-bold leading-none mt-0.5'>10s</span>
        </button>

        <button
          type='button'
          onClick={() =>
            onJumpToChapter(Math.min(totalChapters - 1, activeChapterIndex + 1))
          }
          aria-label='Kartu berikutnya'
          className='min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border text-foreground hover:opacity-80 transition-opacity'
          style={{ borderColor: 'var(--border)', background: 'var(--secondary)' }}
        >
          <FaForwardStep className='h-4 w-4' />
        </button>
      </div>

      {/* Secondary Utility Row: Speed + Loop */}
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div
          className='inline-flex items-center rounded-xl p-1 gap-1'
          style={{ background: 'var(--secondary)' }}
        >
          {COMMUTE_PLAYBACK_SPEEDS.map((speed) => {
            const active = playbackSpeed === speed;
            return (
              <button
                key={speed}
                type='button'
                onClick={() => onSetPlaybackSpeed(speed)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs transition-all ${
                  active
                    ? 'font-bold text-foreground shadow-sm border'
                    : 'font-medium text-muted-foreground'
                }`}
                style={{
                  background: active ? 'var(--card)' : 'transparent',
                  borderColor: active ? 'var(--border)' : 'transparent',
                }}
              >
                {speed}x
              </button>
            );
          })}
        </div>

        <button
          type='button'
          onClick={onToggleLoop}
          className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs transition-all ${
            isLooping ? 'font-bold text-foreground shadow-sm' : 'font-medium text-muted-foreground'
          }`}
          style={{
            background: isLooping ? 'var(--card)' : 'var(--secondary)',
            borderColor: 'var(--border)',
          }}
        >
          <FaRepeat className='h-3.5 w-3.5' />
          <span>{isLooping ? 'Loop Aktif' : 'Loop'}</span>
        </button>
      </div>

      {softSync && <CommuteSoftSyncBadge softSync={softSync} />}
    </div>
  );
};

export default CommutePlayerControls;
