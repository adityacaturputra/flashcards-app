/**
 * src/utils/ankiAlgorithm.ts
 * Mathematical implementation of Anki's modified SuperMemo-2 (SM-2) Spaced Repetition Algorithm.
 */

import { Flashcard, Progression } from '@/types/flashcard';
import { CommuteMode } from '@/constants/commute';
import {
  AnkiCardState,
  AnkiReviewResult,
  AnkiAudioExposureResult,
  AnkiDailyQueue,
  AnkiForecastDay,
  AnkiHistoryDayGroup,
  AnkiActivityStripDay,
  AnkiHistoryHealthSummary,
  AnkiProgressionBreakdown,
  AnkiHistoryRange,
  ReviewedTodayItem,
  ANKI_CONFIG,
  ANKI_HISTORY_RANGE,
} from '@/types/anki';

export * from '@/types/anki';
export const ANKI_DEFAULT_EASE_FACTOR = ANKI_CONFIG.DEFAULT_EASE_FACTOR;
export const ANKI_MIN_EASE_FACTOR = ANKI_CONFIG.MIN_EASE_FACTOR;

/**
 * Calculates the next review date and Anki SRS variables for a card based on user progression rating.
 *
 * Anki SM-2 Formula rules:
 * - Retry (Again, q=1):
 *   - repetitions = 0 (reset)
 *   - lapses = lapses + 1
 *   - easeFactor = max(1.3, easeFactor - 0.20)
 *   - interval = 0 -> review in 1 hour (relearning step)
 * - Hard (q=2):
 *   - repetitions = repetitions + 1
 *   - easeFactor = max(1.3, easeFactor - 0.15)
 *   - interval = previousInterval === 0 ? 1 : max(1, Math.round(previousInterval * 1.2))
 * - Normal (Good Base, q=3):
 *   - repetitions = repetitions + 1
 *   - easeFactor unchanged
 *   - interval: rep 1 -> 1 day, rep 2 -> 6 days, rep > 2 -> round(previousInterval * easeFactor)
 * - Good (Good+, q=3.5):
 *   - repetitions = repetitions + 1
 *   - easeFactor = easeFactor + 0.05
 *   - interval: rep 1 -> 2 days, rep 2 -> 7 days, rep > 2 -> round(previousInterval * easeFactor * 1.15)
 * - Perfect (Easy, q=4):
 *   - repetitions = repetitions + 1
 *   - easeFactor = easeFactor + 0.15
 *   - interval: rep 1 -> 4 days, rep 2 -> 10 days, rep > 2 -> round(previousInterval * easeFactor * 1.3)
 */
export function calculateAnkiReview(
  card: AnkiCardState = {},
  progression: Progression,
  referenceDate: Date = new Date(),
): AnkiReviewResult {
  const currentReps = card.repetitions ?? 0;
  const currentInterval = card.interval ?? 0;
  const currentEase = card.easeFactor ?? ANKI_DEFAULT_EASE_FACTOR;
  const currentLapses = card.lapses ?? 0;

  let newReps = currentReps;
  let newInterval = currentInterval;
  let newEase = currentEase;
  let newLapses = currentLapses;
  const nextReviewDate = new Date(referenceDate);

  switch (progression) {
    case Progression.Retry: {
      newReps = 0;
      newLapses = currentLapses + 1;
      newEase = Math.max(ANKI_MIN_EASE_FACTOR, Number((currentEase - 0.2).toFixed(2)));
      newInterval = 0;
      // Relearning step: 1 hour from now
      nextReviewDate.setTime(referenceDate.getTime() + 1 * 60 * 60 * 1000);
      break;
    }

    case Progression.Hard: {
      newReps = currentReps + 1;
      newEase = Math.max(ANKI_MIN_EASE_FACTOR, Number((currentEase - 0.15).toFixed(2)));
      if (currentInterval === 0) {
        newInterval = 1;
      } else {
        newInterval = Math.max(1, Math.round(currentInterval * 1.2));
      }
      nextReviewDate.setTime(referenceDate.getTime() + newInterval * 24 * 60 * 60 * 1000);
      break;
    }

    case Progression.Normal: {
      newReps = currentReps + 1;
      // Ease remains unchanged in standard Anki Good
      if (newReps === 1) {
        newInterval = 1;
      } else if (newReps === 2) {
        newInterval = 6;
      } else {
        newInterval = Math.max(1, Math.round(currentInterval * currentEase));
      }
      nextReviewDate.setTime(referenceDate.getTime() + newInterval * 24 * 60 * 60 * 1000);
      break;
    }

    case Progression.Good: {
      newReps = currentReps + 1;
      newEase = Number((currentEase + 0.05).toFixed(2));
      if (newReps === 1) {
        newInterval = 2;
      } else if (newReps === 2) {
        newInterval = 7;
      } else {
        newInterval = Math.max(1, Math.round(currentInterval * currentEase * 1.15));
      }
      nextReviewDate.setTime(referenceDate.getTime() + newInterval * 24 * 60 * 60 * 1000);
      break;
    }

    case Progression.Perfect: {
      newReps = currentReps + 1;
      newEase = Number((currentEase + 0.15).toFixed(2));
      if (newReps === 1) {
        newInterval = 4;
      } else if (newReps === 2) {
        newInterval = 10;
      } else {
        newInterval = Math.max(1, Math.round(currentInterval * currentEase * 1.3));
      }
      nextReviewDate.setTime(referenceDate.getTime() + newInterval * 24 * 60 * 60 * 1000);
      break;
    }

    case Progression.New:
    default: {
      newReps = 0;
      newInterval = 1;
      nextReviewDate.setTime(referenceDate.getTime() + 24 * 60 * 60 * 1000);
      break;
    }
  }

  return {
    repetitions: newReps,
    interval: newInterval,
    easeFactor: newEase,
    lapses: newLapses,
    lastReviewedDate: referenceDate,
    nextReviewDate,
  };
}

/**
 * Checks whether a card is currently due for review (overdue, due today, or lapsed).
 */
export function isCardDue(card: Flashcard, referenceDate: Date = new Date()): boolean {
  if (isCardNew(card)) return false;
  if (card.progression === Progression.Retry) return true;
  if (!card.nextReviewDate) return true;

  const reviewDate = new Date(card.nextReviewDate);
  const endOfToday = new Date(referenceDate);
  endOfToday.setHours(23, 59, 59, 999);

  return reviewDate <= endOfToday;
}

/**
 * Checks whether a card is brand new / unlearned.
 */
export function isCardNew(card: Flashcard): boolean {
  if (card.progression === Progression.New) return true;
  if (!card.progression && (card.repetitions ?? 0) === 0 && !card.lastReviewedDate) return true;
  return false;
}

/**
 * Returns all flashcards currently due for Anki review, sorted most-overdue first.
 * Single Source of Truth shared by Home (/) Anki Review and /commute "Due Today (Anki)".
 */
export function getSortedAnkiDueCards(
  flashcards: Flashcard[],
  referenceDate: Date = new Date(),
): Flashcard[] {
  return flashcards
    .filter((card) => isCardDue(card, referenceDate))
    .sort((a, b) => {
      const timeA = a.nextReviewDate ? new Date(a.nextReviewDate).getTime() : 0;
      const timeB = b.nextReviewDate ? new Date(b.nextReviewDate).getTime() : 0;
      return timeA - timeB;
    });
}

/**
 * Checks whether a card was already reviewed today (calendar day match).
 */
export function isCardReviewedToday(card: Flashcard, referenceDate: Date = new Date()): boolean {
  if (!card.lastReviewedDate) return false;
  const reviewed = new Date(card.lastReviewedDate);
  return (
    reviewed.getFullYear() === referenceDate.getFullYear() &&
    reviewed.getMonth() === referenceDate.getMonth() &&
    reviewed.getDate() === referenceDate.getDate()
  );
}

/**
 * Partitions flashcards into Anki's daily study queue strictly capped at dailyTarget (default: 10 cards).
 * 1. Prioritizes due reviews (cards from yesterday or overdue backlog).
 * 2. If due cards < dailyTarget, fills the remaining slots with new cards.
 * 3. Tracks all cards reviewed today for the "Today's History" box.
 */
export function getAnkiDailyQueue(
  flashcards: Flashcard[],
  dailyTarget: number = ANKI_CONFIG.DAILY_TARGET,
  referenceDate: Date = new Date(),
): AnkiDailyQueue {
  const todayReviewedCards: ReviewedTodayItem[] = [];
  const allDue: Flashcard[] = [];
  const allNew: Flashcard[] = [];

  for (const card of flashcards) {
    if (isCardReviewedToday(card, referenceDate)) {
      todayReviewedCards.push({
        id: card._id || '',
        question: card.question,
        answer: card.answer,
        progression: card.progression,
        repetitions: card.repetitions,
        interval: card.interval,
        easeFactor: card.easeFactor,
        lapses: card.lapses,
        nextReviewDate: card.nextReviewDate,
        lastReviewedDate: card.lastReviewedDate!,
        dynamicFields: card.dynamicFields,
      });
    }

    if (isCardDue(card, referenceDate)) {
      allDue.push(card);
    } else if (isCardNew(card)) {
      allNew.push(card);
    }
  }

  // Sort todayReviewedCards by most recently reviewed first
  todayReviewedCards.sort(
    (a, b) => new Date(b.lastReviewedDate).getTime() - new Date(a.lastReviewedDate).getTime(),
  );

  // Sort due cards: most overdue first (reusing canonical Anki due ordering)
  const sortedDue = getSortedAnkiDueCards(allDue, referenceDate);

  const todayReviewedCount = todayReviewedCards.length;
  const isGoalCompletedToday = todayReviewedCount >= dailyTarget;

  // Remaining slots to study today to reach dailyTarget
  const remainingQuota = Math.max(0, dailyTarget - todayReviewedCount);

  // Take due cards first, then fill remainder with new cards
  const dueSlots = Math.min(sortedDue.length, remainingQuota);
  const newSlots = Math.min(allNew.length, remainingQuota - dueSlots);

  const dueCards = sortedDue.slice(0, dueSlots);
  const newCards = allNew.slice(0, newSlots);
  const queue = [...dueCards, ...newCards];

  return {
    dueCards,
    newCards,
    queue,
    totalCount: queue.length,
    todayReviewedCards,
    todayReviewedCount,
    isGoalCompletedToday,
    totalDueBacklog: sortedDue.length,
    totalNewPool: allNew.length,
  };
}

/**
 * Calculates a multi-day forecast (default: 7 days) of upcoming due reviews and new cards quota.
 * Each day guarantees a sustainable, balanced load capped at dailyTarget (default: 10 cards).
 */
export function getAnkiForecast(
  flashcards: Flashcard[],
  days: number = ANKI_CONFIG.FORECAST_DAYS,
  dailyTarget: number = ANKI_CONFIG.DAILY_TARGET,
  referenceDate: Date = new Date(),
): AnkiForecastDay[] {
  const forecast: AnkiForecastDay[] = [];
  const totalNewCards = flashcards.filter(isCardNew).length;

  for (let d = 0; d < days; d++) {
    const targetDate = new Date(referenceDate);
    targetDate.setDate(targetDate.getDate() + d);

    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    // Count due cards scheduled for this calendar day
    let dueCount = 0;
    for (const card of flashcards) {
      if (isCardNew(card)) continue;
      if (!card.nextReviewDate) {
        if (d === 0) dueCount++;
        continue;
      }
      const reviewDate = new Date(card.nextReviewDate);
      if (d === 0) {
        if (reviewDate <= endOfDay || card.progression === Progression.Retry) {
          dueCount++;
        }
      } else {
        if (
          reviewDate >= startOfDay &&
          reviewDate <= endOfDay &&
          card.progression !== Progression.Retry
        ) {
          dueCount++;
        }
      }
    }

    // Prioritize due reviews up to dailyTarget, then fill remainder with new cards
    const scheduledDue = Math.min(dueCount, dailyTarget);
    const scheduledNew = Math.min(
      dailyTarget - scheduledDue,
      Math.max(0, totalNewCards - d * dailyTarget),
    );
    const totalDay = Math.min(dailyTarget, scheduledDue + scheduledNew);

    let dayLabel = targetDate.toLocaleDateString('en-US', { weekday: 'short' });
    if (d === 0) dayLabel = 'Today';
    else if (d === 1) dayLabel = 'Tomorrow';

    const dateString = targetDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });

    forecast.push({
      date: targetDate,
      dayIndex: d,
      dayLabel,
      dateString,
      dueCount: scheduledDue,
      newCount: scheduledNew,
      total: totalDay,
    });
  }

  return forecast;
}

/**
 * Calculates partial-credit SRS progression for hands-free audio exposure (/commute).
 * Divided-attention listening never mutates easeFactor or lapses, never auto-promotes
 * to Good/Perfect, and skips cards already reviewed today (anti double-credit).
 */
export function calculateAudioExposureCredit(
  card: Flashcard,
  _mode: CommuteMode,
  referenceDate: Date = new Date(),
): AnkiAudioExposureResult {
  const currentProgression = card.progression ?? Progression.New;
  const currentReps = card.repetitions ?? 0;
  const currentInterval = card.interval ?? 0;
  const currentEase = card.easeFactor ?? ANKI_DEFAULT_EASE_FACTOR;
  const currentLapses = card.lapses ?? 0;

  if (isCardReviewedToday(card, referenceDate)) {
    return {
      progression: currentProgression,
      repetitions: currentReps,
      interval: currentInterval,
      easeFactor: currentEase,
      lapses: currentLapses,
      lastReviewedDate: card.lastReviewedDate
        ? new Date(card.lastReviewedDate)
        : undefined,
      nextReviewDate: card.nextReviewDate
        ? new Date(card.nextReviewDate)
        : undefined,
      skipped: true,
    };
  }

  const DAY_MS = 24 * 60 * 60 * 1000;

  if (
    currentProgression === Progression.New ||
    currentProgression === Progression.Retry
  ) {
    const newInterval = 1;
    return {
      progression: Progression.Hard,
      repetitions: Math.max(1, currentReps),
      interval: newInterval,
      easeFactor: currentEase,
      lapses: currentLapses,
      lastReviewedDate: referenceDate,
      nextReviewDate: new Date(referenceDate.getTime() + newInterval * DAY_MS),
      skipped: false,
    };
  }

  if (currentProgression === Progression.Hard) {
    const newInterval = Math.min(3, Math.max(1, Math.round(currentInterval * 1.15)));
    return {
      progression: Progression.Hard,
      repetitions: Math.max(1, currentReps),
      interval: newInterval,
      easeFactor: currentEase,
      lapses: currentLapses,
      lastReviewedDate: referenceDate,
      nextReviewDate: new Date(referenceDate.getTime() + newInterval * DAY_MS),
      skipped: false,
    };
  }

  // Normal / Good / Perfect: maintenance exposure (+1 day), never auto-promote
  const existingNextTime = card.nextReviewDate
    ? new Date(card.nextReviewDate).getTime()
    : 0;
  const baseTime = Math.max(referenceDate.getTime(), existingNextTime);

  return {
    progression: currentProgression,
    repetitions: currentReps,
    interval: currentInterval,
    easeFactor: currentEase,
    lapses: currentLapses,
    lastReviewedDate: referenceDate,
    nextReviewDate: new Date(baseTime + DAY_MS),
    skipped: false,
  };
}

/**
 * Formats a local calendar date key as YYYY-MM-DD.
 */
function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Maps a Flashcard with lastReviewedDate into a ReviewedTodayItem.
 */
function toReviewedHistoryItem(card: Flashcard): ReviewedTodayItem {
  return {
    id: card._id || '',
    question: card.question,
    answer: card.answer,
    progression: card.progression,
    repetitions: card.repetitions,
    interval: card.interval,
    easeFactor: card.easeFactor,
    lapses: card.lapses,
    nextReviewDate: card.nextReviewDate,
    lastReviewedDate: card.lastReviewedDate!,
    dynamicFields: card.dynamicFields,
  };
}

/**
 * Creates an empty progression breakdown counter object.
 */
function createEmptyBreakdown(): AnkiProgressionBreakdown {
  return { perfect: 0, good: 0, normal: 0, hard: 0, retry: 0 };
}

/**
 * Increments the appropriate progression bucket in a breakdown object.
 */
function incrementBreakdown(
  breakdown: AnkiProgressionBreakdown,
  progression?: Progression,
): void {
  switch (progression) {
    case Progression.Perfect:
      breakdown.perfect += 1;
      break;
    case Progression.Good:
      breakdown.good += 1;
      break;
    case Progression.Hard:
      breakdown.hard += 1;
      break;
    case Progression.Retry:
      breakdown.retry += 1;
      break;
    case Progression.Normal:
    default:
      breakdown.normal += 1;
      break;
  }
}

/**
 * Formats human-readable next review timing label (DRY across history rows & detail modal).
 */
export function formatNextReviewLabel(
  nextDateStr?: Date | string,
  referenceDate: Date = new Date(),
): string {
  if (!nextDateStr) return 'Due now';
  const next = new Date(nextDateStr);
  const diffMs = next.getTime() - referenceDate.getTime();
  if (diffMs <= 0) return 'Due now';

  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours <= 1) return 'in 1h';
  if (diffHours < 24) return `in ${diffHours}h`;

  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Tomorrow';
  return `in ${diffDays}d`;
}

/**
 * Groups all flashcards that have a lastReviewedDate by local calendar day (newest first).
 * Supports range filter ('7' | '30' | 'all' or numeric day count).
 */
export function getAnkiReviewHistoryByDate(
  flashcards: Flashcard[],
  range: AnkiHistoryRange | number = ANKI_HISTORY_RANGE.DAYS_30,
  dailyTarget: number = ANKI_CONFIG.DAILY_TARGET,
  referenceDate: Date = new Date(),
): AnkiHistoryDayGroup[] {
  const todayKey = toLocalDateKey(referenceDate);
  const yesterday = new Date(referenceDate);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  let cutoffTime: number | null = null;
  if (range !== ANKI_HISTORY_RANGE.ALL) {
    const days = typeof range === 'number' ? range : Number(range);
    if (!Number.isNaN(days) && days > 0) {
      const cutoff = new Date(referenceDate);
      cutoff.setHours(0, 0, 0, 0);
      cutoff.setDate(cutoff.getDate() - (days - 1));
      cutoffTime = cutoff.getTime();
    }
  }

  const groupMap = new Map<string, { date: Date; cards: ReviewedTodayItem[] }>();

  for (const card of flashcards) {
    if (!card.lastReviewedDate) continue;
    const reviewedDate = new Date(card.lastReviewedDate);
    if (Number.isNaN(reviewedDate.getTime())) continue;
    if (cutoffTime !== null && reviewedDate.getTime() < cutoffTime) continue;

    const key = toLocalDateKey(reviewedDate);
    let bucket = groupMap.get(key);
    if (!bucket) {
      const normalized = new Date(
        reviewedDate.getFullYear(),
        reviewedDate.getMonth(),
        reviewedDate.getDate(),
      );
      bucket = { date: normalized, cards: [] };
      groupMap.set(key, bucket);
    }
    bucket.cards.push(toReviewedHistoryItem(card));
  }

  const groups: AnkiHistoryDayGroup[] = [];
  groupMap.forEach(({ date, cards }, dateKey) => {
    cards.sort(
      (a, b) =>
        new Date(b.lastReviewedDate).getTime() - new Date(a.lastReviewedDate).getTime(),
    );

    const breakdown = createEmptyBreakdown();
    cards.forEach((c) => incrementBreakdown(breakdown, c.progression));

    const dateFormatted = date.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
    });
    const weekdayFormatted = date.toLocaleDateString('id-ID', {
      weekday: 'short',
    });

    let label = dateFormatted;
    let subLabel = weekdayFormatted;
    if (dateKey === todayKey) {
      label = 'Hari Ini';
      subLabel = dateFormatted;
    } else if (dateKey === yesterdayKey) {
      label = 'Kemarin';
      subLabel = dateFormatted;
    }

    groups.push({
      dateKey,
      date,
      label,
      subLabel,
      cards,
      totalCount: cards.length,
      isGoalMet: cards.length >= dailyTarget,
      breakdown,
    });
  });

  groups.sort((a, b) => b.date.getTime() - a.date.getTime());
  return groups;
}

/**
 * Produces a contiguous N-day activity strip (oldest -> newest) for the heatmap / mini bar strip.
 */
export function getAnkiActivityStrip(
  flashcards: Flashcard[],
  days: number = ANKI_CONFIG.ACTIVITY_STRIP_DAYS,
  dailyTarget: number = ANKI_CONFIG.DAILY_TARGET,
  referenceDate: Date = new Date(),
): AnkiActivityStripDay[] {
  const countsByKey = new Map<string, number>();
  for (const card of flashcards) {
    if (!card.lastReviewedDate) continue;
    const d = new Date(card.lastReviewedDate);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateKey(d);
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
  }

  const todayKey = toLocalDateKey(referenceDate);
  const strip: AnkiActivityStripDay[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(referenceDate);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const dateKey = toLocalDateKey(d);
    const count = countsByKey.get(dateKey) ?? 0;

    strip.push({
      dateKey,
      date: d,
      shortDay: d.toLocaleDateString('id-ID', { weekday: 'narrow' }),
      dayNum: d.getDate(),
      count,
      isGoalMet: count >= dailyTarget,
      isToday: dateKey === todayKey,
    });
  }

  return strip;
}

/**
 * Computes overall Current vs Historical Health metrics across all reviewed flashcards.
 */
export function getAnkiHistoryHealthSummary(
  flashcards: Flashcard[],
  referenceDate: Date = new Date(),
): AnkiHistoryHealthSummary {
  const masteryBreakdown = createEmptyBreakdown();
  const activeDateKeys = new Set<string>();
  const highLapseCards: ReviewedTodayItem[] = [];
  let totalEverReviewed = 0;
  let easeSum = 0;

  for (const card of flashcards) {
    if (!card.lastReviewedDate) continue;
    const d = new Date(card.lastReviewedDate);
    if (Number.isNaN(d.getTime())) continue;

    totalEverReviewed += 1;
    activeDateKeys.add(toLocalDateKey(d));
    incrementBreakdown(masteryBreakdown, card.progression);
    easeSum += card.easeFactor ?? ANKI_DEFAULT_EASE_FACTOR;

    if ((card.lapses ?? 0) >= ANKI_CONFIG.HIGH_LAPSE_THRESHOLD) {
      highLapseCards.push(toReviewedHistoryItem(card));
    }
  }

  highLapseCards.sort((a, b) => (b.lapses ?? 0) - (a.lapses ?? 0));

  // Count consecutive active days ending today (or yesterday if not yet reviewed today)
  let activeStreakDays = 0;
  const cursor = new Date(referenceDate);
  cursor.setHours(0, 0, 0, 0);
  if (!activeDateKeys.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDateKeys.has(toLocalDateKey(cursor))) {
    activeStreakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const avgEaseFactor =
    totalEverReviewed > 0
      ? Number((easeSum / totalEverReviewed).toFixed(2))
      : ANKI_DEFAULT_EASE_FACTOR;

  return {
    activeStreakDays,
    totalEverReviewed,
    avgEaseFactor,
    masteryBreakdown,
    highLapseCards,
  };
}

export default calculateAnkiReview;

