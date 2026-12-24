# High Spirits — Festive Popup Redesign Report

**Repository:** `https://github.com/highspirits005-hash/high-spirits`
**Branch:** `feature/anniversary-popup`
**Date:** 24 December 2026

---

## 1. Files Inspected and Modified

### Inspected (unchanged)
- `src/lib/christmasOpeningHours.ts` — confirmed all dates, `Australia/Perth` (UTC+08:00) timezone logic, dismissal keys, dev preview flags, and exact announcement copy remain untouched.
- `src/components/ChristmasOpeningHoursPopup.test.tsx` — existing 12 unit/integration tests verified unchanged.
- `src/App.tsx` — confirmed single root mount of `<ChristmasOpeningHoursPopup />`.
- `src/components/Navbar.tsx`, `src/components/Footer.tsx`, `src/index.css`, `tailwind.config.ts`, `package.json`, `vite.config.ts`, `src/test/regression.test.ts`.

### Modified / Added (popup scope only)
- `src/components/ChristmasOpeningHoursPopup.tsx` — redesigned visual presentation for both `christmas` and `new_year` stages while preserving all state, scheduling, focus trap, scroll lock, and dismissal logic.
- `index.html` — added `Great Vibes` and italic weights for `Playfair Display` on the existing Google Fonts `<link>` line for the festive script callout.
- `src/assets/festive-christmas-bg.jpg` (864×1152, 146.4 kB) — deep emerald Christmas background artwork with gold snowflakes, bokeh, snow drift, twin decorated trees, and crimson/ivory gold-ribboned gift boxes.
- `src/assets/festive-newyear-bg.jpg` (864×1152, 189.7 kB) — deep obsidian New Year background artwork with golden firework bursts, curling satin ribbons, gold/matte-black baubles with evergreen sprig and pinecone, glitter floor, and twin sparkling champagne flutes.
- `src/assets/festive-santa-hat.png` (320×301, 122.2 kB) — chroma-keyed transparent plush velvet Santa hat cutout with despilled soft faux-fur edges.

---

## 2. Christmas Popup Design Changes

- Deep evergreen background plate (`festive-christmas-bg.jpg`) framed by a thin double metallic gold border.
- White serif `HIGH SPIRITS` wordmark with gold divider rule and `BAR • RESTAURANT • LOUNGE` tagline.
- Plush velvet Santa hat (`festive-santa-hat.png`) anchored directly to the `H` letter with responsive fixed offsets (`-left-[22px] -top-[21px] w-[42px]` mobile; `sm:-left-[28px] sm:-top-[27px] sm:w-[54px]` desktop) so alignment holds at all viewport widths.
- Ornate warm cream/parchment announcement plaque featuring concave notched corners using cross-browser quadrant CSS `mask-image` (`51% 51%`, `no-repeat`) and an unclipped external double-gold vector border (`overflow-visible` corner SVGs with exact `r=18` / `r=23` concentric arcs).
- Festive crimson `Great Vibes` script heading (`We're Open!`) with curved brush swoosh underline, dark legible serif schedule cards with today-highlighting, and an emerald-and-gold `Continue` action button.
- Bottom breathing room keeps the decorated trees, snow drift, and wrapped gift boxes clearly visible below the plaque.
- Lightweight CSS-only falling snowfall and soft twinkling star glints strictly contained within the popup.

---

## 3. New Year Popup Design Changes

- Distinct obsidian black-and-gold celebration plate (`festive-newyear-bg.jpg`) framed by a matching double gold border.
- Clean `HIGH SPIRITS` wordmark (no Santa hat) over radiant golden firework bursts.
- Matching warm cream concave-notched plaque accented in burnished royal gold (`#8c5d0b`) with `Playfair Display` heading (`Celebrate the New Year With Us!`), curved gold swoosh underline, legible Lunch/Dinner schedule cards, and an obsidian-and-gold `Continue` action button.
- Bottom breathing room reveals the gold/matte-black baubles, pine sprig, pinecone, flowing gold ribbons, and sparkling champagne flutes.
- Lightweight CSS-only falling gold/silver confetti specks and twinkling star glints strictly contained within the popup.

---

## 4. Existing Logic & Announcement Content Confirmed Intact

- **Christmas (`21–27 Dec 2026`, AWST)** — `hs_christmas_hours_dec21_27_2026_dismissed`:
  - `Christmas Opening Hours` / `We're Open!`
  - `Thursday 24th & Friday 25th December`: `11:00 AM – 9:00 PM`
  - `Saturday 26th & Sunday 27th December`: `5:00 PM – 9:00 PM`
  - `Come celebrate the festive season with us. We look forward to welcoming you!`
- **New Year (`28 Dec 2026 – 2 Jan 2027`, AWST)** — `hs_new_year_hours_dec28_jan2_2027_dismissed`:
  - `We're Open Until 2nd January!` / `Celebrate the New Year With Us!`
  - `Lunch (Wednesday–Friday)`: `11:30 AM – 2:30 PM`
  - `Dinner (Monday–Sunday)`: `5:00 PM – 9:00 PM`
  - `Welcome the New Year with great food, good times and festive cheer. We look forward to celebrating with you!`
- Automatic date-based switching, 3-second opening delay, indefinite visibility until explicit close (`X`, `Continue`, or `Escape`), `sessionStorage` independence and `SecurityError` handling, and overlay conflict prevention with `WalkInPopup`/`Cart` are all preserved and verified by automated tests.

---

## 5. Responsive Design, Animation & Accessibility Checks

- Safe-area overlay padding (`env(safe-area-inset-*)`), `max-width: 454px`, `max-height: min(94dvh, 760px)`, internal `.hs-xmas-scroll` scrolling, and pinned top-right Close (`X`) button (`h-9 w-9` mobile / `h-8 w-8` desktop, `z-40`).
- Responsive viewport tests pass in Vitest for both stages across `320×568`, `360×640`, `375×812`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1280×800`, `1440×900`, and `1920×1080`.
- All decorative layers use `pointer-events-none` and `aria-hidden="true"`.
- Both CSS `@media (prefers-reduced-motion: reduce)` and Framer Motion `useReducedMotion()` disable particle/twinkle animations and switch dialog entrance/exit to subtle opacity transitions.
- No new runtime dependencies added; no festive elements added outside `ChristmasOpeningHoursPopup.tsx`.

---

## 6. Validation Results

- **Targeted ESLint** (`src/components/ChristmasOpeningHoursPopup.tsx`, `src/lib/christmasOpeningHours.ts`, `src/components/ChristmasOpeningHoursPopup.test.tsx`, `src/App.tsx`): **Passed** (0 errors, 0 warnings).
- **Vitest (`npm test`)**: **Passed** — 6 test files passed, **104/104 tests passed** (including all 12 festive popup tests and 29 regression tests).
- **Production Build (`npm run build`)**: **Passed** (`vite build`, 2168 modules transformed). Bundled assets:
  - `dist/assets/festive-santa-hat-DRZsEVDo.png` (122.15 kB)
  - `dist/assets/festive-christmas-bg-BH5FynNh.jpg` (146.44 kB)
  - `dist/assets/festive-newyear-bg-DlCW7qZf.jpg` (189.65 kB)

---

## 7. Unresolved / Manual Verification Notes

- Automated headless Chrome screenshot capture was not completed because the unsandboxed browser-capture script was denied permission. Live visual review in a browser (via `?festivePreview=christmas` and `?festivePreview=new-year` in local dev) is recommended to confirm final real-device rendering of font loading, Santa hat placement, notched plaque borders, and bottom artwork framing across target breakpoints.
- Pre-existing unrelated repo-wide lint/typecheck issues were not modified.
