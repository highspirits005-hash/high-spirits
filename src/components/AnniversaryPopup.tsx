import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X, Calendar, Clock, Sparkles, Phone, UtensilsCrossed } from 'lucide-react';
import { Button } from './ui/button';
import { useWalkInPopup } from '@/context/WalkInPopupContext';
import {
  isAnniversaryWindow,
  msUntilLocalMidnight,
} from '@/lib/anniversaryPromo';

/**
 * High Spirits — 1st Anniversary promotional popup.
 *
 * Visible only 10 Dec 2026 (inclusive) -> 15 Dec 2026 (exclusive), on the
 * visitor's local date. The date gate lives in `@/lib/anniversaryPromo` and is
 * evaluated completely independently of sessionStorage, so a visitor who
 * dismissed the popup — or one who never did — can never see it from
 * 15 December onwards.
 */

/** Frequency cap: once per browser session. Date gate is checked separately. */
const DISMISS_KEY = 'hs_anniversary_1yr_dec2026_dismissed';
const OPEN_DELAY_MS = 1500;

const colors = {
  emerald: '#146854',
  emeraldMid: '#0A3D31',
  emeraldDeep: '#05211A',
  ink: '#07100D',
  card: '#0B1512',
  gold: '#CBA135',
  goldBright: '#FBBF24',
  goldLight: '#FDE68A',
  goldDeep: '#A87C1F',
};

const GOLD_FOIL = `linear-gradient(100deg, ${colors.goldDeep} 0%, ${colors.goldLight} 22%, ${colors.goldBright} 45%, ${colors.goldLight} 62%, ${colors.gold} 80%, ${colors.goldLight} 100%)`;

/** Deterministic confetti so SSR/CSR and re-renders never disagree. */
const CONFETTI = [
  { left: 6, delay: 0, duration: 7.5, size: 5, hue: colors.goldBright, rotate: 18 },
  { left: 14, delay: 1.9, duration: 9, size: 3, hue: colors.goldLight, rotate: -24 },
  { left: 23, delay: 0.8, duration: 8.2, size: 6, hue: colors.gold, rotate: 42 },
  { left: 31, delay: 3.1, duration: 10, size: 4, hue: colors.goldLight, rotate: -12 },
  { left: 42, delay: 1.2, duration: 7.8, size: 3, hue: colors.goldBright, rotate: 60 },
  { left: 50, delay: 4.2, duration: 9.4, size: 5, hue: colors.gold, rotate: -36 },
  { left: 58, delay: 2.3, duration: 8.6, size: 4, hue: colors.goldLight, rotate: 24 },
  { left: 67, delay: 0.4, duration: 10.4, size: 3, hue: colors.goldBright, rotate: -48 },
  { left: 75, delay: 3.6, duration: 7.2, size: 6, hue: colors.gold, rotate: 30 },
  { left: 83, delay: 1.6, duration: 9.8, size: 4, hue: colors.goldLight, rotate: -18 },
  { left: 91, delay: 2.8, duration: 8.4, size: 3, hue: colors.goldBright, rotate: 54 },
  { left: 96, delay: 5, duration: 9.2, size: 5, hue: colors.gold, rotate: -30 },
];

const SPARKLES = [
  { top: '30%', left: '2.5%', delay: 0, size: 13 },
  { top: '54%', right: '3%', delay: 1.1, size: 11 },
  { bottom: '26%', left: '3.5%', delay: 2.2, size: 10 },
  { bottom: '12%', right: '2.5%', delay: 1.6, size: 12 },
];

interface AnniversaryPopupProps {
  /** Optional external control (e.g. a "view the offer again" link). */
  isOpen?: boolean;
  onClose?: () => void;
}

const AnniversaryPopup: React.FC<AnniversaryPopupProps> = ({
  isOpen: externalIsOpen,
  onClose: externalOnClose,
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [inWindow, setInWindow] = useState(() => isAnniversaryWindow(getNow()));
  const { openPopup: openWalkInPopup } = useWalkInPopup();
  const prefersReducedMotion = useReducedMotion();

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const isControlled = externalIsOpen !== undefined;
  const showModal = inWindow && (isControlled ? externalIsOpen : internalIsOpen);

  /* ---- Date gate: re-checked on mount and at each local midnight -------- */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const tick = () => {
      const now = getNow();
      const open = isAnniversaryWindow(now);
      setInWindow(open);
      if (!open) setInternalIsOpen(false);
      timer = setTimeout(tick, msUntilLocalMidnight(now));
    };

    tick();
    return () => clearTimeout(timer);
  }, []);

  /* ---- Auto-open after a short delay, once per session ------------------ */
  useEffect(() => {
    if (!inWindow || isControlled) return;

    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      /* private mode / storage blocked — fall through and show once */
    }
    if (dismissed) return;

    const timer = setTimeout(() => setInternalIsOpen(true), OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [inWindow, isControlled]);

  const handleClose = useCallback(() => {
    try {
      sessionStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      /* ignore storage failures — the popup still closes */
    }
    setInternalIsOpen(false);
    externalOnClose?.();
  }, [externalOnClose]);

  /* ---- Scroll lock + Escape + focus management -------------------------- */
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

  const handleReserve = () => {
    handleClose();
    openWalkInPopup();
  };

  const spring = useMemo(
    () =>
      prefersReducedMotion
        ? { duration: 0.2 }
        : ({ type: 'spring', damping: 24, stiffness: 300 } as const),
    [prefersReducedMotion],
  );

  if (!inWindow) return null;

  return (
    <AnimatePresence>
      {showModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 0.3 }}
          className="hs-anniv-overlay fixed inset-0 z-[120] flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain"
          style={{ backgroundColor: 'rgba(0,0,0,0.86)' }}
        >
          {/* Backdrop — click to dismiss */}
          <div
            className="absolute inset-0 backdrop-blur-md"
            onClick={handleClose}
            aria-hidden="true"
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hs-anniversary-title"
            aria-describedby="hs-anniversary-desc"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.9, y: 28 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.94, y: 16 }
            }
            transition={spring}
            className="hs-anniv-card relative z-10 my-auto flex w-full flex-col overflow-hidden rounded-[22px] border text-white sm:rounded-[26px]"
            style={{
              borderColor: 'rgba(203,161,53,0.45)',
              background: `radial-gradient(120% 90% at 50% -10%, ${colors.emerald}66 0%, transparent 55%), linear-gradient(165deg, ${colors.card} 0%, ${colors.ink} 58%, ${colors.emeraldDeep} 100%)`,
              boxShadow:
                '0 30px 70px -18px rgba(0,0,0,0.92), 0 0 50px rgba(203,161,53,0.18)',
            }}
          >
            <style>{`
              @keyframes hs-anniv-fall {
                0%   { transform: translate3d(0,-14px,0) rotate(0deg); opacity: 0; }
                12%  { opacity: .6; }
                80%  { opacity: .35; }
                100% { transform: translate3d(var(--hs-drift,8px), var(--hs-fall,560px),0) rotate(var(--hs-spin,180deg)); opacity: 0; }
              }
              @keyframes hs-anniv-twinkle {
                0%, 100% { opacity: .25; transform: scale(.85); }
                50%      { opacity: .95; transform: scale(1.15); }
              }
              @keyframes hs-anniv-sheen {
                0%   { background-position: -180% center; }
                100% { background-position: 180% center; }
              }
              .hs-anniv-confetti { animation: hs-anniv-fall linear infinite; will-change: transform, opacity; }
              .hs-anniv-sparkle  { animation: hs-anniv-twinkle ease-in-out infinite; will-change: transform, opacity; }
              .hs-anniv-foil {
                background: ${GOLD_FOIL};
                background-size: 220% auto;
                -webkit-background-clip: text;
                background-clip: text;
                -webkit-text-fill-color: transparent;
                color: transparent;
                animation: hs-anniv-sheen 5.5s ease-in-out infinite alternate;
              }
              /* Overlay gutters respect iOS/Android safe areas. */
              .hs-anniv-overlay {
                padding: max(10px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right))
                         max(10px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
              }
              @media (min-width: 640px) {
                .hs-anniv-overlay { padding: 24px; }
              }

              /* Card height: dvh where supported so mobile browser chrome
                 cannot clip the popup; vh fallback otherwise. */
              .hs-anniv-card {
                max-width: 460px;
                max-height: min(94vh, 840px);
              }
              @supports (height: 1dvh) {
                .hs-anniv-card { max-height: min(94dvh, 840px); }
              }

              /* --- The 50% OFF fit ---------------------------------------
                 The amount is sized from its OWN container width (cqw), not
                 the viewport (vw). The popup stops widening at 440px, so a
                 vw-based size kept growing past the container on wide
                 monitors and had a hard rem floor that was too large to fit
                 narrow phones. cqw tracks the real available width at every
                 size, so the text can never outgrow its box. */
              .hs-anniv-amount-fit { container-type: inline-size; width: 100%; }
              .hs-anniv-amount {
                display: block;
                width: 100%;
                text-align: center;
                white-space: nowrap;
                font-size: clamp(2.1rem, 17.5vw, 4rem); /* fallback: no cqw support */
              }
              @supports (font-size: 1cqw) {
                .hs-anniv-amount { font-size: min(21.5cqw, 4.75rem); }
              }

              .hs-anniv-scroll { scrollbar-width: none; -ms-overflow-style: none; }
              .hs-anniv-scroll::-webkit-scrollbar { display: none; }
              @media (prefers-reduced-motion: reduce) {
                .hs-anniv-confetti, .hs-anniv-sparkle, .hs-anniv-foil { animation: none !important; }
                .hs-anniv-confetti { display: none; }
              }
            `}</style>

            {/* Gold foil top edge */}
            <div
              className="h-[5px] w-full flex-none"
              style={{ background: GOLD_FOIL, boxShadow: '0 0 22px rgba(251,191,36,0.55)' }}
            />

            {/* Ambient depth */}
            <div
              className="pointer-events-none absolute -top-24 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full blur-3xl"
              style={{ background: 'rgba(20,104,84,0.45)' }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -bottom-28 -left-16 h-60 w-60 rounded-full blur-3xl"
              style={{ background: 'rgba(203,161,53,0.14)' }}
              aria-hidden="true"
            />

            {/* Confetti + sparkles */}
            {!prefersReducedMotion && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {CONFETTI.map((piece, i) => (
                  <span
                    key={i}
                    className="hs-anniv-confetti absolute top-0 rounded-[1px]"
                    style={{
                      left: `${piece.left}%`,
                      width: piece.size,
                      height: piece.size * 2.2,
                      background: piece.hue,
                      opacity: 0,
                      animationDelay: `${piece.delay}s`,
                      animationDuration: `${piece.duration}s`,
                      ['--hs-fall' as string]: '640px',
                      ['--hs-drift' as string]: `${piece.rotate / 3}px`,
                      ['--hs-spin' as string]: `${piece.rotate * 8}deg`,
                    }}
                  />
                ))}
                {SPARKLES.map((s, i) => (
                  <Sparkles
                    key={`s-${i}`}
                    className="hs-anniv-sparkle absolute"
                    style={{
                      ...s,
                      width: s.size,
                      height: s.size,
                      color: colors.goldBright,
                      animationDelay: `${s.delay}s`,
                      animationDuration: '3.4s',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Close */}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label="Close anniversary offer"
              className="group absolute right-3 top-[18px] z-30 grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/45 text-gray-300 backdrop-blur-sm transition-all duration-300 hover:border-[#FBBF24]/60 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
            </button>

            {/* Content */}
            <div
              className="hs-anniv-scroll relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-5 sm:px-7 sm:pb-7 sm:pt-7"
            >
              {/* Crest */}
              <div className="flex flex-col items-center text-center">
                <img
                  src="/logo1.png"
                  alt=""
                  aria-hidden="true"
                  width={262}
                  height={451}
                  loading="lazy"
                  decoding="async"
                  className="mb-2 h-11 w-auto opacity-95 sm:h-[52px]"
                />

                {/* Eyebrow with gold rules */}
                <div className="mb-3 flex w-full items-center justify-center gap-2.5">
                  <span
                    className="h-px flex-1 max-w-[52px]"
                    style={{ background: 'linear-gradient(90deg, transparent, rgba(203,161,53,0.85))' }}
                  />
                  <span className="font-inter text-[9.5px] font-semibold uppercase tracking-[0.3em] text-[#FDE68A] sm:text-[10.5px]">
                    High Spirits Celebrates
                  </span>
                  <span
                    className="h-px flex-1 max-w-[52px]"
                    style={{ background: 'linear-gradient(90deg, rgba(203,161,53,0.85), transparent)' }}
                  />
                </div>

                {/* Headline */}
                <h2
                  id="hs-anniversary-title"
                  className="font-playfair text-[26px] font-bold leading-[1.12] tracking-tight text-white sm:text-[32px]"
                >
                  We&rsquo;re Turning{' '}
                  <span className="hs-anniv-foil italic">ONE!</span>
                </h2>
                <p className="mt-1.5 font-inter text-[9.5px] font-semibold uppercase tracking-[0.13em] text-white/60 sm:text-[11px] sm:tracking-[0.2em]">
                  One Year of High Spirits &middot; Our 1st Anniversary
                </p>
              </div>

              {/* THE OFFER — hero element */}
              <motion.div
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={
                  prefersReducedMotion
                    ? { delay: 0.1, duration: 0.25 }
                    : { delay: 0.22, type: 'spring', damping: 14, stiffness: 240 }
                }
                className="relative my-3.5 rounded-[20px] border px-3 py-4 text-center sm:my-4 sm:px-4 sm:py-[18px]"
                style={{
                  borderColor: 'rgba(203,161,53,0.55)',
                  background: `linear-gradient(160deg, ${colors.emerald}59 0%, ${colors.emeraldDeep}cc 55%, rgba(0,0,0,0.7) 100%)`,
                  boxShadow: 'inset 0 1px 0 rgba(253,230,138,0.18), 0 10px 30px -12px rgba(0,0,0,0.8)',
                }}
              >
                <span
                  className="pointer-events-none absolute inset-x-6 top-0 h-px"
                  style={{ background: 'linear-gradient(90deg, transparent, rgba(253,230,138,0.8), transparent)' }}
                  aria-hidden="true"
                />
                <p className="font-inter text-[9.5px] font-semibold uppercase tracking-[0.34em] text-[#FDE68A]/85 sm:text-[10.5px]">
                  Anniversary Offer
                </p>
                <div className="hs-anniv-amount-fit">
                  <p
                    className="hs-anniv-foil hs-anniv-amount font-playfair font-black leading-[1.02] tracking-[-0.005em]"
                    style={{ filter: 'drop-shadow(0 4px 14px rgba(203,161,53,0.32))' }}
                  >
                    50% OFF
                  </p>
                </div>
                <p className="mt-1 font-inter text-[10.5px] font-semibold uppercase tracking-[0.26em] text-white/75 sm:text-xs">
                  For One Night Only
                </p>
              </motion.div>

              <p
                id="hs-anniversary-desc"
                className="px-1 text-center font-inter text-[12.5px] leading-relaxed text-gray-300 sm:text-[13.5px]"
              >
                Join us as we celebrate one incredible year with a special anniversary offer
                &mdash; the same royal hospitality, the same bold flavours, at half the price.
              </p>

              {/* Date & time */}
              <div className="mt-3.5 flex flex-wrap gap-2 sm:mt-4 sm:gap-2.5">
                <div
                  className="flex min-w-0 flex-1 basis-[190px] items-center gap-2.5 rounded-xl border px-3 py-2.5"
                  style={{ borderColor: 'rgba(203,161,53,0.3)', background: 'rgba(255,255,255,0.04)' }}
                >
                  <Calendar className="h-[18px] w-[18px] shrink-0 text-[#FBBF24]" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block font-inter text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                      Date
                    </span>
                    <span className="block whitespace-nowrap font-playfair text-[14.5px] font-bold leading-tight text-white sm:text-base">
                      14 December 2026
                    </span>
                  </div>
                </div>
                <div
                  className="flex min-w-0 flex-1 basis-[190px] items-center gap-2.5 rounded-xl border px-3 py-2.5"
                  style={{ borderColor: 'rgba(203,161,53,0.3)', background: 'rgba(255,255,255,0.04)' }}
                >
                  <Clock className="h-[18px] w-[18px] shrink-0 text-[#FBBF24]" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block font-inter text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                      Time
                    </span>
                    <span className="block whitespace-nowrap font-playfair text-[14.5px] font-bold leading-tight text-white sm:text-base">
                      5:30 PM &ndash; 8:30 PM
                    </span>
                  </div>
                </div>
              </div>

              {/* CTA */}
              <div className="mt-3.5 space-y-2.5 sm:mt-4">
                <motion.div
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                >
                  <Button
                    onClick={handleReserve}
                    className="flex h-auto min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-0 py-3.5 font-inter text-sm font-extrabold uppercase tracking-[0.14em] text-black transition-all duration-300 sm:text-[15px]"
                    style={{
                      background: `linear-gradient(100deg, ${colors.goldLight} 0%, ${colors.goldBright} 48%, ${colors.gold} 100%)`,
                      boxShadow: '0 10px 28px -8px rgba(251,191,36,0.55)',
                    }}
                  >
                    <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                    Celebrate With Us
                  </Button>
                </motion.div>

                <a href="tel:+61420408809" className="block">
                  <Button
                    variant="outline"
                    className="flex h-auto min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border bg-black/35 py-3 font-inter text-xs font-semibold tracking-wide text-[#FDE68A] transition-all hover:bg-[#146854]/35 hover:text-white sm:text-sm"
                    style={{ borderColor: 'rgba(203,161,53,0.4)' }}
                  >
                    <Phone className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                    Call to Book &middot; +61 420 408 809
                  </Button>
                </a>

                <p className="pt-0.5 text-center font-playfair text-[12.5px] italic text-[#FDE68A]/80">
                  Come celebrate with us!
                </p>

                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full rounded-md py-1.5 text-center font-inter text-[11px] text-gray-500 transition-colors hover:text-gray-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FBBF24]"
                >
                  Maybe later &mdash; continue browsing
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/**
 * Current time. In dev only, `?hsPromoDate=YYYY-MM-DD` lets us preview the
 * date gate without touching the production schedule. Stripped from prod
 * builds because `import.meta.env.DEV` is statically false there.
 */
function getNow(): Date {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    const override = new URLSearchParams(window.location.search).get('hsPromoDate');
    if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) {
      const [y, m, d] = override.split('-').map(Number);
      const now = new Date();
      return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());
    }
  }
  return new Date();
}

export default AnniversaryPopup;
