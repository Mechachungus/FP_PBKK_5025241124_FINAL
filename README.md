# ShopDash — E-commerce Dashboard (FP PBKK)

Individual Framework Programming final project — **Advanced: E-commerce Dashboard**.

## Stack
- **Backend:** NestJS 11, Prisma 6, SQLite, TypeScript, pnpm
- **Auth:** Short-lived JWT access token (`Authorization: Bearer`) + rotating SHA-256 + bcrypt-hashed refresh token in an `httpOnly` cookie
- **Uploads:** Multer local disk storage (`backend/uploads/`) with magic-byte content validation and path-traversal protection
- **Email & Scheduling:** Nodemailer (Mailpit in local dev) + `@nestjs/schedule` (`@Cron`) + manual seller-only trigger
- **Frontend:** Next.js 15 (`15.5.31`, Pages Router), React 19, Bootstrap 5, Recharts
- **Testing:** Jest 30, Supertest 7, `@nestjs/testing` (19 suites, 74 tests, 97%+ statement coverage)

## Clean-Clone Setup

### 1. Clone the repository
```powershell
git clone https://github.com/Mechachungus/FP_PBKK_5025241124_FINAL.git
cd FP_PBKK_5025241124_FINAL
```

### 2. Backend setup
```powershell
cd backend
Copy-Item .env.example .env
```
Edit `backend/.env` and set strong random values for `JWT_SECRET` and `JWT_REFRESH_SECRET` (the server refuses to start if either is missing or blank).

```powershell
pnpm install --frozen-lockfile
pnpm prisma migrate deploy
pnpm prisma generate
pnpm prisma:seed
pnpm build
pnpm test:cov
```

### 3. Frontend setup
Open a second terminal:
```powershell
cd frontend
Copy-Item .env.example .env.local
pnpm install --frozen-lockfile
pnpm build
```

### 4. Local email catcher (Mailpit on Windows, no Docker)
1. Download `mailpit-windows-amd64.zip` from https://github.com/axllent/mailpit/releases.
2. Extract `mailpit.exe` to a folder (for example, `C:\tools\mailpit\`).
3. Run `C:\tools\mailpit\mailpit.exe` in a separate terminal.
4. SMTP listens on `localhost:1025` (matches `backend/.env.example`) and the web inbox is at `http://localhost:8025`.

Email failures are caught and logged so Mailpit being offline never breaks checkout, order status updates, or stock updates.

### 5. Run the app
- **Backend:** `cd backend && pnpm start:dev` → `http://localhost:3000` (health check: `GET /health`)
- **Frontend:** `cd frontend && pnpm dev` → `http://localhost:3001`

## Seeded Demo Accounts
Password for all accounts: `Password123`

| Role | Email | Name |
| :--- | :--- | :--- |
| `SELLER` | `seller1@shopdash.local` | Nusantara Tech |
| `SELLER` | `seller2@shopdash.local` | Karya Living |
| `CUSTOMER` | `andi@shopdash.local` | Andi Pratama |
| `CUSTOMER` | `budi@shopdash.local` | Budi Santoso |
| `CUSTOMER` | `citra@shopdash.local` | Citra Dewi |

## Testing & Coverage
`pnpm test:cov` runs both unit tests (`src/**/*.spec.ts`) and E2E tests (`test/*.e2e-spec.ts`) against a separate SQLite test database (`backend/test.db`) using [backend/test/jest-cov.json](backend/test/jest-cov.json).

Global coverage thresholds are enforced at **70%** for statements, branches, functions, and lines.

**Why `src/main.ts` is excluded from coverage:** `main.ts` only loads `.env`, creates the NestJS application, calls `configureApp(app)`, and starts `app.listen`. All middleware, CORS, `cookie-parser`, environment validation, and global `ValidationPipe` logic lives in `src/app.setup.ts`, which is executed and covered by E2E tests.

## Documentation
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Request flow, modules, schema, and file-by-file guide
- [docs/PLAN.md](docs/PLAN.md) — Initial plan and decisions
- [docs/PUSH_PLAN.md](docs/PUSH_PLAN.md) — Piece-by-piece commit plan
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) — Video recording walkthrough *(added in Piece 20)*
