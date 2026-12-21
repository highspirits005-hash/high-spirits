import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Calendar, Clock, PartyPopper, Sparkles, X } from 'lucide-react';
import { Button } from './ui/button';
import { useCart } from '@/context/CartContext';
import { useWalkInPopup } from '@/context/WalkInPopupContext';
import {
  FESTIVE_DISMISS_KEYS,
  FESTIVE_STAGE_CONTENT,
  NEW_YEAR_POPUP_EXPIRY_MS,
  getPerthDateKey,
  isDevPreviewEnvironment,
  msUntilNextScheduleCheck,
  resolveFestivePopupStage,
  type FestivePopupStage,
} from '@/lib/christmasOpeningHours';

/**
 * High Spirits — Two-Stage Festive Opening Hours Announcement Popup.
 *
 * Mounted once at the application root so both stages never overlap:
 * 1. Christmas Popup (`christmas`): 21–27 December 2026 (Australia/Perth)
 * 2. New Year Popup (`new_year`):  28 December 2026 – 2 January 2027 (Australia/Perth)
 *
 * Each stage maintains its own sessionStorage dismissal key (`FESTIVE_DISMISS_KEYS`)
 * so dismissing the Christmas popup never prevents the New Year popup from
 * appearing on 28 December.
 */

const OPEN_DELAY_MS = 3000;

const colors = {
  emerald: '#146854',
  emeraldDeep: '#05211A',
  midnight: '#09111E',
  ink: '#07100D',
  card: '#0B1512',
  gold: '#CBA135',
  goldBright: '#FBBF24',
  goldLight: '#FDE68A',
  goldDeep: '#A87C1F',
  berryGlow: 'rgba(153, 27, 27, 0.16)',
  champagneGlow: 'rgba(251, 191, 36, 0.18)',
  sapphireGlow: 'rgba(30, 58, 138, 0.28)',
};

const GOLD_FOIL = `linear-gradient(100deg, ${colors.goldDeep} 0%, ${colors.goldLight} 24%, ${colors.goldBright} 48%, ${colors.goldLight} 66%, ${colors.gold} 84%, ${colors.goldLight} 100%)`;

/** Subtle deterministic light motes; disabled under reduced motion. */
const FESTIVE_MOTES = [
  { left: 8, delay: 0.2, duration: 9.5, size: 3.5, opacity: 0.55 },
  { left: 19, delay: 2.1, duration: 11.2, size: 2.5, opacity: 0.45 },
  { left: 32, delay: 0.9, duration: 10.4, size: 3, opacity: 0.4 },
  { left: 51, delay: 3.4, duration: 12.0, size: 2.5, opacity: 0.45 },
  { left: 68, delay: 1.5, duration: 9.8, size: 3.5, opacity: 0.5 },
  { left: 82, delay: 2.8, duration: 11.5, size: 3, opacity: 0.4 },
  { left: 92, delay: 0.5, duration: 10.1, size: 2.5, opacity: 0.5 },
];

const SPARKLE_ACCENTS = [
  { top: '16%', left: '7%', delay: 0, size: 12 },
  { top: '24%', right: '8%', delay: 1.3, size: 11 },
  { bottom: '18%', left: '6%', delay: 2.1, size: 10 },
  { bottom: '14%', right: '7%', delay: 0.8, size: 12 },
];

export interface ChristmasOpeningHoursPopupProps {
  /** Optional external control for testing or manual re-opening. */
  isOpen?: boolean;
  onClose?: () => void;
  /** Optional clock override for deterministic date/timezone testing. */
  nowProvider?: () => Date;
  /** Optional development preview toggle (ignored in production builds). */
  devPreview?: boolean;
  /** Optional development preview stage (`christmas` | `new_year`). */
  previewStage?: FestivePopupStage;
}

const getDefaultNow = () => new Date();

const ChristmasOpeningHoursPopup: React.FC<ChristmasOpeningHoursPopupProps> = ({
  isOpen: externalIsOpen,
  onClose: externalOnClose,
  nowProvider = getDefaultNow,
  devPreview,
  previewStage,
}) => {
  const effectiveDevPreview = import.meta.env.PROD
    ? false
    : isDevPreviewEnvironment()
      ? (devPreview ?? true)
      : Boolean(import.meta.env.DEV && devPreview);
  const effectivePreviewStage = effectiveDevPreview ? previewStage : undefined;

  const initialResolution = resolveFestivePopupStage(nowProvider(), {
    devPreview: effectiveDevPreview,
    previewStage: effectivePreviewStage,
  });

  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [activeStage, setActiveStage] = useState<FestivePopupStage | null>(
    initialResolution.stage,
  );
  const [isForcedPreview, setIsForcedPreview] = useState(
    initialResolution.isForcedPreview,
  );
  const [currentPerthDateKey, setCurrentPerthDateKey] = useState(() =>
    getPerthDateKey(initialResolution.effectiveNow),
  );
  const { isOpen: isWalkInOpen } = useWalkInPopup();
  const { isOpen: isCartOpen } = useCart();
  const prefersReducedMotion = useReducedMotion();

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const previousStageRef = useRef<FestivePopupStage | null>(initialResolution.stage);

  const isControlled = externalIsOpen !== undefined;
  const showModal =
    activeStage !== null && (isControlled ? externalIsOpen : internalIsOpen);

  /* ---- Venue-timezone stage resolution & boundary transitions ------------ */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const tick = () => {
      const current = nowProvider();
      const resolution = resolveFestivePopupStage(current, {
        devPreview: effectiveDevPreview,
        previewStage: effectivePreviewStage,
      });

      if (previousStageRef.current !== resolution.stage) {
        previousStageRef.current = resolution.stage;
        // Close previous stage when crossing a boundary so the new stage
        // evaluates its own dismissal state cleanly.
        setInternalIsOpen(false);
      }

      setActiveStage(resolution.stage);
      setIsForcedPreview(resolution.isForcedPreview);
      setCurrentPerthDateKey(getPerthDateKey(resolution.effectiveNow));

      if (!resolution.stage && resolution.effectiveNow.getTime() >= NEW_YEAR_POPUP_EXPIRY_MS) {
        return;
      }
      timer = setTimeout(tick, msUntilNextScheduleCheck(resolution.effectiveNow));
    };

    tick();
    return () => clearTimeout(timer);
  }, [nowProvider, effectiveDevPreview, effectivePreviewStage]);

  /* ---- Auto-open 3s after page ready, once per session per stage --------- */
  useEffect(() => {
    if (!activeStage || isControlled) return;

    let dismissed = false;
    if (!isForcedPreview) {
      try {
        dismissed = sessionStorage.getItem(FESTIVE_DISMISS_KEYS[activeStage]) === 'true';
      } catch {
        /* Private mode or restricted storage — still show once in memory */
      }
    }
    if (dismissed) return;
    if (isWalkInOpen || isCartOpen) return;

    let openTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleOpen = () => {
      if (cancelled || openTimer !== null) return;
      openTimer = setTimeout(() => {
        if (cancelled) return;
        const latest = resolveFestivePopupStage(nowProvider(), {
          devPreview: effectiveDevPreview,
          previewStage: effectivePreviewStage,
        });
        if (latest.stage !== activeStage) {
          setActiveStage(latest.stage);
          return;
        }
        const otherDialogOpen =
          typeof document !== 'undefined' &&
          Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
        if (otherDialogOpen) return;

        setInternalIsOpen(true);
      }, OPEN_DELAY_MS);
    };

    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scheduleOpen, { once: true });
    } else {
      scheduleOpen();
    }

    return () => {
      cancelled = true;
      if (openTimer !== null) clearTimeout(openTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('DOMContentLoaded', scheduleOpen);
      }
    };
  }, [
    activeStage,
    isForcedPreview,
    isControlled,
    isWalkInOpen,
    isCartOpen,
    nowProvider,
    effectiveDevPreview,
    effectivePreviewStage,
  ]);

  const handleClose = useCallback(() => {
    if (activeStage) {
      try {
        sessionStorage.setItem(FESTIVE_DISMISS_KEYS[activeStage], 'true');
      } catch {
        /* Ignore storage write restrictions */
      }
    }
    setInternalIsOpen(false);
    externalOnClose?.();
  }, [activeStage, externalOnClose]);

  /* ---- Scroll lock + Escape key + Tab focus trap ------------------------- */
  useEffect(() => {
    if (!showModal) return;

    const { body } = document;
    const previousOverflow = body.style.overflow;
    const previousPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => closeButtonRef.current?.focus(), 80);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        handleClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      clearTimeout(focusTimer);
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPaddingRight;
      lastFocusedRef.current?.focus?.();
    };
  }, [showModal, handleClose]);

  const spring = useMemo(
    () =>
      prefersReducedMotion
        ? { duration: 0.2 }
        : ({ type: 'spring', damping: 25, stiffness: 290 } as const),
    [prefersReducedMotion],
  );

  if (!activeStage) return null;

  const content = FESTIVE_STAGE_CONTENT[activeStage];
  const isNewYear = activeStage === 'new_year';

  const cardBackground = isNewYear
    ? `radial-gradient(115% 80% at 50% -10%, ${colors.sapphireGlow} 0%, transparent 56%), radial-gradient(75% 50% at 85% 15%, ${colors.champagneGlow} 0%, transparent 72%), linear-gradient(165deg, ${colors.midnight} 0%, ${colors.ink} 58%, ${colors.emeraldDeep} 100%)`
    : `radial-gradient(110% 75% at 50% -8%, ${colors.emerald}6e 0%, transparent 56%), radial-gradient(70% 45% at 85% 15%, ${colors.berryGlow} 0%, transparent 70%), linear-gradient(165deg, ${colors.card} 0%, ${colors.ink} 60%, ${colors.emeraldDeep} 100%)`;

  return (
    <AnimatePresence>
      {showModal && (
        <motion.div
          key={activeStage}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 0.28 }}
          className="hs-xmas-overlay fixed inset-0 z-[110] flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain"
          style={{ backgroundColor: 'rgba(2, 8, 6, 0.84)' }}
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 backdrop-blur-md"
            aria-hidden="true"
          />

          {/* Modal Card */}
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hs-festive-title"
            aria-describedby="hs-festive-hours-desc"
            data-festive-stage={activeStage}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.92, y: 24 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.94, y: 16 }
            }
            transition={spring}
            className="hs-xmas-card relative z-10 my-auto flex w-full flex-col overflow-hidden rounded-[22px] border text-white sm:rounded-[26px]"
            style={{
              borderColor: isNewYear
                ? 'rgba(251, 191, 36, 0.52)'
                : 'rgba(203, 161, 53, 0.45)',
              background: cardBackground,
              boxShadow: isNewYear
                ? '0 30px 70px -18px rgba(0, 0, 0, 0.94), 0 0 54px rgba(251, 191, 36, 0.2)'
                : '0 30px 70px -18px rgba(0, 0, 0, 0.92), 0 0 48px rgba(203, 161, 53, 0.16)',
            }}
          >
            <style>{`
              @keyframes hs-xmas-snow {
                0%   { transform: translate3d(0, -14px, 0); opacity: 0; }
                15%  { opacity: var(--hs-mote-opacity, 0.5); }
                85%  { opacity: var(--hs-mote-opacity, 0.4); }
                100% { transform: translate3d(10px, 560px, 0); opacity: 0; }
              }
              @keyframes hs-xmas-rise {
                0%   { transform: translate3d(0, 560px, 0) scale(0.8); opacity: 0; }
                20%  { opacity: var(--hs-mote-opacity, 0.55); }
                85%  { opacity: var(--hs-mote-opacity, 0.35); }
                100% { transform: translate3d(-8px, -16px, 0) scale(1.1); opacity: 0; }
              }
              @keyframes hs-xmas-twinkle {
                0%, 100% { opacity: 0.25; transform: scale(0.88); }
                50%      { opacity: 0.85; transform: scale(1.12); }
              }
              .hs-xmas-mote { animation: hs-xmas-snow linear infinite; will-change: transform, opacity; }
              .hs-ny-mote { animation: hs-xmas-rise linear infinite; will-change: transform, opacity; }
              .hs-xmas-sparkle { animation: hs-xmas-twinkle ease-in-out infinite; will-change: transform, opacity; }
              .hs-xmas-overlay {
                padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
                         max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
              }
              @media (min-width: 640px) {
                .hs-xmas-overlay { padding: 24px; }
              }
              .hs-xmas-card {
                max-width: 472px;
                max-height: min(92vh, 780px);
              }
              @supports (height: 1dvh) {
                .hs-xmas-card { max-height: min(92dvh, 780px); }
              }
              .hs-xmas-scroll { scrollbar-width: none; -ms-overflow-style: none; }
              .hs-xmas-scroll::-webkit-scrollbar { display: none; }
              @media (prefers-reduced-motion: reduce) {
                .hs-xmas-mote, .hs-ny-mote, .hs-xmas-sparkle { animation: none !important; }
                .hs-xmas-mote, .hs-ny-mote { display: none; }
              }
            `}</style>

            {/* Top Gold Foil Line */}
            <div
              className="h-[4px] w-full flex-none"
              style={{ background: GOLD_FOIL, boxShadow: '0 0 20px rgba(251, 191, 36, 0.48)' }}
            />

            {/* Subtle Ambient Lighting */}
            <div
              className="pointer-events-none absolute -top-20 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full blur-3xl"
              style={{
                background: isNewYear
                  ? 'rgba(251, 191, 36, 0.16)'
                  : 'rgba(20, 104, 84, 0.38)',
              }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -bottom-24 -right-16 h-52 w-52 rounded-full blur-3xl"
              style={{ background: 'rgba(203, 161, 53, 0.14)' }}
              aria-hidden="true"
            />

            {/* Delicate Festive Motes (Snowfall for Christmas, Rising Champagne Sparkle for New Year) */}
            {!prefersReducedMotion && (
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                aria-hidden="true"
              >
                {FESTIVE_MOTES.map((mote, index) => (
                  <span
                    key={index}
                    className={`${isNewYear ? 'hs-ny-mote' : 'hs-xmas-mote'} absolute top-0 rounded-full`}
                    style={{
                      left: `${mote.left}%`,
                      width: mote.size,
                      height: mote.size,
                      background:
                        isNewYear || index % 2 === 0
                          ? 'rgba(253, 230, 138, 0.85)'
                          : 'rgba(255, 255, 255, 0.75)',
                      boxShadow: '0 0 8px rgba(253, 230, 138, 0.45)',
                      opacity: 0,
                      animationDelay: `${mote.delay}s`,
                      animationDuration: `${mote.duration}s`,
                      ['--hs-mote-opacity' as string]: String(mote.opacity),
                    }}
                  />
                ))}
                {SPARKLE_ACCENTS.map((sparkle, index) => (
                  <Sparkles
                    key={`sparkle-${index}`}
                    className="hs-xmas-sparkle absolute"
                    style={{
                      top: sparkle.top,
                      bottom: sparkle.bottom,
                      left: sparkle.left,
                      right: sparkle.right,
                      width: sparkle.size,
                      height: sparkle.size,
                      color: colors.goldBright,
                      animationDelay: `${sparkle.delay}s`,
                      animationDuration: '3.6s',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Close Button */}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label={content.ariaLabel}
              className="group absolute right-3.5 top-4 z-30 grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/45 text-gray-300 backdrop-blur-sm transition-all duration-300 hover:border-[#FBBF24]/60 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
            </button>

            {/* Inner Scrollable Content */}
            <div className="hs-xmas-scroll relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-5 sm:px-7 sm:pb-7 sm:pt-6">
              {/* Brand Crest & Stage Subheading */}
              <div className="flex flex-col items-center text-center">
                <img
                  src="/logo1.png"
                  alt=""
                  aria-hidden="true"
                  width={262}
                  height={451}
                  loading="lazy"
                  decoding="async"
                  className="mb-2.5 h-10 w-auto opacity-95 sm:h-12"
                />

                {isNewYear && (
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FDE68A]">
                    <PartyPopper className="h-3 w-3 text-[#FBBF24]" aria-hidden="true" />
                    <span>New Year 2027</span>
                  </div>
                )}

                <div className="mb-2.5 flex w-full items-center justify-center gap-2.5">
                  <span
                    className="h-px max-w-[44px] flex-1"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent, rgba(203, 161, 53, 0.85))',
                    }}
                  />
                  <span className="font-inter text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FDE68A] sm:text-[11px]">
                    {content.subheading}
                  </span>
                  <span
                    className="h-px max-w-[44px] flex-1"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(203, 161, 53, 0.85), transparent)',
                    }}
                  />
                </div>

                {/* Main Title */}
                <h2
                  id="hs-festive-title"
                  className={`font-playfair font-bold leading-tight tracking-tight text-white ${
                    isNewYear
                      ? 'text-[23px] sm:text-[28px]'
                      : 'text-[26px] sm:text-[32px]'
                  }`}
                >
                  <span
                    className="bg-clip-text text-transparent"
                    style={{ backgroundImage: GOLD_FOIL }}
                  >
                    {content.heading}
                  </span>
                </h2>
              </div>

              {/* Primary Visual Focus: Opening Hours Schedule */}
              <div
                id="hs-festive-hours-desc"
                className="mt-5 space-y-3 sm:mt-6 sm:space-y-3.5"
              >
                {content.lines.map((entry, idx) => {
                  const isToday =
                    entry.dateKeys !== undefined &&
                    entry.dateKeys.includes(currentPerthDateKey);

                  return (
                    <motion.div
                      key={entry.id}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: prefersReducedMotion ? 0 : 0.1 + idx * 0.08 }}
                      className="relative overflow-hidden rounded-2xl border px-4 py-3.5 text-center sm:px-5 sm:py-4"
                      style={{
                        borderColor: isToday
                          ? 'rgba(251, 191, 36, 0.72)'
                          : 'rgba(251, 191, 36, 0.36)',
                        background: isToday
                          ? 'linear-gradient(145deg, rgba(20, 104, 84, 0.48) 0%, rgba(12, 40, 30, 0.82) 100%)'
                          : isNewYear
                            ? 'linear-gradient(145deg, rgba(30, 58, 138, 0.22) 0%, rgba(10, 32, 25, 0.76) 100%)'
                            : 'linear-gradient(145deg, rgba(20, 104, 84, 0.34) 0%, rgba(10, 32, 25, 0.72) 100%)',
                        boxShadow: isToday
                          ? 'inset 0 1px 0 rgba(253, 230, 138, 0.24), 0 0 22px rgba(251, 191, 36, 0.14)'
                          : 'inset 0 1px 0 rgba(253, 230, 138, 0.14), 0 8px 24px -10px rgba(0, 0, 0, 0.6)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold text-[#FDE68A]/95 sm:text-[13px]">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                        <p className="font-inter leading-snug">
                          {entry.label}
                          {entry.note ? ` (${entry.note})` : ''}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-center gap-2">
                        <Clock className="h-4 w-4 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                        <p className="font-playfair text-lg font-bold tracking-wide text-white tabular-nums sm:text-[22px]">
                          {entry.hours}
                        </p>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              {/* Closing Message */}
              <p className="mt-5 text-center font-playfair text-[15px] italic text-[#FDE68A]/90 sm:mt-6 sm:text-base">
                {content.message}
              </p>

              {/* Dismiss Action */}
              <div className="mt-5 sm:mt-6">
                <Button
                  type="button"
                  onClick={handleClose}
                  className="w-full rounded-xl border-0 py-3 font-inter text-sm font-bold tracking-wide text-black shadow-[0_8px_24px_rgba(251,191,36,0.28)] transition-all duration-200 hover:brightness-105 active:scale-[0.99] sm:text-[15px]"
                  style={{ background: GOLD_FOIL }}
                >
                  Continue
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ChristmasOpeningHoursPopup;
