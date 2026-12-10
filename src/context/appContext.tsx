// src/context/appContext.tsx
'use client';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  PropsWithChildren,
  useCallback,
} from 'react';
import { Flashcard, FlashcardCategory } from '../types/flashcard';
import { DataSource } from '@/types/dataSource';
import { BulkFlashcardReviewUpdate } from '@/services/dataProviders/types';
import useDataSource from '@/hooks/useDataSource';
import useFlashcards from '@/hooks/useFlashcards';
import { useFlashcardCategories } from '@/hooks/useFlashcardCategories';
import {
  useOfflineUpdateQueue,
  PendingUpdate,
} from '@/hooks/useOfflineUpdateQueue';
import {
  APP_BUILD_VERSION,
  isDeckCacheUsable,
  patchDeckCacheFlashcards,
  readDeckCache,
  writeDeckCache,
} from '@/utils/deckCacheStore';

type AppContextType = {
  flashcards: Flashcard[];
  loadFlashcards: (source?: DataSource) => Promise<Flashcard[] | undefined>;
  handleRefetchFlashCards: () => Promise<void>;
  addFlashcard: (flashcard: Flashcard) => Promise<void>;
  updateFlashcard: (id: string, flashcard: Partial<Flashcard>) => Promise<void>;
  applyBulkFlashcardPatches: (updates: BulkFlashcardReviewUpdate[]) => void;
  deleteFlashcard: (id: string) => Promise<void>;
  loading: boolean;
  isRefreshing: boolean;
  lastSyncedAt: number | null;
  loadingAction: boolean;
  categories: FlashcardCategory[];
  loadingCategories: boolean;
  dataSource: DataSource;
  setDataSource: (source: DataSource) => void;
  toggleDataSource: () => void;
  isLocal: boolean;
  isMongo: boolean;
  pendingUpdates: PendingUpdate[];
  isProcessingQueue: boolean;
  retryQueue: () => void;
  clearQueue: () => void;
  processQueue: () => void;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};

export const AppProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [loadingAction, setLoadingAction] = useState<boolean>(false);

  const {
    loadFlashcards,
    addFlashcard: apiAddFlashcard,
    updateFlashcard: apiUpdateFlashcard,
    deleteFlashcard: apiDeleteFlashcard,
  } = useFlashcards(setFlashcards, setLoadingAction);

  const {
    categories,
    loading: loadingCategories,
    loadCategories,
    hydrateCategories,
  } = useFlashcardCategories({ autoLoad: false });

  const loadFlashcardsRef = useRef(loadFlashcards);
  const loadCategoriesRef = useRef(loadCategories);
  const hydrateCategoriesRef = useRef(hydrateCategories);
  const flashcardsRef = useRef(flashcards);
  const categoriesRef = useRef(categories);
  const hydratedSourceRef = useRef<DataSource | null>(null);
  const skipNextCacheWriteRef = useRef(false);

  useEffect(() => {
    loadFlashcardsRef.current = loadFlashcards;
    loadCategoriesRef.current = loadCategories;
    hydrateCategoriesRef.current = hydrateCategories;
    flashcardsRef.current = flashcards;
    categoriesRef.current = categories;
  }, [loadFlashcards, loadCategories, hydrateCategories, flashcards, categories]);

  const {
    dataSource,
    setDataSource,
    toggleDataSource,
    isLocal,
    isMongo,
    isHydrated,
  } = useDataSource();

  const performUpdate = useCallback(
    async (id: string, flashcard: Partial<Flashcard>) => {
      return apiUpdateFlashcard(id, flashcard, dataSource);
    },
    [apiUpdateFlashcard, dataSource],
  );

  const {
    pendingUpdates,
    isProcessing: isProcessingQueue,
    queueUpdate,
    retryAll,
    clearQueue,
    processQueue,
  } = useOfflineUpdateQueue(performUpdate);

  // Cache-first boot: load from IndexedDB without hitting MongoDB on Home Screen reopen.
  // Only fetches from API on first-ever load (cache miss) or Local build update.
  useEffect(() => {
    if (!isHydrated) return;
    const controller = new AbortController();
    hydratedSourceRef.current = null;

    const initData = async () => {
      const cached = await readDeckCache(dataSource);
      if (controller.signal.aborted) return;

      if (isDeckCacheUsable(cached, dataSource)) {
        skipNextCacheWriteRef.current = true;
        setFlashcards(cached.flashcards);
        hydrateCategoriesRef.current(cached.categories);
        setLastSyncedAt(cached.savedAt);
        hydratedSourceRef.current = dataSource;
        setLoading(false);
        return;
      }

      setLoading(true);
      const [fetchedCards, fetchedCategories] = await Promise.all([
        loadFlashcardsRef.current(dataSource, controller.signal),
        loadCategoriesRef.current(dataSource, controller.signal),
      ]);
      if (controller.signal.aborted) return;

      if (fetchedCards && fetchedCards.length > 0) {
        const now = Date.now();
        skipNextCacheWriteRef.current = true;
        setLastSyncedAt(now);
        void writeDeckCache({
          source: dataSource,
          flashcards: fetchedCards,
          categories: fetchedCategories ?? [],
          savedAt: now,
          buildVersion: APP_BUILD_VERSION,
        });
      }
      hydratedSourceRef.current = dataSource;
      setLoading(false);
    };

    void initData();
    return () => {
      controller.abort();
    };
  }, [dataSource, isHydrated]);

  // Keep IndexedDB snapshot fresh after local edits, reviews, adds, or deletes
  useEffect(() => {
    if (hydratedSourceRef.current !== dataSource || flashcards.length === 0) {
      return;
    }
    if (skipNextCacheWriteRef.current) {
      skipNextCacheWriteRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void patchDeckCacheFlashcards(
        dataSource,
        flashcardsRef.current,
        categoriesRef.current,
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [flashcards, dataSource]);

  const handleRefetchFlashCards = useCallback(async () => {
    const isCold = flashcardsRef.current.length === 0;
    setIsRefreshing(true);
    if (isCold) setLoading(true);
    try {
      const [fetchedCards, fetchedCategories] = await Promise.all([
        loadFlashcardsRef.current(dataSource),
        loadCategoriesRef.current(dataSource),
      ]);
      if (fetchedCards !== undefined) {
        const now = Date.now();
        skipNextCacheWriteRef.current = true;
        setLastSyncedAt(now);
        await writeDeckCache({
          source: dataSource,
          flashcards: fetchedCards,
          categories: fetchedCategories ?? categoriesRef.current,
          savedAt: now,
          buildVersion: APP_BUILD_VERSION,
        });
      }
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  }, [dataSource]);

  const addFlashcard = useCallback(
    async (flashcard: Flashcard) => {
      await apiAddFlashcard(flashcard, dataSource);
    },
    [apiAddFlashcard, dataSource],
  );

  const deleteFlashcard = useCallback(
    async (id: string) => {
      await apiDeleteFlashcard(id, dataSource);
    },
    [apiDeleteFlashcard, dataSource],
  );

  const applyBulkFlashcardPatches = useCallback(
    (updates: BulkFlashcardReviewUpdate[]) => {
      if (updates.length === 0) return;
      const patchById = new Map<string, Partial<Flashcard>>();
      for (const { id, patch } of updates) {
        patchById.set(id, patch);
      }
      setFlashcards((prev) =>
        prev.map((card) => {
          if (!card._id) return card;
          const patch = patchById.get(card._id);
          return patch ? { ...card, ...patch } : card;
        }),
      );
    },
    [],
  );

  const updateFlashcard = useCallback(
    async (id: string, updates: Partial<Flashcard>) => {
      try {
        await apiUpdateFlashcard(id, updates, dataSource);
      } catch (error) {
        console.log('Update failed, adding to queue:', error);
        const flashcard = flashcards.find((f) => f._id === id);
        const question = flashcard?.question || 'Unknown Card';
        queueUpdate(id, question, updates);
      }
    },
    [apiUpdateFlashcard, dataSource, queueUpdate, flashcards],
  );

  return (
    <AppContext.Provider
      value={{
        flashcards,
        loadFlashcards,
        handleRefetchFlashCards,
        addFlashcard,
        updateFlashcard,
        applyBulkFlashcardPatches,
        deleteFlashcard,
        loading,
        isRefreshing,
        lastSyncedAt,
        loadingAction,
        categories,
        loadingCategories,
        dataSource,
        setDataSource,
        toggleDataSource,
        isLocal,
        isMongo,
        pendingUpdates,
        isProcessingQueue,
        retryQueue: retryAll,
        clearQueue,
        processQueue,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export default AppProvider;
