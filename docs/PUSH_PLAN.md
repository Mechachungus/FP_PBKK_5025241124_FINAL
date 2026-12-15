# Push plan

One piece = one feature that works, has passing tests, and gets one commit. Do them in order. File names for unbuilt pieces come from `PLAN.md`; the real files may differ slightly (extra DTOs, for example).

Already done: setup and auth, products and uploads, browse and search, and their frontend pages.

Short paths: `be/` = `backend/src/`, `fe/` = `frontend/src/`, `test/` = `backend/test/`.

## Cart and orders

| # | Files | Check before pushing | Commit message |
|---|---|---|---|
| 1 | `frontend/package.json`, lockfile | Upgrade Next.js to a patched version; frontend builds and login works | Upgrade Next.js for security fix |
| 2 | `be/cart/` (module, controller, service, DTOs), `be/app.module.ts`, `test/cart.e2e-spec.ts` | Add, change quantity, remove; cannot exceed stock | Add cart API |
| 3 | `fe/contexts/CartContext.tsx`, `fe/pages/cart.tsx`, `fe/pages/products/[id].tsx`, `fe/components/Navbar.tsx` | Cart works in the browser, total is correct | Add cart page |
| 4 | `be/orders/` (module, service, controller, checkout DTO), `test/checkout.e2e-spec.ts` | One order per seller; not enough stock rolls everything back | Add transactional checkout |
| 5 | checkout form in `fe/pages/cart.tsx` | Order is created and cart empties | Add checkout form |
| 6 | `be/orders/` (seller list, detail, status), `test/orders-seller.e2e-spec.ts` | Invalid status change is rejected; other seller gets 403 | Add seller order management |
| 7 | `fe/pages/seller/orders/index.tsx`, `fe/pages/seller/orders/[id].tsx`, `fe/components/StatusBadge.tsx` | Seller can move an order to delivered | Add seller order pages |
| 8 | `be/orders/` (history, filters, cancel), `test/orders-customer.e2e-spec.ts` | Only pending orders cancel; stock is restored | Add order history and cancellation |
| 9 | `fe/pages/orders/index.tsx`, `fe/pages/orders/[id].tsx` | Filters and pagination work | Add customer order pages |

## Emails

| # | Files | Check before pushing | Commit message |
|---|---|---|---|
| 10 | `be/mail/` (module, service, templates), `.env.example`, `README.md` (Mailpit setup) | Test mail appears in Mailpit | Add mail service |
| 11 | calls from `be/orders/`, mail tests | Confirmation, new order, and status emails arrive; order succeeds with Mailpit off | Send order emails |

## Inventory and dashboard

| # | Files | Check before pushing | Commit message |
|---|---|---|---|
| 12 | `be/products/` (stock endpoint, low-stock email), tests | Stock below 10 sends an alert | Add stock updates and low-stock alerts |
| 13 | `fe/pages/seller/products/index.tsx` | Quick stock update and out-of-stock toggle work | Add inventory controls |
| 14 | `be/dashboard/` (module, controller, service), tests | Numbers match orders you can count by hand | Add seller dashboard API |
| 15 | `fe/pages/seller/dashboard.tsx`, `frontend/package.json` (Recharts) | Cards, chart, top products, low stock, statuses show | Add seller dashboard page |
| 16 | `be/mail/weekly-report.service.ts`, report endpoint, dashboard button, tests | Button sends the report to Mailpit | Add weekly sales report |

## Finishing

| # | Files | Check before pushing | Commit message |
|---|---|---|---|
| 17 | `backend/prisma/seed.ts`, `backend/package.json` | Fresh database seeds cleanly | Add demo seed data |
| 18 | missing tests only | `pnpm test:cov` passes, every threshold at least 70% | Fill test coverage gaps |
| 19 | `README.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md` | A fresh clone runs by following the README | Add documentation |
| 20 | `docs/DEMO_GUIDE.md` | Every step tried against the running app | Add demo guide |
| 21 | `youtube.link` | Link opens in a private window | Add video link |
