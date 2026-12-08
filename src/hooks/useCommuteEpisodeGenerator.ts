'use client';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Flashcard } from '@/types/flashcard';
import { AccentPreference } from '@/types/phonemic';
import {
  COMMUTE_AUDIO_FIELD,
  COMMUTE_MODE_META,
  CommuteAudioField,
  CommuteAudioManifest,
  CommuteAudioSourceSummary,
  CommuteConfig,
  CommuteEpisode,
} from '@/types/commute';
import { API_ENDPOINTS } from '@/constants/endpoints';
import { TTS_PROVIDER } from '@/services/tts/types';
import {
  buildCommuteScript,
  parseCollocationPairs,
} from '@/utils/commuteScriptBuilder';
import {
  COLLOCATION_PAUSE_MS,
  INDONESIAN_HOST_VOICE,
  resolveCommuteVoiceProfile,
} from '@/utils/commuteVoices';
import {
  createSilentMp3Bytes,
  stitchEpisodeMp3,
  stripId3Tags,
} from '@/utils/mp3Stitcher';
import {
  loadCommuteManifest,
  resolveStaticClipHash,
} from '@/utils/neuralAudioCache';
import { readOfflineClipBytes } from '@/utils/commuteOfflineStore';
import { fetchStaticClipFromNetwork } from '@/utils/commuteClipFetcher';

const CONCURRENCY_LIMIT = 4;
const STATIC_DIRECT_MAX_ATTEMPTS = 3;
const STATIC_PROXY_MAX_ATTEMPTS = 2;

type ClipSourceKind = keyof CommuteAudioSourceSummary;

interface CachedClipEntry {
  bytes: Uint8Array;
  source: ClipSourceKind;
}

interface GenerationProgress {
  completed: number;
  total: number;
}

interface ClipFetchTask {
  cardId: string;
  field: CommuteAudioField;
  staticVersion: string | null;
  fallbackCacheKey: string;
  voice: string;
  rate: string;
  pitch: string;
  text: string;
}

async function fetchStaticClipOfflineFirst(
  task: ClipFetchTask,
  signal: AbortSignal
): Promise<CachedClipEntry | null> {
  // 0. Always inspect local CacheStorage first (works even with zero Smartfren signal)
  const offlineClip = await readOfflineClipBytes(
    task.cardId,
    task.field,
    task.staticVersion
  );
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (offlineClip?.matchedHash) {
    return { bytes: offlineClip.bytes, source: 'offlineCache' };
  }

  // 1 & 2. Fetch fresh clip from direct R2 CDN -> same-origin proxy when online
  if (task.staticVersion && navigator.onLine !== false) {
    const networkClip = await fetchStaticClipFromNetwork({
      cardId: task.cardId,
      field: task.field,
      staticVersion: task.staticVersion,
      directMaxAttempts: STATIC_DIRECT_MAX_ATTEMPTS,
      proxyMaxAttempts: STATIC_PROXY_MAX_ATTEMPTS,
      signal,
    });
    if (networkClip) {
      return { bytes: networkClip.bytes, source: networkClip.source };
    }
  }

  // 3. Graceful offline fallback: reuse stale local Neural clip if network failed
  if (offlineClip) {
    return { bytes: offlineClip.bytes, source: 'offlineCache' };
  }

  return null;
}

async function fetchDynamicTtsClip(
  voice: string,
  rate: string,
  pitch: string,
  text: string,
  signal: AbortSignal
): Promise<CachedClipEntry> {
  const response = await fetch(API_ENDPOINTS.COMMUTE_TTS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice, rate, pitch, text }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`TTS gagal (${response.status}). Coba lagi.`);
  }
  const providerHeader = response.headers.get('X-TTS-Provider');
  const source: ClipSourceKind =
    providerHeader === TTS_PROVIDER.GOOGLE_FREE ? 'googleFallback' : 'edgeTts';
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    source,
  };
}

const COLLOCATION_MEANING_PAUSE_MS = 450;

async function fetchDynamicCollocationsClip(
  task: ClipFetchTask,
  signal: AbortSignal
): Promise<CachedClipEntry> {
  const pairs = parseCollocationPairs(task.text);
  if (pairs.length === 0) {
    return fetchDynamicTtsClip(
      task.voice,
      task.rate,
      task.pitch,
      task.text,
      signal
    );
  }
  if (pairs.length === 1 && !pairs[0].id) {
    return fetchDynamicTtsClip(
      task.voice,
      task.rate,
      task.pitch,
      pairs[0].en,
      signal
    );
  }

  const interPhraseSilence = createSilentMp3Bytes(COLLOCATION_PAUSE_MS);
  const meaningSilence = createSilentMp3Bytes(COLLOCATION_MEANING_PAUSE_MS);
  const parts: Uint8Array[] = [];
  let totalBytes = 0;
  let usedGoogle = false;

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    const enClip = await fetchDynamicTtsClip(
      task.voice,
      task.rate,
      task.pitch,
      pair.en,
      signal
    );
    if (enClip.source === 'googleFallback') {
      usedGoogle = true;
    }
    const cleanEn = stripId3Tags(enClip.bytes);
    parts.push(cleanEn);
    totalBytes += cleanEn.length;

    if (pair.id) {
      if (meaningSilence.length > 0) {
        parts.push(meaningSilence);
        totalBytes += meaningSilence.length;
      }
      const idClip = await fetchDynamicTtsClip(
        INDONESIAN_HOST_VOICE,
        '-12%',
        '+0Hz',
        pair.id,
        signal
      );
      if (idClip.source === 'googleFallback') {
        usedGoogle = true;
      }
      const cleanId = stripId3Tags(idClip.bytes);
      parts.push(cleanId);
      totalBytes += cleanId.length;
    }

    if (i < pairs.length - 1 && interPhraseSilence.length > 0) {
      parts.push(interPhraseSilence);
      totalBytes += interPhraseSilence.length;
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return {
    bytes: merged,
    source: usedGoogle ? 'googleFallback' : 'edgeTts',
  };
}

export function useCommuteEpisodeGenerator() {
  const [episode, setEpisode] = useState<CommuteEpisode | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgress>({
    completed: 0,
    total: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<CommuteAudioManifest | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const clipCacheRef = useRef<Map<string, CachedClipEntry>>(new Map());
  const activeBlobUrlRef = useRef<string | null>(null);

  // Pre-load static Neural audio manifest via shared resilient loader (retries + proxy fallback)
  useEffect(() => {
    let active = true;
    loadCommuteManifest().then((data) => {
      if (active && data?.cards) {
        setManifest(data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const pregeneratedCardIds = useMemo(
    () => new Set<string>(manifest ? Object.keys(manifest.cards) : []),
    [manifest]
  );

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
      }
    };
  }, []);

  const cancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsGenerating(false);
  }, []);

  const generateEpisode = useCallback(
    async (
      cards: Flashcard[],
      config: CommuteConfig,
      accent: AccentPreference,
      customTitle?: string
    ): Promise<CommuteEpisode | null> => {
      if (cards.length === 0) {
        setError('Tidak ada kartu yang cocok dengan filter ini.');
        return null;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsGenerating(true);
      setError(null);

      try {
        // Always await manifest before resolving clips so fast clicks never bypass pre-generated R2 audio
        const activeManifest = manifest ?? (await loadCommuteManifest());
        if (activeManifest && !manifest) {
          setManifest(activeManifest);
        }
        if (controller.signal.aborted) {
          return null;
        }

        const segments = buildCommuteScript(cards, config);
        if (segments.length === 0) {
          throw new Error('Gagal menyusun naskah audio dari kartu terpilih.');
        }

        // Deduplicate clip fetches; prefer pre-generated static Neural MP3 by cardId/field + checksum cache-bust
        const uniqueTasks = new Map<string, ClipFetchTask>();

        for (const seg of segments) {
          const profile = resolveCommuteVoiceProfile(seg.lang, accent, seg.field);
          const staticVersion = resolveStaticClipHash(
            activeManifest,
            seg.cardId,
            seg.field
          );
          const fallbackCacheKey = `tts::${profile.voice}::${profile.rate}::${seg.text}`;
          const cacheKey = staticVersion
            ? `static::${seg.cardId}/${seg.field}@${staticVersion}`
            : fallbackCacheKey;

          if (!uniqueTasks.has(cacheKey) && !clipCacheRef.current.has(cacheKey)) {
            uniqueTasks.set(cacheKey, {
              cardId: seg.cardId,
              field: seg.field,
              staticVersion,
              fallbackCacheKey,
              voice: profile.voice,
              rate: profile.rate,
              pitch: profile.pitch,
              text: seg.text,
            });
          }
        }

        const queue = Array.from(uniqueTasks.entries());
        const total = queue.length;
        let completed = 0;
        setProgress({ completed: 0, total: Math.max(total, 1) });

        let cursor = 0;
        const worker = async () => {
          while (cursor < queue.length) {
            if (controller.signal.aborted) return;
            const currentIdx = cursor++;
            const [cacheKey, task] = queue[currentIdx];

            // 1. Offline CacheStorage first -> Direct R2 CDN -> Same-origin proxy
            let entry = await fetchStaticClipOfflineFirst(task, controller.signal);

            // 2. Fallback to dynamic /api/commute/tts ONLY when no offline/static MP3 exists
            if (!entry) {
              entry =
                task.field === COMMUTE_AUDIO_FIELD.COLLOCATIONS
                  ? await fetchDynamicCollocationsClip(task, controller.signal)
                  : await fetchDynamicTtsClip(
                      task.voice,
                      task.rate,
                      task.pitch,
                      task.text,
                      controller.signal
                    );
              // Store dynamic fallback under its tts:: key so static:: cache is never poisoned
              clipCacheRef.current.set(task.fallbackCacheKey, entry);
            } else {
              clipCacheRef.current.set(cacheKey, entry);
            }

            completed += 1;
            setProgress({ completed, total: Math.max(total, 1) });
          }
        };

        if (queue.length > 0) {
          const workers = Array.from(
            { length: Math.min(CONCURRENCY_LIMIT, queue.length) },
            () => worker()
          );
          await Promise.all(workers);
        }

        if (controller.signal.aborted) {
          return null;
        }

        const audioSources: CommuteAudioSourceSummary = {
          offlineCache: 0,
          staticDirect: 0,
          staticProxy: 0,
          edgeTts: 0,
          googleFallback: 0,
        };
        const countedKeys = new Set<string>();

        const stitched = stitchEpisodeMp3(segments, (seg) => {
          const profile = resolveCommuteVoiceProfile(seg.lang, accent, seg.field);
          const staticVersion = resolveStaticClipHash(
            activeManifest,
            seg.cardId,
            seg.field
          );
          const staticKey = staticVersion
            ? `static::${seg.cardId}/${seg.field}@${staticVersion}`
            : '';
          const fallbackKey = `tts::${profile.voice}::${profile.rate}::${seg.text}`;

          const resolvedKey =
            staticKey && clipCacheRef.current.has(staticKey)
              ? staticKey
              : fallbackKey;
          const entry = clipCacheRef.current.get(resolvedKey);

          if (entry && !countedKeys.has(resolvedKey)) {
            countedKeys.add(resolvedKey);
            audioSources[entry.source] += 1;
          }
          return entry?.bytes;
        });

        if (activeBlobUrlRef.current) {
          URL.revokeObjectURL(activeBlobUrlRef.current);
        }
        activeBlobUrlRef.current = stitched.blobUrl;

        const nowIso = new Date().toISOString();
        const modeTitle = COMMUTE_MODE_META[config.mode].title;
        const newEpisode: CommuteEpisode = {
          id: `commute-${Date.now()}`,
          title: customTitle || `${modeTitle} (${cards.length} kartu)`,
          mode: config.mode,
          blob: stitched.blob,
          blobUrl: stitched.blobUrl,
          totalDurationSec: stitched.totalDurationSec,
          chapters: stitched.chapters,
          cues: stitched.cues,
          cardIds: cards.map((c) => c._id ?? c.question),
          cardCount: cards.length,
          createdAt: nowIso,
          audioSources,
        };

        setEpisode(newEpisode);
        return newEpisode;
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError') {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat membuat episode audio.';
        setError(message);
        return null;
      } finally {
        setIsGenerating(false);
      }
    },
    [manifest]
  );

  return {
    episode,
    isGenerating,
    progress,
    error,
    pregeneratedCardIds,
    pregeneratedCount: pregeneratedCardIds.size,
    generateEpisode,
    cancelGeneration,
  };
}
