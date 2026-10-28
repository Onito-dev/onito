# Onito Shop

Onito is a Persian, RTL storefront and crowdfunding experience for board games,
pre-orders, installment payments, publisher profiles, and card-sleeve guidance.

## Monorepo layout (npm workspaces)

The storefront stays at the repo root and is not rewritten. The management
infrastructure lives next to it as independent apps:

```text
.                      ← EXISTING STORE (Next.js 16, untouched)
docs/                  ← architecture.md + schema.sql (PostgreSQL design)
apps/backend/          ← NestJS (Modular Monolith, Fastify adapter) + Prisma
apps/admin-panel/      ← Next.js RTL admin app (dashboard, products, orders, CRM) on :3001
apps/publisher-panel/  ← Next.js RTL publisher app (own stats, orders, receipt verify, approvals) on :3002
packages/shared-types/ ← zod schemas shared across apps
packages/api-client/   ← typed fetch client for the backend
```

Design docs: [`docs/architecture.md`](docs/architecture.md) and
[`docs/schema.sql`](docs/schema.sql). Backend env template:
[`apps/backend/.env.example`](apps/backend/.env.example).

```bash
npm install                 # installs all workspaces
npm run db:local            # OPTIONAL portable PostgreSQL (see below) — prints DATABASE_URL
npm run db:generate         # generate Prisma client
cd apps/backend && npx prisma migrate deploy   # create the tables
npm run db:seed             # roles, permissions, super admin
npm run db:seed:demo        # realistic demo data (publishers, products, customers, orders)
npm run db:seed:store       # storefront catalog payloads
cd apps/backend && PORT=4000 node dist/main.js   # NestJS API on :4000 (after npm run build:backend)
npm run dev -w apps/admin-panel      # admin panel on :3001
npm run dev -w apps/publisher-panel  # publisher panel on :3002
PORT=3000 npm run dev                # storefront on :3000
npm run typecheck:all       # every workspace
npm run ci                  # prisma + typecheck:all + backend build (what CI runs)
```

> Pass `PORT` explicitly: an inherited `PORT` (some shells export `PORT=0`) wins
> over `.env`, and Next.js would then pick a random port for the storefront.

## Database configuration

The PostgreSQL address lives **only in environment variables** — there is no
database bundled with the repo. Set `DATABASE_URL` in the env file for your
environment:

| Environment | Env file | Template |
|---|---|---|
| Local backend dev | `apps/backend/.env` | `apps/backend/.env.example` |
| Docker/Coolify stack | `.env` next to `docker-compose.yaml` | `.env.docker.example` |

Copy the template, fill in `DATABASE_URL` (and the JWT/cookie secrets), and
run `npx prisma migrate deploy` once against that database before starting
the backend.

### Local database (no Docker, no installer)

`npm run db:local` runs a portable PostgreSQL entirely inside the repo: it
downloads the Postgres binaries into `.local-pg-tool/` on first use, keeps the
data in `.local-pgdata/`, starts it on port `55432` and prints the exact
`DATABASE_URL` to paste into `apps/backend/.env`:

```bash
npm run db:local            # start (initdb on the first run), prints DATABASE_URL:
#   postgresql://postgres:postgres@127.0.0.1:55432/onito   ← paste into apps/backend/.env
npm run db:local -- --stop  # stop   (--status, --reset)
```

Both directories are gitignored and the Postgres binaries are **not** a repo
dependency, so CI and non-Windows machines never download them. Override the
port/user/database with `LOCAL_PG_PORT`, `LOCAL_PG_USER`, `LOCAL_PG_PASSWORD`
and `LOCAL_PG_DB`.

> Requires **Node.js ≥ 20.9** (Node 22 LTS recommended). The repo uses npm
> workspaces, so run `npm install` from the root.

## Stack

- **Next.js (App Router)** with React and TypeScript
- **Tailwind CSS v4** via PostCSS
- Next.js Route Handlers under `app/api/**` call the NestJS backend through
  `src/lib/backend-proxy.ts` (server-side, so the browser never sees the backend
  URL or the auth token); the public catalog endpoints are cached in-process with
  stale-while-revalidate semantics
- `src/data/mockData.ts` fixtures are the source for `prisma/seed.store.ts`,
  which publishes the storefront catalog into the backend `payload` columns; the
  running storefront reads the backend through `/api/*`, and there is no Supabase
  persistence anywhere in the storefront any more

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and point the proxies at your backend
   (`BACKEND_URL` for the server-side `/api/*` handlers, and
   `NEXT_PUBLIC_API_URL` for client components):

   ```bash
   cp .env.example .env.local
   ```

3. Start the application:

   ```bash
   npm run dev
   ```

   The app listens on `0.0.0.0:3000` for local and sandbox previews.

4. Validate a production build:

   ```bash
   npm run lint
   npm run build
   ```

## API routes

The previous Express endpoints are now native Next.js handlers under `app/api`
that proxy the backend:

- catalog — `/api/games`, `/api/games/[slug]`, `/api/campaigns`,
  `/api/campaigns/[slug]`, `/api/vendors`, `/api/vendors/[id]`
- identity — `/api/auth/login|register|logout|refresh|request-otp`, `/api/auth/me`,
  `/api/me/addresses`
- commerce — `/api/orders`, `/api/orders/[id]`, `/api/orders/[id]/upload-receipt`,
  `/api/orders/[id]/verify-receipt`, `/api/installments/[id]/pay`,
  `/api/installments/[id]/verify`, `/api/payment-plans`, `/api/wallet`,
  `/api/coupons/validate`, `/api/shipping/methods/public`
- ops — `/api/health`

`/api/installments/[id]/verify` is the staff receipt-verification proxy used by
the storefront admin view; it forwards the caller's token, so the backend decides
whether the request is allowed (`payments.verify`).

## Checks

```bash
npm run typecheck        # storefront (tsc --noEmit)
npm run typecheck:all    # every workspace, or: npm run ci -> prisma + types + backend build
npm run build:backend    # nest build
```

`.github/workflows/ci.yml` runs those checks (plus the storefront and both panel
builds) on every push to `main` and on every pull request.

Service logs and health endpoints are described in [`docs/operations.md`](docs/operations.md).
For separate Coolify applications, see [`docs/deploy-coolify.md`](docs/deploy-coolify.md).

## Visual theme

The storefront keeps its original dark graphite surfaces. Only the former
orange/amber accent states now use **light lime and green**. The reusable theme
configuration in `src/context/ThemeContext.tsx` follows the same palette.

## App Router pages

The storefront now has real Next.js routes for `/`, `/kickstarter`,
`/kickstarter/[slug]`, `/shop`, `/shop/[slug]`, `/vendors`,
`/vendors/[slug]`, `/profile`, `/orders`, `/admin`, and `/checkout`.
The legacy `/games` and `/games/[slug]` URLs are also supported.

The `/music` hub was removed: the ambient-music page was incomplete and is
gone from the routes, navigation, home hub grid and footer until it is rebuilt.
