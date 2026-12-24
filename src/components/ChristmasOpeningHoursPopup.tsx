import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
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
import christmasBg from '@/assets/festive-christmas-bg.jpg';
import newYearBg from '@/assets/festive-newyear-bg.jpg';
import santaHatImg from '@/assets/festive-santa-hat.png';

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

/** Deterministic subtle snowfall particles for the Christmas popup. */
const SNOW_FLAKES = [
  { left: 6, delay: 0.2, duration: 9.2, size: 4, drift: 14, opacity: 0.72 },
  { left: 15, delay: 3.1, duration: 11.4, size: 3, drift: -10, opacity: 0.55 },
  { left: 24, delay: 1.4, duration: 10.2, size: 4.5, drift: 12, opacity: 0.65 },
  { left: 36, delay: 4.2, duration: 12.6, size: 2.5, drift: -8, opacity: 0.5 },
  { left: 48, delay: 0.8, duration: 10.8, size: 3.5, drift: 16, opacity: 0.6 },
  { left: 59, delay: 2.7, duration: 11.8, size: 3, drift: -12, opacity: 0.55 },
  { left: 71, delay: 1.9, duration: 9.6, size: 4, drift: 10, opacity: 0.68 },
  { left: 82, delay: 3.8, duration: 12.1, size: 2.5, drift: -14, opacity: 0.52 },
  { left: 91, delay: 0.5, duration: 10.4, size: 3.5, drift: -8, opacity: 0.62 },
  { left: 11, delay: 5.4, duration: 13.0, size: 2.5, drift: 8, opacity: 0.45 },
  { left: 66, delay: 5.0, duration: 11.2, size: 3, drift: -10, opacity: 0.48 },
  { left: 88, delay: 2.3, duration: 9.9, size: 4, drift: 12, opacity: 0.6 },
];

/** Deterministic delicate gold confetti specks for the New Year popup. */
const CONFETTI_PIECES = [
  { left: 5, delay: 0.4, duration: 9.4, w: 4, h: 7, rot: 35, opacity: 0.72, color: '#f3d078' },
  { left: 13, delay: 2.9, duration: 11.2, w: 3, h: 6, rot: -48, opacity: 0.62, color: '#e5e7eb' },
  { left: 22, delay: 1.1, duration: 10.6, w: 4, h: 4, rot: 22, opacity: 0.68, color: '#d4af37' },
  { left: 33, delay: 4.5, duration: 12.0, w: 3, h: 5, rot: -30, opacity: 0.5, color: '#fde68a' },
  { left: 46, delay: 2.2, duration: 11.5, w: 3, h: 6, rot: 60, opacity: 0.52, color: '#f5d27a' },
  { left: 58, delay: 3.7, duration: 10.9, w: 3.5, h: 3.5, rot: 15, opacity: 0.58, color: '#e5e7eb' },
  { left: 74, delay: 0.9, duration: 9.8, w: 4, h: 7, rot: -55, opacity: 0.7, color: '#f3d078' },
  { left: 84, delay: 3.2, duration: 11.8, w: 3, h: 6, rot: 40, opacity: 0.64, color: '#d4af37' },
  { left: 93, delay: 1.6, duration: 10.1, w: 4, h: 5, rot: -20, opacity: 0.7, color: '#fde68a' },
  { left: 9, delay: 5.1, duration: 12.4, w: 3, h: 5, rot: 70, opacity: 0.55, color: '#e5e7eb' },
];

/** Subtle ambient twinkling light glints kept strictly around the card margins. */
const TWINKLE_GLINTS = {
  christmas: [
    { top: '9%', left: '13%', delay: 0.2, size: 12 },
    { top: '14%', right: '14%', delay: 1.5, size: 10 },
    { top: '26%', left: '6%', delay: 2.4, size: 9 },
    { bottom: '20%', left: '11%', delay: 0.9, size: 11 },
    { bottom: '15%', right: '12%', delay: 1.9, size: 10 },
  ],
  new_year: [
    { top: '8%', left: '18%', delay: 0.3, size: 14 },
    { top: '12%', right: '14%', delay: 1.2, size: 16 },
    { top: '23%', left: '9%', delay: 2.1, size: 11 },
    { bottom: '22%', right: '18%', delay: 0.8, size: 12 },
    { bottom: '10%', left: '22%', delay: 1.7, size: 11 },
  ],
} as const;

/** Four-point luxury star twinkle SVG. */
const StarGlint: React.FC<{
  size: number;
  color: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ size, color, className, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
    style={style}
  >
    <path
      d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7L12 1Z"
      fill={color}
    />
  </svg>
);

/**
 * Concave-notched corner ornament for the cream plaque double-gold border.
 * Matches the vintage luxury invitation corners from the approved reference
 * without stretching at any card width or height.
 */
const PlaqueCorner: React.FC<{
  position: 'tl' | 'tr' | 'bl' | 'br';
  outerStroke: string;
  innerStroke: string;
}> = ({ position, outerStroke, innerStroke }) => {
  const transformMap = {
    tl: 'none',
    tr: 'scale(-1, 1)',
    bl: 'scale(1, -1)',
    br: 'scale(-1, -1)',
  } as const;

  const posClassMap = {
    tl: 'left-0 top-0',
    tr: 'right-0 top-0',
    bl: 'bottom-0 left-0',
    br: 'bottom-0 right-0',
  } as const;

  return (
    <svg
      width={28}
      height={28}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 ${posClassMap[position]}`}
      style={{ transform: transformMap[position] }}
    >
      {/* Outer concave gold border (r = 18 centered at 0,0) */}
      <path
        d="M 18 0.75 A 17.25 17.25 0 0 1 0.75 18"
        stroke={outerStroke}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Concentric inner antique gold hairline (r = 23 centered at 0,0) */}
      <path
        d="M 22.5 4.8 A 22.5 22.5 0 0 1 4.8 22.5"
        stroke={innerStroke}
        strokeWidth="1"
        strokeLinecap="round"
      />
    </svg>
  );
};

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
        ? { duration: 0.18 }
        : ({ type: 'spring', damping: 26, stiffness: 300 } as const),
    [prefersReducedMotion],
  );

  if (!activeStage) return null;

  const content = FESTIVE_STAGE_CONTENT[activeStage];
  const isNewYear = activeStage === 'new_year';
  const glints = isNewYear ? TWINKLE_GLINTS.new_year : TWINKLE_GLINTS.christmas;

  const goldBorderOuter = isNewYear ? '#d4af37' : '#caa135';
  const goldBorderInner = isNewYear ? '#e7c96f' : '#d8b454';
  const scriptAccentColor = isNewYear ? '#8c5d0b' : '#9c1717';
  const eyebrowColor = isNewYear ? '#6e521b' : '#144932';
  const ruleColor = isNewYear
    ? 'linear-gradient(90deg, transparent, rgba(212, 175, 55, 0.85), transparent)'
    : 'linear-gradient(90deg, transparent, rgba(202, 161, 53, 0.85), transparent)';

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
          style={{
            backgroundColor: isNewYear
              ? 'rgba(3, 3, 2, 0.86)'
              : 'rgba(2, 10, 6, 0.84)',
          }}
        >
          {/* Blurred dark backdrop — does not dismiss on click */}
          <div
            className="absolute inset-0 backdrop-blur-[6px]"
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
                : { opacity: 0, scale: 0.94, y: 20 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.95, y: 14 }
            }
            transition={spring}
            className="hs-xmas-card relative z-10 my-auto flex w-full flex-col overflow-hidden rounded-[22px] text-white sm:rounded-[26px]"
            style={{
              backgroundColor: isNewYear ? '#070605' : '#052b1b',
              border: `1.5px solid ${isNewYear ? 'rgba(232, 198, 101, 0.85)' : 'rgba(218, 179, 76, 0.85)'}`,
              boxShadow: isNewYear
                ? '0 32px 80px -16px rgba(0, 0, 0, 0.96), 0 0 56px rgba(212, 175, 55, 0.22)'
                : '0 32px 80px -16px rgba(0, 0, 0, 0.94), 0 0 48px rgba(202, 161, 53, 0.2)',
            }}
          >
            <style>{`
              @keyframes hs-festive-snowfall {
                0%   { transform: translate3d(0, -18px, 0); opacity: 0; }
                12%  { opacity: var(--hs-p-opacity, 0.65); }
                86%  { opacity: var(--hs-p-opacity, 0.45); }
                100% { transform: translate3d(var(--hs-p-drift, 12px), 700px, 0); opacity: 0; }
              }
              @keyframes hs-festive-confetti {
                0%   { transform: translate3d(0, -18px, 0) rotate(var(--hs-c-rot, 0deg)); opacity: 0; }
                12%  { opacity: var(--hs-p-opacity, 0.68); }
                85%  { opacity: var(--hs-p-opacity, 0.42); }
                100% { transform: translate3d(14px, 700px, 0) rotate(calc(var(--hs-c-rot, 0deg) + 220deg)); opacity: 0; }
              }
              @keyframes hs-festive-twinkle {
                0%, 100% { opacity: 0.22; transform: scale(0.75); }
                50%      { opacity: 0.95; transform: scale(1.12); }
              }
              .hs-snow-particle {
                animation: hs-festive-snowfall linear infinite;
                will-change: transform, opacity;
              }
              .hs-confetti-particle {
                animation: hs-festive-confetti linear infinite;
                will-change: transform, opacity;
              }
              .hs-twinkle-glint {
                animation: hs-festive-twinkle ease-in-out infinite;
                will-change: transform, opacity;
              }
              .hs-xmas-overlay {
                padding:
                  max(10px, env(safe-area-inset-top))
                  max(10px, env(safe-area-inset-right))
                  max(10px, env(safe-area-inset-bottom))
                  max(10px, env(safe-area-inset-left));
              }
              @media (min-width: 640px) {
                .hs-xmas-overlay { padding: 20px; }
              }
              .hs-xmas-card {
                width: 100%;
                max-width: 454px;
                max-height: min(94vh, 760px);
              }
              @supports (height: 1dvh) {
                .hs-xmas-card { max-height: min(94dvh, 760px); }
              }
              .hs-xmas-scroll {
                scrollbar-width: none;
                -ms-overflow-style: none;
              }
              .hs-xmas-scroll::-webkit-scrollbar { display: none; }
              .hs-festive-wordmark {
                font-family: 'Playfair Display', Georgia, serif;
                font-weight: 500;
                letter-spacing: 0.04em;
                color: #ffffff;
                text-shadow: 0 2px 14px rgba(0, 0, 0, 0.72);
              }
              .hs-festive-script {
                font-family: 'Great Vibes', 'Playfair Display', Georgia, cursive;
                font-weight: 400;
              }
              .hs-plaque-mask {
                -webkit-mask-image:
                  radial-gradient(circle 18px at 0 0, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 100% 0, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 0 100%, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 100% 100%, transparent 17.5px, #000 18.2px);
                -webkit-mask-composite: destination-in;
                mask-image:
                  radial-gradient(circle 18px at 0 0, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 100% 0, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 0 100%, transparent 17.5px, #000 18.2px),
                  radial-gradient(circle 18px at 100% 100%, transparent 17.5px, #000 18.2px);
                mask-composite: intersect;
              }
              @media (max-width: 380px) {
                .hs-festive-bottom-space { padding-bottom: 72px; }
              }
              @media (min-width: 381px) and (max-width: 639px) {
                .hs-festive-bottom-space { padding-bottom: 92px; }
              }
              @media (min-width: 640px) {
                .hs-festive-bottom-space { padding-bottom: 112px; }
              }
              @media (max-height: 600px) {
                .hs-festive-bottom-space { padding-bottom: 52px; }
                .hs-festive-header-pad { padding-top: 22px; }
              }
              @media (prefers-reduced-motion: reduce) {
                .hs-snow-particle,
                .hs-confetti-particle,
                .hs-twinkle-glint {
                  animation: none !important;
                  display: none !important;
                }
              }
            `}</style>

            {/* Full-bleed luxury festive artwork plate */}
            <img
              src={isNewYear ? newYearBg : christmasBg}
              alt=""
              aria-hidden="true"
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-bottom"
            />

            {/* Subtle top/center readability vignette (preserves vibrant bottom trees, gifts, ribbons & champagne) */}
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                background: isNewYear
                  ? 'linear-gradient(180deg, rgba(5,4,3,0.42) 0%, rgba(5,4,3,0.18) 28%, rgba(5,4,3,0.34) 55%, rgba(5,4,3,0.06) 80%, rgba(5,4,3,0.0) 100%)'
                  : 'linear-gradient(180deg, rgba(2,20,12,0.38) 0%, rgba(2,20,12,0.18) 26%, rgba(2,20,12,0.28) 54%, rgba(2,20,12,0.05) 80%, rgba(2,20,12,0.0) 100%)',
              }}
            />

            {/* Signature double gold inner border frame */}
            <div
              className="pointer-events-none absolute inset-[6px] z-20 rounded-[17px] sm:inset-[7px] sm:rounded-[20px]"
              aria-hidden="true"
              style={{
                border: `1px solid ${isNewYear ? 'rgba(232, 198, 101, 0.52)' : 'rgba(218, 179, 76, 0.48)'}`,
                boxShadow: 'inset 0 0 0 1px rgba(0, 0, 0, 0.28)',
              }}
            />

            {/* Subtle contained festive motion layer */}
            {!prefersReducedMotion && (
              <div
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
                aria-hidden="true"
              >
                {isNewYear
                  ? CONFETTI_PIECES.map((piece, idx) => (
                      <span
                        key={idx}
                        className="hs-confetti-particle absolute top-0 rounded-[1px]"
                        style={{
                          left: `${piece.left}%`,
                          width: piece.w,
                          height: piece.h,
                          background: `linear-gradient(135deg, ${piece.color}, #fff5cf)`,
                          boxShadow: '0 0 6px rgba(243, 208, 120, 0.45)',
                          opacity: 0,
                          animationDelay: `${piece.delay}s`,
                          animationDuration: `${piece.duration}s`,
                          ['--hs-p-opacity' as string]: String(piece.opacity),
                          ['--hs-c-rot' as string]: `${piece.rot}deg`,
                        }}
                      />
                    ))
                  : SNOW_FLAKES.map((flake, idx) => (
                      <span
                        key={idx}
                        className="hs-snow-particle absolute top-0 rounded-full"
                        style={{
                          left: `${flake.left}%`,
                          width: flake.size,
                          height: flake.size,
                          background:
                            idx % 3 === 0
                              ? 'rgba(255, 244, 210, 0.92)'
                              : 'rgba(255, 255, 255, 0.9)',
                          boxShadow:
                            idx % 3 === 0
                              ? '0 0 8px rgba(251, 215, 120, 0.7)'
                              : '0 0 6px rgba(255, 255, 255, 0.65)',
                          opacity: 0,
                          animationDelay: `${flake.delay}s`,
                          animationDuration: `${flake.duration}s`,
                          ['--hs-p-opacity' as string]: String(flake.opacity),
                          ['--hs-p-drift' as string]: `${flake.drift}px`,
                        }}
                      />
                    ))}

                {glints.map((glint, idx) => (
                  <StarGlint
                    key={`glint-${idx}`}
                    size={glint.size}
                    color={isNewYear ? '#fde68a' : '#f7dc88'}
                    className="hs-twinkle-glint absolute"
                    style={{
                      top: 'top' in glint ? glint.top : undefined,
                      bottom: 'bottom' in glint ? glint.bottom : undefined,
                      left: 'left' in glint ? glint.left : undefined,
                      right: 'right' in glint ? glint.right : undefined,
                      animationDelay: `${glint.delay}s`,
                      animationDuration: isNewYear ? '3.1s' : '3.8s',
                      filter: 'drop-shadow(0 0 6px rgba(253, 230, 138, 0.85))',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Pinned Accessible Close Button (always reachable above scroll content) */}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label={content.ariaLabel}
              className="group absolute right-3 top-3 z-40 grid h-9 w-9 place-items-center rounded-full border border-[#e7c96f]/55 bg-black/55 text-[#f7e7b8] backdrop-blur-sm transition-all duration-200 hover:border-[#fde68a] hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fde68a] focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:right-3.5 sm:top-3.5 sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" />
            </button>

            {/* Inner Scrollable Area */}
            <div className="hs-xmas-scroll hs-festive-header-pad hs-festive-bottom-space relative z-20 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-11 sm:px-8 sm:pt-12">
              {/* Brand Wordmark Header (with tasteful Santa hat on the "H" for Christmas) */}
              <div className="relative flex flex-col items-center text-center">
                <div className="hs-festive-wordmark relative inline-flex items-baseline leading-none">
                  {!isNewYear && (
                    <span className="relative inline-block">
                      <img
                        src={santaHatImg}
                        alt=""
                        aria-hidden="true"
                        width={320}
                        height={301}
                        decoding="async"
                        className="pointer-events-none absolute select-none"
                        style={{
                          width: 'clamp(42px, 11vw, 56px)',
                          height: 'auto',
                          top: 'clamp(-28px, -6.4vw, -20px)',
                          left: 'clamp(-24px, -5.2vw, -16px)',
                          transform: 'rotate(-5deg)',
                          filter: 'drop-shadow(0 6px 10px rgba(0, 0, 0, 0.55))',
                          zIndex: 5,
                        }}
                      />
                      <span className="text-[31px] sm:text-[39px]">H</span>
                    </span>
                  )}
                  {isNewYear && <span className="text-[31px] sm:text-[39px]">H</span>}
                  <span className="text-[24px] sm:text-[30px]">IGH</span>
                  <span className="ml-2 text-[31px] sm:ml-2.5 sm:text-[39px]">S</span>
                  <span className="text-[24px] sm:text-[30px]">PIRITS</span>
                </div>

                {/* Delicate Gold Divider Line */}
                <div
                  className="mt-2 h-[1px] w-[76%] max-w-[270px]"
                  style={{ background: ruleColor }}
                  aria-hidden="true"
                />

                {/* Venue Tagline */}
                <p
                  className="mt-1.5 font-inter text-[9.5px] font-medium uppercase tracking-[0.26em] sm:text-[10.5px]"
                  style={{
                    color: '#ebd08a',
                    textShadow: '0 1px 8px rgba(0, 0, 0, 0.85)',
                  }}
                >
                  Bar &bull; Restaurant &bull; Lounge
                </p>
              </div>

              {/* Ornate Warm Cream Announcement Plaque with Concave Notched Double-Gold Corners */}
              <div className="relative mx-auto mt-5 max-w-[356px] sm:mt-6">
                {/* Soft grounding shadow matching the notched silhouette */}
                <div
                  className="relative"
                  style={{
                    filter: 'drop-shadow(0 16px 28px rgba(0, 0, 0, 0.62))',
                  }}
                >
                  {/* Masked warm cream background panel */}
                  <div
                    className="hs-plaque-mask relative overflow-hidden px-5 py-5 text-center sm:px-7 sm:py-6"
                    style={{
                      background:
                        'radial-gradient(ellipse at 50% 34%, #fffcf4 0%, #f8eed9 64%, #ebd7b1 100%)',
                    }}
                  >
                    {/* Subtle paper grain sheen */}
                    <div
                      className="pointer-events-none absolute inset-0"
                      aria-hidden="true"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 35%, rgba(196,154,46,0.08) 100%)',
                      }}
                    />

                    {/* Straight outer gold frame segments (bridging the 18px corner notches) */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[18px] right-[18px] top-0 h-[1.8px]"
                      style={{ backgroundColor: goldBorderOuter }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 left-[18px] right-[18px] h-[1.8px]"
                      style={{ backgroundColor: goldBorderOuter }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[18px] left-0 top-[18px] w-[1.8px]"
                      style={{ backgroundColor: goldBorderOuter }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[18px] right-0 top-[18px] w-[1.8px]"
                      style={{ backgroundColor: goldBorderOuter }}
                    />

                    {/* Straight inner gold hairline segments */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[22.5px] right-[22.5px] top-[4.8px] h-[1px]"
                      style={{ backgroundColor: goldBorderInner }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[4.8px] left-[22.5px] right-[22.5px] h-[1px]"
                      style={{ backgroundColor: goldBorderInner }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[22.5px] left-[4.8px] top-[22.5px] w-[1px]"
                      style={{ backgroundColor: goldBorderInner }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[22.5px] right-[4.8px] top-[22.5px] w-[1px]"
                      style={{ backgroundColor: goldBorderInner }}
                    />

                    {/* Four concentric concave double-gold corner arcs */}
                    <PlaqueCorner position="tl" outerStroke={goldBorderOuter} innerStroke={goldBorderInner} />
                    <PlaqueCorner position="tr" outerStroke={goldBorderOuter} innerStroke={goldBorderInner} />
                    <PlaqueCorner position="bl" outerStroke={goldBorderOuter} innerStroke={goldBorderInner} />
                    <PlaqueCorner position="br" outerStroke={goldBorderOuter} innerStroke={goldBorderInner} />

                    {/* Content inside the cream plaque — preserves ALL exact announcement strings */}
                    <div className="relative z-10">
                      {/* Eyebrow / Subheading */}
                      <p
                        className="font-inter text-[10px] font-semibold uppercase tracking-[0.2em] sm:text-[10.5px]"
                        style={{ color: eyebrowColor }}
                      >
                        {content.subheading}
                      </p>

                      {/* Main Festive Callout Heading */}
                      <h2
                        id="hs-festive-title"
                        className={`mt-1 leading-[1.08] ${
                          isNewYear
                            ? 'font-playfair text-[22px] font-bold tracking-tight sm:text-[25px]'
                            : 'hs-festive-script text-[40px] sm:text-[46px]'
                        }`}
                        style={{ color: scriptAccentColor }}
                      >
                        {content.heading}
                      </h2>

                      {/* Expressive curved brush swoosh underline (matching reference) */}
                      <svg
                        viewBox="0 0 180 12"
                        className={`mx-auto h-2.5 ${isNewYear ? 'mt-1.5 w-36' : '-mt-0.5 w-32 sm:w-36'}`}
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 8.5C46 2.2 122 1.2 174 5.8"
                          stroke={isNewYear ? '#c49328' : '#a61c1c'}
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                      </svg>

                      {/* Opening Hours Schedule Block */}
                      <div
                        id="hs-festive-hours-desc"
                        className="mt-3 space-y-2.5 sm:mt-3.5 sm:space-y-3"
                      >
                        {content.lines.map((entry, idx) => {
                          const isToday =
                            entry.dateKeys !== undefined &&
                            entry.dateKeys.includes(currentPerthDateKey);

                          return (
                            <motion.div
                              key={entry.id}
                              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: prefersReducedMotion ? 0 : 0.08 + idx * 0.07 }}
                              className="rounded-xl px-2.5 py-2 transition-colors"
                              style={{
                                backgroundColor: isToday
                                  ? 'rgba(202, 161, 53, 0.16)'
                                  : 'rgba(24, 18, 10, 0.035)',
                                border: isToday
                                  ? '1px solid rgba(186, 141, 34, 0.55)'
                                  : '1px solid rgba(186, 141, 34, 0.22)',
                              }}
                            >
                              <p
                                className="font-playfair text-[13px] font-bold leading-snug sm:text-[14.5px]"
                                style={{ color: '#1b150e' }}
                              >
                                {entry.label}
                                {entry.note ? ` (${entry.note})` : ''}
                              </p>
                              <p
                                className="mt-0.5 font-playfair text-[17.5px] font-semibold leading-tight tracking-wide tabular-nums sm:text-[20px]"
                                style={{ color: isNewYear ? '#16110b' : '#123826' }}
                              >
                                {entry.hours}
                              </p>
                            </motion.div>
                          );
                        })}
                      </div>

                      {/* Warm Closing Message */}
                      <p
                        className="mt-3.5 font-playfair text-[12.5px] italic leading-relaxed sm:mt-4 sm:text-[13.5px]"
                        style={{ color: '#3b3022' }}
                      >
                        {content.message}
                      </p>

                      {/* Primary Dismiss Action Button */}
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={handleClose}
                          className="w-full cursor-pointer rounded-full px-5 py-2.5 font-inter text-[12.5px] font-semibold uppercase tracking-[0.16em] transition-all duration-200 hover:brightness-110 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c49328] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8eed9] sm:text-[13px]"
                          style={
                            isNewYear
                              ? {
                                  background:
                                    'linear-gradient(135deg, #1b160f 0%, #090705 100%)',
                                  color: '#f7dfa0',
                                  border: '1px solid rgba(212, 175, 55, 0.72)',
                                  boxShadow: '0 6px 16px rgba(0, 0, 0, 0.24)',
                                }
                              : {
                                  background:
                                    'linear-gradient(135deg, #0d5034 0%, #06311f 100%)',
                                  color: '#fdf0c9',
                                  border: '1px solid rgba(202, 161, 53, 0.68)',
                                  boxShadow: '0 6px 16px rgba(6, 49, 31, 0.26)',
                                }
                          }
                        >
                          Continue
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ChristmasOpeningHoursPopup;
