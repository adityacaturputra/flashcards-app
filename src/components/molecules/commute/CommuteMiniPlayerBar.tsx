'use client';
import React from 'react';
import { FaPlay, FaPause, FaChevronUp } from 'react-icons/fa6';
import {
  COMMUTE_AUDIO_FIELD,
  COMMUTE_AUDIO_FIELD_LABELS,
  CommuteChapterMarker,
  CommuteEpisode,
  CommuteSubtitleCue,
} from '@/types/commute';
import { parseCollocationPairs } from '@/utils/commuteScriptBuilder';

interface CommuteMiniPlayerBarProps {
  episode: CommuteEpisode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  activeChapter: CommuteChapterMarker | null;
  activeCue: CommuteSubtitleCue | null;
  isInRecallThinkingPause: boolean;
  onTogglePlay: () => void;
  onExpand: () => void;
}

export const CommuteMiniPlayerBar: React.FC<CommuteMiniPlayerBarProps> = ({
  episode,
  isPlaying,
  currentTime,
  duration,
  activeChapter,
  activeCue,
  isInRecallThinkingPause,
  onTogglePlay,
  onExpand,
}) => {
  const totalSec = Math.max(duration || episode.totalDurationSec, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / totalSec) * 100));

  const formattedCueText = activeCue
    ? activeCue.field === COMMUTE_AUDIO_FIELD.COLLOCATIONS
      ? parseCollocationPairs(activeCue.text)
          .map((p) => (p.id ? `${p.en.replace(/\.$/, '')} (${p.id})` : p.en.replace(/\.$/, '')))
          .join(' · ')
      : activeCue.text
    : '';

  const subtitlePreview = isInRecallThinkingPause
    ? 'Jeda Active Recall — coba tebak artinya...'
    : activeCue
      ? `${COMMUTE_AUDIO_FIELD_LABELS[activeCue.field]} · ${formattedCueText}`
      : episode.title;

  return (
    <div
      className='fixed inset-x-0 bottom-0 z-40 sm:bottom-4 sm:px-4 pointer-events-none'
      role='region'
      aria-label='Mini audio player'
    >
      <div
        className='pointer-events-auto mx-auto max-w-3xl border-t sm:border sm:rounded-2xl shadow-lg overflow-hidden'
        style={{
          background: 'var(--card)',
          borderColor: 'var(--border)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {/* 2px slim progress hairline along the top edge (Apple Podcasts / Spotify pattern) */}
        <div
          className='h-[2px] w-full'
          style={{ background: 'var(--secondary)' }}
        >
          <div
            className='h-full transition-[width] duration-200'
            style={{
              width: `${progressPct}%`,
              background: 'var(--foreground)',
            }}
          />
        </div>

        <div className='flex items-center gap-2 px-3 py-2 min-h-[60px]'>
          {/* Primary expand tap zone */}
          <button
            type='button'
            onClick={onExpand}
            aria-label='Buka penuh media player dan subtitle'
            className='flex-1 min-w-0 min-h-[44px] px-1 rounded-lg hover:opacity-85 transition-opacity'
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              justifyContent: 'center',
              textAlign: 'left',
              whiteSpace: 'normal',
            }}
          >
            <div className='flex items-center gap-2 min-w-0'>
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isPlaying ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span className='text-sm font-bold text-foreground truncate'>
                {activeChapter?.cardQuestion ?? episode.title}
              </span>
            </div>
            <p className='text-xs text-muted-foreground truncate mt-0.5 pl-4'>
              {subtitlePreview}
            </p>
          </button>

          {/* Max 2 thumb-friendly actions: Play/Pause + Expand */}
          <div className='flex items-center gap-1.5 shrink-0'>
            <button
              type='button'
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
              className='h-11 w-11 inline-flex items-center justify-center rounded-full shadow-sm transition-transform active:scale-95'
              style={{
                background: 'var(--foreground)',
                color: 'var(--background)',
              }}
            >
              {isPlaying ? (
                <FaPause className='h-4 w-4' />
              ) : (
                <FaPlay className='h-4 w-4 ml-0.5' />
              )}
            </button>

            <button
              type='button'
              onClick={onExpand}
              aria-label='Perbesar media player'
              className='h-11 w-11 inline-flex items-center justify-center rounded-full border text-foreground hover:opacity-80 transition-opacity'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <FaChevronUp className='h-3.5 w-3.5' />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommuteMiniPlayerBar;
