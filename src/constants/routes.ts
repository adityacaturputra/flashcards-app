/**
 * Application Page Navigation Routes
 * Single source of truth for all internal client-side navigation.
 */
export const APP_ROUTES = {
  HOME: '/',
  MAPPING: '/mapping',
  SEARCH_TEMPLATES: '/search-templates',
  ADD_FLASHCARD: '/add-flashcard',
  ADD_CATEGORY: '/add-category',
  GEMINI_TOOLS: '/gemini-tools',
  IELTS: '/ielts',
  PHONEMICS: '/phonemics',
  AWL: '/awl',
  QUIZ: '/quiz',
  ALPHABET: '/alphabet',
  REBUTTAL: '/rebuttal',
  CAMBRIDGE_TESTS: '/cambridge-tests',
  COMMUTE: '/commute',
  COMMUTE_DOWNLOADS: '/commute/downloads',
  AUDIOBOOKS: '/audiobooks',
} as const;

export type AppRoute = (typeof APP_ROUTES)[keyof typeof APP_ROUTES];
