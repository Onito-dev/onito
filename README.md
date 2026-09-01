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
apps/publisher-panel/  ← Next.js RTL publisher app (own stats, orders + receipt verify, settlements) on :3002
packages/shared-types/ ← zod schemas shared across apps
packages/api-client/   ← typed fetch client for the backend
```

Design docs: [`docs/architecture.md`](docs/architecture.md) and
[`docs/schema.sql`](docs/schema.sql). Backend env template:
[`apps/backend/.env.example`](apps/backend/.env.example).

```bash
npm install                 # installs all workspaces
npm run db:generate         # generate Prisma client
npm run db:seed:demo        # realistic demo data (publishers, products, customers, orders)
npm run dev:backend         # NestJS API on :4000
npm run dev -w apps/admin-panel      # admin panel on :3001
npm run dev -w apps/publisher-panel  # publisher panel on :3002
npm run typecheck:backend   # backend type check
npm run build:backend       # nest build
```

## Local PostgreSQL without Docker

No Docker? The repo ships `embedded-postgres` (devDependency) with the
PostgreSQL binaries, so you can run a local server without installing anything:

```bash
npm run db:local:start   # boots PostgreSQL on 127.0.0.1:15432 (UTF-8), creates the `onito` db
npm run db:local:stop    # stops it again
```

The data lives in `.local-pgdata/` (gitignored) and survives restarts. The
backend's `apps/backend/.env` already points at
`postgresql://onito:onito@localhost:15432/onito`, so after starting it you can
run the usual `npm run db:migrate -- onito_init`, `npm run db:seed`, and
`npm run db:seed:demo`.

> Requires **Node.js ≥ 20.9** (Node 22 LTS recommended). The repo uses npm
> workspaces, so run `npm install` from the root.

## Stack

- **Next.js (App Router)** with React and TypeScript
- **Tailwind CSS v4** via PostCSS
- Next.js Route Handlers for the catalog, checkout, wallet, SSO, and Supabase APIs
- Supabase is optional; when its server-side environment variables are not set,
  the API uses the included mock catalog and in-memory order fallback.

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and set server-side Supabase credentials only
   when persistence is required:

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

The previous Express endpoints are now native Next.js handlers under `app/api`.
Examples: `/api/games`, `/api/campaigns`, `/api/orders`,
`/api/supabase/status`, and `/api/v1/auth/sso/wp-token`.

## Visual theme

The storefront keeps its original dark graphite surfaces. Only the former
orange/amber accent states now use **light lime and green**. The reusable theme
configuration in `src/context/ThemeContext.tsx` follows the same palette.

## App Router pages

The storefront now has real Next.js routes for `/`, `/kickstarter`,
`/kickstarter/[slug]`, `/shop`, `/shop/[slug]`, `/vendors`,
`/vendors/[slug]`, `/profile`, `/orders`, `/admin`, `/music`, and `/checkout`.
The legacy `/games` and `/games/[slug]` URLs are also supported.
