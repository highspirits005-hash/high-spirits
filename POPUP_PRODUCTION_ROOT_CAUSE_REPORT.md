# High Spirits — Production Festive Popup Root-Cause & Update Report

**Website:** https://www.highspirits.au/  
**Repository:** `C:\Users\pc\Desktop\highspirts\high-spirits`  
**Date:** 21 December 2026  

---

## 1. Root Cause of Production Non-Visibility & Start Date Update

Live HTTP and production JS bundle inspection of `https://www.highspirits.au/` (`assets/index-eDQdW0gM.js`, `Last-Modified: Mon, 21 Dec 2026 06:07:45 GMT`, commit `6d05019` on `feature/anniversary-popup`) confirmed that the festive popup system was **not broken by mounting, CSS/z-index, JavaScript exceptions, storage suppression, or stale deployment caches**:

- The deployed build gated the Christmas popup to begin on **24 December 2026 (00:00:00 AWST)** (`Date.UTC(2026,11,23,16,0,0,0)`), so on **21 December 2026** `getScheduledFestiveStage(new Date())` intentionally returned `null`.
- Additionally, `?festivePreview` and `?festiveDate` query-parameter strings remained in the minified production bundle (even though `isDevPreviewEnvironment()` compiled to `false` / `() => !1`) because `options.devPreview ?? isDevPreviewEnvironment()` blocked Rollup dead-code elimination.
- Per the follow-up requirement, the Christmas stage start date has been updated to **21 December 2026 (00:00:00 AWST)** so it displays immediately in production from **21–27 December 2026 inclusive** (`Australia/Perth`), automatically transitions to the **New Year** popup from **28 December 2026 – 2 January 2027 inclusive**, and expires completely after **2 January 2027**.

---

## 2. Updated Schedule & Dismissal Configuration

- **Venue Timezone:** `Australia/Perth` (`AWST`, fixed UTC+08:00)
- **Christmas Popup (`christmas`):**
  - **Window:** `2026-12-21T00:00:00+08:00` (`Date.UTC(2026, 11, 20, 16, 0, 0, 0)`) through `2026-12-27T23:59:59.999+08:00`
  - **Dismissal Key:** `hs_christmas_hours_dec21_27_2026_dismissed`
- **New Year Popup (`new_year`):**
  - **Window:** `2026-12-28T00:00:00+08:00` (`Date.UTC(2026, 11, 27, 16, 0, 0, 0)`) through `2027-01-02T23:59:59.999+08:00`
  - **Expiry:** `2027-01-03T00:00:00+08:00` (`Date.UTC(2027, 0, 2, 16, 0, 0, 0)`)
  - **Dismissal Key:** `hs_new_year_hours_dec28_jan2_2027_dismissed`
- **Behaviour Preserved:** 3-second (`3000ms`) display delay, stays open indefinitely across scroll/interaction until manually closed (`X` / `Continue` / `Escape`), independent stage dismissal, and non-stacking guard when `WalkInPopup` or `Cart` is open.

---

## 3. Files Modified

No backend files, regular website opening hours (`Footer.tsx`, `Contact.tsx`), Strapi integrations, CRM APIs, or `.env*` files were modified:

1. [`src/lib/christmasOpeningHours.ts`](file:///C:/Users/pc/Desktop/highspirts/high-spirits/src/lib/christmasOpeningHours.ts)
   - Updated `CHRISTMAS_POPUP_START_MS` to `Date.UTC(2026, 11, 20, 16, 0, 0, 0)` (`21 Dec 2026 00:00:00 AWST`).
   - Updated `FESTIVE_DISMISS_KEYS.christmas` to `'hs_christmas_hours_dec21_27_2026_dismissed'`.
   - Added static `if (import.meta.env.PROD)` guards in `isDevPreviewEnvironment`, `getFestivePreviewQueryMode`, `getSimulatedFestiveDate`, and `resolveFestivePopupStage` so Rollup strips all dev-preview/query-parameter helpers from production builds.
2. [`src/components/ChristmasOpeningHoursPopup.tsx`](file:///C:/Users/pc/Desktop/highspirts/high-spirits/src/components/ChristmasOpeningHoursPopup.tsx)
   - Guarded `effectiveDevPreview` with `import.meta.env.PROD ? false : ...` for production tree-shaking and updated component documentation comment (`21–27 December 2026`).
3. [`src/components/ChristmasOpeningHoursPopup.test.tsx`](file:///C:/Users/pc/Desktop/highspirts/high-spirits/src/components/ChristmasOpeningHoursPopup.test.tsx)
   - Updated boundary assertions to test pre-start (`20 Dec 2026`), every Christmas day (`21–27 Dec 2026`), New Year transition (`28 Dec 2026 – 2 Jan 2027`), post-expiry (`3 Jan 2027`), UTC boundary ticks, 3s delay, manual close, independent dismissal, and `devPreview` exclusion in production.
4. [`POPUP_PRODUCTION_ROOT_CAUSE_REPORT.md`](file:///C:/Users/pc/Desktop/highspirts/high-spirits/POPUP_PRODUCTION_ROOT_CAUSE_REPORT.md)
   - Documented pre-push root cause, bundle inspection evidence, local build verification, and live Chromium test results.

---

## 4. Tests, Lint, Typecheck, Build, and Real Chromium Results

| Check | Command / Target | Exit Code | Result Summary |
|---|---|---|---|
| **Vitest Suite** | `npm test` (`vitest run`) | `0` | **6 files passed, 104 tests passed (0 failed, 0 skipped)**: `regression.test.ts` (29), `crmApi.test.ts` (25), `Cart.test.tsx` (8), `WalkInPopup.test.tsx` (14), `Contact.test.tsx` (16), `ChristmasOpeningHoursPopup.test.tsx` (12). |
| **Targeted ESLint** | `npx eslint src/lib/christmasOpeningHours.ts src/components/ChristmasOpeningHoursPopup.tsx src/components/ChristmasOpeningHoursPopup.test.tsx src/App.tsx` | `0` | **0 errors, 0 warnings.** |
| **TypeScript Check** | `npm run typecheck` | `2` | **0 errors** in popup files. Pre-existing unrelated errors remain in `src/components/DishGrid.tsx(42,36)` and `src/pages/Index.tsx(373,39; 374,86)`. |
| **Repo ESLint** | `npm run lint` | `1` | **0 errors** in popup files. Pre-existing `56` errors / `10` warnings remain in unrelated files (`DishGrid.tsx`, `IngredientsShowcase.tsx`, `MenuUI/*`, `ShareButtons.tsx`, `ui/*`, contexts, `menuData.ts`, pages). |
| **Production Build** | `npm run build` | `0` | Built cleanly in `7.66s` (`dist/assets/index-CMXKE1yn.js`, `358.50 kB`, gzip `95.65 kB`). |
| **Production Bundle Audit** | `Select-String` on `dist/assets/index-CMXKE1yn.js` | `0` | Verified `Date.UTC(2026,11,20,16,0,0,0)`, `hs_christmas_hours_dec21_27_2026_dismissed`, and `hs_new_year_hours_dec28_jan2_2027_dismissed` are present, while `festivePreview` and `festiveDate` are completely stripped. |
| **Headless Chromium E2E & Responsive CDP** | `verify_popups_cdp.mjs` against `localhost:8080` & `vite preview` (`localhost:4173`) | `0` | **All assertions passed (`1m37s`):** 3s delay; scroll/6.5s indefinite visibility; manual `X` close & spring unmount; Dec 21 dismissal persistence + independent Dec 28 NY open; all 13 simulated dates (`20 Dec 2026 .. 3 Jan 2027`); portrait & landscape layouts across all 10 widths (`320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920`) with zero horizontal/vertical overflow and visible clickable close button; local `vite preview` production bundle auto-opens Christmas on 21 Dec while ignoring `?festivePreview`/`?festiveDate`. |

---

## 5. GitHub & Deployment Status Note

- Live `https://www.highspirits.au/` prior to pushing served `feature/anniversary-popup` (`6d05019`, start date 24 Dec).
- With the 21 Dec start date and bundle tree-shaking fix committed and pushed to `origin/feature/anniversary-popup`, any deployment tracking `feature/anniversary-popup` will automatically display the Christmas popup on `21–27 Dec 2026` AWST (or if production deploys from `main`, merge `feature/anniversary-popup` into `main` as needed).
