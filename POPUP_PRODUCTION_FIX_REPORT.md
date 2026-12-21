# High Spirits – Production Popup Investigation, Fix & Verification Report

**Frontend Repository:** `C:\Users\pc\Desktop\highspirts\high-spirits`  
**Website:** `https://www.highspirits.au/`  
**Inspection Date:** 21 December 2026 (`Australia/Perth` venue timezone)

---

## 1. Root Cause of the Production Visibility Issue

Read-only inspection of `https://www.highspirits.au/` confirmed:
1. All production assets (`assets/index-CZqeMLQ1.js`, `assets/index-DEq0FmHD.css`, `assets/radix-ui-*.js`, `assets/framer-*.js`, `assets/query-*.js`, `assets/charts-*.js`) return **HTTP 200** and the deployed production JS bundle **already contains** the two-stage festive popup (`ChristmasOpeningHoursPopup` mounted once in `App.tsx`).
2. **Why it is not visible on `https://www.highspirits.au/` on 21 December 2026**:
   - In production (`import.meta.env.PROD`), `isDevPreviewEnvironment()` compiles to `() => false`.
   - `getScheduledFestiveStage(now)` intentionally restricts visibility to `24–27 December 2026` (`christmas`) and `28 December 2026 – 2 January 2027` (`new_year`) in `Australia/Perth` (`+08:00`).
   - Because the current date is **21 December 2026** (prior to `2026-12-24T00:00:00+08:00`), production returns `stage: null` and renders nothing—matching the requirement that before 24 December 2026 neither popup appears to normal production visitors.
3. **Additional discrepancies identified and fixed locally**:
   - Appearance delay in `ChristmasOpeningHoursPopup.tsx` was `900ms` instead of **3 seconds (`3000ms`)**.
   - Opening-hour formatting used `11 AM – 9 PM` / `5 PM – 9 PM` instead of `11:00 AM – 9:00 PM` and `5:00 PM – 9:00 PM`.
   - Backdrop had `onClick={handleClose}`, whereas the popup should stay visible indefinitely until the visitor explicitly closes it (via Close `X` button, `Continue`, or `Escape`).
   - Added `?festiveDate=YYYY-MM-DD` simulation support in development mode so every scheduled transition date can be previewed cleanly without altering production eligibility.

---

## 2. Files Inspected and Modified

### Inspected
- `src/App.tsx` (single mount verification; `WeekendOpenPopup` expired `2026-09-20`, `AnniversaryPopup` expired `2026-12-15`, `WalkInPopup` and `Cart` start closed)
- `src/lib/christmasOpeningHours.ts`
- `src/components/ChristmasOpeningHoursPopup.tsx`
- `src/components/ChristmasOpeningHoursPopup.test.tsx`
- `src/components/Footer.tsx` & `src/pages/Contact.tsx` (confirmed regular opening hours unchanged)
- Live production HTML & JS bundle at `https://www.highspirits.au/`

### Modified
- [`src/lib/christmasOpeningHours.ts`](file:///c:/Users/pc/Desktop/highspirts/high-spirits/src/lib/christmasOpeningHours.ts)
- [`src/components/ChristmasOpeningHoursPopup.tsx`](file:///c:/Users/pc/Desktop/highspirts/high-spirits/src/components/ChristmasOpeningHoursPopup.tsx)
- [`src/components/ChristmasOpeningHoursPopup.test.tsx`](file:///c:/Users/pc/Desktop/highspirts/high-spirits/src/components/ChristmasOpeningHoursPopup.test.tsx)

---

## 3. Changes Implemented

1. **Exact `:00` Hour Formatting**:
   - Christmas (`24–27 Dec 2026`):
     - `Thursday 24th & Friday 25th December`: `11:00 AM – 9:00 PM`
     - `Saturday 26th & Sunday 27th December`: `5:00 PM – 9:00 PM`
   - New Year (`28 Dec 2026 – 2 Jan 2027`):
     - `Lunch (Wednesday–Friday)`: `11:30 AM – 2:30 PM`
     - `Dinner (Monday–Sunday)`: `5:00 PM – 9:00 PM`
2. **3-Second Appearance Delay & Persistence Until Close**:
   - Updated `OPEN_DELAY_MS` to `3000` (`3 seconds` after `document.readyState !== 'loading'`), with full timer cleanup on unmount.
   - Removed automatic backdrop dismissal (`onClick={handleClose}` on backdrop) and verified zero auto-hide timers after opening; the popup stays visible indefinitely until the visitor clicks Close (`X`), `Continue`, or presses `Escape`.
3. **Development-Only Date Simulation**:
   - Added `getSimulatedFestiveDate()` (`?festiveDate=YYYY-MM-DD` or ISO timestamp) gated strictly behind `isDevPreviewEnvironment()`.
4. **Short Landscape Viewport Alignment**:
   - Updated overlay alignment to `items-start sm:items-center` paired with `my-auto` on `.hs-xmas-card` and internal `.hs-xmas-scroll` scrolling so short landscape phones never clip the top of the card or the pinned Close (`X`) button.

---

## 4. Date and Timezone Logic (`Australia/Perth`, UTC+08:00)

| Venue Date Range (`Australia/Perth`) | UTC Range | Stage Rendered |
|---|---|---|
| Before `24 Dec 2026 00:00` | `< 2026-12-23T16:00:00Z` | `null` (neither popup) |
| `24 Dec – 27 Dec 2026` (inclusive) | `2026-12-23T16:00:00Z` .. `< 2026-12-27T16:00:00Z` | `christmas` |
| `28 Dec 2026 – 2 Jan 2027` (inclusive) | `2026-12-27T16:00:00Z` .. `< 2027-01-02T16:00:00Z` | `new_year` |
| `3 Jan 2027 00:00` onwards | `>= 2027-01-02T16:00:00Z` | `null` (neither popup) |

- Evaluated via fixed `+08:00` offset arithmetic (`PERTH_OFFSET_MS`), independent of the visitor's browser timezone.
- `msUntilNextScheduleCheck` schedules boundary re-checks (capped at 6h) so open tabs transition automatically at midnight from `christmas` to `new_year` and expire after `2 Jan 2027` without requiring a page reload.

---

## 5. Dismissal and Session Behaviour

- Unique `sessionStorage` keys:
  - Christmas: `hs_christmas_hours_dec24_27_2026_dismissed`
  - New Year: `hs_new_year_hours_dec28_jan2_2027_dismissed`
- Dismissing the Christmas popup never suppresses the New Year popup when `28 December 2026` begins.
- `sessionStorage` reads and writes are wrapped in `try/catch` so strict privacy modes or storage `SecurityError` exceptions never break rendering or dismissal.

---

## 6. Development Preview Instructions

In local development (`npm run dev` on `http://localhost:8080/`):
- **Default dev preview**: `http://localhost:8080/` (opens after 3s before expiry; respects `sessionStorage` dismissal)
- **Force Christmas popup**: `http://localhost:8080/?festivePreview=christmas`
- **Force New Year popup**: `http://localhost:8080/?festivePreview=new-year`
- **Strict schedule mode**: `http://localhost:8080/?festivePreview=schedule`
- **Simulate any date**: e.g. `http://localhost:8080/?festiveDate=2026-12-23`, `?festiveDate=2026-12-24`, `?festiveDate=2026-12-28`, `?festiveDate=2027-01-03`
- All preview/simulation flags are dead-code-disabled in production builds (`isDevPreviewEnvironment` compiles to `() => false`).

---

## 7. Responsive Testing Results

Verified in `ChristmasOpeningHoursPopup.test.tsx` across all requested viewports (portrait & landscape) for both `christmas` and `new_year` stages:
- **Mobile**: `320px`, `360px`, `375px`, `390px`, `430px`
- **Tablet**: `768px`, `1024px`
- **Desktop**: `1280px`, `1440px`, `1920px`

Each viewport confirmed single dialog mount, pinned accessible Close (`X`) button, `Continue` action button, `.hs-xmas-card` max-width/height clamping (`max-width: 472px`, `min(92dvh, 780px)`), and `.hs-xmas-scroll` internal scrolling.

---

## 8. Typecheck, Lint, Test and Build Results

- **`npm test` (`vitest run`)**: **Passed** — **6 test files passed, 104 tests passed** (covering all 10 required dates `23 Dec`–`3 Jan`, 3-second delay, indefinite persistence until close, independent dismissal, `SecurityError` resilience, transition boundaries, dev preview/simulation, responsive viewports, overlay conflict prevention, and unchanged regular hours in `Footer.tsx`).
- **Targeted ESLint** (`npx eslint src/lib/christmasOpeningHours.ts src/components/ChristmasOpeningHoursPopup.tsx src/components/ChristmasOpeningHoursPopup.test.tsx src/App.tsx`): **Passed** — **0 errors, 0 warnings**. *(Repo-wide `npm run lint` and `npm run typecheck` fail only on pre-existing issues in unrelated CMS/UI files: `DishGrid.tsx`, `Index.tsx`, `Menu.tsx`, etc.)*
- **`npm run build` (`vite build`)**: **Passed**.

---

## 9. Production Verification Results

- Verified `https://www.highspirits.au/` returns HTML + all JS/CSS chunks with **HTTP 200** and contains the festive popup implementation (`hs_christmas_hours_dec24_27_2026_dismissed` / `hs_new_year_hours_dec28_jan2_2027_dismissed`).
- Confirmed the deployed production bundle does not show either popup before `24 December 2026 00:00:00 AWST` because the production schedule gate is working as designed.

---

## 10. Remaining Limitations

- Automated live Chrome DevTools screenshot capture (`chrome_devtools` MCP) could not run on this workstation because Chrome remote debugging (`DevToolsActivePort`) is not enabled; responsive rendering was verified via jsdom + React Testing Library and CSS inspection.
- The updated `3000ms` delay, `:00` hour strings, backdrop behavior, and `?festiveDate=` dev simulation will take effect in production once pushed and deployed to Vercel.
