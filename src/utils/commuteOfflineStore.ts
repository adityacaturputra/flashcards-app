/**
 * Hybrid Offline Commute Audio Storage Engine
 * - Binary MP3 payloads live in browser Cache Storage (`commute-audio-offline-v1`)
 *   for maximum stability on iOS Safari & Chrome.
 * - Clip metadata index (hash, sizeBytes, downloadedAt) + offline manifest snapshot
 *   live in IndexedDB for instant O(N) diffing across 17,500+ clips.
 */
import { CommuteAudioField, CommuteAudioManifest } from '@/types/commute';
import {
  OFFLINE_AUDIO_CACHE_NAME,
  OFFLINE_AUDIO_DB_NAME,
  OFFLINE_AUDIO_DB_VERSION,
  OFFLINE_AUDIO_META_KEYS,
  OFFLINE_AUDIO_STORES,
  OFFLINE_CLIP_CACHE_PATH_PREFIX,
  OFFLINE_DOWNLOAD_CONFIG,
  OfflineClipBlobResult,
  OfflineClipReadResult,
  OfflineClipRecord,
  StorageQuotaInfo,
} from '@/types/audioDownloads';

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function buildClipKey(
  cardId: string,
  field: CommuteAudioField
): string {
  return `${cardId}/${field}`;
}

export function buildOfflineClipCachePath(
  cardId: string,
  field: CommuteAudioField
): string {
  return `${OFFLINE_CLIP_CACHE_PATH_PREFIX}/${cardId}/${field}.mp3`;
}

export function buildOfflineClipCachePathFromKey(clipKey: string): string {
  return `${OFFLINE_CLIP_CACHE_PATH_PREFIX}/${clipKey}.mp3`;
}

export function isOfflineAudioStorageSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'caches' in window &&
    'indexedDB' in window
  );
}

function openAudioDb(): Promise<IDBDatabase | null> {
  if (!isOfflineAudioStorageSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(
        OFFLINE_AUDIO_DB_NAME,
        OFFLINE_AUDIO_DB_VERSION
      );

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OFFLINE_AUDIO_STORES.CLIPS)) {
          const store = db.createObjectStore(OFFLINE_AUDIO_STORES.CLIPS, {
            keyPath: 'clipKey',
          });
          store.createIndex('cardId', 'cardId', { unique: false });
        }
        if (!db.objectStoreNames.contains(OFFLINE_AUDIO_STORES.META)) {
          db.createObjectStore(OFFLINE_AUDIO_STORES.META);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function idbRequestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function idbTxComplete(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

async function openAudioCache(): Promise<Cache | null> {
  if (!isOfflineAudioStorageSupported()) return null;
  try {
    return await window.caches.open(OFFLINE_AUDIO_CACHE_NAME);
  } catch {
    return null;
  }
}

/**
 * Retrieve cached manifest.json snapshot stored in IndexedDB (offline fallback).
 */
export async function getOfflineManifest(): Promise<CommuteAudioManifest | null> {
  const db = await openAudioDb();
  if (!db) return null;
  try {
    const tx = db.transaction(OFFLINE_AUDIO_STORES.META, 'readonly');
    const store = tx.objectStore(OFFLINE_AUDIO_STORES.META);
    const data = await idbRequestToPromise(
      store.get(OFFLINE_AUDIO_META_KEYS.MANIFEST)
    );
    return data && typeof data === 'object' && 'cards' in data
      ? (data as CommuteAudioManifest)
      : null;
  } catch {
    return null;
  }
}

/**
 * Persist latest manifest.json snapshot into IndexedDB so offline sessions
 * still know which clips exist and which hashes are current.
 */
export async function saveOfflineManifest(
  manifest: CommuteAudioManifest
): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  try {
    const tx = db.transaction(OFFLINE_AUDIO_STORES.META, 'readwrite');
    tx.objectStore(OFFLINE_AUDIO_STORES.META).put(
      manifest,
      OFFLINE_AUDIO_META_KEYS.MANIFEST
    );
    await idbTxComplete(tx);
  } catch {
    // Best-effort offline manifest persistence
  }
}

/**
 * Read all indexed clip metadata records in a single IndexedDB getAll() scan.
 */
export async function getAllOfflineClipRecords(): Promise<OfflineClipRecord[]> {
  const db = await openAudioDb();
  if (!db) return [];
  try {
    const tx = db.transaction(OFFLINE_AUDIO_STORES.CLIPS, 'readonly');
    const records = await idbRequestToPromise(
      tx.objectStore(OFFLINE_AUDIO_STORES.CLIPS).getAll()
    );
    return Array.isArray(records) ? (records as OfflineClipRecord[]) : [];
  } catch {
    return [];
  }
}

/**
 * Read a single clip metadata record by clipKey (`cardId/field`).
 */
export async function getOfflineClipRecord(
  clipKey: string
): Promise<OfflineClipRecord | null> {
  const db = await openAudioDb();
  if (!db) return null;
  try {
    const tx = db.transaction(OFFLINE_AUDIO_STORES.CLIPS, 'readonly');
    const record = await idbRequestToPromise(
      tx.objectStore(OFFLINE_AUDIO_STORES.CLIPS).get(clipKey)
    );
    return (record as OfflineClipRecord | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Save a downloaded MP3 clip into CacheStorage first, then index its metadata in IndexedDB.
 */
export async function saveOfflineClip(
  cardId: string,
  field: CommuteAudioField,
  hash: string,
  bytes: Uint8Array
): Promise<OfflineClipRecord> {
  const cache = await openAudioCache();
  const db = await openAudioDb();
  if (!cache || !db) {
    throw new Error('Browser storage (CacheStorage/IndexedDB) tidak tersedia.');
  }

  const clipKey = buildClipKey(cardId, field);
  const cachePath = buildOfflineClipCachePath(cardId, field);
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });

  const response = new Response(blob, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(bytes.byteLength),
      'X-Audio-Hash': hash,
    },
  });

  await cache.put(cachePath, response);

  const record: OfflineClipRecord = {
    clipKey,
    cardId,
    field,
    hash,
    sizeBytes: bytes.byteLength,
    downloadedAt: Date.now(),
  };

  const tx = db.transaction(OFFLINE_AUDIO_STORES.CLIPS, 'readwrite');
  tx.objectStore(OFFLINE_AUDIO_STORES.CLIPS).put(record);
  await idbTxComplete(tx);

  return record;
}

/**
 * Read raw MP3 bytes from CacheStorage along with hash match verification.
 * Returns null if the clip is not stored locally.
 */
export async function readOfflineClipBytes(
  cardId: string,
  field: CommuteAudioField,
  expectedHash?: string | null
): Promise<OfflineClipReadResult | null> {
  if (!isOfflineAudioStorageSupported()) return null;
  try {
    const cache = await openAudioCache();
    if (!cache) return null;

    const cachePath = buildOfflineClipCachePath(cardId, field);
    const response = await cache.match(cachePath);
    if (!response) return null;

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0) return null;

    const headerHash = response.headers.get('X-Audio-Hash');
    const record = headerHash
      ? null
      : await getOfflineClipRecord(buildClipKey(cardId, field));
    const hash = headerHash ?? record?.hash ?? '';
    const matchedHash = !expectedHash || hash === expectedHash;

    return { bytes, hash, matchedHash };
  } catch {
    return null;
  }
}

/**
 * Read MP3 Blob from CacheStorage for direct HTMLAudioElement playback.
 */
export async function readOfflineClipBlob(
  cardId: string,
  field: CommuteAudioField,
  expectedHash?: string | null
): Promise<OfflineClipBlobResult | null> {
  if (!isOfflineAudioStorageSupported()) return null;
  try {
    const cache = await openAudioCache();
    if (!cache) return null;

    const cachePath = buildOfflineClipCachePath(cardId, field);
    const response = await cache.match(cachePath);
    if (!response) return null;

    const blob = await response.blob();
    if (blob.size === 0) return null;

    const headerHash = response.headers.get('X-Audio-Hash');
    const record = headerHash
      ? null
      : await getOfflineClipRecord(buildClipKey(cardId, field));
    const hash = headerHash ?? record?.hash ?? '';
    const matchedHash = !expectedHash || hash === expectedHash;

    return { blob, hash, matchedHash };
  } catch {
    return null;
  }
}

/**
 * Delete a list of clipKeys (`cardId/field`) from both CacheStorage and IndexedDB in batches.
 */
export async function deleteOfflineClips(clipKeys: string[]): Promise<number> {
  if (clipKeys.length === 0 || !isOfflineAudioStorageSupported()) return 0;

  const cache = await openAudioCache();
  const db = await openAudioDb();
  let deletedCount = 0;

  const batchSize = OFFLINE_DOWNLOAD_CONFIG.DELETE_BATCH_SIZE;
  for (let i = 0; i < clipKeys.length; i += batchSize) {
    const chunk = clipKeys.slice(i, i + batchSize);

    if (cache) {
      await Promise.all(
        chunk.map((key) =>
          cache.delete(buildOfflineClipCachePathFromKey(key)).catch(() => false)
        )
      );
    }

    if (db) {
      try {
        const tx = db.transaction(OFFLINE_AUDIO_STORES.CLIPS, 'readwrite');
        const store = tx.objectStore(OFFLINE_AUDIO_STORES.CLIPS);
        for (const key of chunk) {
          store.delete(key);
        }
        await idbTxComplete(tx);
      } catch {
        // Continue deleting remaining batches
      }
    }

    deletedCount += chunk.length;
  }

  return deletedCount;
}

/**
 * Wipe the entire offline audio cache and IndexedDB clip index in O(1) operations.
 */
export async function clearAllOfflineAudio(): Promise<void> {
  if (!isOfflineAudioStorageSupported()) return;

  try {
    await window.caches.delete(OFFLINE_AUDIO_CACHE_NAME);
  } catch {
    // Ignore cache deletion error
  }

  const db = await openAudioDb();
  if (!db) return;
  try {
    const tx = db.transaction(OFFLINE_AUDIO_STORES.CLIPS, 'readwrite');
    tx.objectStore(OFFLINE_AUDIO_STORES.CLIPS).clear();
    await idbTxComplete(tx);
  } catch {
    // Ignore IDB clear error
  }
}

/**
 * Inspect browser storage usage, quota, persistence status, and iOS PWA environment.
 */
export async function getStorageQuotaInfo(): Promise<StorageQuotaInfo> {
  const supported = isOfflineAudioStorageSupported();
  if (typeof window === 'undefined') {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      persisted: null,
      isIosSafari: false,
      isStandalonePwa: false,
    };
  }

  const ua = window.navigator.userAgent;
  const isIosDevice =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1);
  const isIosSafari =
    isIosDevice && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  const navWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };
  const isStandalonePwa =
    Boolean(navWithStandalone.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches === true;

  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted: boolean | null = null;

  try {
    if (window.navigator.storage?.estimate) {
      const estimate = await window.navigator.storage.estimate();
      usageBytes = estimate.usage ?? 0;
      quotaBytes = estimate.quota ?? 0;
    }
    if (window.navigator.storage?.persisted) {
      persisted = await window.navigator.storage.persisted();
    }
  } catch {
    // Ignore estimate/persisted errors on restricted contexts
  }

  return {
    supported,
    usageBytes,
    quotaBytes,
    persisted,
    isIosSafari,
    isStandalonePwa,
  };
}

/**
 * Request persistent browser storage so the OS/browser won't auto-evict downloaded audio.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.navigator.storage?.persist) {
    return false;
  }
  try {
    return await window.navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Format byte count into a concise human-readable string (e.g. "48 KB", "12.4 MB", "1.02 GB").
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  const decimals = unitIdx <= 1 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(decimals)} ${units[unitIdx]}`;
}
