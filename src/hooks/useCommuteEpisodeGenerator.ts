'use client';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Flashcard } from '@/types/flashcard';
import { AccentPreference } from '@/types/phonemic';
import {
  COMMUTE_AUDIO_BASE_PATH,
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
  splitCollocationPhrases,
} from '@/utils/commuteScriptBuilder';
import {
  COLLOCATION_PAUSE_MS,
  resolveCommuteVoiceProfile,
} from '@/utils/commuteVoices';
import {
  createSilentMp3Bytes,
  stitchEpisodeMp3,
  stripId3Tags,
} from '@/utils/mp3Stitcher';
import { loadCommuteManifest } from '@/utils/neuralAudioCache';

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
  staticUrl: string | null;
  fallbackCacheKey: string;
  voice: string;
  rate: string;
  pitch: string;
  text: string;
}

function isExternalAudioBase(): boolean {
  return (
    COMMUTE_AUDIO_BASE_PATH.startsWith('https://') ||
    COMMUTE_AUDIO_BASE_PATH.startsWith('http://')
  );
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function resolveStaticVersionFromManifest(
  manifestData: CommuteAudioManifest | null,
  cardId: string,
  field: CommuteAudioField
): string | null {
  const entry = manifestData?.cards?.[cardId];
  if (!entry) return null;
  if (Array.isArray(entry)) {
    return entry.includes(field) ? '1' : null;
  }
  return entry[field] ?? null;
}

async function fetchUrlBytesWithRetry(
  url: string,
  maxAttempts: number,
  signal: AbortSignal
): Promise<Uint8Array | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const response = await fetch(url, { signal });
      if (response.ok) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.byteLength > 0) return bytes;
      } else if (response.status === 404) {
        return null;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || signal.aborted) {
        throw err;
      }
      // Transient TLS/CORS/network error (e.g. ISP hiccup on *.r2.dev) -> retry
    }
    if (attempt < maxAttempts - 1) {
      await waitAbortable(220 * (attempt + 1), signal);
    }
  }
  return null;
}

async function fetchStaticClipResilient(
  task: ClipFetchTask,
  signal: AbortSignal
): Promise<CachedClipEntry | null> {
  if (!task.staticUrl) return null;

  // 1. Direct CDN fetch with exponential retry
  const directBytes = await fetchUrlBytesWithRetry(
    task.staticUrl,
    STATIC_DIRECT_MAX_ATTEMPTS,
    signal
  );
  if (directBytes) {
    return { bytes: directBytes, source: 'staticDirect' };
  }

  // 2. Same-origin Next.js proxy fallback when direct R2 CDN fails from browser
  if (isExternalAudioBase()) {
    const proxyUrl = API_ENDPOINTS.COMMUTE_CLIP(
      task.cardId,
      task.field,
      task.staticVersion ?? undefined
    );
    const proxyBytes = await fetchUrlBytesWithRetry(
      proxyUrl,
      STATIC_PROXY_MAX_ATTEMPTS,
      signal
    );
    if (proxyBytes) {
      return { bytes: proxyBytes, source: 'staticProxy' };
    }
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

async function fetchDynamicCollocationsClip(
  task: ClipFetchTask,
  signal: AbortSignal
): Promise<CachedClipEntry> {
  const phrases = splitCollocationPhrases(task.text);
  if (phrases.length <= 1) {
    return fetchDynamicTtsClip(
      task.voice,
      task.rate,
      task.pitch,
      phrases[0] ?? task.text,
      signal
    );
  }

  const silence = createSilentMp3Bytes(COLLOCATION_PAUSE_MS);
  const parts: Uint8Array[] = [];
  let totalBytes = 0;
  let usedGoogle = false;

  for (let i = 0; i < phrases.length; i++) {
    const fetched = await fetchDynamicTtsClip(
      task.voice,
      task.rate,
      task.pitch,
      phrases[i],
      signal
    );
    if (fetched.source === 'googleFallback') {
      usedGoogle = true;
    }
    const cleanClip = stripId3Tags(fetched.bytes);
    parts.push(cleanClip);
    totalBytes += cleanClip.length;

    if (i < phrases.length - 1 && silence.length > 0) {
      parts.push(silence);
      totalBytes += silence.length;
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
          const staticVersion = resolveStaticVersionFromManifest(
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
              staticUrl: staticVersion
                ? `${COMMUTE_AUDIO_BASE_PATH}/${seg.cardId}/${seg.field}.mp3?v=${staticVersion}`
                : null,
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

            // 1. Try static pre-generated Neural MP3 first (direct R2 + retry + same-origin proxy)
            let entry = await fetchStaticClipResilient(task, controller.signal);

            // 2. Fallback to dynamic /api/commute/tts ONLY when card has no static MP3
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
          staticDirect: 0,
          staticProxy: 0,
          edgeTts: 0,
          googleFallback: 0,
        };
        const countedKeys = new Set<string>();

        const stitched = stitchEpisodeMp3(segments, (seg) => {
          const profile = resolveCommuteVoiceProfile(seg.lang, accent, seg.field);
          const staticVersion = resolveStaticVersionFromManifest(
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
