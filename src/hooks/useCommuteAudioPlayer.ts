'use client';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  CommuteEpisode,
  CommutePlaybackSpeed,
} from '@/types/commute';
import { buildCommuteEpisodeKey } from '@/utils/audioPlaybackProgress';
import { useAudioPlaybackProgress } from '@/hooks/useAudioPlaybackProgress';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: string;
  };
}

interface HTMLAudioElementWithPitch extends HTMLAudioElement {
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
}

function applyAudioPlaybackSettings(
  audio: HTMLAudioElement,
  speed: CommutePlaybackSpeed,
  loop: boolean
): void {
  const extended = audio as HTMLAudioElementWithPitch;
  if ('preservesPitch' in extended) extended.preservesPitch = true;
  if ('webkitPreservesPitch' in extended) extended.webkitPreservesPitch = true;
  if ('mozPreservesPitch' in extended) extended.mozPreservesPitch = true;
  audio.loop = loop;
  audio.playbackRate = speed;
}

export function useCommuteAudioPlayer(episode: CommuteEpisode | null) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const applyPendingAutoResumeRef = useRef<() => boolean>(() => false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackSpeed, setPlaybackSpeedState] =
    useState<CommutePlaybackSpeed>(1.0);
  const [isLooping, setIsLooping] = useState(false);

  const playbackSpeedRef = useRef<CommutePlaybackSpeed>(playbackSpeed);
  const isLoopingRef = useRef<boolean>(isLooping);
  playbackSpeedRef.current = playbackSpeed;
  isLoopingRef.current = isLooping;

  // Sync audio session for iOS Safari 17+ so audio plays even when hardware ringer switch is muted
  const ensureIosAudioSession = useCallback(() => {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as NavigatorWithAudioSession;
    if (nav.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        // Ignore unsupported audioSession mutation
      }
    }
  }, []);

  // Reset player state only when a new episode is loaded
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(episode?.totalDurationSec ?? 0);
    if (episode && audio.src !== episode.blobUrl) {
      audio.src = episode.blobUrl;
      audio.load();
    }
  }, [episode]);

  // Keep loop, speed & pitch-preservation synced without interrupting active playback
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    applyAudioPlaybackSettings(audio, playbackSpeed, isLooping);
  }, [isLooping, playbackSpeed]);

  // Audio element event listeners — decoupled from speed/loop so toggling them never rebinds listeners
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !episode) return;

    const syncDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        // Protect UI against malformed tiny metadata (<50% of frame-parsed duration)
        const expected = episode.totalDurationSec;
        if (expected > 5 && audio.duration < expected * 0.5) {
          setDuration(expected);
        } else {
          setDuration(audio.duration);
        }
      }
    };

    const handleTimeUpdate = () => {
      if (Number.isFinite(audio.currentTime)) {
        setCurrentTime(audio.currentTime);
      }
    };
    const handleLoadedMetadata = () => {
      syncDuration();
      applyAudioPlaybackSettings(
        audio,
        playbackSpeedRef.current,
        isLoopingRef.current
      );
    };
    const handleDurationChange = () => {
      syncDuration();
    };
    const handlePlay = () => {
      setIsPlaying(true);
      applyAudioPlaybackSettings(
        audio,
        playbackSpeedRef.current,
        isLoopingRef.current
      );
    };
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => setIsPlaying(false);

    // Resync UI state when returning to tab from Google Maps / background (iOS Safari)
    const handleForegroundResync = () => {
      if (document.visibilityState === 'hidden') return;
      if (Number.isFinite(audio.currentTime)) {
        setCurrentTime(audio.currentTime);
      }
      syncDuration();
      setIsPlaying(!audio.paused && !audio.ended);
      applyAudioPlaybackSettings(
        audio,
        playbackSpeedRef.current,
        isLoopingRef.current
      );
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('seeked', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleDurationChange);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('playing', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    document.addEventListener('visibilitychange', handleForegroundResync);
    window.addEventListener('pageshow', handleForegroundResync);

    // If metadata was already loaded before this effect attached, sync immediately
    if (audio.readyState >= 1) {
      handleLoadedMetadata();
    }

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('seeked', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleDurationChange);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('playing', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      document.removeEventListener('visibilitychange', handleForegroundResync);
      window.removeEventListener('pageshow', handleForegroundResync);
    };
  }, [episode]);

  const activeChapterIndex = useMemo(() => {
    if (!episode || episode.chapters.length === 0) return -1;
    for (let i = episode.chapters.length - 1; i >= 0; i--) {
      if (currentTime >= episode.chapters[i].startTimeSec - 0.15) {
        return i;
      }
    }
    return 0;
  }, [episode, currentTime]);

  const activeChapter =
    episode && activeChapterIndex >= 0
      ? episode.chapters[activeChapterIndex]
      : null;

  const activeCueIndex = useMemo(() => {
    if (!episode || episode.cues.length === 0) return -1;
    for (let i = episode.cues.length - 1; i >= 0; i--) {
      if (currentTime >= episode.cues[i].startTimeSec - 0.12) {
        return i;
      }
    }
    return 0;
  }, [episode, currentTime]);

  const activeCue =
    episode && activeCueIndex >= 0 ? episode.cues[activeCueIndex] : null;

  const isInRecallThinkingPause = Boolean(
    activeCue?.isRecallPrompt && currentTime >= activeCue.speechEndTimeSec - 0.05
  );

  const play = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !episode) return;
    ensureIosAudioSession();
    applyPendingAutoResumeRef.current();
    applyAudioPlaybackSettings(
      audio,
      playbackSpeedRef.current,
      isLoopingRef.current
    );
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, [episode, ensureIosAudioSession]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !episode) return;
    ensureIosAudioSession();

    if (audio.paused) {
      play();
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [episode, ensureIosAudioSession, play]);

  const seek = useCallback(
    (timeSec: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const audioDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : 0;
      const expectedDuration = episode?.totalDurationSec ?? 0;
      const liveDuration =
        audioDuration > 0 && !(expectedDuration > 5 && audioDuration < expectedDuration * 0.5)
          ? audioDuration
          : Math.max(duration, expectedDuration, audioDuration);
      const clamped = Math.max(0, Math.min(timeSec, liveDuration));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration, episode]
  );

  const skip = useCallback(
    (deltaSec: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const baseTime = Number.isFinite(audio.currentTime)
        ? audio.currentTime
        : currentTime;
      seek(baseTime + deltaSec);
    },
    [seek, currentTime]
  );

  const jumpToTime = useCallback(
    (timeSec: number) => {
      const audio = audioRef.current;
      if (!episode) return;
      seek(timeSec);
      if (audio && audio.paused) {
        ensureIosAudioSession();
        applyAudioPlaybackSettings(
          audio,
          playbackSpeedRef.current,
          isLoopingRef.current
        );
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
      }
    },
    [episode, seek, ensureIosAudioSession]
  );

  const jumpToChapter = useCallback(
    (index: number) => {
      if (!episode || !episode.chapters[index]) return;
      jumpToTime(episode.chapters[index].startTimeSec);
    },
    [episode, jumpToTime]
  );

  const setPlaybackSpeed = useCallback((speed: CommutePlaybackSpeed) => {
    setPlaybackSpeedState(speed);
    if (audioRef.current) {
      applyAudioPlaybackSettings(audioRef.current, speed, isLoopingRef.current);
    }
  }, []);

  const toggleLoop = useCallback(() => {
    setIsLooping((prev) => {
      const next = !prev;
      if (audioRef.current) {
        applyAudioPlaybackSettings(
          audioRef.current,
          playbackSpeedRef.current,
          next
        );
      }
      return next;
    });
  }, []);

  // Register Media Session API for iOS Lock Screen, Control Center, and Bluetooth Helmet Controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !episode) {
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: activeChapter?.cardQuestion ?? episode.title,
      artist: episode.title,
      album: 'Flashcards Commute Audio',
    });

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some browsers do not support every action
      }
    };

    safeSetHandler('play', () => {
      play();
    });
    safeSetHandler('pause', () => {
      audioRef.current?.pause();
    });
    safeSetHandler('seekbackward', () => skip(-10));
    safeSetHandler('seekforward', () => skip(10));
    safeSetHandler('previoustrack', () => {
      const target = Math.max(0, activeChapterIndex - 1);
      jumpToChapter(target);
    });
    safeSetHandler('nexttrack', () => {
      const target = Math.min(episode.chapters.length - 1, activeChapterIndex + 1);
      jumpToChapter(target);
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
    };
  }, [episode, activeChapter, activeChapterIndex, play, skip, jumpToChapter]);

  // Keep Media Session Lock Screen scrubber synced
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function' ||
      !episode ||
      duration <= 0
    ) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: playbackSpeed,
        position: Math.max(0, Math.min(currentTime, duration)),
      });
    } catch {
      // Ignore browsers with strict position state checks
    }
  }, [episode, duration, currentTime, playbackSpeed]);

  const downloadEpisodeMp3 = useCallback(() => {
    if (!episode) return;
    const anchor = document.createElement('a');
    anchor.href = episode.blobUrl;
    const safeName = episode.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    anchor.download = `${safeName || 'commute-vocab'}.mp3`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }, [episode]);

  const episodeKey = useMemo(
    () => (episode ? buildCommuteEpisodeKey(episode.mode, episode.cardIds) : null),
    [episode]
  );

  const {
    savedProgress,
    showResumePrompt,
    applyPendingAutoResume,
    handleResume,
    handleStartFromBeginning,
  } = useAudioPlaybackProgress({
    episodeKey,
    audioSrc: episode?.blobUrl ?? null,
    audioRef,
    isPlaying,
    currentTime,
    duration,
    activeChapterIndex,
    onSeek: seek,
    onPlay: play,
  });

  applyPendingAutoResumeRef.current = applyPendingAutoResume;

  return {
    audioRef,
    episodeKey,
    isPlaying,
    currentTime,
    duration,
    playbackSpeed,
    isLooping,
    activeChapterIndex,
    activeChapter,
    activeCueIndex,
    activeCue,
    isInRecallThinkingPause,
    savedProgress,
    showResumePrompt,
    togglePlay,
    seek,
    skip,
    jumpToTime,
    jumpToChapter,
    setPlaybackSpeed,
    toggleLoop,
    downloadEpisodeMp3,
    resumeFromSaved: handleResume,
    restartFromBeginning: handleStartFromBeginning,
  };
}
