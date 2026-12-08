'use client';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FaArrowDown, FaEyeSlash } from 'react-icons/fa6';
import {
  COMMUTE_AUDIO_FIELD,
  COMMUTE_AUDIO_FIELD_LABELS,
  COMMUTE_PHASE_LABELS,
  CommuteSubtitleCue,
} from '@/types/commute';
import { parseCollocationPairs } from '@/utils/commuteScriptBuilder';

interface CommuteSubtitleListProps {
  cues: CommuteSubtitleCue[];
  activeCueIndex: number;
  currentTime: number;
  isInRecallThinkingPause: boolean;
  onSeekToCue: (timeSec: number) => void;
}

export const CommuteSubtitleList: React.FC<CommuteSubtitleListProps> = ({
  cues,
  activeCueIndex,
  currentTime,
  isInRecallThinkingPause,
  onSeekToCue,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cueRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const isProgrammaticScrollRef = useRef(false);
  const [autoScrollLocked, setAutoScrollLocked] = useState(true);

  const scrollActiveCueIntoView = useCallback((idx: number, smooth: boolean) => {
    const el = cueRefs.current.get(idx);
    if (!el) return;
    isProgrammaticScrollRef.current = true;
    el.scrollIntoView({
      behavior: smooth ? 'smooth' : 'auto',
      block: 'center',
    });
    window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 450);
  }, []);

  // Auto-scroll to the active subtitle line unless user manually scrolled away
  useEffect(() => {
    if (!autoScrollLocked || activeCueIndex < 0) return;
    scrollActiveCueIntoView(activeCueIndex, true);
  }, [activeCueIndex, autoScrollLocked, scrollActiveCueIntoView]);

  const handleUserScrollIntent = useCallback(() => {
    if (!isProgrammaticScrollRef.current) {
      setAutoScrollLocked(false);
    }
  }, []);

  const handleResumeLiveScroll = useCallback(() => {
    setAutoScrollLocked(true);
    if (activeCueIndex >= 0) {
      scrollActiveCueIntoView(activeCueIndex, true);
    }
  }, [activeCueIndex, scrollActiveCueIntoView]);

  if (cues.length === 0) {
    return (
      <div className='h-full flex items-center justify-center p-6 text-sm text-muted-foreground'>
        Subtitle belum tersedia untuk episode ini.
      </div>
    );
  }

  return (
    <div className='relative h-full'>
      <div
        ref={containerRef}
        onWheel={handleUserScrollIntent}
        onTouchMove={handleUserScrollIntent}
        className='h-full overflow-y-auto px-4 sm:px-6 py-4 space-y-1.5'
      >
        {cues.map((cue, idx) => {
          const isActive = idx === activeCueIndex;
          const prevCue = idx > 0 ? cues[idx - 1] : null;
          const isNewChapter = !prevCue || prevCue.chapterIndex !== cue.chapterIndex;

          // Active Recall Anti-Spoiler: hide verification cues until audio reaches them
          const isSpoilerHidden =
            Boolean(cue.isRecallVerification) &&
            currentTime < cue.startTimeSec - 0.12;

          const collocationPairs =
            cue.field === COMMUTE_AUDIO_FIELD.COLLOCATIONS
              ? parseCollocationPairs(cue.text)
              : null;

          return (
            <React.Fragment key={`${cue.cardId}-${cue.index}`}>
              {isNewChapter && (
                <div
                  className={`flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${
                    idx === 0 ? 'pt-0 pb-1' : 'pt-4 pb-1 border-t mt-3'
                  }`}
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className='truncate'>
                    Segmen {cue.chapterIndex + 1} · {cue.cardQuestion}
                  </span>
                  <span className='shrink-0'>
                    {COMMUTE_PHASE_LABELS[cue.phase]}
                  </span>
                </div>
              )}

              <button
                ref={(node) => {
                  if (node) cueRefs.current.set(idx, node);
                  else cueRefs.current.delete(idx);
                }}
                type='button'
                onClick={() => {
                  setAutoScrollLocked(true);
                  onSeekToCue(cue.startTimeSec);
                }}
                className={`w-full min-h-[44px] rounded-xl px-3.5 py-2.5 border transition-all duration-200 ${
                  isActive
                    ? 'opacity-100 shadow-sm'
                    : 'opacity-45 hover:opacity-80 border-transparent'
                }`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  textAlign: 'left',
                  whiteSpace: 'normal',
                  background: isActive ? 'var(--secondary)' : 'transparent',
                  borderColor: isActive ? 'var(--border)' : 'transparent',
                }}
              >
                <span className='text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-0.5'>
                  {COMMUTE_AUDIO_FIELD_LABELS[cue.field]}
                  {isActive && isInRecallThinkingPause
                    ? ' · Jeda Tebak Arti...'
                    : ''}
                </span>

                {isSpoilerHidden ? (
                  <span className='inline-flex items-center gap-1.5 text-sm text-muted-foreground italic py-0.5'>
                    <FaEyeSlash className='h-3.5 w-3.5 shrink-0' />
                    <span>Tebak dulu — terbuka otomatis saat dibacakan</span>
                  </span>
                ) : collocationPairs && collocationPairs.length > 0 ? (
                  <ul className='space-y-1.5 mt-0.5'>
                    {collocationPairs.map((pair, pIdx) => (
                      <li
                        key={pIdx}
                        className={`text-[15px] sm:text-base leading-[1.5] ${
                          isActive
                            ? 'font-semibold text-foreground'
                            : 'font-normal text-foreground'
                        }`}
                      >
                        <span>{pair.en.replace(/\.$/, '')}</span>
                        {pair.id && (
                          <span className='block text-xs sm:text-sm font-normal text-muted-foreground'>
                            {pair.id}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span
                    className={`text-[16px] sm:text-[17px] leading-[1.55] text-foreground ${
                      isActive ? 'font-semibold' : 'font-normal'
                    }`}
                  >
                    {cue.text}
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}

        {/* Breathing space at bottom so last cue can center smoothly */}
        <div className='h-20' />
      </div>

      {/* Scroll-Lock Break floating pill (Apple Podcasts pattern) */}
      {!autoScrollLocked && (
        <div className='pointer-events-none absolute inset-x-0 bottom-3 flex justify-center'>
          <button
            type='button'
            onClick={handleResumeLiveScroll}
            className='pointer-events-auto min-h-[38px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-md transition-transform active:scale-95'
            style={{
              background: 'var(--foreground)',
              color: 'var(--background)',
              borderColor: 'var(--border)',
            }}
          >
            <FaArrowDown className='h-3 w-3' />
            <span>Kembali ke live</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default CommuteSubtitleList;
