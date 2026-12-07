/**
 * Shared Resilient Static Commute Clip Fetcher
 * Single Source of Truth used by both Commute Episode Generator and Offline Download Manager:
 * 1) Direct CDN / local static fetch with retry backoff
 * 2) Automatic same-origin Next.js proxy fallback (/api/commute/clip) when external R2 fails
 */
import { API_ENDPOINTS } from '@/constants/endpoints';
import {
  COMMUTE_AUDIO_BASE_PATH,
  CommuteAudioField,
} from '@/types/commute';

export interface StaticClipFetchOptions {
  cardId: string;
  field: CommuteAudioField;
  staticVersion?: string | null;
  directMaxAttempts?: number;
  proxyMaxAttempts?: number;
  signal?: AbortSignal;
}

export interface StaticClipFetchResult {
  bytes: Uint8Array;
  source: 'staticDirect' | 'staticProxy';
}

export function isExternalCommuteAudioBase(): boolean {
  return (
    COMMUTE_AUDIO_BASE_PATH.startsWith('https://') ||
    COMMUTE_AUDIO_BASE_PATH.startsWith('http://')
  );
}

export function buildStaticClipUrl(
  cardId: string,
  field: CommuteAudioField,
  staticVersion?: string | null
): string {
  const base = `${COMMUTE_AUDIO_BASE_PATH}/${cardId}/${field}.mp3`;
  return staticVersion ? `${base}?v=${staticVersion}` : base;
}

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchUrlBytesWithRetry(
  url: string,
  maxAttempts: number,
  signal?: AbortSignal
): Promise<Uint8Array | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) {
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
      if ((err as Error)?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      // Transient TLS/CORS/ISP error -> retry
    }
    if (attempt < maxAttempts - 1) {
      await waitAbortable(220 * (attempt + 1), signal);
    }
  }
  return null;
}

/**
 * Download a pre-generated static Neural MP3 clip resiliently (direct CDN + same-origin proxy).
 */
export async function fetchStaticClipFromNetwork({
  cardId,
  field,
  staticVersion,
  directMaxAttempts = 3,
  proxyMaxAttempts = 2,
  signal,
}: StaticClipFetchOptions): Promise<StaticClipFetchResult | null> {
  const directUrl = buildStaticClipUrl(cardId, field, staticVersion);
  const directBytes = await fetchUrlBytesWithRetry(
    directUrl,
    directMaxAttempts,
    signal
  );
  if (directBytes) {
    return { bytes: directBytes, source: 'staticDirect' };
  }

  if (isExternalCommuteAudioBase()) {
    const proxyUrl = API_ENDPOINTS.COMMUTE_CLIP(
      cardId,
      field,
      staticVersion ?? undefined
    );
    const proxyBytes = await fetchUrlBytesWithRetry(
      proxyUrl,
      proxyMaxAttempts,
      signal
    );
    if (proxyBytes) {
      return { bytes: proxyBytes, source: 'staticProxy' };
    }
  }

  return null;
}
