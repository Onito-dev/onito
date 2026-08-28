# Onito — Project Status & Agent Guide

> Written for future agents (AI or human) that pick up this repository.
> Companion docs: [`docs/architecture.md`](architecture.md) (design + phases),
> [`docs/schema.sql`](schema.sql) (PostgreSQL DDL), [`README.md`](../README.md),
> [`../.freebuff/run.md`](../.freebuff/run.md) (machine-specific runbook).
> Last updated: **2026-08-28**.

---

## 1. What this project is

**Onito** is a Persian, RTL board-game **storefront + crowdfunding** platform
(pre-orders, installments, publisher profiles, card-sleeve guidance). The
long-term goal (per `architecture.md`) is a production-grade management
ecosystem built **around** an existing storefront that is never rewritten.

The storefront is at the **repo root** (Next.js 16, App Router, Tailwind v4).
The management infrastructure lives in `apps/` and `packages/` as independent
npm-workspace packages.

---

## 2. Monorepo layout

| Path | What it is | Port |
|---|---|---|
| `.` (root) | **Storefront** — Next.js 16, React 19, App Router; business data comes from the main backend and only the anonymous cart is local | 3000 |
| `apps/backend` | **NestJS 11 modular monolith on Fastify 5** + Prisma + PostgreSQL. All domains are in-process modules sharing one `PrismaService`. | 4000 |
| `apps/admin-panel` | Next.js RTL admin app (login, dashboard, products, campaigns, orders, payments, **inventory**, customers, publishers) | 3001 |
| `apps/publisher-panel` | Next.js RTL publisher app (own dashboard, receipts queue + reviewed-receipts archive, products, orders, settlements) | 3002 |
| `packages/shared-types` | **zod** schemas + TS types shared across apps (single source of truth for request/response shapes) | — |
| `packages/api-client` | typed fetch client for the backend (`createClient({ baseUrl, getAccessToken, onUnauthorized })`) | — |
| `docs/` | `architecture.md` (design, phases, RBAC matrix), `schema.sql`, this file | — |
| `scripts/` | local PostgreSQL helpers plus smoke tests: campaigns/payments, installments, coupons, inventory, shipping, notifications, publisher receipts, pricing security, order mapping, and storefront wiring | — |

Rules: apps never import each other's UI; only `shared-*` packages cross app
boundaries; frontends only reach the DB through the backend API.

---

## 3. Backend module map (as of 2026-08-27)

**Implemented (controllers + services):**

| Module | Routes (all under `/api/v1`) | Notes |
|---|---|---|
| `health` | `GET /api/health` | liveness |
| `auth` | `/auth/login`, `/auth/register`, `/auth/request-otp`, `/auth/refresh`, `/auth/logout` | password OR OTP; JWT access+refresh; dev OTP returned as `devCode` |
| `me` | `GET /me` | current user + roles/permissions/publisherId |
| `users` / `roles` | `GET /users`, `GET /roles` | `users_roles.read` |
| `products` | CRUD `/products` | publisher isolation on list/update |
| `catalog` | `GET /catalog/products|publishers|campaigns(/:slug)` | **public** storefront shapes merged from `payload` JSONB column; only payload-bearing rows are served |
| `publishers` | CRUD `/publishers` | |
| `customers` | `GET /customers`, `GET/PATCH /customers/:id` | CRM tags/notes |
| `payment-plans` | `GET /payment-plans` | public read for checkout |
| `orders` | `GET /orders`, `POST /orders`, `GET /orders/my`, `GET /orders/receipts/pending`, `GET /orders/receipts/reviewed`, `GET /orders/:id`, `POST /orders/:id/receipt`, `POST /orders/:id/receipt/verify` | publisher isolation; card-to-card receipt flow; reviewed receipts are archived (approve/reject/refund history with reviewer name) and stay auditable from the publisher panel's archive tab |
| `payments` | `GET /payments`, `GET /payments/:id`, `POST /payments/:id/refund` | **built 2026-08-27**; publisher isolation; refund only on `succeeded` |
| `campaigns` | `GET /campaigns`, `GET /campaigns/:id`, `POST /campaigns`, `PATCH /campaigns/:id`, `POST /campaigns/:id/publish`, `DELETE /campaigns/:id` | **built 2026-08-27**; nested tiers/stretchGoals/updates/faqs; publisher isolation; DELETE = soft cancel |
| `installments` | `GET /installments`, `GET /installments/overdue`, `GET /installments/:id`, `POST /installments/:id/pay`, `POST /installments/:id/verify` | **built 2026-08-27**; installments auto-generated at order time from per-line `installmentPlanId` (last part absorbs remainder); customer pay via receipt → under_review; verify (`payments.verify`) recomputes order `paymentStatus` (paid only when all paid); lazy overdue detection (pending + dueAt < now → overdue); customer/publisher/staff isolation. **Interest model (2026-08-27):** `interestRatePercent` is a **monthly** rate — simple interest over the whole term (principal × monthlyRate% × installmentCount) — plus an optional `fixedFeeToman` charged on every installment; both may be combined or zero (e.g. 3-plan 0%, 6-plan 4%/month, 12-plan 2%/month + 30 000 toman flat) |
| `coupons` | `GET /coupons`, `GET /coupons/:id`, `POST /coupons`, `PATCH /coupons/:id`, `DELETE /coupons/:id` | **built 2026-08-27**; percentage/fixed with min-purchase, max-discount, usage limit, date range and product/category/customer/campaign restrictions; `DELETE` = soft deactivate; **applied server-side at order time** (`applyToOrder` increments usageCount atomically inside the order transaction — the client never decides the discount) |
| `inventory` | `GET /inventory`, `GET /inventory/transactions`, `GET /inventory/:productId`, `POST /inventory/:productId/adjust` | **built 2026-08-27**; product-centric stock list (every non-archived product, current/reserved/available, sorted by availability asc), `lowStock`/`outOfStock` filters, transaction feed (`productId`/`kind` filters), adjust by signed quantity (never negative; creates the inventory row on first add; optional `minimumStock` update in the same call); every adjust writes an `inventory_transaction` + audit log; admin only (`inventory.read`/`inventory.adjust`). Admin panel page at `/inventory` with inline adjust form |
| `shipping` | `GET /shipping/methods`, `GET /shipping/methods/public`, `GET/POST/PATCH/DELETE /shipping/methods/:id`, `GET /shipping/shipments`, `GET /shipping/shipments/:id`, `PATCH /shipping/shipments/:id` | **built 2026-08-27**; method CRUD (soft delete = deactivate; admin only `shipping.*`), unauthenticated public method list for checkout (active only, cheapest first), shipment list/get with publisher isolation (publisher sees only shipments of orders containing their own products), `PATCH` sets tracking number + moves status (pending → shipped → in_transit → delivered / returned), stamps `shippedAt`/`deliveredAt`, syncs the parent order `orderStatus` (shipped/delivered) and writes an order timeline event. **Order integration:** `POST /orders` accepts `shippingMethodId` — the fee is read server-side from the active method (client-sent `shippingFeeToman` is ignored) and the shipment record is created inside the order transaction |
| `notifications` | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all` | **built 2026-08-27**; per-user in-app notifications (rows are keyed by `userId`, so customers, publisher members and staff each see only their own — no extra permission slug); list (unread-first, `isRead` filter), unread badge count, mark-one-read (owner only, others get 404), mark-all-read. **Event wiring** via `NotificationsService.notifyForOrder(orderId, { toPublishers | toCustomer, type, titleFa, bodyFa, entityKind })`: new order + receipt upload → the order's publisher members; receipt verify, installment verify, refund, shipment shipped/delivered → the customer (shipping notification includes the tracking number) |
| `settlements` | `GET /settlements`, `GET /settlements/:id` | publisher isolation |
| `reports` | `GET /reports/dashboard` | publisher-scoped stats |

**All backend modules are now implemented.** No placeholders remain — every
`@Module({})` in `app.module.ts` has a controller + service.

`app.module.ts` imports all of them; placeholders are marked in comments.

---

## 4. What was done in the 2026-08-27 session

1. **Built the `campaigns` backend module** — full CRUD + publish + cancel with
   tier/stretch-goal/update/faq nesting, publisher isolation, audit logging,
   mass-assignment whitelist (no touching `publisherId`/`productId` after create).
2. **Built the `payments` backend module** — list/get/refund with publisher
   isolation (orders containing the publisher's own products) and audit logging.
3. **Added zod body schemas** in `packages/shared-types`
   (`createCampaignBodySchema`, `updateCampaignBodySchema`, tier/stretchGoal/
   update/faq body schemas).
4. **Extended `packages/api-client`** — `campaigns.update/publish/remove`,
   `payments.get/refund`; typed with the new schemas.
5. **Fixed an api-client bug** that broke every body-less POST/DELETE: the client
   always sent `Content-Type: application/json`, and Fastify rejects an empty
   body with that header (`Body cannot be empty…`). Now the header is only set
   when a body exists.
6. **Built admin-panel pages** for the new modules: `/campaigns` (list + publish),
   `/campaigns/new` (create form with publisher/product selects, dynamic tiers
   and FAQs), `/campaigns/[id]` (detail with tiers/stretch goals/FAQs/updates),
   `/payments` (list + refund), `/payments/[id]` (detail). Sidebar updated.
7. **Built the `installments` backend module** — per-line `payment_installments`
   generated inside the order transaction from `installmentPlanId` (interest
   from the plan applied, last installment absorbs the remainder), list/overdue/
   get, customer pay via card-to-card receipt (→ under_review), finance/publisher
   verify (→ paid, order `paymentStatus` recomputed to partially_paid/paid),
   lazy overdue detection. `OrdersService` now injects `InstallmentsService`;
   the storefront proxy passes `selectedInstallmentPlanId` through.
8. **Built the `coupons` backend module** — CRUD + restrictions + server-side
   application: `OrdersService.create` now validates the coupon inside the order
   transaction (`CouponsService.applyToOrder` checks activity/date/min-purchase/
   usage limit/restrictions, computes the discount, increments usageCount
   atomically). Client-sent `discountToman` is ignored when a coupon code is
   present.
9. **Fixed a real auth bug** surfaced by the tests: JWT `iat` has second
   granularity, so two logins for the same user within one second produced an
   identical refresh token and collided on the unique `token_hash` column
   (P2002, HTTP 500). Added `jti: randomUUID()` to the refresh-token payload.
10. **Environment setup on this machine** (see §6) — portable Node 22, local
    PostgreSQL without Docker, repaired a broken `npm install`.
11. **End-to-end smoke tests** — `scripts/test-campaigns-payments.mjs` (16
    checks), `scripts/test-installments.mjs` (20 checks — now incl. monthly
    interest + flat-fee plans), `scripts/test-coupons.mjs` (16 checks),
    `scripts/test-inventory.mjs` (24 checks), `scripts/test-shipping.mjs`
    (34 checks), `scripts/test-notifications.mjs` (24 checks),
    `scripts/test-publisher-receipts.mjs` (16 checks),
    `scripts/test-pricing-security.mjs` (13 checks). All pass; test artifacts
    self-clean. 5 concurrent same-second logins now produce 5 unique tokens
    (no collision).
12. **Built the `inventory` backend module** — product-centric stock list with
    `lowStock`/`outOfStock` filters, transaction feed, signed-quantity adjust
    (never negative, optional `minimumStock`), inventory transaction + audit
    logging, admin-only permissions. **Built the admin `/inventory` page** with
    search, status filter, and an inline adjust form; verified in the browser
    (adjust +10 took «کارکاسون» out of low-stock, −10 restored the demo data).
    Note: `InventoryTransaction.product` relates to `Inventory`, not `Product`,
    so the transaction feed reads product titles two levels deep
    (`include: { product: { include: { product: … } } }`).
13. **Built the `shipping` backend module** — method CRUD (admin) + public
    checkout list (no auth, active only) + shipment list/get/update with
    publisher isolation. `PATCH` on a shipment sets the tracking number and
    advances the status pipeline, stamping `shippedAt`/`deliveredAt` and
    syncing the parent order's `orderStatus` with a timeline event. **Order
    integration:** `OrdersService.create` accepts `shippingMethodId`; the fee
    is resolved server-side inside the order transaction
    (`ShippingService.feeForMethod` — client-sent `shippingFeeToman` ignored)
    and the shipment row is created with the order. Added `shipping.*`
    permissions to the seed (`shipping.read` also on `warehouse_manager`,
    `sales_manager` and `publisher` — the publisher's scope is service-level
    isolation). Storefront proxy passes `shippingMethodId` through.
    `scripts/test-shipping.mjs` — 34 checks, all green.
14. **Built the `notifications` backend module** — the last placeholder.
    Own-only list / unread-count / mark-read / read-all, and event wiring
    through `NotificationsService.notifyForOrder`: new order + receipt upload
    notify the order's publisher members; receipt verify / installment verify /
    refund / shipment status notify the customer (shipment notice carries the
    tracking number). `scripts/test-notifications.mjs` — 26 checks, all green.
    **All backend modules are now implemented.**
15. **Interest on installments** — `PaymentPlan.fixedFeeToman` column added;
    `interestRatePercent` redefined as a **monthly** simple-interest rate over
    the whole term; a flat fee can be added per installment. `test-installments.mjs`
    now also verifies 6×4%/mo (= ×1.24) and 12×(2%/mo + 30k flat) totals.
16. **Verified publisher receipt review** — publishers already had
    `payments.verify` + service-level isolation; added
    `scripts/test-publisher-receipts.mjs` (16 checks): publisher sees its own
    receipt in the pending queue, approves it (order → processing), rejects its
    own with a reason, and gets 403 / hidden rows for another publisher's order.
17. **Raised the Fastify rate limit** from 100 → 600 req/min per IP — three
    panels + storefront + the test suites all share one dev machine; 100 was
    too tight (tests were hitting 429s).
18. **SECURITY: server-side order pricing** (critical fix). `POST /orders` no
    longer trusts the client for prices, titles or discounts: the request body
    only carries `{ productId, quantity, campaignId?, campaignTierId?,
    installmentPlanId? }` (schema updated accordingly — `titleFa`,
    `unitPriceToman`, `discountToman` were removed). The service resolves unit
    prices from `product.priceToman` (or the campaign tier's `priceToman`),
    verifies a tier belongs to the stated campaign and the campaign belongs to
    the product, and the discount is ALWAYS 0 without a coupon code. The
    storefront proxy drops the forged fields. `scripts/test-pricing-security.mjs`
    (13 checks) proves forgery no longer works.
19. **Zod validation for orders** — `orders.controller` now uses
    `createOrderBodySchema` and `uploadReceiptBodySchema` (it was the last
    controller with hand-rolled interfaces).
20. **Migration hygiene** — `20260827090000_add_payment_plan_fixed_fee` created
    (and marked applied) so the migration history matches the schema; previously
    `fixed_fee_toman` existed only via `prisma db push`.
21. **Storefront order mapping layer** — the store's `/orders` page crashed on
    real backend orders (the frontend `Order` type expected a denormalized
    cart-like shape; the backend returns normalized rows). Fix: `OrdersService.myOrders`
    now selects the full shape (address, coupon, totals, items with product/
    publisher/campaign/plan info, `payment_installments` ordered by number, and
    the latest payment), and the storefront proxy maps every order through a
    new single translation point `src/lib/order-mapper.ts` (`mapBackendOrder`)
    into the store's `Order` shape — `user`/`address`, `createdAtFa`, item
    `coverImage`/`vendorName`, `installmentSchedule`/`installmentStages` (real
    backend installments with paid dates), `cardToCardDetails` from the latest
    payment, `paymentMethod` inferred, statuses mapped
    (`pending_payment→in_review`, `partially_paid→installments_active`,
    `completed→delivered`, unknown→safe defaults). `Order`/badge types extended
    with `refunded`; a `paid` payment badge was added (backend 'paid' fell into
    the default case before). `handleOrderSuccess` now refreshes the list from
    the server so the post-checkout tracker shows server truth. Demo seed now
    sets `coverUrl` on its products (they had none → broken thumbnails).
    `scripts/test-order-mapping.mjs` (19 checks) covers the backend response
    + the storefront proxy end-to-end; verified in the browser: real orders
    render with items/address/receipts and the installments dashboard shows
    real schedules. Proxy POST also maps the created order.

---

## 5. What remains (next steps)

Backend (no placeholders left):
- Phase 6/7: approvals (`approval_requests`), content (blog/pages/faqs/banners), and import/export remain planned. Audit-log read API and admin explorer are built: `GET /v1/audit-logs` with `search`, `action`, `entityKind`, `roleSlug`, `userId`, pagination filters; protected by `audit.read`. All currently instrumented sensitive mutations write structured before/after JSON, actor, role and IP data to `audit_logs`. Customer wallet credits are restricted to super-admin adjustments or system cashback; customers cannot manually top up. Existing balance can now be used as a server-side order credit with an atomic wallet debit and ledger entry; installment wallet debit remains intentionally unsupported. Customer manual deposits and online gateway payments are out of scope.
- Notifications stay **in-app only** — email delivery is explicitly out of
  scope; SMS remains limited to the OTP login flow, not notifications.
- Shipping is intentionally free: checkout captures only an address and the
  publisher owns fulfillment, tracking, and delivery status. Legacy shipping
  methods remain as metadata for compatibility and historical data; their cost
  is forced to zero and is never charged.
- Phase 9: security/testing — auth/RBAC/payment/order/inventory tests, publisher
  isolation tests, performance review.

Frontend:
- Publisher panel: campaigns page for a publisher's own campaigns.
- Admin panel: notification management remains; installments, coupons and
  shipping/shipments screens are now built. Publisher shipment management is
  also available with server-side publisher isolation.
  Publisher receipt review exists in the backend and has been verified by E2E;
  panel wiring should still be audited separately.
- Storefront integration: catalog, campaigns, publishers, orders, addresses, wallet reads, coupons, installments and shipping use the main backend through thin Next.js proxies. The former hosted-database integration, in-memory business-data fallback, and legacy integration controls are removed from runtime; only the anonymous cart remains local-only. Catalog compatibility still uses the backend `payload` JSON field. Direct online/gateway payments and manual wallet top-up remain unsupported.
- The profile wallet area displays balance/transaction information only. Customer manual wallet deposits are explicitly unsupported. Existing wallet credit may be used as an order payment credit through the server-side atomic debit flow; installment payments remain card-to-card receipt uploads only. Wallet credits may originate only from a super-admin adjustment or cashback.
  Installment payments are card-to-card receipt uploads only, reviewed by the
  relevant publisher. Online gateway payment is not part of this project.
- Current verification note: typechecks and backend build pass. Live smoke tests
  require local PostgreSQL, the backend on :4000, and the storefront on its
  configured port; when those processes are stopped the wiring test correctly
  fails with `ECONNREFUSED` rather than exercising the code.

---

## 6. Machine environment quirks (IMPORTANT — read before running anything)

This repo lives on an **old Windows 10 box** with unusual constraints. Any agent
working here should know:

- **Docker is NOT available** and cannot be installed. Never try `docker …`.
- **System `node` is v15.8.0** at `D:\Node js\node.exe` — far too old (no
  `node:` prefix; fails on fastify/next). It must not be used.
- **Use the portable Node 22** at **`D:\tools\nodejs-v22`** (v22.23.2, npm 10.9.8).
  A user-level PATH entry (`HKCU\Environment\Path = D:\tools\nodejs-v22`) was
  added, so **new** terminals resolve `node`/`npm` correctly — but a shell that
  was already open still has the old PATH. Prefix it in the current shell:
  ```bash
  export PATH="/d/tools/nodejs-v22:$PATH"
  ```
- **PostgreSQL runs via `embedded-postgres`** (binaries ship inside
  `node_modules/@embedded-postgres/windows-x64/native/bin`). No install needed:
  ```bash
  npm run db:local:start   # boots PG 18 on 127.0.0.1:15432, creates the `onito` db
  npm run db:local:stop
  ```
  Data persists in `.local-pgdata/` (gitignored). The start script **forces
  `--encoding=UTF8`** — without it, initdb picks the OS ANSI codepage
  (WIN1256 on Persian Windows) and Persian text fails with PostgreSQL error
  `22P05` / `WIN1256`.
- Ports **5432/5433 cannot bind** on this machine (Windows reserved range
  5341–5540). **Always use 15432.**
- `apps/backend/.env` is already configured:
  `DATABASE_URL="postgresql://onito:onito@localhost:15432/onito"`.
- The old npm 7.5.1 had a bug where `npm run typecheck -w apps/backend` ran the
  **root** `typecheck` script instead of the workspace one. With npm 10 (from
  Node 22) workspace dispatch works correctly.

---

## 7. Running the stack

```bash
export PATH="/d/tools/nodejs-v22:$PATH"   # if the shell predates the PATH change

npm install                 # installs all workspaces (root)
npm run db:local:start      # PostgreSQL on 15432 (or start via Docker if available)
npm run db:generate         # Prisma client
npm run db:migrate -- onito_init   # creates tables (or: cd apps/backend && npx prisma migrate deploy)
npm run db:seed             # 9 roles, 37 permissions, super admin
npm run db:seed:demo        # demo publishers/products/customers/orders/campaign/settlements
cd apps/backend && npx tsx prisma/seed.store.ts   # storefront catalog payloads (7/13/3)

npm run dev:backend                      # API on :4000 (needs @nestjs/cli, present after install)
npm run dev -w apps/admin-panel          # admin on :3001
npm run dev -w apps/publisher-panel      # publisher on :3002
npm run dev                              # storefront on :3000
```

Typecheck / build:

```bash
npm run typecheck            # storefront
npm run typecheck:backend    # backend
npm run typecheck -w apps/admin-panel
npm run typecheck -w apps/publisher-panel
npm run build:backend        # nest build (from apps/backend)
# or compile directly: cd apps/backend && ../../node_modules/.bin/tsc -p tsconfig.json
```

Demo credentials:

| Account | Phone | Password | Notes |
|---|---|---|---|
| Super admin | `09120000000` | `Onito-Admin-1234` | all permissions |
| Customer | `09121111111` | `Demo-1234` | (and `0912…222222…555555`) |
| Publisher | `09130000000` | `Demo-1234` | member of «ایران گیمز» — sees only its own data |

---

## 8. Conventions (follow these when editing)

- **Money** is `BIGINT` tomans everywhere (Prisma `BigInt`) — never floats.
  The API serializes BigInt → Number via `common/utils/serializer.ts`.
- **RBAC**: permission slugs `<entity>.<verb>` are seeded in
  `apps/backend/prisma/seed.ts` and enforced server-side by
  `PermissionsGuard` + `@Permissions(...)`. If you add routes, reuse existing
  slugs or add new ones to the seed (and re-run `db:seed`).
- **Publisher isolation** is enforced in the **service layer** (never trust the
  UI): publishers only ever see/edit their own `publisherId` records.
- **Request/response validation** lives in `packages/shared-types` (zod) and is
  applied with `@Body(new ZodValidationPipe(schema))`.
- **Mass-assignment protection**: services pick from a whitelist of field names.
- **Every mutation** writes an audit log (`AuditService.write`).
- **API envelope**: `{ success: true, data }` / `{ success: false, error }`;
  pagination `{ data, total, page, pageSize, totalPages }`.
- Error/UI text is **Persian**.
- NestJS module skeleton per domain: `module.ts` (imports in `app.module.ts`),
  `controller.ts` (routes + guards), `service.ts` (logic + isolation + audit).
- Storefront API routes (`app/api/**`) are thin proxies to the backend via
  `src/lib/backend-proxy.ts` (server-side `backendFetch`).

---

## 9. Useful commands / gotchas recap

- Smoke-test the campaigns/payments endpoints:
  `node scripts/test-campaigns-payments.mjs` (backend + seeded DB must be up).
- If `prisma` / `tsx` / `tsc` aren't found, the node_modules install is broken:
  re-run `npm install` (with Node 22 on PATH). A previous install with old npm
  left `@onito/*` workspace links as empty directories — `npm install` recreates
  them.
