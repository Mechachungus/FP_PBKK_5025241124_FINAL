# Demo Recording Guide — ShopDash (E-commerce Dashboard)

> **Important PDF rule:** Your face must stay visible via webcam for the **entire** video (picture-in-picture or side-by-side layout).

---

## 1. Pre-Recording Checklist

### Reset & Seed Database
```powershell
cd "C:\Users\Melvan\Downloads\FP_PBKK_5025241124_FINAL\backend"
pnpm prisma migrate deploy
pnpm prisma generate
pnpm prisma:seed
```

### Services to Start (3 separate terminals)
1. **Mailpit** (email catcher, optional for offline fallback demo):
   ```powershell
   C:\tools\mailpit\mailpit.exe
   ```
   Web UI: `http://localhost:8025` (SMTP: `localhost:1025`).
2. **Backend API:**
   ```powershell
   cd backend
   pnpm start:dev
   ```
   API: `http://localhost:3000` (health check: `http://localhost:3000/health`).
3. **Frontend App:**
   ```powershell
   cd frontend
   pnpm dev
   ```
   App: `http://localhost:3001`.

### Browser Profiles & Tabs
- **Profile A (Seller):** open `http://localhost:3001/auth/login`
- **Profile B (Customer / Incognito):** open `http://localhost:3001`
- **Tab 3:** Mailpit inbox `http://localhost:8025`
- **Tab 4:** DevTools Network tab open (to demonstrate JWT header, `httpOnly` cookie, `401`, `403`, `400`, `413`, and CORS headers)

### Seeded Accounts (Password: `Password123`)
- **Seller 1:** `seller1@shopdash.local` (Nusantara Tech)
- **Seller 2:** `seller2@shopdash.local` (Karya Living)
- **Customer 1:** `andi@shopdash.local` (Andi Pratama)
- **Customer 2:** `budi@shopdash.local` (Budi Santoso)

### Test Files Prepared in Advance
- **Valid images:** 1–2 small `.png` and `.jpg` files (< 5 MB)
- **Wrong type:** `notes.txt` (plain text)
- **Spoofed image:** `fake.png` (rename a `.txt` file containing text to `.png`)
- **Oversized image:** `huge.png` (> 5 MB)

### OBS Studio Setup
- Display Capture (1080p) + **Video Capture Device (webcam)** pinned in bottom-right corner on **every** scene.
- Verify microphone level before recording.
- Increase VS Code font size (`Ctrl+=`) when showing code.

---

## 2. Scene List (Recording Order)

### Scene 1 — Introduction & Architecture Overview (~1 min)
- **Covers:** Overview, stack choice, deliverables
- **Show:** `README.md` and `docs/ARCHITECTURE.md`
- **Say:** Introduce ShopDash (Advanced E-commerce Dashboard), NestJS 11 + Prisma 6 + SQLite + Next.js 15 Pages Router + Bootstrap 5 + Recharts, and note how it builds on H04–H09 patterns.

### Scene 2 — Registration, Password Hashing & Login (~2 min)
- **Covers:** Auth, validation, bcrypt hashing, short-lived JWT + `httpOnly` refresh cookie
- **Steps:**
  1. On `http://localhost:3001/auth/register`, try submitting a weak password (e.g. `weak`) → show validation error (`400`).
  2. Register a new **Customer** account with a valid strong password (e.g. `DemoPass123`).
  3. Open DevTools → **Network** → `POST /auth/register`: show `access_token` in JSON and `Set-Cookie: refresh_token=...; HttpOnly; SameSite=Lax; Path=/auth`.
  4. Show `dev.db` (`users` table) to prove `password` and `refreshToken` are both hashed (never plain text).
  5. Open DevTools → **Application → Cookies** and **Local Storage**: point out that no token is stored in `localStorage`.
- **Open & explain:** `backend/src/auth/auth.service.ts` (`register`, `login`, `digestToken`, `saveRefreshTokenHash`) and `backend/src/auth/auth.controller.ts`.

### Scene 3 — Token Refresh, Logout, 401/403 & CORS (~1.5 min)
- **Covers:** Rotating refresh token, logout revocation, RBAC, CORS credentials
- **Steps:**
  1. Refresh the browser page (`F5`) → show `POST /auth/refresh` in Network tab restores the session silently using the `httpOnly` cookie.
  2. Try navigating to `http://localhost:3001/seller/products` as a Customer → redirected away.
  3. Call `GET http://localhost:3000/dashboard/summary` without a token → `401 Unauthorized`; with a Customer token → `403 Forbidden`.
  4. Check response headers on `GET /health` with `Origin: http://localhost:3001` → `Access-Control-Allow-Origin: http://localhost:3001` and `Access-Control-Allow-Credentials: true`.
  5. Click **Logout** → show `POST /auth/logout` clears cookie and DB `refreshToken`.
- **Open & explain:** `backend/src/app.setup.ts` (`configureApp`), `frontend/src/lib/api.ts` (`refreshAccessToken` single-flight `refreshPromise`), `backend/src/common/guards/roles.guard.ts`.

### Scene 4 — User Story 1: Seller Creates Product & Multi-Image Uploads (~2 min)
- **Covers:** US1, auto-generated SKU, multi-image upload, type/content/size validation (`400`, `413`), cleanup
- **Starting state:** Logged in as `seller1@shopdash.local` (Profile A).
- **Steps:**
  1. Click **+ New Product** (`/seller/products/new`).
  2. Create a product (e.g. `Demo Webcam`, price `450000`, stock `12`, category `Electronics`) with **2 valid images** (`.png` + `.jpg`) → click **Create Product**.
  3. Confirm it appears on `/seller/products` with an auto-generated SKU (`SKU-ELE-2026-...`).
  4. **Failure case 1 (wrong type / spoofed content):** Try uploading `notes.txt` or `fake.png` → show `400` error message and note magic-byte check.
  5. **Failure case 2 (oversized):** Try uploading `huge.png` (> 5 MB) → show `413` error.
- **Open & explain:** `backend/src/upload/image-upload.options.ts` (`detectImageMimeFromBytes`, `verifyUploadedImageContent`), `backend/src/upload/delete-files-on-error.interceptor.ts`, `backend/src/products/products.service.ts` (`generateSku`).

### Scene 5 — User Story 2: Customer Browse, Search, Filter, Sort & Pagination (~1.5 min)
- **Covers:** US2
- **Starting state:** Profile B on `http://localhost:3001`.
- **Steps:**
  1. Search `wireless` → click **Go**.
  2. Filter **Category** = `Electronics`, **Min Rp** / **Max Rp**, **Availability** = `Available Only`.
  3. Switch **Sort By**: `Newest` → `Price: Low to High` → `Price: High to Low` → `Most Popular`.
  4. Click **View Details** on a product → inspect multi-image gallery, SKU, and `Rp` price.
- **Open & explain:** `backend/src/products/products.service.ts` (`findAllPublic` including `popular` aggregation) and `backend/src/products/availability.util.ts`.

### Scene 6 — User Story 3 & 4: Cart & Multi-Seller Transactional Checkout (~2 min)
- **Covers:** US3, US4, multi-seller order split, transactional stock decrement, order confirmation & new order emails
- **Starting state:** Profile B logged in as `andi@shopdash.local`.
- **Steps:**
  1. Open a product from **Nusantara Tech** (Seller 1) → set Quantity → click **Add to Cart**.
  2. Open a product from **Karya Living** (Seller 2) → click **Add to Cart**.
  3. Click **Cart** in the navbar (`/cart`). Test `+` / `-` quantity buttons and verify total updates.
  4. Enter a shipping address (≥ 10 chars) → click **Place Order**.
  5. Show the success alert displaying **two separate order numbers** (one per seller) and that the cart is now empty.
  6. Switch to **Mailpit** (`http://localhost:8025`) → show **Order Confirmation** (to `andi@shopdash.local`) and **New Order Received** (to both sellers).
- **Open & explain:** `backend/src/orders/orders.service.ts` (`checkout` — `$transaction`, seller grouping, atomic conditional `stock >= quantity` decrement, price snapshot, post-commit emails).

### Scene 7 — User Story 5: Seller Order Management & Status Transitions (~1.5 min)
- **Covers:** US5, status transition rules, status update emails
- **Starting state:** Profile A (`seller1@shopdash.local`).
- **Steps:**
  1. Click **Orders** (`/seller/orders`). Filter by `Status` = `PENDING`.
  2. Click **Manage** on Andi's new order (`/seller/orders/[id]`).
  3. Click **Mark as PROCESSING** → **Mark as SHIPPED** → **Mark as DELIVERED**.
  4. Note that once `DELIVERED`, no further status buttons are available (terminal state).
  5. Check **Mailpit** → show status update emails sent to `andi@shopdash.local`.
- **Open & explain:** `backend/src/orders/orders.constants.ts` (`VALID_STATUS_TRANSITIONS`) and `orders.service.ts` (`updateStatus`).

### Scene 8 — User Story 6 & 9 (Customer): Order History & Cancel Pending Order (~1.5 min)
- **Covers:** US6, US9 (customer cancel + stock restoration)
- **Starting state:** Profile B (`andi@shopdash.local`).
- **Steps:**
  1. Click **My Orders** (`/orders`). Test **Status** and **From Date / To Date** filters.
  2. Open a `PENDING` order (`/orders/[id]`) → click **Cancel Order** and confirm.
  3. Verify status flips to `CANCELLED`, stock is restored, and the cancel email appears in Mailpit.
  4. Open the `DELIVERED` order from Scene 7 → show no **Cancel Order** button is displayed.
- **Open & explain:** `backend/src/orders/orders.service.ts` (`cancelOrder`).

### Scene 9 — User Story 8 & 9 (Seller): Inventory Controls, Low Stock Alert & Soft Delete (~1.5 min)
- **Covers:** US8, US9 (seller edit/soft delete), low-stock email
- **Starting state:** Profile A (`seller1@shopdash.local`) on `/seller/products`.
- **Steps:**
  1. Change stock of `Demo Webcam` to `5` → click **Save** → show low-stock warning badge and banner.
  2. Check **Mailpit** → show **Low Stock Alert** email.
  3. Click **Mark Out** → verify status becomes `Hidden` (and unavailable on `/`). Click **Enable** to restore.
  4. Click **Edit** on a product → update price/name → click **Save Changes**.
  5. Click **Delete** on `Demo Webcam` → confirm soft delete; show historical orders remain intact.
- **Open & explain:** `backend/src/products/products.service.ts` (`updateStock`, `softDelete`).

### Scene 10 — User Story 7 & 10: Seller Dashboard & Weekly Sales Report (~1.5 min)
- **Covers:** US7, US10 (weekly report email, cron + manual trigger)
- **Starting state:** Profile A (`seller1@shopdash.local`) on `/seller/dashboard`.
- **Steps:**
  1. Show KPI cards (**Today**, **Last 7 Days**, **Last 30 Days**).
  2. Click **Daily** / **Weekly** / **Monthly** on the **Sales Trend** bar chart (Recharts).
  3. Point out **Top-Selling Products**, **Low Stock Alerts (< 10)**, and **Order Statuses**.
  4. Click **Send Weekly Report** → confirm success alert → open **Mailpit** and show the **Weekly Sales Report** email.
  5. *(Optional failure case)* Stop Mailpit, place an order, and confirm the order still succeeds cleanly while the backend logs a warning.
- **Open & explain:** `backend/src/dashboard/dashboard.service.ts` and `backend/src/mail/weekly-report.service.ts`.

### Scene 11 — Automated Tests & Coverage Report (~1 min)
- **Covers:** Jest + Supertest + `@nestjs/testing`, ≥70% coverage (unit + E2E)
- **Command:**
  ```powershell
  cd backend
  pnpm test:cov
  ```
- **Show:** 19/19 suites passed, 74/74 tests passed, and coverage table (~97% statements/lines, ~85% branches, 98% functions). Mention why `src/main.ts` is excluded (documented in `README.md`).

### Scene 12 — Closing: Design Decisions & Limitations (~1 min)
- **Mention:**
  - Why SQLite + Next.js 15 Pages Router + Bootstrap 5 (continuity with H04–H09).
  - Why IDR prices are stored as integers (no floating-point rounding bugs).
  - Why refresh tokens are SHA-256 digested before bcrypt (avoids bcrypt's 72-byte limit).
  - Current limitation: local disk uploads (single server) and no payment gateway integration (order placement simulates checkout).

---

## 3. PDF Requirement → Scene Mapping

| PDF Requirement | Scene | Status |
| :--- | :--- | :--- |
| User Registration + validation + bcrypt | Scene 2 | Covered |
| JWT Login + short-lived access + rotating refresh token | Scene 2, 3 | Covered |
| RBAC Guards (`401` / `403`) | Scene 3 | Covered |
| CORS, ValidationPipe, sanitization, XSS/SQLi protection | Scene 2, 3, 4 | Covered |
| Local file upload, type/size checks (`400`/`413`) | Scene 4 | Covered |
| E2E Testing + ≥70% coverage (`pnpm test:cov`) | Scene 11 | Covered |
| US1: Seller creates products + images + auto SKU | Scene 4 | Covered |
| US2: Browse, search, filter, sort, paginate | Scene 5 | Covered |
| US3: Shopping cart | Scene 6 | Covered |
| US4: Checkout + shipping address + order number + statuses | Scene 6 | Covered |
| US5: Seller views & updates orders | Scene 7 | Covered |
| US6: Customer order history + filters + pagination | Scene 8 | Covered |
| US7: Seller dashboard (KPIs, charts, top, low stock, breakdown) | Scene 10 | Covered |
| US8: Stock updates, out of stock, low-stock alert (< 10) | Scene 9 | Covered |
| US9: Edit/delete own products; cancel pending orders | Scene 8, 9 | Covered |
| US10: All 5 email notification types | Scenes 6, 7, 8, 9, 10 | Covered |
| Webcam visible for ENTIRE video | OBS setup | Check before recording |

---

## 4. Likely Lecturer Questions & Short Answers

### Auth & Security
1. **Why hash the refresh token with SHA-256 before bcrypt?** — bcrypt only reads the first 72 bytes, so two long JWTs sharing the same header/payload prefix can compare equal. Hashing with SHA-256 first ensures the full token (including `jti` and signature) is verified. (`auth.service.ts → digestToken`)
2. **Why `httpOnly` cookie instead of `localStorage`?** — JavaScript cannot read an `httpOnly` cookie, protecting the long-lived refresh token from XSS. The short-lived access token stays in memory only. (`auth.constants.ts`, `frontend/src/lib/api.ts`)
3. **What happens if two API calls get `401` at the same time?** — Both share one `refreshPromise` (single-flight refresh) so only one `POST /auth/refresh` request fires and the rotating token isn't invalidated by a race. (`frontend/src/lib/api.ts → refreshAccessToken`)
4. **Why can't you use `origin: '*'` with `credentials: true`?** — Browsers reject cookies on wildcard CORS responses; `app.setup.ts` uses an explicit allowlist from `CORS_ORIGIN`.

### Products & Uploads
1. **How do you stop someone from renaming a `.exe` or `.php` file to `.png`?** — `verifyUploadedImageContent` reads the file's magic bytes (PNG/JPEG/GIF/WebP header) after Multer saves it and rejects mismatches with `400`. (`image-upload.options.ts`)
2. **What happens to already-saved files if validation or Prisma fails?** — `DeleteFilesOnErrorInterceptor` catches the error with RxJS `catchError` and unlinks every file in `req.files`. (`delete-files-on-error.interceptor.ts`)
3. **How do you prevent path traversal on `GET /upload/:filename`?** — Checks `basename(filename) === filename`, rejects `..`/`/`/`\`, validates extension against `EXT_TO_MIME`, verifies `relative(uploadsRoot, filePath)` stays inside `./uploads`, and exposes no listing route. (`upload.controller.ts`)
4. **Why soft delete instead of hard delete?** — Setting `deletedAt` hides the product from the storefront while preserving foreign keys for historical `OrderItem` rows. (`products.service.ts → softDelete`)

### Cart, Orders & Stock
1. **How do you guarantee stock never goes negative?** — Checkout runs inside `prisma.$transaction` and uses `updateMany` with `where: { stock: { gte: item.quantity } }`. If `count !== 1`, it throws and rolls back the entire transaction. (`orders.service.ts → checkout`)
2. **How are multi-seller carts handled?** — Cart items are grouped by `sellerId` inside checkout, creating one `Order` per seller so each seller controls only their own order status. (`orders.service.ts → checkout`)
3. **Why snapshot `priceAtPurchase` and `productName`?** — So later price edits or product soft-deletes never alter past receipts or dashboard revenue. (`schema.prisma → OrderItem`)

### Email, Dashboard & Testing
1. **What if Mailpit / SMTP is down during checkout?** — Emails are sent **after** the transaction commits, and `MailService.sendMail` catches and logs errors without throwing. (`mail.service.ts`, `orders.service.ts`)
2. **How is the weekly report both scheduled and demoable?** — `WeeklyReportService.handleScheduledWeeklyReports` uses `@Cron(CronExpression.EVERY_WEEK)`, and `POST /dashboard/reports/weekly` triggers `sendWeeklyReportForSeller` on demand for the logged-in seller.
3. **Does `pnpm test:cov` include E2E tests?** — Yes, `backend/test/jest-cov.json` sets `testRegex` to match both `src/**/*.spec.ts` and `test/*.e2e-spec.ts` against a separate `test.db`.

---

## 5. YouTube Upload Steps
1. Export your OBS recording (`.mp4`, 1080p, webcam clearly visible throughout).
2. Upload to YouTube Studio and set visibility to **Unlisted**.
3. Copy the video URL and put it in `youtube.link` (Piece 21).
4. Verify the link opens in an **Incognito / Private** browser window.
