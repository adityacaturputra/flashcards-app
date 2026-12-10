// src/hooks/useFlashcardCategories.ts
'use client';
import { useState, useEffect, useCallback } from 'react';
import { FlashcardCategory } from '@/types/flashcard';
import { DataSource } from '@/types/dataSource';
import { DEFAULT_DATA_SOURCE } from '@/constants/dataSource';
import { API_ENDPOINTS } from '@/constants/endpoints';

type UseFlashcardCategoriesOptions = {
  autoLoad?: boolean;
};

type UseFlashcardCategoriesReturnType = {
  categories: FlashcardCategory[];
  loading: boolean;
  loadingAction: boolean;
  loadCategories: (
    source?: DataSource,
    signal?: AbortSignal,
  ) => Promise<FlashcardCategory[] | undefined>;
  hydrateCategories: (items: FlashcardCategory[]) => void;
  addCategory: (
    category: FlashcardCategory,
    source?: DataSource,
  ) => Promise<FlashcardCategory | undefined>;
  updateCategory: (
    id: string,
    category: Partial<FlashcardCategory>,
    source?: DataSource,
  ) => Promise<FlashcardCategory | undefined>;
  deleteCategory: (id: string, source?: DataSource) => Promise<void>;
};

const STORAGE_KEY = 'flashcardCategories';

export const useFlashcardCategories = (
  options?: UseFlashcardCategoriesOptions,
): UseFlashcardCategoriesReturnType => {
  const autoLoad = options?.autoLoad ?? true;
  const [categories, setCategories] = useState<FlashcardCategory[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingAction, setLoadingAction] = useState<boolean>(false);

  const hydrateCategories = useCallback((items: FlashcardCategory[]) => {
    setCategories(items);
  }, []);

  // Save to localStorage whenever categories change
  useEffect(() => {
    if (categories.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(categories));
    }
  }, [categories]);

  const loadCategories = async (
    source: DataSource = DEFAULT_DATA_SOURCE,
    signal?: AbortSignal,
  ) => {
    try {
      setLoading(true);
      const response = await fetch(API_ENDPOINTS.FLASHCARD_CATEGORIES(source), {
        signal,
      });
      if (!response.ok) {
        throw new Error('Failed to fetch categories');
      }
      const categoriesData: FlashcardCategory[] = await response.json();
      if (signal?.aborted) return;
      setCategories(categoriesData);

      // store latest in localStorage
      localStorage.setItem(STORAGE_KEY, JSON.stringify(categoriesData));
      return categoriesData;
    } catch (error) {
      if ((error as Error)?.name === 'AbortError' || signal?.aborted) {
        return undefined;
      }
      console.error(error);
      return undefined;
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  const addCategory = async (
    category: FlashcardCategory,
    source?: DataSource,
  ) => {
    try {
      setLoadingAction(true);
      const response = await fetch(API_ENDPOINTS.FLASHCARD_CATEGORIES(source), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(category),
      });
      if (!response.ok) {
        throw new Error('Failed to add category');
      }
      const newCategory: FlashcardCategory = await response.json();
      setCategories((prev) => {
        const updated = [...prev, newCategory];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      return newCategory;
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingAction(false);
    }
  };

  const updateCategory = async (
    id: string,
    category: Partial<FlashcardCategory>,
    source?: DataSource,
  ) => {
    try {
      setLoadingAction(true);
      const response = await fetch(API_ENDPOINTS.CATEGORY_BY_ID(id, source), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id, ...category }),
      });
      if (!response.ok) {
        throw new Error('Failed to update category');
      }
      const updatedCategory: FlashcardCategory = await response.json();
      setCategories((prev) => {
        const updated = prev.map((c) =>
          c._id === updatedCategory._id ? updatedCategory : c,
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      return updatedCategory;
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingAction(false);
    }
  };

  const deleteCategory = async (id: string, source?: DataSource) => {
    try {
      setLoadingAction(true);
      const response = await fetch(API_ENDPOINTS.CATEGORY_BY_ID(id, source), {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) {
        throw new Error('Failed to delete category');
      }
      const deletedCategory: FlashcardCategory = await response.json();
      if (deletedCategory) {
        setCategories((prev) => {
          const updated = prev.filter((c) => c._id !== deletedCategory._id);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          return updated;
        });
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingAction(false);
    }
  };

  useEffect(() => {
    if (!autoLoad) return;
    // Load from localStorage first (fast render)
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        setCategories(JSON.parse(stored));
      } catch (e) {
        console.error('Failed to parse stored categories', e);
      }
    } else {
      loadCategories();
    }
  }, [autoLoad]);

  return {
    categories,
    loading,
    loadingAction,
    loadCategories,
    hydrateCategories,
    addCategory,
    updateCategory,
    deleteCategory,
  };
};
