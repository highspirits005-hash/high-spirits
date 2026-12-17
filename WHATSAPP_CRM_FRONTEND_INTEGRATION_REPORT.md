# High Spirits Website — WhatsApp Order Tracking CRM Integration Report

**Frontend Repository:** `C:\Users\pc\Desktop\highspirts\high-spirits`  
**Website:** `https://www.highspirits.au/`  
**CRM Backend:** `https://high-spirits-backend.vercel.app`  
**CRM Database:** `high_spirits_crm`  

---

## Overall Integration Status Summary

| Area | Classification | Summary |
|---|---|---|
| Existing checkout discovery | `COMPLETE` | Inspected Menu, CartContext, Cart, CartDrawer, and `crmApi.ts`. |
| Backend contract review | `COMPLETE` | Verified `POST /api/public/whatsapp-orders` contract in `high-spirits-backend`. |
| CRM helper (`src/lib/crmApi.ts`) | `COMPLETE` | Added typed `submitWhatsAppOrder`, timeout, idempotency helpers, and safe dev-only logging. |
| WhatsApp checkout integration (`src/components/Cart.tsx`) | `COMPLETE` | Preserved synchronous `wa.me/61420408809` handoff while dispatching non-blocking CRM tracking. |
| Idempotency & duplicate click protection | `COMPLETE` | Per-attempt `idempotencyKey` reuse on retries, fresh key on changed/new carts, and double-submit guards. |
| Automated tests & production build | `COMPLETE` | 5 test files / 92 tests pass (`vitest run`); `vite build` succeeds; 0 lint errors on changed files. |
| Live CORS & deployed backend endpoint | `BLOCKED BY BACKEND` | Local backend repo implements `/api/public/whatsapp-orders` + `localhost:8080` CORS, but `https://high-spirits-backend.vercel.app` currently returns `404` on `/api/public/whatsapp-orders` and `403` on `localhost:8080` CORS until redeployed. |
| Vercel frontend environment deployment | `PARTIALLY COMPLETE` | `.env.local` and `.env.example` are configured locally; Vercel frontend env (`VITE_CRM_API_BASE_URL`) + redeploy require manual verification/action. |

---

## 1. Existing Checkout Flow Discovered — `COMPLETE`

- **Framework**: Vite `5.4.19`, React `18.3.1`, TypeScript `5.8.3`, React Router `6.30.1`.
- **Menu & Cart Entry Points**:
  - `src/pages/Menu.tsx` renders menu items via `src/components/MenuUI/MenuCard.tsx` (using `src/lib/menuData.ts` when `USE_LOCAL_MENU = true`) and buffet seats via `src/components/MenuUI/BuffetSection.tsx` (`id: -1`, `Buffet — All You Can Eat`).
  - `src/context/CartContext.tsx` persists `CartItem[]` (`{ id, title, price, quantity, image? }`) in `localStorage` under `'cart'` and computes `totalItems` and `totalPrice` (`sum(price * quantity)`).
  - `src/components/MenuUI/CartDrawer.tsx` renders the mobile floating cart bar (`View Cart` sets `isOpen(true)`).
  - `src/components/Cart.tsx` (mounted globally in `src/App.tsx`) renders the cart `Sheet`, item quantity/remove controls, subtotal/total display, checkout form (`name` *, `phone` *, optional `email`, `address`, `notes`), and the **Place Order via WhatsApp** submit button.
- **WhatsApp Handoff**:
  - Destination number: `61420408809` (`https://wa.me/61420408809?text=...`).
  - Synchronous `window.open(whatsappUrl, '_blank')` inside `handleWhatsAppOrder`.
  - If popup succeeds: clears cart (`clearCart()`), closes sheet, and resets form state (`completeWhatsAppHandoff()`).
  - If popup is blocked (`window.open` returns `null`): keeps cart and details intact and displays an inline fallback `<a href={whatsappUrl}>Open WhatsApp with Your Order</a>`.
- **No Tax/Delivery/Discount Calculation in Checkout**: `Cart.tsx` computes only `totalPrice` (sum of `item.price * item.quantity`).

---

## 2. Files Modified & Created — `COMPLETE`

| File | Change |
|---|---|
| `src/lib/crmApi.ts` | Added `WHATSAPP_ORDER_TIMEOUT_MS`, `roundCurrency`, `WhatsAppOrderItemPayload`, `WhatsAppOrderPayload`, `WhatsAppOrderResult`, `SubmitWhatsAppOrderOptions`, `generateWhatsAppOrderIdempotencyKey`, and `submitWhatsAppOrder` targeting `POST ${CRM_API_BASE_URL}/api/public/whatsapp-orders`. |
| `src/components/Cart.tsx` | Integrated `submitWhatsAppOrder` inside `handleWhatsAppOrder` with synchronous `window.open`, per-attempt `idempotencyKey` management, double-click/duplicate-flight guards, and non-blocking CRM tracking. Preserved UI, validation, message text, and `61420408809`. |
| `src/lib/crmApi.test.ts` | Added 6 unit tests for `submitWhatsAppOrder` (201 creation, 200 replay, 409 conflict & non-PII logging, timeout abort, missing env guard, idempotency key & currency rounding). |
| `src/components/Cart.test.tsx` | Added 8 integration tests covering payload mapping, customer fields, totals/currency, source/channel, idempotency retries vs changed carts, rapid click protection, CRM failure/timeout fallback, exact WhatsApp message/number, cart state operations, and mobile `CartDrawer` handoff. |
| `src/test/regression.test.ts` | Updated the `Cart.tsx` regression assertion so `Cart.tsx` verifies `submitWhatsAppOrder` from `@/lib/crmApi`, `wa.me`, `61420408809`, and no Strapi/credential usage, while keeping `CartContext.tsx` (`localStorage`) and `CartDrawer.tsx` isolated from CRM. |

No backend files, Strapi integrations, `.env.local`, Contact/Walk-In flows, or visual styling were altered.

---

## 3. Exact Backend Endpoint Used — `COMPLETE` (Contract) / `BLOCKED BY BACKEND` (Live Deployment)

- **Endpoint**: `POST https://high-spirits-backend.vercel.app/api/public/whatsapp-orders`
- **Headers**:
  - `Content-Type: application/json`
  - `Idempotency-Key: <key>`
  - No `Authorization`, no API key, no `credentials: 'include'`.
- **Verified Backend Contract** (inspected read-only in `C:\Users\pc\Desktop\high-spirits-backend\src\app\api\public\whatsapp-orders\route.ts`, `src\lib\validations\order.ts`, `src\lib\public-api.ts`, and `src\lib\services\order-service.ts`):
  - Accepts `OPTIONS` preflight (`204`) and `POST` (`201` created, `200` with `duplicate: true` on idempotent replay).
  - Error statuses: `400` validation, `403` unapproved origin, `409` idempotency key reused with a different payload, `413` body > 16 KiB, `429` rate limit (5 requests / 10 min per IP), `500` server error.
- **Live Probe Status**: Non-destructive `OPTIONS https://high-spirits-backend.vercel.app/api/public/whatsapp-orders` currently returns `X-Matched-Path: /404` / `X-Next-Error-Status: 404` on Vercel, meaning the new backend route is not yet deployed to production.

---

## 4. Exact Request Payload Mapping — `COMPLETE`

| Frontend Source (`Cart.tsx` / `CartContext.tsx`) | Backend Field (`publicWhatsAppOrderSchema`) | Notes |
|---|---|---|
| Generated per checkout attempt | `idempotencyKey` | Also sent in `Idempotency-Key` header (`wao_<uuid>`). |
| `customerDetails.name.trim()` | `customerName` | Required in existing checkout form. |
| `customerDetails.email.trim()` | `customerEmail` | Optional; `""` when blank. |
| `customerDetails.phone.trim()` | `customerPhone` | Required in existing checkout form. |
| `customerDetails.address.trim()` | `deliveryAddress` | Optional; `""` when blank. |
| `customerDetails.notes.trim()` | `customerNotes` | Optional; `""` when blank. |
| `cart.map(...)` | `items` | Mapped array below. |
| `item.id` (integer, incl. `-1` for Buffet) | `items[].menuItemId` | `number \| null`. |
| `item.title.trim()` | `items[].itemName` | Exact cart item title. |
| `Math.max(1, Math.round(item.quantity \|\| 1))` | `items[].quantity` | Whole number >= 1. |
| `roundCurrency(item.price)` | `items[].unitPrice` | 2-decimal rounded snapshot. |
| `roundCurrency(unitPrice * quantity)` | `items[].lineTotal` | Matches backend `roundCurrency(unitPrice * quantity)`. |
| `roundCurrency(sum(items.lineTotal))` | `subtotal` | Matches `Cart.tsx` `totalPrice` without float drift. |
| `subtotal` | `total` | No invented tax, delivery, or discount fields. |
| Constant `'AUD'` | `currency` | Matches website AUD pricing & Bunbury WA location. |
| Constant `'website_menu'` | `source` | Required literal by backend contract. |
| Constant `'whatsapp'` | `orderingChannel` | Required literal by backend contract. |
| `getSourcePage() \|\| '/'` | `sourcePage` | Relative pathname only (e.g. `/menu`). |
| Constant `'61420408809'` | `whatsappDestination` | Existing restaurant WhatsApp number. |

Note: `CartItem` in `CartContext.tsx` does not currently collect per-item `variants` or per-item `specialInstructions`; the backend defaults these optional fields to `[]` and `null` respectively. Order-level notes map to `customerNotes`.

---

## 5. Idempotency Implementation — `COMPLETE`

- `generateWhatsAppOrderIdempotencyKey()` generates `wao_<crypto.randomUUID()>` (with a safe timestamp/random fallback), matching backend regex `/^[A-Za-z0-9._:-]{8,128}$/`.
- `Cart.tsx` stores `{ signature, key }` in `checkoutAttemptRef`, where `signature` is the canonical JSON of the order payload excluding `idempotencyKey`:
  - **Retries of the same attempt** (e.g. popup blocked or CRM failed, user clicks again without changing cart/customer): reuses the **same** `idempotencyKey` (both in JSON body and `Idempotency-Key` header).
  - **Changed cart or customer details**: `signature` changes, generating a **new** `idempotencyKey` (preventing `409 Conflict`).
  - **Completed handoff** (`completeWhatsAppHandoff()`): clears `checkoutAttemptRef` so a subsequent order—even with identical items—receives a fresh key.
- **Duplicate click guards**:
  - `handoffCompletedRef` blocks duplicate submit events in the same render frame after a successful `window.open`.
  - `inFlightCrmKeyRef` and `recordedCrmKeyRef` prevent duplicate concurrent or already-succeeded CRM `POST` calls for the same attempt.

---

## 6. WhatsApp Navigation Behaviour — `COMPLETE`

- `window.open(whatsappUrl, '_blank')` runs **synchronously** inside `handleWhatsAppOrder` directly from the user's submit gesture—never after `await`—preventing popup blockers.
- When `window.open` returns a window handle: `opener = null` is applied, cart/form reset (`completeWhatsAppHandoff()`), and `submitWhatsAppOrder(payload)` finishes independently in the background.
- When `window.open` is blocked (`null`): cart and customer inputs remain intact and the existing fallback link renders so the customer can open WhatsApp manually without losing their cart.

---

## 7. CRM Failure Fallback — `COMPLETE`

- `submitWhatsAppOrder` enforces an `8000ms` `AbortController` timeout (`WHATSAPP_ORDER_TIMEOUT_MS`), catches network/abort errors, and normalizes all `4xx`/`5xx`/timeout/missing-config responses without throwing.
- WhatsApp handoff never waits on or fails due to CRM errors, no blocking checkout error is shown, no automatic retry loop creates duplicates, and the cart is never cleared because of a CRM error.
- Diagnostics are logged via `console.warn` **only when `import.meta.env.DEV` is true**, without customer PII or cart contents.

---

## 8. CORS Verification — `BLOCKED BY BACKEND` (Live Vercel) / `COMPLETE` (Backend Repo)

- **Backend repo (`C:\Users\pc\Desktop\high-spirits-backend\src\lib\public-api.ts`)**: `PUBLIC_ALLOWED_ORIGINS` contains exact matches for `https://www.highspirits.au`, `https://highspirits.au`, `http://localhost:5173`, and `http://localhost:8080`, and `corsHeaders` allows `Content-Type, Idempotency-Key` with no wildcard (`*`) and no credentials.
- **Live Vercel (`https://high-spirits-backend.vercel.app`)**:
  - `OPTIONS /api/public/whatsapp-orders` currently returns `404` (`X-Matched-Path: /404`) — route not yet deployed.
  - `OPTIONS /api/public/contact` currently returns `204` for `https://www.highspirits.au` and `403` for `http://localhost:8080` — recent backend commits have not yet been deployed to Vercel.

---

## 9. Environment Configuration — `PARTIALLY COMPLETE`

- Local `.env.local` (gitignored via `*.local`) and `.env.example` contain:
  - `VITE_API_BASE_URL=https://admin.highspirits.au` (Strapi CMS — unchanged)
  - `VITE_CRM_API_BASE_URL=https://high-spirits-backend.vercel.app` (CRM API)
- Production build (`dist/assets/index-B5hngfgT.js`) embeds `https://high-spirits-backend.vercel.app` and `/api/public/whatsapp-orders`.
- **Manual Vercel action required**: Confirm `VITE_CRM_API_BASE_URL=https://high-spirits-backend.vercel.app` is set in the frontend Vercel project settings and trigger a production redeploy after deploying the backend.

---

## 10. Automated Test Results — `COMPLETE`

Executed `npm test` (`vitest run`) after final edits (CRM endpoint mocked; zero production records created):

- **`src/test/regression.test.ts`**: 29 passed
- **`src/lib/crmApi.test.ts`**: 25 passed
- **`src/components/Cart.test.tsx`**: 8 passed
- **`src/components/WalkInPopup.test.tsx`**: 14 passed
- **`src/pages/Contact.test.tsx`**: 16 passed
- **Total**: **5 test files passed, 92 tests passed**

Targeted ESLint on all touched/created files (`npx eslint src/lib/crmApi.ts src/components/Cart.tsx src/lib/crmApi.test.ts src/components/Cart.test.tsx src/test/regression.test.ts`): **0 errors, 0 warnings** (`exit 0`).

Repo-wide checks (pre-existing issues in unrelated CMS/UI files only):
- `npm run typecheck`: exited `2` due to 3 pre-existing errors in `src/components/DishGrid.tsx:42` and `src/pages/Index.tsx:373-374` (0 errors in CRM/Cart files).
- `npm run lint`: exited `1` due to 56 pre-existing errors and 10 warnings in unrelated files (`DishGrid.tsx`, `IngredientsShowcase.tsx`, `MenuUI/*`, `ShareButtons.tsx`, `menuData.ts`, `BlogDetail.tsx`, `Blogs.tsx`, `Events.tsx`, `Gallery.tsx`, `Index.tsx`, `Menu.tsx`, `ui/*`, `CartContext.tsx`).

---

## 11. Build Results — `COMPLETE`

- **`npm run build` (`vite build`)**: **Passed** in `8.16s` (`2163` modules transformed, `dist/assets/index-B5hngfgT.js` 343.88 kB).
- Verified `dist/assets/index-B5hngfgT.js` contains `https://high-spirits-backend.vercel.app` and `/api/public/whatsapp-orders`.

---

## 12. Remaining Backend Dependencies — `BLOCKED BY BACKEND`

1. Deploy the `high-spirits-backend` changes (which implement `POST /api/public/whatsapp-orders`, `Idempotency-Key` CORS header support, and `http://localhost:8080` in `PUBLIC_ALLOWED_ORIGINS`) to `https://high-spirits-backend.vercel.app`.
2. Verify `OPTIONS https://high-spirits-backend.vercel.app/api/public/whatsapp-orders` returns `204` with `Access-Control-Allow-Origin` for `https://www.highspirits.au` and `http://localhost:8080`.
3. Ensure `VITE_CRM_API_BASE_URL=https://high-spirits-backend.vercel.app` is set in the frontend Vercel project and redeploy the frontend.

---

## 13. Manual Testing Instructions (Post-Backend Deployment)

1. Start local frontend (`npm run dev` on `http://localhost:8080`) with `.env.local` configured.
2. Open `/menu`, add at least one menu dish (and optionally Buffet), open the Cart drawer, click **Checkout**, and enter customer details (`Name`, `Phone`, optional `Email`, `Address`, `Notes`).
3. Open Browser DevTools → **Network** tab, then click **Place Order via WhatsApp**:
   - Confirm a new tab opens immediately to `https://wa.me/61420408809?text=...` with the exact formatted order message.
   - Confirm `POST https://high-spirits-backend.vercel.app/api/public/whatsapp-orders` returns HTTP `201` with `{ success: true, orderId, orderReference, status: "whatsapp_handoff_initiated" }`, and the request includes `Idempotency-Key` and no cookies/`Authorization`.
   - Confirm the order appears in the CRM Orders dashboard linked to the customer.
4. **Failure fallback check**: Temporarily block `high-spirits-backend.vercel.app` in DevTools Network request blocking and repeat step 3—confirm WhatsApp still opens synchronously without any blocking UI error.
5. **Mobile check**: Resize viewport `< 640px`, tap **View Cart** on the bottom bar, proceed to checkout, and verify the same WhatsApp + CRM handoff.
