/**
 * High Spirits — Two-Stage Festive Announcement System (Christmas & New Year).
 *
 * Venue location: 1/57 Victoria Street, Bunbury WA 6230, Australia.
 * Venue timezone: Australia/Perth (AWST, fixed UTC+08:00 year-round, no DST).
 *
 * Production schedule (exact venue local time):
 * 1. Christmas Popup (`christmas`):
 *    - 21 December 2026 (00:00:00 AWST) through 27 December 2026 (23:59:59.999 AWST)
 *    - Start: 2026-12-21T00:00:00+08:00 (2026-12-20T16:00:00.000Z)
 * 2. New Year Popup (`new_year`):
 *    - 28 December 2026 (00:00:00 AWST) through 2 January 2027 (23:59:59.999 AWST)
 *    - Start:  2026-12-28T00:00:00+08:00 (2026-12-27T16:00:00.000Z)
 *    - Expiry: 2027-01-03T00:00:00+08:00 (2027-01-02T16:00:00.000Z)
 * 3. Outside these periods (`null`):
 *    - Neither festive popup is shown.
 *
 * Development preview (`import.meta.env.DEV && import.meta.env.MODE === 'development'`):
 * - Allows immediate preview without altering production dates:
 *   - Default in dev (before expiry): previews `christmas` (or the active stage).
 *   - `?festivePreview=christmas` forces Christmas popup (ignoring dismissal).
 *   - `?festivePreview=new-year` forces New Year popup (ignoring dismissal).
 *   - `?festivePreview=schedule` tests strict production date gating locally.
 *   - `?festiveDate=YYYY-MM-DD` (or ISO string) simulates a specific Perth date/time.
 * - Production builds (`import.meta.env.PROD`) strip dev preview completely.
 */

export const FESTIVE_POPUP_TIMEZONE = 'Australia/Perth' as const;
const PERTH_OFFSET_MS = 8 * 60 * 60 * 1_000;

/** Monday, 21 December 2026, 00:00:00 Australia/Perth (+08:00) in UTC ms. */
export const CHRISTMAS_POPUP_START_MS = Date.UTC(2026, 11, 20, 16, 0, 0, 0);

/** Monday, 28 December 2026, 00:00:00 Australia/Perth (+08:00) in UTC ms. */
export const NEW_YEAR_POPUP_START_MS = Date.UTC(2026, 11, 27, 16, 0, 0, 0);

/** Sunday, 3 January 2027, 00:00:00 Australia/Perth (+08:00) in UTC ms. */
export const NEW_YEAR_POPUP_EXPIRY_MS = Date.UTC(2027, 0, 2, 16, 0, 0, 0);

// Preserved alias for backwards-compatible imports.
export const CHRISTMAS_POPUP_EXPIRY_MS = NEW_YEAR_POPUP_START_MS;

export type FestivePopupStage = 'christmas' | 'new_year';

export const FESTIVE_DISMISS_KEYS: Record<FestivePopupStage, string> = {
  christmas: 'hs_christmas_hours_dec21_27_2026_dismissed',
  new_year: 'hs_new_year_hours_dec28_jan2_2027_dismissed',
};

export interface FestiveScheduleLine {
  readonly id: string;
  readonly label: string;
  readonly hours: string;
  readonly note?: string;
  readonly dateKeys?: readonly number[];
}

export interface FestivePopupContent {
  readonly stage: FestivePopupStage;
  readonly heading: string;
  readonly subheading: string;
  readonly lines: readonly FestiveScheduleLine[];
  readonly message: string;
  readonly ariaLabel: string;
}

export const CHRISTMAS_STAGE_CONTENT: FestivePopupContent = {
  stage: 'christmas',
  heading: "We're Open!",
  subheading: 'Christmas Opening Hours',
  lines: [
    {
      id: 'dec-24-25',
      label: 'Thursday 24th & Friday 25th December',
      hours: '11:00 AM – 9:00 PM',
      dateKeys: [20261224, 20261225],
    },
    {
      id: 'dec-26-27',
      label: 'Saturday 26th & Sunday 27th December',
      hours: '5:00 PM – 9:00 PM',
      dateKeys: [20261226, 20261227],
    },
  ],
  message: 'Come celebrate the festive season with us. We look forward to welcoming you!',
  ariaLabel: 'Close Christmas opening hours announcement',
};

export const NEW_YEAR_STAGE_CONTENT: FestivePopupContent = {
  stage: 'new_year',
  heading: 'Celebrate the New Year With Us!',
  subheading: "We're Open Until 2nd January!",
  lines: [
    {
      id: 'ny-lunch',
      label: 'Lunch',
      note: 'Wednesday–Friday',
      hours: '11:30 AM – 2:30 PM',
    },
    {
      id: 'ny-dinner',
      label: 'Dinner',
      note: 'Monday–Sunday',
      hours: '5:00 PM – 9:00 PM',
    },
  ],
  message:
    'Welcome the New Year with great food, good times and festive cheer. We look forward to celebrating with you!',
  ariaLabel: 'Close New Year opening hours announcement',
};

export const FESTIVE_STAGE_CONTENT: Record<FestivePopupStage, FestivePopupContent> = {
  christmas: CHRISTMAS_STAGE_CONTENT,
  new_year: NEW_YEAR_STAGE_CONTENT,
};

/** Returns the YYYYMMDD calendar key in the venue's local timezone (Australia/Perth). */
export const getPerthDateKey = (now: Date = new Date()): number => {
  const perthDate = new Date(now.getTime() + PERTH_OFFSET_MS);
  return (
    perthDate.getUTCFullYear() * 10_000 +
    (perthDate.getUTCMonth() + 1) * 100 +
    perthDate.getUTCDate()
  );
};

/**
 * Pure production schedule resolver. Returns at most one stage:
 * - `'christmas'` from 21–27 December 2026 (AWST)
 * - `'new_year'` from 28 December 2026 – 2 January 2027 (AWST)
 * - `null` outside those dates
 */
export const getScheduledFestiveStage = (
  now: Date = new Date(),
): FestivePopupStage | null => {
  const timestamp = now.getTime();
  if (!Number.isFinite(timestamp)) return null;

  if (timestamp >= CHRISTMAS_POPUP_START_MS && timestamp < NEW_YEAR_POPUP_START_MS) {
    return 'christmas';
  }
  if (timestamp >= NEW_YEAR_POPUP_START_MS && timestamp < NEW_YEAR_POPUP_EXPIRY_MS) {
    return 'new_year';
  }
  return null;
};

export const isDevPreviewEnvironment = (): boolean => {
  if (import.meta.env.PROD) return false;
  return Boolean(import.meta.env.DEV && import.meta.env.MODE === 'development');
};

export type FestivePreviewQueryMode = 'christmas' | 'new_year' | 'schedule' | null;

export const getFestivePreviewQueryMode = (
  search?: string,
): FestivePreviewQueryMode => {
  if (import.meta.env.PROD) return null;

  const raw =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!raw) return null;

  const params = new URLSearchParams(raw);
  const festive = params.get('festivePreview');
  if (festive === 'christmas') return 'christmas';
  if (festive === 'new-year' || festive === 'new_year') return 'new_year';
  if (festive === 'schedule') return 'schedule';

  // Support legacy query parameter if used locally.
  const legacy = params.get('christmasPopup');
  if (legacy === 'preview') return 'christmas';
  if (legacy === 'schedule') return 'schedule';

  return null;
};

/**
 * Parses `?festiveDate=YYYY-MM-DD` (interpreted as 12:00 PM Australia/Perth) or an
 * explicit ISO timestamp in development mode only. Always returns `null` in production
 * builds and whenever dev preview is disabled.
 */
export const getSimulatedFestiveDate = (
  search?: string,
  devPreview: boolean = isDevPreviewEnvironment(),
): Date | null => {
  if (import.meta.env.PROD || !devPreview) return null;

  const raw =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!raw) return null;

  const value = new URLSearchParams(raw).get('festiveDate')?.trim();
  if (!value) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T12:00:00+08:00`);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
};

export interface FestiveResolutionOptions {
  /** Override dev preview behavior (ignored in production builds). */
  devPreview?: boolean;
  /** Override stage directly for development/unit-testing preview. */
  previewStage?: FestivePopupStage;
  /** Query string override for testing query preview parameters. */
  search?: string;
}

export interface FestiveStageResolution {
  readonly stage: FestivePopupStage | null;
  readonly isForcedPreview: boolean;
  readonly effectiveNow: Date;
}

/**
 * Resolves the single active festive announcement stage (or `null`),
 * respecting production date boundaries and dev-only preview/date simulation controls.
 */
export const resolveFestivePopupStage = (
  now: Date = new Date(),
  options: FestiveResolutionOptions = {},
): FestiveStageResolution => {
  if (import.meta.env.PROD) {
    const timestamp = now.getTime();
    if (!Number.isFinite(timestamp)) {
      return { stage: null, isForcedPreview: false, effectiveNow: now };
    }
    return {
      stage: getScheduledFestiveStage(now),
      isForcedPreview: false,
      effectiveNow: now,
    };
  }

  const allowDevPreview = options.devPreview ?? isDevPreviewEnvironment();
  const simulatedDate = allowDevPreview
    ? getSimulatedFestiveDate(options.search, true)
    : null;
  const effectiveNow = simulatedDate ?? now;
  const timestamp = effectiveNow.getTime();

  if (!Number.isFinite(timestamp)) {
    return { stage: null, isForcedPreview: false, effectiveNow };
  }

  const scheduled = getScheduledFestiveStage(effectiveNow);

  if (!allowDevPreview) {
    return { stage: scheduled, isForcedPreview: false, effectiveNow };
  }

  if (options.previewStage) {
    return { stage: options.previewStage, isForcedPreview: true, effectiveNow };
  }

  const queryMode = getFestivePreviewQueryMode(options.search);
  if (queryMode === 'schedule') {
    return { stage: scheduled, isForcedPreview: false, effectiveNow };
  }
  if (queryMode === 'christmas' || queryMode === 'new_year') {
    return { stage: queryMode, isForcedPreview: true, effectiveNow };
  }

  if (simulatedDate) {
    // When simulating an exact date via `?festiveDate=...`, honour exact scheduled dates.
    return { stage: scheduled, isForcedPreview: false, effectiveNow };
  }

  if (scheduled) {
    return { stage: scheduled, isForcedPreview: false, effectiveNow };
  }

  // Default dev preview before final expiry shows the Christmas stage immediately.
  if (timestamp < NEW_YEAR_POPUP_EXPIRY_MS) {
    return { stage: 'christmas', isForcedPreview: false, effectiveNow };
  }

  return { stage: null, isForcedPreview: false, effectiveNow };
};

/**
 * Milliseconds until the next venue-timezone schedule transition (21 Dec start,
 * Perth midnight, 28 Dec transition, or post-2 Jan expiry), capped at 6h.
 */
export const msUntilNextScheduleCheck = (now: Date = new Date()): number => {
  const timestamp = now.getTime();
  if (!Number.isFinite(timestamp)) return 60_000;

  if (timestamp < CHRISTMAS_POPUP_START_MS) {
    return Math.min(Math.max(CHRISTMAS_POPUP_START_MS - timestamp, 1_000), 6 * 60 * 60 * 1_000);
  }

  const perthDate = new Date(timestamp + PERTH_OFFSET_MS);
  const nextPerthMidnightMs =
    Date.UTC(
      perthDate.getUTCFullYear(),
      perthDate.getUTCMonth(),
      perthDate.getUTCDate() + 1,
      0,
      0,
      1,
      0,
    ) - PERTH_OFFSET_MS;

  const candidates = [nextPerthMidnightMs, NEW_YEAR_POPUP_START_MS, NEW_YEAR_POPUP_EXPIRY_MS].filter(
    (boundary) => boundary > timestamp,
  );
  const nextBoundary = candidates.length > 0 ? Math.min(...candidates) : NEW_YEAR_POPUP_EXPIRY_MS;
  return Math.min(Math.max(nextBoundary - timestamp, 1_000), 6 * 60 * 60 * 1_000);
};
