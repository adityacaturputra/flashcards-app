/**
 * IndexedDB Deck Snapshot Cache (`flashcards-deck-cache-v1`)
 * Persists flashcards & categories per DataSource so iOS Home Screen (PWA)
 * launches load instantly offline without hitting MongoDB on every open.
 */
import { DataSource } from '@/types/dataSource';
import { Flashcard, FlashcardCategory } from '@/types/flashcard';

const DECK_CACHE_DB_NAME = 'flashcards-deck-cache-v1';
const DECK_CACHE_DB_VERSION = 1;
const SNAPSHOTS_STORE = 'snapshots';

export const APP_BUILD_VERSION =
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? '';

export interface DeckCacheSnapshot {
  source: DataSource;
  flashcards: Flashcard[];
  categories: FlashcardCategory[];
  savedAt: number;
  buildVersion?: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && 'indexedDB' in window;
}

function openDeckCacheDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(
        DECK_CACHE_DB_NAME,
        DECK_CACHE_DB_VERSION
      );
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'source' });
        }
      };
      request.onsuccess = () => resolve(request.result);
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

export async function readDeckCache(
  source: DataSource
): Promise<DeckCacheSnapshot | null> {
  const db = await openDeckCacheDb();
  if (!db) return null;

  return new Promise<DeckCacheSnapshot | null>((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOTS_STORE).get(source);
      req.onsuccess = () =>
        resolve((req.result as DeckCacheSnapshot | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeDeckCache(
  snapshot: DeckCacheSnapshot
): Promise<void> {
  const db = await openDeckCacheDb();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      tx.objectStore(SNAPSHOTS_STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function patchDeckCacheFlashcards(
  source: DataSource,
  flashcards: Flashcard[],
  categories: FlashcardCategory[]
): Promise<void> {
  const existing = await readDeckCache(source);
  await writeDeckCache({
    source,
    flashcards,
    categories:
      categories.length > 0 ? categories : (existing?.categories ?? []),
    savedAt: existing?.savedAt ?? Date.now(),
    buildVersion: existing?.buildVersion ?? APP_BUILD_VERSION,
  });
}

export function isDeckCacheUsable(
  snapshot: DeckCacheSnapshot | null,
  source: DataSource
): snapshot is DeckCacheSnapshot {
  if (!snapshot || snapshot.flashcards.length === 0) return false;
  // Auto-refresh Local snapshot when a new Vercel deployment ships;
  // Cloud (MongoDB) stays cached until the user manually triggers Refresh.
  if (
    source === DataSource.Local &&
    APP_BUILD_VERSION &&
    snapshot.buildVersion !== APP_BUILD_VERSION
  ) {
    return false;
  }
  return true;
}
