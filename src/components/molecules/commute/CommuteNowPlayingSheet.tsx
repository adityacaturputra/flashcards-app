'use client';
import React, { useEffect, useState } from 'react';
import { FaChevronDown, FaDownload, FaCircleCheck } from 'react-icons/fa6';
import {
  COMMUTE_PHASE_LABELS,
  COMMUTE_PLAYER_TAB,
  CommuteChapterMarker,
  CommuteEpisode,
  CommutePlaybackSpeed,
  CommutePlayerTab,
  CommuteSoftSyncSummary,
} from '@/types/commute';
import { AudioPlaybackProgress } from '@/utils/audioPlaybackProgress';
import CommuteResumeBanner from '@/components/molecules/commute/CommuteResumeBanner';
import CommuteSubtitleList from '@/components/molecules/commute/CommuteSubtitleList';
import CommuteTranscriptTimeline from '@/components/molecules/commute/CommuteTranscriptTimeline';
import CommutePlayerControls from '@/components/molecules/commute/CommutePlayerControls';

interface CommuteNowPlayingSheetProps {
  episode: CommuteEpisode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackSpeed: CommutePlaybackSpeed;
  isLooping: boolean;
  activeChapter: CommuteChapterMarker | null;
  activeChapterIndex: number;
  activeCueIndex: number;
  isInRecallThinkingPause: boolean;
  savedProgress?: AudioPlaybackProgress | null;
  showResumePrompt?: boolean;
  softSync?: CommuteSoftSyncSummary;
  onMinimize: () => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onSkip: (deltaSec: number) => void;
  onJumpToTime: (timeSec: number) => void;
  onJumpToChapter: (index: number) => void;
  onSetPlaybackSpeed: (speed: CommutePlaybackSpeed) => void;
  onToggleLoop: () => void;
  onDownloadMp3: () => void;
  onResume?: () => void;
  onRestart?: () => void;
}

export const CommuteNowPlayingSheet: React.FC<CommuteNowPlayingSheetProps> = ({
  episode,
  isPlaying,
  currentTime,
  duration,
  playbackSpeed,
  isLooping,
  activeChapter,
  activeChapterIndex,
  activeCueIndex,
  isInRecallThinkingPause,
  savedProgress,
  showResumePrompt,
  softSync,
  onMinimize,
  onTogglePlay,
  onSeek,
  onSkip,
  onJumpToTime,
  onJumpToChapter,
  onSetPlaybackSpeed,
  onToggleLoop,
  onDownloadMp3,
  onResume,
  onRestart,
}) => {
  const [activeTab, setActiveTab] = useState<CommutePlayerTab>(
    COMMUTE_PLAYER_TAB.SUBTITLE
  );
  const totalSec = duration || episode.totalDurationSec;

  const totalClipSources = episode.audioSources
    ? episode.audioSources.offlineCache +
      episode.audioSources.staticDirect +
      episode.audioSources.staticProxy +
      episode.audioSources.edgeTts +
      episode.audioSources.googleFallback
    : 0;
  const offlineClipCount = episode.audioSources?.offlineCache ?? 0;

  // Lock background page scroll & support Escape to minimize
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onMinimize();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onMinimize]);

  return (
    <div
      className='fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-black/45 backdrop-blur-[2px]'
      role='dialog'
      aria-modal='true'
      aria-label='Commute Media Player'
      onClick={(e) => {
        if (e.target === e.currentTarget) onMinimize();
      }}
    >
      <section
        className='w-full h-[100dvh] sm:h-[86dvh] sm:max-w-2xl flex flex-col sm:rounded-2xl sm:border shadow-2xl overflow-hidden'
        style={{
          background: 'var(--card)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Top Bar: Minimize button + Active word/phase + MP3 download */}
        <div
          className='shrink-0 border-b px-3 sm:px-5 pt-2.5 pb-3 space-y-2.5'
          style={{ borderColor: 'var(--border)' }}
        >
          {/* Subtle iOS sheet grab handle on mobile */}
          <div className='sm:hidden flex justify-center'>
            <span
              className='h-1 w-9 rounded-full opacity-40'
              style={{ background: 'var(--muted-foreground)' }}
            />
          </div>

          <div className='flex items-center justify-between gap-2'>
            <button
              type='button'
              onClick={onMinimize}
              aria-label='Kecilkan media player ke pemilihan opsi'
              className='min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold text-foreground hover:opacity-80 transition-opacity shrink-0'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <FaChevronDown className='h-3.5 w-3.5' />
              <span className='hidden sm:inline'>Kecilkan</span>
            </button>

            <div className='min-w-0 flex-1 text-center px-1'>
              <h2 className='text-base sm:text-lg font-bold tracking-tight text-foreground truncate'>
                {activeChapter?.cardQuestion ?? episode.title}
              </h2>
              <div className='flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground truncate'>
                <span>
                  {activeChapter
                    ? COMMUTE_PHASE_LABELS[activeChapter.phase]
                    : episode.title}
                </span>
                <span>·</span>
                <span className='tabular-nums'>
                  {Math.max(1, activeChapterIndex + 1)}/{episode.chapters.length}
                </span>
                {offlineClipCount > 0 && totalClipSources > 0 && (
                  <>
                    <span>·</span>
                    <span className='inline-flex items-center gap-0.5 text-sky-700 dark:text-sky-300 font-semibold'>
                      <FaCircleCheck className='h-2.5 w-2.5' />
                      {offlineClipCount === totalClipSources ? 'Offline' : 'Hybrid'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type='button'
              onClick={onDownloadMp3}
              aria-label='Unduh episode MP3'
              className='min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold text-foreground hover:opacity-80 transition-opacity shrink-0'
              style={{
                background: 'var(--secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <FaDownload className='h-3.5 w-3.5' />
              <span className='hidden sm:inline'>MP3</span>
            </button>
          </div>

          {/* Apple-style Segmented View Switcher: Subtitle | Chapters */}
          <div
            className='grid grid-cols-2 rounded-xl p-1 gap-1'
            style={{ background: 'var(--secondary)' }}
          >
            {(
              [
                { id: COMMUTE_PLAYER_TAB.SUBTITLE, label: 'Subtitle Live' },
                {
                  id: COMMUTE_PLAYER_TAB.CHAPTERS,
                  label: `Chapters (${episode.chapters.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type='button'
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] rounded-lg text-xs transition-all ${
                    active
                      ? 'font-bold text-foreground shadow-sm border'
                      : 'font-medium text-muted-foreground'
                  }`}
                  style={{
                    background: active ? 'var(--card)' : 'transparent',
                    borderColor: active ? 'var(--border)' : 'transparent',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional compact notices */}
        {((episode.audioSources && episode.audioSources.googleFallback > 0) ||
          (showResumePrompt && savedProgress && onResume && onRestart)) && (
          <div className='shrink-0 px-4 sm:px-6 pt-3 space-y-2'>
            {episode.audioSources && episode.audioSources.googleFallback > 0 && (
              <div className='rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-700 dark:text-amber-300'>
                {episode.audioSources.googleFallback} klip memakai fallback Google TTS (belum memiliki audio Neural pre-generated).
              </div>
            )}
            {showResumePrompt && savedProgress && onResume && onRestart && (
              <CommuteResumeBanner
                savedProgress={savedProgress}
                onResume={onResume}
                onRestart={onRestart}
              />
            )}
          </div>
        )}

        {/* Middle Stage: Live Synced Subtitles OR Chapter Timeline */}
        <div className='flex-1 min-h-0 overflow-hidden'>
          {activeTab === COMMUTE_PLAYER_TAB.SUBTITLE ? (
            <CommuteSubtitleList
              cues={episode.cues}
              activeCueIndex={activeCueIndex}
              currentTime={currentTime}
              isInRecallThinkingPause={isInRecallThinkingPause}
              onSeekToCue={onJumpToTime}
            />
          ) : (
            <div className='h-full overflow-y-auto px-4 sm:px-6 py-3'>
              <CommuteTranscriptTimeline
                chapters={episode.chapters}
                activeChapterIndex={activeChapterIndex}
                onSelectChapter={(idx) => {
                  onJumpToChapter(idx);
                  setActiveTab(COMMUTE_PLAYER_TAB.SUBTITLE);
                }}
                embedded
              />
            </div>
          )}
        </div>

        {/* Bottom Thumb-Zone Controls */}
        <CommutePlayerControls
          isPlaying={isPlaying}
          currentTime={currentTime}
          totalSec={totalSec}
          playbackSpeed={playbackSpeed}
          isLooping={isLooping}
          activeChapterIndex={activeChapterIndex}
          totalChapters={episode.chapters.length}
          softSync={softSync}
          onTogglePlay={onTogglePlay}
          onSeek={onSeek}
          onSkip={onSkip}
          onJumpToChapter={onJumpToChapter}
          onSetPlaybackSpeed={onSetPlaybackSpeed}
          onToggleLoop={onToggleLoop}
        />
      </section>
    </div>
  );
};

export default CommuteNowPlayingSheet;
