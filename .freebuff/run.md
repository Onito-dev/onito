# Preview runbook

## Reproduce artifacts

- Use the existing checkout at the workspace root (the store stays at the root).
- Install dependencies with `npm install` (npm workspaces install `apps/*` and `packages/*`).
- Copy `.env.example` → `.env.local` when local environment config is needed; copy private `.env.local` from the main checkout without committing secrets.
- Backend needs `apps/backend/.env` with `DATABASE_URL`; copy `apps/backend/.env.example` → `apps/backend/.env` and fill `DATABASE_URL` before running `npm run db:generate`.
- Generate the Prisma client: `npm run db:generate` (or `npx prisma generate --schema apps/backend/prisma/schema.prisma`).

## Run the servers

- Store: `npm run dev` (prefers port 3000; passes `-p` when busy). On this machine Next 16 may pick a random high port (e.g. 11133) even when 3000 is free — read the actual port from the server log (`Local: http://localhost:<port>`) and confirm HTTP 200 before registering the preview. The store proxies **auth** (`/api/auth/*`), **orders** (`/api/orders*`) and the whole **catalog** (`/api/games`, `/api/vendors`, `/api/campaigns` + detail routes) to the backend on port 4000. `/profile` shows an **OTP login/register form** (phone → 6-digit code). In dev (`NODE_ENV=development`, no `SMS_API_BASE_URL`) the backend returns `devCode`, which the form auto-fills; with `SMS_API_BASE_URL`+`SMS_API_TOKEN`+`SMS_PATTERN_CODE` set, OTPs go out via the pattern-SMS API (`POST {base}/api/send`, `sending_type=pattern`). Checkout requires login (guests see a prompt + link to `/profile`).
- Backend: `npm run dev:backend` (port 4000; `nest start --watch`). Verify `/api/health` returns 200.
- Admin panel: `npm run dev -w apps/admin-panel` (port 3001). Needs the backend on port 4000 (set `NEXT_PUBLIC_API_URL` in `apps/admin-panel/.env.local` to override). Login with a seeded admin account after running migrations + seed.
- Publisher panel: `npm run dev -w apps/publisher-panel` (port 3002). Same backend dependency; `NEXT_PUBLIC_API_URL` in `apps/publisher-panel/.env.local`. Login with the demo publisher account (phone `09130000000` / `Demo-1234`).

## Database (PostgreSQL)

**Ports 5432 and 5433 are in a Windows-reserved range (5341–5540) and cannot bind** — always use port **15432**.

Docker may be unavailable on this old Windows 10 box. The repo has an embedded
PostgreSQL fallback (binaries ship inside `embedded-postgres`):

```bash
npm run db:local:start   # boots PostgreSQL 18 on 127.0.0.1:15432 (UTF-8) + creates the `onito` db
npm run db:local:stop
```

Data persists in `.local-pgdata/` (gitignored). The cluster is forced to
`--encoding=UTF8`; without that, initdb picks the OS ANSI codepage (WIN1256 on
Persian Windows) and Persian text fails with error 22P05.

`apps/backend/.env` is already created with `DATABASE_URL="postgresql://onito:onito@localhost:15432/onito"` (copy `.env.example` if missing and adapt the port).

Node: the system `node` was v15.8.0 — far too old (no `node:` prefix, fails on
fastify/next). A portable **Node 22 LTS** lives at `D:\tools\nodejs-v22` and
was added to the user PATH (`HKCU\Environment\Path`), so new terminals resolve
`node`/`npm` to it. PATH for the current shell must be refreshed or prefixed.
3. Migration + seed:
   ```bash
   npm run db:generate
   npm run db:migrate -- onito_init   # creates tables
   npm run db:seed                    # 9 roles, 37 permissions, super admin
   ```
4. Seed credentials: phone `09120000000` / password `Onito-Admin-1234` (overridable via `SEED_ADMIN_PHONE` / `SEED_ADMIN_PASSWORD`).
5. Optional — realistic demo data (publishers, products, customers, orders, campaign, settlements) for the admin panel:
   ```bash
   npm run db:seed:demo
   ```
   Idempotent; wipes only the demo scope on re-run. Sample logins: customer `09121111111` / `Demo-1234`, publisher `09130000000` / `Demo-1234` (member of ایران گیمز — sees only its own products/orders/settlements).
6. Boot the backend (`node dist/main.js` from `apps/backend`, port 4000) and exercise `/v1/auth/*`, `/v1/products`, etc.
7. Publish the storefront catalog into the backend (vendors→publishers, games→products, campaigns→campaigns, rich store shapes stored in a `payload` JSONB column):
   ```bash
   cd apps/backend && npx tsx prisma/seed.store.ts
   ```
   Idempotent (upsert by slug). Requires the `add_storefront_payload` migration. Public endpoints: `GET /api/v1/catalog/products|publishers|campaigns` (+ `/:slug`) — they merge `payload` over the normalized columns and return only records that carry a payload (demo/admin records stay out of the storefront).

## Workspace layout

- Store lives at the repo root and is intentionally untouched by the new infra.
- `apps/backend` — NestJS (Modular Monolith) on Fastify adapter + Prisma (independent, deployable).
- `apps/admin-panel` — Next.js RTL admin app (login, dashboard, products, orders) talking to the backend via `@onito/api-client`; independent build/deploy.
- `apps/publisher-panel` — Next.js RTL publisher app (port 3002): own dashboard stats, own products/orders (server-enforced publisher isolation), a dedicated **`/receipts` queue** (`GET /v1/orders/receipts/pending`) with inline verify/reject (same `POST /v1/orders/:id/receipt/verify` endpoint, scoped to own products), order detail with the same actions, own settlements. Login with the seeded publisher account.
- `packages/shared-types` — zod schemas shared across apps.
- `packages/api-client` — typed fetch client for the backend.
