# Architecture — ShopDash (E-commerce Dashboard)

## 1. Request Flow

```mermaid
flowchart LR
  Browser["Next.js 15 Frontend (:3001)"] -->|"Bearer JWT + httpOnly refresh cookie"| CORS["CORS & cookie-parser (app.setup.ts)"]
  CORS --> Pipe["Global ValidationPipe (whitelist + transform)"]
  Pipe --> AuthGuard["JwtAuthGuard (Passport JWT)"]
  AuthGuard --> RolesGuard["RolesGuard (@Roles)"]
  RolesGuard --> Controller["Feature Controller"]
  Controller --> Service["Feature Service"]
  Service --> Prisma["PrismaService (SQLite)"]
  Service --> Uploads["Local Disk (./uploads)"]
  Service --> Mail["MailService (Nodemailer / Mailpit)"]
```

### Auth & Token Refresh Flow
1. `POST /auth/register` or `POST /auth/login` validates input, hashes/verifies password with `bcryptjs`, issues a **15m access JWT** (returned in JSON and kept in memory on the frontend) and a **7d refresh JWT** with a unique `jti`.
2. The refresh token is **SHA-256 digested and bcrypt-hashed** before saving in `User.refreshToken` (avoids bcrypt's 72-byte input limit) and sent to the browser in an `httpOnly`, `SameSite=Lax`, `Path=/auth` cookie (`Secure` in production).
3. On the frontend, `src/lib/api.ts` implements **single-flight refresh**: if multiple requests receive `401` at the same time, they all await one shared `refreshPromise` so rotating refresh tokens don't race each other.
4. `POST /auth/logout` clears both the DB hash and the cookie.

### Order & Inventory Flow
- **Checkout (`POST /orders/checkout`)** runs inside a single `prisma.$transaction`:
  1. Verifies cart is non-empty and every item is available (`deletedAt === null && isAvailable && stock > 0`).
  2. Groups items by `sellerId` so a multi-seller cart creates **one order per seller**.
  3. Performs an atomic conditional decrement (`updateMany` where `stock >= quantity`) so stock can never go negative.
  4. Snapshots `productName` and `priceAtPurchase` on `OrderItem` so edits or soft-deletes never alter past orders.
  5. Clears the customer's cart.
  6. **After commit**, sends confirmation email (customer), new order alert (seller), and low-stock warning if stock dropped below 10.
- **Status transitions (`PATCH /orders/:id/status`)**:
  - `PENDING` → `PROCESSING` | `CANCELLED`
  - `PROCESSING` → `SHIPPED` | `CANCELLED`
  - `SHIPPED` → `DELIVERED`
  - `DELIVERED` / `CANCELLED` → terminal states
- **Cancellation** (seller cancel or customer `PATCH /orders/:id/cancel` on `PENDING`) restores stock inside the transaction and emails the customer.

---

## 2. Database Schema (SQLite via Prisma)

| Model | Purpose | Key Rules |
| :--- | :--- | :--- |
| `User` | Sellers and customers | `email` unique, `password` bcrypt-hashed, `refreshToken` SHA-256+bcrypt hash, `role` (`SELLER` / `CUSTOMER`) |
| `Category` | Product categories | Unique `name` and URL `slug` |
| `Product` | Seller catalog items | Auto-generated unique `sku`, integer `priceIdr`, `stock`, `isAvailable` explicit flag, soft delete `deletedAt` |
| `ProductImage` | Multiple images per product (max 5) | Local `filename` inside `./uploads`, `sortOrder` |
| `CartItem` | Persistent customer cart | Unique `(userId, productId)` |
| `Order` | One order per seller per checkout | Unique `orderNumber`, `status`, integer `totalIdr`, `shippingAddress` |
| `OrderItem` | Purchased line items | Snapshots `productName` and `priceAtPurchase` |

---

## 3. Backend File-by-File Guide (`backend/`)

### Core & Setup
- `src/main.ts` — Loads `.env`, creates NestJS app, calls `configureApp(app)`, listens on `PORT`.
- `src/app.setup.ts` — Calls `validateRequiredEnv()`, enables `cookie-parser`, strict `CORS_ORIGIN` allowlist with `credentials: true`, and global `ValidationPipe`.
- `src/app.module.ts` — Root module registering `ScheduleModule.forRoot()`, `PrismaModule`, `MailModule`, `AuthModule`, `UploadModule`, `CategoriesModule`, `ProductsModule`, `CartModule`, `OrdersModule`, `DashboardModule`.
- `src/app.controller.ts` — `GET /health` liveness check.
- `src/prisma/prisma.module.ts`, `prisma.service.ts` — Global Prisma client with connect/disconnect lifecycle hooks.

### Common Helpers (`src/common/`)
- `constants.ts` — `ROLES` (`SELLER`, `CUSTOMER`).
- `env.util.ts` — `getRequiredEnv` & `validateRequiredEnv` (fails fast if JWT secrets are missing).
- `prisma-error.handler.ts` — Maps Prisma error codes (`P2002`→409, `P2025`→404, `P2003`/`P2004`→400) to HTTP exceptions.
- `sanitize.util.ts` — Strips HTML tags and control characters from DTO string inputs; trims/lowercases emails.
- `decorators/current-user.decorator.ts` — Extracts authenticated `req.user`.
- `decorators/roles.decorator.ts` — Attaches required roles metadata to handlers.
- `guards/roles.guard.ts` — Enforces `@Roles()` metadata (`403` on mismatch).

### Auth (`src/auth/`)
- `auth.constants.ts` — Cookie name and `httpOnly`/`SameSite`/`Path`/`Secure` options.
- `auth.service.ts` — Register, login, refresh rotation, logout, SHA-256+bcrypt token hashing.
- `auth.controller.ts` — `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`.
- `jwt.strategy.ts` & `jwt-auth.guard.ts` — Extracts Bearer JWT, verifies with `JWT_SECRET`, loads current user from DB.
- `dto/` — `register.dto.ts`, `login.dto.ts`, `jwt-payload.dto.ts`.

### Uploads (`src/upload/`)
- `image-upload.options.ts` — Multer `diskStorage`, MIME filter (`400`), 5 MB size cap (`413`), max 5 images, and magic-byte header verification (`detectImageMimeFromBytes`, `verifyUploadedImageContent`).
- `delete-files-on-error.interceptor.ts` — Deletes all files written by Multer if validation, magic-byte check, or DB write fails.
- `upload.controller.ts` — Public `GET /upload/:filename` with `basename`/`relative`/extension checks blocking path traversal and directory listing.

### Categories & Products (`src/categories/`, `src/products/`)
- `categories/` — Public `GET /categories` and `SELLER`-only `POST /categories`.
- `products/availability.util.ts` — Single source of truth: `available = deletedAt === null && isAvailable && stock > 0`.
- `products/products.service.ts` — SKU generator, CRUD, 5-image cap on `PATCH`, image deletion, soft delete (`deletedAt`), search/filter/sort (including `popular` = units sold in non-cancelled orders), pagination (max 50), and `updateStock` with low-stock email trigger (`< 10`).
- `products/products.controller.ts` — `GET /products`, `GET /products/mine`, `GET /products/:id`, `POST /products`, `PATCH /products/:id`, `PATCH /products/:id/stock`, `DELETE /products/:id/images/:imageId`, `DELETE /products/:id`.

### Cart & Orders (`src/cart/`, `src/orders/`)
- `cart/` — `CUSTOMER`-only persistent cart (`GET /cart`, `POST /cart/items`, `PATCH /cart/items/:productId`, `DELETE /cart/items/:productId`, `DELETE /cart`) with server-calculated totals and stock checks.
- `orders/orders.constants.ts` — `ORDER_STATUSES`, `VALID_STATUS_TRANSITIONS`, `ORDER_INCLUDE`.
- `orders/orders.service.ts` — Transactional checkout (split by seller), customer/seller filtered lists, ownership-checked detail, validated status updates, transactional stock restore on cancel, and post-commit email notifications.
- `orders/orders.controller.ts` — `POST /orders/checkout`, `GET /orders/my`, `GET /orders/seller`, `GET /orders/:id`, `PATCH /orders/:id/status`, `PATCH /orders/:id/cancel`.

### Dashboard & Mail (`src/dashboard/`, `src/mail/`)
- `dashboard/` — `SELLER`-only `GET /dashboard/summary`, `/trends?period=daily|weekly|monthly`, `/top-products`, `/low-stock`, `/status-breakdown`, and `POST /dashboard/reports/weekly`.
- `mail/mail.templates.ts` — HTML-escaped templates (order confirmation, new order alert, status update, low stock alert, weekly sales report) formatted in `Rp`.
- `mail/mail.service.ts` — Nodemailer SMTP transport; catches and logs errors so outages never fail orders.
- `mail/weekly-report.service.ts` — Builds weekly stats and sends via `@Cron(CronExpression.EVERY_WEEK)` or manual trigger.

### Seed & Tests
- `prisma/seed.ts` — Idempotent demo data: 2 sellers, 3 customers, 4 categories, 10 products with generated local PNG images, and 13 orders across all 5 statuses spanning the past ~3 months.
- `test/*.e2e-spec.ts` — 10 E2E suites covering auth, uploads, products/browse, cart, checkout, seller orders, customer orders, order emails, stock/low-stock alerts, dashboard/weekly report, and full end-to-end flow.
- `test/jest-cov.json` — Combined unit + E2E coverage configuration with 70% global thresholds.

---

## 4. Frontend File-by-File Guide (`frontend/src/`)

- `lib/types.ts` — Shared TypeScript interfaces (`AuthUser`, `Product`, `CartResponse`, `Order`, etc.).
- `lib/format.ts` — `formatIdr` (`Rp` formatting) and `getImageUrl`.
- `lib/api.ts` — Fetch wrapper with in-memory Bearer token and single-flight refresh on `401`.
- `contexts/AuthContext.tsx` — Restores session from `httpOnly` cookie on load; provides `login`, `register`, `logout`.
- `contexts/CartContext.tsx` — Syncs customer cart state with `/cart`.
- `components/` — `Navbar`, `ProtectedRoute`, `ProductCard`, `Pagination`, `StatusBadge`.
- `pages/index.tsx` — Customer browse/search/filter/sort/pagination storefront.
- `pages/products/[id].tsx` — Product detail, image gallery, and Add to Cart.
- `pages/auth/login.tsx`, `register.tsx` — Authentication forms.
- `pages/cart.tsx` — Cart management and checkout form.
- `pages/orders/index.tsx`, `[id].tsx` — Customer order history and pending order cancellation.
- `pages/seller/dashboard.tsx` — KPI cards, Recharts bar chart, top products, low-stock alerts, status breakdown, and `Send Weekly Report` button.
- `pages/seller/products/index.tsx`, `new.tsx`, `[id]/edit.tsx` — Product CRUD, inline stock editor, and availability toggle.
- `pages/seller/orders/index.tsx`, `[id].tsx` — Seller order list and status transition controls.
