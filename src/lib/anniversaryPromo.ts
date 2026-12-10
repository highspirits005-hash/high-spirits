/**
 * High Spirits — 1st Anniversary promotional popup: visibility window.
 *
 * Isolated so the date rule can be unit-checked and reasoned about on its own,
 * independent of React, sessionStorage or anything else.
 *
 * Window:  10 December 2026 (inclusive)  ->  15 December 2026 (exclusive)
 * i.e. visible on 10, 11, 12, 13 and 14 December 2026 only.
 *
 * The comparison is done on the VISITOR'S LOCAL calendar date (year/month/day),
 * never on UTC timestamps, so a visitor in Perth, London or New York each sees
 * the popup on their own 10th–14th December and never on their 15th. Comparing
 * packed YYYYMMDD integers avoids every Date-arithmetic/DST/offset pitfall.
 */

/** Inclusive first day the popup may appear. */
export const ANNIVERSARY_START = { year: 2026, month: 12, day: 10 } as const;
/** Exclusive day the popup stops appearing (never shown on or after this date). */
export const ANNIVERSARY_END = { year: 2026, month: 12, day: 15 } as const;

/** Packs a local calendar date into a comparable YYYYMMDD integer. */
const toLocalDateKey = (year: number, month: number, day: number): number =>
  year * 10_000 + month * 100 + day;

const START_KEY = toLocalDateKey(
  ANNIVERSARY_START.year,
  ANNIVERSARY_START.month,
  ANNIVERSARY_START.day,
);
const END_KEY = toLocalDateKey(
  ANNIVERSARY_END.year,
  ANNIVERSARY_END.month,
  ANNIVERSARY_END.day,
);

/**
 * True when the visitor's local date falls inside the promo window.
 * startDate <= currentLocalDate < endDate
 */
export const isAnniversaryWindow = (now: Date = new Date()): boolean => {
  const key = toLocalDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return key >= START_KEY && key < END_KEY;
};

/** Milliseconds until the visitor's next local midnight (min 1s, capped at 6h). */
export const msUntilLocalMidnight = (now: Date = new Date()): number => {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0,
  );
  return Math.min(Math.max(nextMidnight.getTime() - now.getTime(), 1_000), 6 * 60 * 60 * 1_000);
};
