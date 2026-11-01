# Onito — Project Status & Agent Guide

> Written for future agents (AI or human) that pick up this repository.
> Companion docs: [`docs/architecture.md`](architecture.md) (design + phases),
> [`docs/schema.sql`](schema.sql) (PostgreSQL DDL),
> [`docs/operations.md`](operations.md) (logs + health checks), [`README.md`](../README.md),
> [`../.freebuff/run.md`](../.freebuff/run.md) (machine-specific runbook).
> Last updated: **2026-10-29**.
>
> **Current operations (2026-10-29):** the standalone monitor application,
> remote log transport and token-based monitor health endpoint have been
> removed. Local console logging, public liveness and authenticated system
> diagnostics remain. Monitoring references in the dated entries below describe
> historical behavior; use `docs/operations.md` for the current setup.
>
> **Coolify packaging (2026-10-29):** the backend image compiles its workspace
> packages to CommonJS and installs a backend-only production dependency tree.
> This fixes the plain Node `shared-types/src/shipping` import failure and avoids
> copying frontend/build dependencies into the backend runtime. See
> `docs/deploy-coolify.md`; `test:backend:runtime` checks module loading after the
> backend build.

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
| `.` (root) | **Storefront** — Next.js 16, React 19, `app/` routes + `src/` client state (`src/App.tsx`, mock data in `src/data/mockData.ts`, in-memory store `src/lib/store.ts`) | 3000 |
| `apps/backend` | **NestJS 11 modular monolith on Fastify 5** + Prisma + PostgreSQL. All domains are in-process modules sharing one `PrismaService`. | 4000 |
| `apps/admin-panel` | Next.js RTL admin app (login, dashboard, products, campaigns, orders, payments, **inventory**, customers, publishers) | 3001 |
| `apps/publisher-panel` | Next.js RTL publisher app (own dashboard, receipts queue + reviewed-receipts archive, products, **inventory** — its own games' stock (§4h), orders, «درخواست‌های من» approvals) | 3002 |
| `packages/shared-types` | **zod** schemas + TS types shared across apps (single source of truth for request/response shapes) | — |
| `packages/api-client` | typed fetch client for the backend (`createClient({ baseUrl, getAccessToken, onUnauthorized })`) | — |
| `docs/` | `architecture.md` (design, phases, RBAC matrix), `schema.sql`, this file | — |
| `scripts/` | smoke tests: campaigns/payments, installments, coupons, inventory, **inventory/orders (§4h)**, **uploads (§4h)**, cashback, shipping, notifications, publisher receipts, pricing security, order mapping, and storefront wiring; plus dev utilities (`reset-order-holds.mjs`) | — |

Rules: apps never import each other's UI; only `shared-*` packages cross app
boundaries; frontends only reach the DB through the backend API.

---

## 3. Backend module map (as of 2026-08-27)

**Implemented (controllers + services):**

| Module | Routes (all under `/api/v1`) | Notes |
|---|---|---|
| `health` | `GET /api/health` | liveness |
| `reviews` | `GET /reviews`, `GET /reviews/summary`, `GET /reviews/mine`, `GET /reviews/:id`, `POST /reviews`, `PATCH /reviews/:id`, `DELETE /reviews/:id`, `POST /reviews/:id/helpful`, `PATCH /reviews/:id/moderate`, `POST /reviews/:id/comments`, `DELETE /reviews/comments/:commentId`, `PATCH /reviews/comments/:commentId` | **built 2026-09-29 (§4i)**; rating + pros/cons + verified purchase, one review per customer per product, threaded replies (self-referential, depth-capped), helpful votes, moderation with `reviews.moderate`. Public reads go through **`OptionalAuthGuard`** so a signed-in caller additionally gets `isMine`/`hasVotedHelpful`. Only APPROVED reviews count toward `Product.rating`/`reviewsCount`, which are recomputed on every change |
| `uploads` | `POST /uploads/images`, `GET /uploads/:file` | **built 2026-09-29 (§4h)**; disk-backed product media. POST is `products.update` and takes the image as the RAW body (`Content-Type: image/*`, optional `X-File-Name`), validated by magic bytes and capped at 5 MB; GET is public with an immutable cache header and only serves generated names (`YYYYMMDD-<12 hex>.ext`). Storage is `UPLOAD_DIR` (a named volume in production) |
| `auth` | `/auth/login`, `/auth/register`, `/auth/request-otp`, `/auth/refresh`, `/auth/logout` | password OR OTP; JWT access+refresh; customer OTP is issued & verified by the central sms-gateway (no local/dev codes) |
| `me` | `GET /me` | current user + roles/permissions/publisherId |
| `users` / `roles` | `GET /users`, `GET /roles` | `users_roles.read` |
| `products` | CRUD `/products` | publisher isolation on list/update |
| `catalog` | `GET /catalog/products|publishers|campaigns(/:slug)` | **public** storefront shapes merged from `payload` JSONB column; only payload-bearing rows are served; **campaigns with status `cancelled` are excluded** (that status is how the panels "delete" a campaign) |
| `publishers` | CRUD `/publishers` | |
| `customers` | `GET /customers`, `GET/PATCH /customers/:id` | CRM tags/notes |
| `payment-plans` | `GET /payment-plans` | public read for checkout |
| `orders` | `GET /orders`, `POST /orders`, `GET /orders/my`, `GET /orders/receipts/pending`, `GET /orders/receipts/reviewed`, `GET /orders/:id`, `POST /orders/:id/receipt`, `POST /orders/:id/receipt/verify`, `POST /orders/on-behalf`, `GET /orders/customers/search`, `POST /orders/customers` | publisher isolation; card-to-card receipt flow; reviewed receipts are archived (approve/reject/refund history with reviewer name) and stay auditable from the publisher panel's archive tab. **Panel order creation (built 2026-10-19, `orders.create`):** `POST /orders/on-behalf` lets an admin/publisher create an order FOR a chosen customer — prices still come from the server, a publisher may only include its OWN products (403 otherwise), the delivery address may be picked from the customer's saved addresses or typed inline (saved as a new address), wallet is refused, and `markAsPaid` records a succeeded `manual` payment (+cashback) for counter/phone sales (refused together with installment lines). `POST /orders/customers` creates/reuses a customer by mobile (idempotent), `GET /orders/customers/search` finds one by name/phone with its addresses. **Order extras & notes (built 2026-10-31):** `POST /orders/:id/items/:itemId/extras` adds an extra line to one existing order line — either a catalog addon (title/price resolved server-side, with an optional re-price) or a manual `titleFa` + `priceToman` line that never becomes a product — and `DELETE /orders/:id/items/:itemId/extras/:extraId` removes it; both recalculate the line, the order and the pending installment amounts, and a publisher may only touch lines of its OWN products. `POST /orders/:id/notes` records a note on the order timeline without moving any status. **Hidden cancelled orders:** `GET /orders/my` always excludes `orderStatus: "cancelled"` (a deleted order no longer exists), and the customer-only branch of `GET /orders/:id` answers 404 for a cancelled order — a cancelled/deleted order is never shown in the customer's account, while staff and publishers still see it for auditing |
| `payments` | `GET /payments`, `GET /payments/:id`, `POST /payments/:id/refund` | **built 2026-08-27**; publisher isolation; refund only on `succeeded` |
| `campaigns` | `GET /campaigns`, `GET /campaigns/:id`, `POST /campaigns`, `PATCH /campaigns/:id`, `POST /campaigns/:id/publish`, `DELETE /campaigns/:id` | **built 2026-08-27**; nested tiers/stretchGoals/updates/faqs — on update they are **synced in place by id** so a tier keeps its `backersCount` and the order lines pointing at it (a list sent without ids still replaces the whole set; the update is id-aware since 2026-09-29); publisher isolation; DELETE = soft cancel and the campaign then leaves the public catalog |
| `installments` | `GET /installments`, `GET /installments/overdue`, `GET /installments/:id`, `POST /installments/:id/pay`, `POST /installments/:id/verify` | **built 2026-08-27**; installments auto-generated at order time from per-line `installmentPlanId` (last part absorbs remainder); customer pay via receipt → under_review; verify (`payments.verify`) recomputes order `paymentStatus` (paid only when all paid); lazy overdue detection (pending + dueAt < now → overdue); customer/publisher/staff isolation. **Interest model (2026-08-27):** `interestRatePercent` is a **monthly** rate — simple interest over the whole term (principal × monthlyRate% × installmentCount) — plus an optional `fixedFeeToman` charged on every installment; both may be combined or zero (e.g. 3-plan 0%, 6-plan 4%/month, 12-plan 2%/month + 30 000 toman flat) |
| `coupons` | `GET /coupons`, `GET /coupons/:id`, `POST /coupons`, `PATCH /coupons/:id`, `DELETE /coupons/:id` | **built 2026-08-27**; percentage/fixed with min-purchase, max-discount, usage limit, date range and product/category/customer/campaign restrictions; `DELETE` = soft deactivate; **applied server-side at order time** (`applyToOrder` increments usageCount atomically inside the order transaction — the client never decides the discount) |
| `inventory` | `GET /inventory`, `GET /inventory/transactions`, `GET /inventory/:productId`, `POST /inventory/:productId/adjust` | **built 2026-08-27**; product-centric stock list (every non-archived product, current/reserved/available, sorted by availability asc), `lowStock`/`outOfStock` filters, transaction feed (`productId`/`kind` filters), adjust by signed quantity (never negative; creates the inventory row on first add; optional `minimumStock` update in the same call); every adjust writes an `inventory_transaction` + audit log. **Since 2026-09-29 (§4h)** the table is wired into the order lifecycle (`assertOrderable` / `syncOrderStock`: reserve on order, sell on approval, release on cancel/refund, oversell blocked), publishers hold `inventory.read`/`inventory.adjust` and are scoped server-side to their OWN products, and the public catalog overlays real availability. Admin page at `/inventory` (all products) and publisher page at `/inventory` (own games) with inline adjust forms. **Warehouse management (built 2026-10-19):** `adjustInventoryBodySchema.quantity` is now optional and a new `mode` (`"delta"` default, `"set"` = absolute stocktake where `0` is allowed) plus threshold-only edits were added; `POST /inventory/bulk-adjust` applies a batch (1–200 items) to several products in ONE transaction with a fail-fast ownership check for every product before anything is written; the publisher page gained absolute/stocktake editing, a low-stock threshold, a bulk editor, the movement ledger (per product + whole warehouse) and a CSV export of the current view |
| `shipping` | `GET /shipping/methods`, `GET /shipping/methods/public`, `GET/POST/PATCH/DELETE /shipping/methods/:id`, `GET /shipping/shipments`, `GET /shipping/shipments/:id`, `PATCH /shipping/shipments/:id` | **built 2026-08-27**; method CRUD (soft delete = deactivate; admin only `shipping.*`), unauthenticated public method list for checkout (active only, cheapest first), shipment list/get with publisher isolation (publisher sees only shipments of orders containing their own products), `PATCH` sets tracking number + moves status (pending → shipped → in_transit → delivered / returned), stamps `shippedAt`/`deliveredAt`, syncs the parent order `orderStatus` (shipped/delivered) and writes an order timeline event. Shipping methods support three pricing modes: `free`, `fixed`, and `recipient_pays` (پس‌کرایه; producer/carrier collects on delivery). **Order integration:** `POST /orders` accepts `shippingMethodId` — fixed fees are read server-side from the active method (client-sent `shippingFeeToman` is ignored), while free and recipient-paid methods contribute zero at checkout; the shipment record is created inside the order transaction |
| `notifications` | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all` | **built 2026-08-27**; per-user in-app notifications (rows are keyed by `userId`, so customers, publisher members and staff each see only their own — no extra permission slug); list (unread-first, `isRead` filter), unread badge count, mark-one-read (owner only, others get 404), mark-all-read. **Event wiring** via `NotificationsService.notifyForOrder(orderId, { toPublishers | toCustomer, type, titleFa, bodyFa, entityKind })`: new order + receipt upload → the order's publisher members; receipt verify, installment verify, refund, shipment shipped/delivered → the customer (shipping notification includes the tracking number) |
| `settlements` | `GET /settlements`, `GET /settlements/:id` | **READ-ONLY (write engine removed 2026-09-27)**. Onito has no admin-side payout: the customer pays card-to-card into the *publisher's own card* and the **publisher** confirms the receipt, so money never passes through the platform and there is nothing for finance to compute or pay. `POST /settlements` + `PATCH /settlements/:id/status` and the `settlements.create`/`settlements.approve` permissions were deleted; the table and these two read routes stay so rows written earlier remain queryable by staff (`settlements.read`). Publishers have no settlements surface at all |
| `audit` | `GET /audit-logs`, `GET /audit-logs/:id` | **built 2026-09-27**; read-only trail (`audit.read`) over everything `AuditService.write` already recorded, enriched with the actor's display name, filters: action/entityKind/entityId/userId/from/to/search. No update/delete route by design |
| `content` | CRUD `/content/posts`, `/content/pages`, `/content/faqs`, `/content/banners`, `GET/PUT/DELETE /content/settings(/:key)` | **built 2026-09-27**; `content.*` permissions, unique slugs (409), publish stamps `publishedAt` (cleared when a post returns to draft), pagination/search/status filters, every mutation audited. Settings are whole-document JSON replacements |
| `approvals` | `GET /approvals`, `POST /approvals`, `GET /approvals/:id`, `PATCH /approvals/:id/review`, `PATCH /approvals/:id/withdraw` | **built 2026-09-27**; a publisher proposes a change to an entity it owns; review (approve/reject) needs `approvals.review` and an approval is APPLIED through the owning service (`ProductsService.update` / `CampaignsService.update` / `PublishersService.update`) with the reviewer as audit actor; only `pending` rows can be decided; duplicate pending requests for the same entity → 409; requester-only withdraw; requester notified with the decision |
| `reports` | `GET /reports/dashboard`, `GET /reports/product-sales`, `GET /reports/product-installments`, `GET /reports/cashback` | publisher-scoped stats; money metrics («وصول‌شده»/امروز/این ماه) read the payment LEDGER via `receivedTotals`, not order totals. `GET /reports/cashback` (**built 2026-09-29**) rolls the cashback ledger up per order — ever granted / taken back / net — and cross-checks Σ `wallets.cashback_toman` against the ledger (a gap usually means pre-ledger or demo cashback); publisher callers are scoped to orders containing their own products |
| `cashback` | *(no routes)* | **built 2026-09-29**; service-only module (`CashbackService.grant`/`reverse`) exported to orders/payments/installments. Credits a percentage of the GOODS (after coupon — never shipping, plan interest or per-installment fees) to the customer's wallet per approved payment/installment, keyed by a UNIQUE `wallet_transactions.source_key` for idempotency and capped per order. Policy in content setting `cashback` (`{ratePercent,isActive}`, absent ⇒ off), exposed in `GET /v1/wallet/me`. **Cashback can never pay an installment** — see §4g |

**All backend modules are now implemented.** No placeholders remain — every
`@Module({})` in `app.module.ts` has a controller + service, and the module list
in `docs/architecture.md` §6 is fully covered except `import/export`.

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
6. **Built admin-panel pages** for the new modules: `/campaigns` (list + publish,
   **edit and delete/cancel actions with a confirm dialog since 2026-09-29**),
   `/campaigns/new` and `/campaigns/[id]/edit` (one shared `CampaignForm`:
   publisher/product selects on create, dynamic tiers and FAQs), `/campaigns/[id]`
   (detail with tiers/stretch goals/FAQs/updates, plus edit + cancel),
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

## 4b. Money-path fixes (2026-09-27 session)

Found by reading the order/installment/wallet/payment code paths end to end; no
live DB was available in that session, so verification was typechecks plus an
arithmetic sweep of the pricing formulas (see below).

1. **Coupon applied twice (mixed carts).** The checkout computed the order-level
   receipt as `payableToday − advances`, but `payableToday` had already
   subtracted the whole coupon AND `applyDiscountToSchedule` spread the same
   coupon over the earliest installments. Carts mixing cash + installment lines
   (or installments + a paid shipping fee) recorded less money than the order
   total — short by up to the coupon amount. `src/lib/pricing.ts` now mirrors the
   server's split (`scheduleDiscountToman`, `externalDueToman`) and the checkout
   uploads exactly what the order owes OUTSIDE the schedule.
   `OrdersService.uploadReceipt` bounds the receipt by
   `finalPayable + max(0, discount − Σ plan item totals)`; the old plain
   `≤ finalPayableToman` check rejected exactly the receipts that balance.
2. **Order-level receipt approval no longer touches installment receipts.**
   `OrdersService.verifyReceipt` swept EVERY `pending/under_review` payment of
   the order (installment receipts included) and then set `verified_paid` while
   installments were still owed. It now sweeps only payments that no
   `payment_installment` references (`installments: { none: {} }`) and derives
   the status from the schedule: `paid` only when every installment is paid,
   otherwise `partially_paid` (cash-only orders keep `verified_paid`; a
   rejection stays `rejected` so the customer can re-upload).
3. **Rejected receipts are recoverable.** A rejected installment could never be
   paid again (`pay` accepted only pending/overdue) while the storefront offered
   its button even for `under_review` rows the server refuses. `pay` now accepts
   `rejected`, and the tracker (row + «نزدیک‌ترین قسط» banner) shows «در حال
   بررسی رسید» instead of a button while a receipt is under review. The same
   gate applies to the order-level receipt action, which is also hidden when the
   cart is fully covered by its schedule (nothing is owed outside it).
4. **A coupon-covered installment is settled, not stuck.** When
   `applyDiscountToSchedule` drives an installment to 0 it is marked `paid`, so
   an order whose schedule is fully discounted can still reach `paid`.
5. **Coupon pre-check prices the cart like the order.** `validateForCustomer`
   ignored campaign tiers and add-ons, so the shown discount (and the
   min-purchase test) could differ from what the order applied. The schema now
   carries `campaignTierId`/`addons` and the service resolves them with the same
   rules as `OrdersService.create` (tier price overrides the product price,
   add-ons charged once per line).
6. **Wallet payments are visible to finance.** A wallet order now also writes
   a `payments` row (`method: "wallet"`, `succeeded`), so the payments list,
   `paymentsSucceeded` and the storefront's payment-method inference see the
   money instead of rendering the order as card-to-card with an empty card.
7. **Order tracker totals.** «کل مبلغ اقساطی (با سود و کارمزد)» now shows the
   schedule sum; it printed `finalPayableToman`, which excludes financing, next
   to rows whose sum is larger.

Two of those were closed the same day in the second pass (§4c): reports now read
received money from the payment ledger instead of counting a `partially_paid`
order's whole total, and refunding a wallet-settled payment credits the balance
back with a `refund` ledger entry. Still open by design: online gateway payments
and a dedicated order column for the installment financing cost (the schedule
amounts already carry the interest, so the financing revenue is visible per
installment, not as an order field).

```bash
npm run typecheck                            # storefront
npm run typecheck:backend                    # backend (needs npm run db:generate)
npm run typecheck -w packages/shared-types   # + apps/admin-panel, apps/publisher-panel
npm run typecheck:all                        # every workspace in one command
```

---

## 4c. Second 2026-09-27 pass — trust, ledger and the missing modules

Same day, after the money-path fixes above: everything else on the earlier gap
list that could mislead a user or leave money untracked was closed.

1. **Storefront `/admin` receipt review is real.** The storefront admin view
   approved/rejected receipts in LOCAL state only (no request left the browser),
   so an admin could believe a payment was approved while the order stayed
   unpaid. It now calls the backend through `/api/installments/[id]/verify` (an
   authenticated proxy), decides what to OFFER from the backend roles/permissions
   carried on `GET /me` (`AuthContext` keeps `roles`, `permissions`,
   `publisherId`), and hides the review UI from users without `payments.verify`.
   The API still enforces every rule server-side.
2. **Reports count received money from the LEDGER.** `finalPayableToman` is the
   whole invoice (and excludes the plan's interest/fees), so summing order totals
   for every order with any payment counted a partially-paid installment order as
   fully received. `ReportsService.receivedTotals` now sums succeeded payments
   (order receipts + approved installments + wallet payments) plus installments
   settled without a payment row, and both dashboards' «وصول‌شده» hint says so.
3. **Audit trail is readable.** `GET /api/v1/audit-logs` (+ `/:id`) with
   `audit.read`; the write path stays internal (`AuditService.write`) and there is
   deliberately no update/delete route.
4. **Wallet refunds return the money.** Refunding a payment with
   `method: "wallet"` used to flip the status while the balance stayed debited.
   `PaymentsService.refund` now credits the wallet and writes a `refund` ledger
   entry inside the same transaction, and the customer notification says the money
   is back in the wallet. Card-to-card refunds stay a manual bank transfer.
5. **Settlements turned out NOT to be a real process → the engine was removed.**
   A settlement engine was written (`POST /v1/settlements` computing gross −
   discounts − refunds, publisher share from `publishers.share_percent`, then a
   draft → approved → paid workflow) and an admin screen was built on top of it.
   That was wrong: in Onito the customer transfers **card-to-card straight into
   the publisher's own card** (`publishers.bank_card_number`) and the
   **publisher** confirms the receipt (`OrdersService.verifyReceipt` scopes a
   publisher to orders containing its own products) — the platform never holds
   the publisher's money, and the platform's own commission is handled outside
   the system. A payout mutation here would pay a second time for money the
   publisher already received, so `POST /v1/settlements`,
   `PATCH /v1/settlements/:id/status`, the `settlements.create/approve`
   permissions, the admin `/settlements` screen and the publisher's «تسویه‌ها»
   screen were all deleted; `GET /v1/settlements` and the tables stay read-only
   for historical rows.
6. **Content module (`/v1/content`).** Blog posts, pages, FAQ entries, banners and
   JSON settings behind `content.*`: unique slugs (409 on collision), publish
   stamps `publishedAt` (and clears it when the row goes back to draft),
   pagination/search/status filters, audit on every mutation.
7. **Approvals module (`/v1/approvals`).** The RBAC matrix marks publisher
   product/campaign edits as **submit**: the publisher files an `approval_requests`
   row, and `PATCH /:id/review` approves (APPLYING the stored `proposedChanges`
   through the owning service — same whitelist, validation and audit as a direct
   edit, with the reviewer as actor) or rejects it; `PATCH /:id/withdraw` lets the
   requester pull an undecided request back. Only `pending` rows can be decided, a
   second pending request for the same entity is a 409, and the requester is
   notified with the decision (and any note). New permission slugs
   `approvals.read` / `approvals.review` were added to `prisma/seed.ts`
   (admin/sales/content review; finance/publisher read) — re-run
   `npm run db:seed:demo` on an existing database to pick them up.
8. **Dead / dev-only code removed.** `src/lib/store.ts` (in-memory store nothing
   imported) and `.fb-stub/server.ts` (the temporary design-review stub that
   implemented no auth and no order creation) are gone.
9. **CI exists.** `.github/workflows/ci.yml` validates the Prisma schema, generates
   the client, typechecks EVERY workspace (`npm run typecheck:all`) and builds the
   backend, storefront, both panels and the monitor. Every one of those commands
   was run locally and passes.
10. **New smoke test for the new modules.**
    `scripts/test-content-approvals-settlements.mjs` walks the new surface against a
    live stack: content CRUD (slug conflict → 409, publish stamps/clears
    `publishedAt`, customer → 403), the approval lifecycle (reject applies NOTHING,
    approve APPLIES the change, withdraw, double-decide → 409, unknown entity →
    404, publisher cannot review → 403), settlements as READ-ONLY (list still
    works, `POST /settlements` and `PATCH /settlements/:id/status` answer 404
    because the payout flow must stay gone, publishers get 403) plus the audit
    read + filters. **43 checks, all green against the live stack.**

---

## 4d. Live verification pass (2026-09-27, third pass)

The stack was finally run for REAL on this machine — portable Postgres, backend on
:4000 and storefront on :3000, all started as described in §6 — and every smoke
script was executed against it.

| script | result |
|---|---|
| `test-content-approvals-settlements.mjs` (content · approvals · settlements-as-read-only · audit) | ✅ 43/43 after the payout engine was removed |
| `test-pricing-security.mjs` | ✅ 14/14 |
| `test-installments.mjs` | ✅ all (incl. every money-path fix from §4b) |
| `test-publisher-receipts.mjs` | ✅ 17/17 |
| `test-order-edit.mjs` | ✅ 7/7 |
| `test-coupons.mjs` | ✅ all |
| `test-shipping.mjs` | ✅ 34/34 |
| `test-inventory.mjs` | ✅ 24/24 |
| `test-notifications.mjs` | ✅ 25/25 |
| `test-campaigns-payments.mjs` | ✅ all |
| `test-installment-merge.mjs` | ✅ 16/16 |
| `test-order-mapping.mjs` | ✅ 19/19 |
| `test-storefront-wiring.mjs` | ✅ 20/20 |

**Two REAL product bugs found by the run, both fixed:**

1. **A duplicate coupon code answered 500.** `POST /v1/coupons` (and `PATCH`) let the
   Prisma unique-constraint error escape, so an admin typing an existing code got an
   internal error. Both now translate P2002 into **409** with a Persian message
   (`کد تخفیف «X» قبلاً استفاده شده است.`).
2. **Every storefront proxy swallowed the backend's reason.** `fetchUncached` read
   only a top-level `message`, but the NestJS envelope is
   `{ success:false, statusCode, error:{ code, message } }` — so a rejected coupon
   reached the user as “Backend returned 400” instead of the real explanation. It now
   prefers `error.message`, which fixes the user-facing text of EVERY `/api/*`
   proxy, not just coupons.

**Test scripts were modernized** (these failures were test drift, not product bugs):
`POST /orders` requires `shippingMethodId` (pricing-security, publisher-receipts,
notifications), `/v1/payment-plans` needs an authenticated caller (installments,
installment-merge), the Prisma-based cleanups must read `DATABASE_URL` from
`apps/backend/.env` because Prisma Client does not load it (shipping, pricing-security,
notifications, order-mapping, storefront-wiring), the demo shipping method is named
«پست پیشتاز — مبلغ ثابت» and is now matched by `pricingMode` rather than its display
name (shipping, notifications), coupon codes carry a per-run suffix so a crashed run
cannot poison the next one, and the storefront tests read `STORE_URL` (default :3000)
instead of a one-off sandbox port.

The same pass re-ran the release gates: `npm run typecheck:all`, `npm run build`
(storefront), `build:backend`, both panel builds and `build:monitor` — the exact
commands `.github/workflows/ci.yml` runs.

### Release review (same day, after the live run)

Looking for release blockers turned up one more **defect class** and one
production hardening gap; both are fixed and verified.

1. **Duplicate values answered 500 everywhere except coupons/content.** Only
   those two modules translated Prisma's unique-constraint error, so an admin
   reusing a product slug/sku, a publisher slug, a campaign slug or a payment-plan
   slug got an internal error. `common/utils/prisma-errors.ts` now exposes
   `withUniqueConflict(label, write, message?)`, wired into
   `products` (create/update), `publishers` (create/update), `campaigns`
   (create/update), `payment-plans` (create), `coupons` and `content` (which lost
   their local copies). Five regression checks were added to
   `scripts/test-content-approvals-settlements.mjs` (**43 checks, all green**), and a
   rejected duplicate is asserted to leave the row untouched.
2. **Production could boot with the placeholder secrets.** Every secret falls back
   to a public default so local dev needs no `.env` — which is exactly how a
   misconfigured deploy would sign JWTs with a known key. `assertProductionConfig()`
   now runs after ConfigModule has loaded `.env` and before `app.listen`, and
   refuses to start when `NODE_ENV=production` with a missing `DATABASE_URL` or a
   placeholder secret. Verified both ways on a live process: with
   `JWT_SECRET=change-me-in-production` it exits with «Refusing to start in
   production: JWT_SECRET is still the placeholder from .env.example»; with the real
   secrets it starts and answers `/api/health`.

Additional evidence from the review:

- `npx prisma migrate diff --from-migrations … --to-schema-datamodel …` →
  **“No difference detected.”** (migrations and schema agree — no drift, no
  pending migration for the new modules: `approval_requests`/`content` tables were
  already in `onito_init`).
- `npx prisma migrate status` → 6 migrations, *Database schema is up to date!*
- **Zero HTTP 500s** across the entire smoke-suite run (`.backend.log`), and the
  only `console.log` in the backend is the intentional startup line.
- Live probe: an admin-created product appears in the public catalog immediately
  (`/v1/catalog/products`) — the panel does not need to regenerate a payload; the
  storefront derives the cover from `coverUrl` (`normalizeImages`) and falls back to
  a placeholder. Only storefront-ONLY payload fields (rich gallery, campaign story)
  still come from `prisma/seed.store.ts`.

---

## 4e. Correction (2026-09-27, fourth pass): the settlement payout flow does not exist

**Reported by the product owner, verified in the code, then removed.** The
`settlements` engine shipped in §4c was built on a wrong model of the business:
Onito never pays a publisher out.

What actually happens (both paths exist in the code today):

1. At checkout the customer picks `card_to_card` and transfers the money
   **directly into the publisher's own card** — `publishers.bank_card_number` /
   `bank_sheba` / `bank_account_holder`, filled from the admin publisher editor.
2. The customer uploads the receipt, which lands as a `payments` row
   (`pending` → `under_review`).
3. The **publisher** approves or rejects it. `OrdersService.verifyReceipt`
   contains the isolation rule that makes this the publisher's job: when the
   caller is a publisher it refuses any order that does not contain one of its own
   products (`hasOwnProduct`), and the publisher role holds `payments.verify` for
   exactly this scope.

So the platform never holds the publisher's money and there is no ledger entry,
balance or bank instruction for finance to settle — and the platform's own
commission is handled outside the system. The engine computed the inverse
(`publisherShareToman` as something the store owes the publisher) and let an
admin mark it `paid`, which would have paid a second time for money the
publisher had already received.

Removed:

| Removed | Where |
|---|---|
| `POST /v1/settlements` + `PATCH /v1/settlements/:id/status` (`generate`/`updateStatus`, the transition map, the basis-point `shareOf` math, the payout notifications) | `apps/backend/src/settlements/*` |
| `settlements.create` / `settlements.approve` (44 → 42 permission slugs) and `settlements.read` from the publisher role | `apps/backend/prisma/seed.ts` |
| Demo `pending`/`paid` settlement rows + the “کارت‌به‌کارت انجام شد” note | `apps/backend/prisma/seed.demo.ts` |
| The `unsettledAmountToman` (“تسویه‌نشده”) stat on both dashboards and both settlement aggregates | `reports.service.ts`, both `dashboard/page.tsx`, `packages/shared-types` |
| Admin `/settlements` screen (incl. its «تسویه‌ها» nav item) and the publisher «تسویه‌ها» screen | `apps/*/src/app/(panel)/settlements`, both `Sidebar.tsx`, both `lib/format.ts` |
| `generateSettlementBodySchema` / `updateSettlementStatusBodySchema` and `api.settlements.create/updateStatus` | `packages/shared-types`, `packages/api-client` |

Kept on purpose: the `settlements` / `settlement_items` tables and
`GET /v1/settlements` (+`/:id`) as READ-ONLY history for staff, with
`settlements.read` on the admin/finance roles and a “do not reintroduce a payout
mutation” note in the schema, controller, service, module, types and client.

Verification: `npm run db:seed` (role matrix now matches), backend rebuilt, and
`scripts/test-content-approvals-settlements.mjs` asserts both write routes answer
**404**, `GET /settlements` still lists history, and a publisher gets **403** —
**43/43 green**.

---

## 4f. Real login + monitoring overhaul (2026-09-29)

### OTP login: gateway-only, no dev mode left

- **The customer code is 5 digits.** `OTP_LENGTH = 5` lives in
  `@onito/shared-types` and drives the storefront input, while the API accepts
  the gateway's own wider contract (`^\d{4,12}$`, matching sms-gateway's
  `POST /api/v1/otp/verify`) so a valid code is never rejected as an invalid
  request just because one side is deployed later.
- **Phone numbers are normalized before validation** (`normalizeIranianPhone` in
  `@onito/shared-types`, mirrored in `AuthForm`): Persian/Arabic-Indic digits to
  ASCII, separators dropped, `+98`/`0098`/`98…` to a leading `0`. Typing
  “۰۹۱۲ ۳۴۵ ۶۷۸۹” or “+98 912…” used to fail the schema and surface as the
  generic «درخواست نامعتبر است.»
- **`ZodValidationPipe` now returns the schema's own Persian message** for the
  offending field (e.g. «شماره موبایل معتبر نیست (مثال: 09123456789)») and only
  falls back to the generic text for zod's English defaults.
- **Dev mode is gone:** no `devCode`, no local `OtpService` (`otp.service.ts`
  deleted, no longer a provider), no "gateway down → use the local code"
  fall-through. A missing/unreachable gateway answers **503** with a Persian
  message, and `assertProductionConfig` refuses to boot a production backend
  without `OTP_GATEWAY_URL/API_KEY/API_SECRET`. The legacy `otps` table is kept
  (documented in the schema) instead of running a destructive migration.

### Monitoring: the dashboard was empty on purpose (its own bug)

Reproduced locally: `POST /api/logs` answers **401** whenever the sender's
`MONITOR_AUTH_TOKEN` differs from the monitor's (or is unset), and the old
logger **deleted the batch on any failure** after a single `console.warn` in the
sender's container — so the dashboard stayed empty while “نرخ سلامت” happily
reported **۱۰۰٪** (it was computed from zero logs).

- `@onito/logger` now **requeues failed batches** (bounded at 500 entries, 30s
  retry) and warns with the actionable reason (missing vs mismatched token,
  DNS/URL).
- The **storefront** now reports proxy/5xx failures through `storeLogger`
  (server-side, so the monitor token is never shipped to the browser); it needed
  `@onito/logger` in the root dependencies + `transpilePackages`.
- `GET /api/logs` gained a rolling `windowMinutes` and a per-app receipt
  inventory (`apps: [{app, count, errors, warns, lastAt}]`).
- The dashboard shows the windowed health rate or **«بدون داده»** (never a fake
  100%) plus an explicit warning naming the apps that have sent no logs at all.
- New **«وضعیت سرویسها»** tab backed by `GET /api/services`: it probes the
  backend (liveness **and** deep `GET /api/health/monitor` — DB round-trip,
  uptime, memory, token-protected), the OTP gateway `/health`
  (database/Redis/providers), both panels, the storefront and the monitor
  itself, with latency, per-service recommendations and the log-delivery
  inventory.

### Environment (this is what breaks log delivery in practice)

`MONITOR_URL` **and** an identical `MONITOR_AUTH_TOKEN` are required on the
backend, storefront, both panels and the monitor; `http://monitor:3003` only
resolves inside the compose network (separate Coolify services need the public
`https://monitor.onito.ir`). `OTP_GATEWAY_URL` on the monitor enables the
gateway health card. This setup has since been retired; see [`docs/operations.md`](operations.md).

Verification: `npm run typecheck:all`, `build:backend`, storefront `build` and
`build:monitor` all pass; the logger → monitor wire, the 401-requeue path, the
windowed stats and the new services tab were exercised against a locally running
monitor (which correctly reported the deployed backend as *missing*
`/api/health/monitor`, the OTP gateway as healthy and `publisher-panel` as a
silent log sender).

---

## 4g. Cashback engine (2026-09-29)

The storefront advertised «۳٪ تا ۵٪ کش‌بک نقدی آنی» with no backend behind it.
There is now a real engine, module `cashback` (`apps/backend/src/cashback/`) —
service-only, no controller, exported to `orders`, `payments` and `installments`.

**The policy lives in content settings** under the key `cashback`
(`{ ratePercent, isActive }`), read through `GET/PUT /v1/content/settings/cashback`
and surfaced in `GET /v1/wallet/me` as `cashbackPolicy` so the storefront never
hard-codes a rate. **An absent setting means OFF** (seeded inactive at 3% by
`seed.ts`, active at 3% by `seed.demo.ts`), so a deploy can never start paying
customers by accident.

**What is credited, and what is not.** The base is deliberately narrow:

```
eligible base = Σ line totals − order discount        (goods, AFTER coupon)
payable total = finalPayableToman + (Σ installments − eligible)
                                                      (goods + shipping + interest + fees)
grant(event)  = round(received × eligible / payable × rate%)
```

so the shipping fee, an installment plan's interest and its per-installment fees
are never part of the cashback, a coupon lowers it exactly as it lowers the
invoice, and a partially-paid or installment order earns in proportion to what
has actually been APPROVED. `Σ installments − eligible` is exactly the plan's
interest + fees: installments are generated from the goods total and the coupon is
applied to the schedule, so `Σ installments == eligible + interest + fees`.
(Getting this wrong is easy — a naive `finalPayable + Σ installments` counts the
goods twice and credits ~55% of what it should.) A per-order cap of
`round(eligible × rate%)` absorbs rounding and mid-order edits.

**When it is credited / reversed.** Money is credited per approved money event,
as the customer's payments clear: an approved order receipt
(`OrdersService.verifyReceipt`), a wallet settlement, an approved installment
(`InstallmentsService.verify`), or finance marking an installment paid
(`InstallmentsService.update`). Each grant writes a `wallet_transactions` row of
type `cashback` keyed by the event in the UNIQUE `source_key`
(`cashback:payment:<id>` / `cashback:installment:<id>`), so a retried request or a
double verification hits the index instead of crediting twice — the ledger row is
the audit trail. A refunded payment (`PaymentsService.refund`) or an un-settled
installment flips that row to `rejected`, pulls the money back out of the balance
(clamped at what is still there — already-spent cashback cannot be recovered) and
writes a `withdraw` row (`<sourceKey>#reversal`).

**Cashback can never pay an installment** — the hard rule this was built around.
Two doors, both shut and both covered by the smoke suite:

- `OrdersService.create` refuses `paymentMethod: "wallet"` for any order that
  carries an `installmentPlanId` (400), so an installment order can never be
  settled in full from the wallet.
- `InstallmentsService.pay` refuses `paymentMethod: "wallet"` (400). This guard
  existed but was **dead code**: `payInstallmentBodySchema` did not declare
  `paymentMethod`, so the validator stripped it and the handler never saw it,
  silently turning a wallet attempt into a card-to-card one. The schema now
  declares the field explicitly so the attempt fails loudly.

**Admin + storefront.** The admin panel's `/settings` page renders
`CashbackSettingsCard` (loads the setting, treats 404 as off, validates 0–100,
shows the base and the installment rule). The storefront's profile wallet hides
the cashback bullet when the policy is inactive and states that the balance
cannot pay installments.

**Reporting.** `GET /v1/reports/cashback` (`reports.read`) rolls the ledger up per
order: ever granted, taken back and net, plus a cross-check of
Σ `wallets.cashback_toman` against the ledger. A reversal FLIPS a row to
`rejected`, so "ever granted" is succeeded + rejected — summing only the
succeeded rows would report a fully-refunded order as a NEGATIVE net, which is
the bug the rollup is written to avoid. The admin panel renders this at
«گزارش کشبک» (`/reports/cashback`), reachable from the sidebar.

**Verification.** `Migration 20260929120000_add_wallet_cashback_source_key`
(`wallet_transactions.source_key` + UNIQUE index) is applied; `npm run typecheck:all`
passes; `scripts/test-cashback.mjs` (31 checks: policy → wallet summary, shipping
exclusion from a real fixed-fee method, interest/fee exclusion with a 6-plan, both
wallet refusals, no double credit on re-verify, per-installment ledger rows, cap,
and refund reversal) passes through `npm run test:smoke -- --only=cashback`, and
the installment suites still pass. The suite also asserts the report: a refunded
order shows granted = reversed with net 0 and `fully_reversed`, a fully-paid
installment order shows an `active` grant, the totals are exactly the sum of the
rows, and the wallet totals match the ledger up to the pre-seeded baseline.

---

## 4h. Stock, uploads and the product page (2026-09-29, second pass)

Five reported problems, four of them the same root cause: modules that existed
but were never connected to the flow they were supposed to serve.

### The inventory table was an island

`Inventory` (`currentStock` / `reservedStock`) existed since the first phase but
**no sale ever moved it** — the catalog served `inStock`/`stockCount` from the
legacy `payload` JSON, whose numbers were frozen at import time. A game at
`current_stock = 0` therefore kept selling forever, and the reported symptom was
exactly that.

`InventoryService` now owns the order lifecycle through two primitives:
`assertOrderable(db, lines, excludeOrderId?)` throws when a TRACKED product lacks
available stock, and `syncOrderStock(db, orderId, target)` reconciles one order to
`held` (reserved) / `sold` (paid) / `none` (cancelled, refunded, deleted).
Callers: `OrdersService.create`/`update`/`addItem`/`cancel`, and
`PaymentsService` + `InstallmentsService` on approval.

Three rules make it safe to retry anything:

- **State is read back, never guessed.** Each movement is written to
  `inventory_transactions` with `orderId` + `kind`; `syncOrderStock` reads the
  order's LAST such row and undoes it before applying the new target, so a
  repeated approval or cancel is a no-op.
- **No inventory row means UNTRACKED, not zero.** Five of the thirteen seeded
  products have no row; treating that as zero stock would make most of the store
  unbuyable. Untracked products skip the check and move nothing.
- **The public catalog overlays real availability** (`inStock` / `stockCount` /
  `inventoryTracked`) last, so the payload can never win.

### A publisher can set its own stock

The publisher role gained `inventory.read` / `inventory.adjust`, and both the
stock list and the adjust call are **scoped server-side** to the caller's
`publisherId` (a publisher that is not the owner gets 404 on reads and 400 on
writes, so isolation cannot be lost by a UI mistake). The publisher panel has a
new «موجودی» page (`/inventory`); the admin page is unchanged and still sees
everything. Products with no inventory row show 0 and the first positive
adjustment creates the row.

### Image uploads are real now

There was **no upload mechanism anywhere** — the product form only accepted an
image URL. New module `uploads` (`apps/backend/src/uploads/`):

- `POST /v1/uploads/images` takes the image as the **raw request body**
  (`Content-Type: image/*`) plus an optional `X-File-Name`. That choice keeps the
  endpoint dependency-free (no multer, no `@fastify/multipart`). Fastify rejects
  unknown content types with 415 out of the box, so `main.ts` registers an
  `image/*` parser that collects the body as a Buffer with an 8 MB limit.
- The format is decided by **sniffing magic bytes** (PNG/JPEG/GIF/WEBP/AVIF), not
  by the filename or the `Content-Type` header — both are caller-controlled, and
  trusting them would let an `.html` be stored under an image name and served
  from our own origin. Files over 5 MB are refused.
- `GET /v1/uploads/:file` serves them publicly (an `<img>` cannot send an
  Authorization header) with an immutable cache header. Only generated names
  (`20260929-<12 hex>.png`) are accepted, so traversal is structurally impossible.
- Storage is `UPLOAD_DIR` (default `uploads`, i.e. `apps/backend/uploads`).
  **In production this MUST be the `backend-uploads` named volume** — the default
  path is inside the container's writable layer, so without the mount every
  redeploy silently deletes every uploaded picture. `docker-compose.yaml` now
  declares both the env var and the volume; `UPLOAD_PUBLIC_BASE_URL` overrides
  the origin used in returned URLs (empty = the host the caller reached us on).
- `X-File-Name` was added to the CORS `allowedHeaders`: a direct cross-origin
  upload (`admin.onito.ir` → `api.onito.ir`) sends a preflight, and a header that
  is missing from that list fails the preflight no matter what the route accepts.

`packages/api-client` gained `api.uploads.image(file)` (raw body, with the same
single-flight 401 retry as every other method; its error-envelope parsing is now
shared through one `apiError()` helper). The admin `ProductForm` uses the new
`ImageUploader` component for the cover and the gallery: drag-and-drop or file
picker, client-side size/type checks, thumbnails with remove, "make this the
cover", and a paste-a-URL escape hatch for images hosted elsewhere.

### The product page was one endless scroll

The description, features, contents and box dimensions were stacked in a single
card, so a long story pushed everything below it out of reach. They are now
**tabs** (نقد و بررسی / ویژگیها / محتویات جعبه / مشخصات فنی) with counts in the
labels, arrow-key navigation and empty-state copy per panel. The specs tab is a
new grid built from the real fields (players, best/recommended count, playtime,
age, complexity, release year, BGG rank, rating, editions, gallery size) plus the
box measurements.

Descriptions render through the new `src/components/RichText.tsx`, a
zero-dependency renderer for a small Markdown subset — `#`/`##`/`###`/`####`
headings (largest → smallest), `**bold**`, `*italic*`, `` `code` ``,
`-`/`1.` lists, `> quote`, `---`, `[label](url)` and `<big>`/`<small>` for an
explicit font size. It builds **React elements rather than HTML**, so a
description cannot inject markup, and the admin form documents the syntax under
the field.

### A sold-out game is no longer offered

The storefront already filtered `!inStock` out of the store listing, but nothing
ever set that flag. The detail page now shows a red «ناموجود» badge, disables
«افزودن به سبد خرید» («ناموجود — فعلاً قابل سفارش نیست»), and `handleBuy` returns
early. Untracked products report «موجود» without a count — `stockCount` is now
`number | undefined` end to end instead of collapsing `null` to `0`, which is what
used to make an untracked game look sold out.

### Verification

Two new suites, both registered in `scripts/run-smoke-tests.mjs`:

| Suite | Checks | Covers |
|---|---|---|
| `test-inventory-orders.mjs` | 16 | can't order with no stock; ordering reserves; approval converts reservation → sale; refund returns the unit; cancel releases; untracked stays buyable; catalog reflects real availability |
| `test-uploads.mjs` | 18 | 401 without a session; 403 without `products.update`; text labelled `image/png` rejected; PNG/JPEG stored under generated names; served bytes match with an immutable cache header; >5 MB refused; traversal and unknown names 404 |

`test-inventory.mjs` was rewritten for the new policy (a publisher CAN adjust its
own product and gets 400 on another's) and now passes 26/26.

**A trap the smoke suites had to be taught:** because orders now hold stock,
`scripts/reset-order-holds.mjs` releases the holds of orders that were never
closed (the suites delete their orders with raw SQL). It deliberately touches
ONLY `reserved` rows of orders that are still holding — deleting a `sold` row
would make a later re-approval deduct the same units twice, and deleting a
`released` row would make a repeated cancel give back stock that is already back.
Several suites were also fixed to stop leaking orders/stock across runs, and
`test-installment-merge.mjs` now cancels its order (it used to hold stock forever
because it believed no delete endpoint existed).

---

## 4i. Product reviews (2026-09-29, third pass)

`Product.rating` / `reviewsCount` existed from the start but were **imported
constants** — the demo catalog carried numbers like «۴٫۵ از ۳۰۱ نظر» with no
review to back them. There was no review table, no way for a customer to write
one, and no way to reply. New module `reviews` + three tables
(`product_reviews`, `review_comments`, `review_helpful_votes`, migration
`20260929144755_add_product_reviews`).

### What a review carries

Rating (1–5), optional title, body, and **structured pros/cons** (`pros`/`cons`
JSON arrays) which the storefront renders as «نقاط قوت» / «نقاط ضعف» chips.
A review is one per customer per product (`@@unique([productId, userId])`, 409 on
a second attempt) and **the product's own publisher cannot review it** — a
self-review is the cheapest way to fake a rating, so `assertNotOwnProduct`
rejects it (403).

**Verified purchase is computed, never claimed:** `isVerifiedPurchase` is set
from a PAID order containing the product. The `reviews` content setting
(`{autoApprove, requireVerifiedPurchase, maxReplyDepth}`) can require such a
purchase before reviewing at all; **the defaults are the friendly ones**
(publish immediately, anyone signed in may review) because a store that silently
swallows every review into a queue looks broken to the person who just wrote it.

### Threaded discussion

`review_comments` is self-referential (`parentId`), so a customer can answer the
review *or another customer's reply*. Depth is capped by the policy (default 3)
and enforced server-side. Hiding a reply **takes its subtree with it**: the tree
is built from every row and hidden nodes are pruned afterwards, because filtering
them out of the query would orphan a visible reply whose parent was hidden and
silently promote it to the top of the thread where it reads as an answer to the
review itself.

### Rating integrity

`recomputeProductRating` runs on every create/edit/moderate/delete and recounts
from scratch over the APPROVED reviews only, so the public score can never drift
from what is actually published — a rejected review stops counting the moment it
is rejected, and a refunded fake score cannot survive. The demo seed now creates
**5 real reviews with real vote rows and a 3-message thread** (including a staff
reply, which wears the «تیم اونیتو» badge) and then recomputes **every** product's
aggregate, so a product with no reviews honestly reads 0 instead of a leftover
imported number.

### Surface

- **Storefront:** a fifth product tab «نظرات (N)» — rating summary with a 5→1 star
  breakdown, per-star and verified-only filters, the review list with author /
  verified / «نظر شما» badges, helpful votes, and the nested thread with inline
  reply forms. The write form has a star picker plus repeatable pros/cons rows;
  blank rows are **allowed** (the schema deliberately does not reject them) and
  dropped by the server, because failing a whole review because one input row is
  still empty is a terrible trade.
- **Admin panel:** `/reviews` moderation — status/rating/search filters,
  approve/reject with a reason (shown to the author), delete, and hide/restore any
  reply. Only approved reviews move the score, and the page says so.
- **Reads are public through a new `OptionalAuthGuard`:** a product's reviews are
  world-readable, but they answer differently to a signed-in caller (`isMine`,
  `hasVotedHelpful`, `summary.myReview`). A missing or invalid token is treated as
  anonymous instead of a 401, so a stale browser token cannot break a public page.
- New permission `reviews.moderate` (super_admin, admin, content_manager).

### Two bugs found while testing this

1. **Browsers caught what the suite could not:** ordinary customers were badged
   «تیم اونیتو». The set of "who is staff" was being populated with every review
   and comment author and then never resolved against the permission. Fixed by
   `markStaff`, which resolves candidate ids against `reviews.moderate` and
   stores ONLY the real moderators; `test-reviews.mjs` now asserts an ordinary
   customer is not badged.
2. **`src/lib/backend-proxy.ts` broke every body-less DELETE.** It set
   `Content-Type: application/json` unconditionally, and Fastify rejects an empty
   body sent with that header — so deleting a review reply failed with «Body
   cannot be empty when content-type is set to 'application/json'». The header is
   now only sent when a body exists, which also fixes the storefront's address
   deletion, which had been broken by the same line.

### Verification

| Suite | Checks | Covers |
|---|---|---|
| `test-reviews.mjs` | 55 | public reads; 401/403 on writes; one-per-product 409; publisher self-review refused; validation; pros/cons cleaning; verified-purchase true AND false; helpful toggle; nested replies + depth cap; author-or-moderator delete/hide; moderation with author notification; the whole policy matrix; delete recomputes the score |

`npm run test:smoke` → **17/17 suites** (including the storefront wiring suite).
Every score assertion in the suite is a DELTA against a baseline, because the
demo data legitimately contains reviews already.

**The runner now releases leftover stock holds between suites**
(`reset-order-holds.mjs`). With inventory wired into the order lifecycle (§4h), a
suite that creates an order and deletes only its rows used to leave a reservation
behind — which no longer just skewed a number, it made the NEXT suite's order fail
with «موجودی کافی نیست». That is why the same 17 suites passed one by one and
failed a different handful on every back-to-back batch run.

---

## 4j. Account identity: login reuse, name separation, profile editing (2026-09-29, fourth pass)

**Symptom reported from production:** logging in with a phone number that was
already imported "deleted the data of that number and registered the user again".

**Cause (verified):** nothing ever deleted a user — no `user.delete`/`deleteMany`
exists anywhere in the codebase, or in any commit. Login looked the typed number
up as an **exact string** against `users.phone`, so a row imported as `+98912…`
(or `98912…`, `912…`) never matched: `request-otp` answered `needsRegister: true`,
the store showed the registration form, and `register` created a **second** user +
CRM customer for the same person. Orders, wallet and addresses are all scoped to
the signed-in `customer.userId` (`orders.myOrders`), so the duplicate account was
empty while the original row sat there holding all the history — indistinguishable
from deletion for the customer. The importer's `wp-<id>` fallback (no mobile meta
in WooCommerce) goes further: the phone was never stored, so that account can
never be found by login at all.

**Fix (`auth.service.ts`):**
- `findAccountsByPhone` matches every storage format (`09…`, `9…`, `98…`, `+98…`,
  `0098…`), exact string first, else the **oldest** account (the one the imported
  history hangs off), and logs every duplicate it sees.
- `fallbackByDigits` compares the last ten digits in SQL (`translate` +
  `regexp_replace` + `right`) for shapes no prefix rule can predict —
  `0912 345 6789`, `+98 (912) 123-4567`, Persian/Arabic digits. It is a wrapped
  fallback: a broken query degrades to "unknown number", never a failed login.
- `register` no longer refuses an existing phone outright: with a **valid OTP** it
  signs the customer into the account they already own (no new rows, and the
  stored display name is never overwritten behind their back). A password alone is
  still refused (409) — that path would be an account takeover — and staff
  accounts stay password-only.
- `verifyOtpForAnyPurpose` accepts a code issued under either purpose (the store
  asks for a *login* code and only learns it must register from the answer).
- `canonicalizeStoredPhone` rewrites a matched non-canonical phone to
  `09xxxxxxxxx` after the customer proves ownership by signing in, unless the
  canonical value is already taken by another account (that needs a merge).

**Name separation:** `users.display_name` was doing four jobs at once (store
greeting, registration «نام نمایشی», the profile form's «نام و نام خانوادگی», and
the default recipient name of a new address). New column `users.full_name`
(نام واقعی, migration `20260929190000_add_user_full_name`, additive with an empty
default so a deploy touches no existing row). Shipping/invoice names stay where
they belong: `customer_addresses.recipient_name` and the per-order snapshot
`orders.recipient_name`. The admin order screen now shows the account's real name
in the customer block (recipient name stays in its own row), and the CRM list /
search use the real name.

**Profile editing:** the account form only wrote to local React state, so every
edit vanished on reload — there was no `PATCH /v1/me` endpoint at all. Added
`PATCH /v1/me` (display name, real name, email; phone deliberately read-only as it
is the login key; `P2002` → 409 on a taken email), the storefront proxy
`app/api/me/route.ts`, `AuthContext.updateProfile`, and a form that separates
«نام نمایشی» from «نام واقعی» and shows the login phone as non-editable (the
Telegram field was dropped: no such column exists, so it silently discarded input).

**Data side:** `scripts/repair-legacy-accounts.mjs` (dry-run by default) reports
non-canonical phones, duplicates sharing a subscriber number (with the data each
holds), `wp-<id>` accounts plus the phone numbers their own addresses/orders carry
(with the `UPDATE` printed, never run), and accounts with no CRM row. `--apply`
performs only the provably safe write: normalizing a phone format when the
canonical value is still free. It never deletes or merges.

**Verification:** the full auth harness (47 assertions, in-memory Prisma stub)
reproduced the bug before the fix and passes after it; the fallback SQL was run on
real Postgres (PGlite) for six storage formats; the controller harness checks the
route/schema/trim/409 behaviour; the repair tool ran against a real Postgres
seeded by the project's own migrations (all nine apply cleanly);
`typecheck` is clean for backend, storefront, admin, publisher and shared-types.

## 4j. Pre-order (campaign) page fixes (2026-09-29, fourth pass)

Three reported defects on `CampaignDetailView`, all fixed and browser-verified:

1. **Add-ons were a hardcoded demo list.** When the campaign payload had no
   `availableAddons`, the component silently rendered four invented extras
   (cloth board, resin miniatures, metal coins, dice tower). Customers could
   tick items that had no `product_addons` row — the order API would then
   reject them with «افزونهٔ نامعتبر برای این محصول».
   Fix: the component now fetches REAL active add-ons from the new public
   endpoint `GET /v1/catalog/products/:slugOrId/addons` (storefront proxy
   `app/api/products/[slugOrId]/addons`) using the campaign's `productId` —
   note the embedded `game` is usually absent on panel-created campaigns, so
   `gameId`/`game.id` alone never worked here. Empty list = honest empty
   section; no demo data anywhere.
2. **«نحوه سفارش» / «روند تولید» copy was baked into the JSX.** Two new nullable
   campaign columns `ordering_guide_fa` / `production_process_fa`
   (migration `20260929183738_add_campaign_guides`), added to
   `CAMPAIGN_UPDATE_FIELDS` (create + update whitelists) and `campaignSchema`,
   with textareas in BOTH panels' shared `CampaignForm`. Empty string = the
   storefront's built-in default text renders; clearing the field deliberately
   is how you get the default back.
3. **Payment-plan card text invisible in light theme.** NOT a token problem:
   the global `button[class*="bg-violet-"] { color: #fff !important }` rule in
   `app/globals.css` (plus its `*` children rule) matches ANY button carrying a
   violet class — including the selected plan card's `bg-violet-500/15`, a 15%
   tint. White text on a near-white tint. The card now takes its selected
   background from a `color-mix` of theme variables (no violet utility class),
   so the global button rule cannot touch it; verified `rgb(18, 12, 43)` text
   on both themes.

---

## 4k. Publisher delete/deactivate + the publisher card number (2026-09-30, fifth pass)

Two reports: «ناشر ها را نمی‌شود حذف یا غیر فعال کرد» and «بخش نشان دادن شماره
کارت ناشر نیز گاهی مشکل می‌خورد». Both reproduced against the local stack
(`DELETE /v1/publishers/:id` → HTTP 500; the storefront vendor page rendered an
empty bank box), then fixed and browser-verified.

### 1. Delete hard-failed with P2003 whenever a settlement existed

`PublishersService.remove` counted only `products` and `campaigns` before
choosing between a hard delete and a soft `status: "closed"`. `Settlement` (and
`Campaign`, `Product`) hold a **RESTRICT** FK to the publisher, so a publisher
with settlements but no products (very common once old products are archived)
went down the delete path, Prisma threw `P2003`, and the controller turned it
into a raw **500 «Internal server error»** — the admin's click did nothing at all.

Fix: `settlements` is now part of the reference count, and the delete itself is
wrapped in a foreign-key catch that falls back to deactivation, so a relation we
do not count yet can never surface as a 500 again. The response distinguishes the
outcomes (`{ deleted: true }` vs `{ deactivated: true, status: "closed" }`) and
both panels now say which one happened instead of closing the modal silently.

### 2. Deactivating a publisher left its products on sale

`catalog.service` filtered `status: "active"` on products only. A publisher set
to «بسته/غیرفعال» vanished from the vendor list, but its products stayed in the
shop — and because the storefront resolves a game's vendor from the public
publisher list, those products rendered **with no publisher at all** (and the
checkout could not name a destination card). The public catalog now requires
`publisher: { status: "active" }` for products and campaigns, so deactivation
means what an admin expects: this publisher stops selling.

### 3. The card number never reached the storefront (and edits were overridden)

The storefront reads `publisher.bankCardInfo` (vendor page + checkout). The public
catalog exposed only the flat columns, and spread the legacy payload **last** —
so:
* a publisher created in the panel (no payload) showed **no card** in the shop
  while the panel displayed one;
* for store-seeded rows, the frozen `payload.bankCardInfo` copy overrode **every
  later admin edit**, so a card the admin had just corrected kept showing the old
  number.

Fix: `bankCardInfo` is now built in `CatalogService.withBankCardInfo` from the
normalized columns, which always win; the payload is never consulted for the card
number, the sheba or the holder. Migration
`20260930120000_backfill_publisher_bank_columns` copies payload-only values into
the columns once (only where the column is NULL), so nothing that existed solely
in a seed payload is lost. The bank *name* has no column: it is derived from the
card's BIN (18 Iranian BIN prefixes, matched longest-first) and falls back to the
payload's name only when the BIN is unknown — the displayed bank therefore always
matches the card being displayed. `seed.store.ts` now also writes `bankSheba`,
which it had silently left in the payload.

### 4. Emptying a bank field could not clear it

`updatePublisherBodySchema` ran every body through `stripNulls`, and the admin
form sends `null` for each input the user emptied — so clearing a wrong card
number (or city, or contact) silently kept the old value. The transform now keeps
an explicit `null` for the publisher columns that are actually NULLable
(`NULLABLE_PUBLISHER_FIELDS`); required fields (`slug`, `nameFa`, `status`, …)
still swallow the null, so no client can blank a NOT NULL column.

### Verification

* `scripts/test-publishers.mjs` (25 checks, registered in `run-smoke-tests.mjs`):
  create → public `bankCardInfo` → stale-payload precedence → card edit/clear →
  product in catalog → DELETE with a settlement = **deactivate, not 500** →
  vendor/product 404 + out of the catalog → DELETE with no references = real
  delete. `npm run test:smoke` → **18/18 suites** green.
* Browser: admin publisher list → «حذف» on a publisher with a product and a
  settlement now shows «... به وضعیت «بسته / غیرفعال» منتقل شد» and the row badge
  turns «بسته»; the detail page lists the card number and says «ثبت نشده — پرداخت
  کارت‌به‌کارت مشتریان غیرفعال است» when it is empty; the storefront vendor page
  renders «بانک ملی ایران - نگار صادقی» / `6037991000000002`.
* Environment note: the local database was one migration behind (`add_user_full_name`),
  which made every login 500 once the Prisma client was regenerated. `prisma migrate
  deploy` against the local DB fixed it (`full_name` is now a real column).

---

## 4l. Delivery address from the checkout page (2026-09-30, sixth pass)

Reported: «خریدار باید بتواند در صفحه checkout هم آدرس اضافه کند، الان فقط می‌تواند
در پنل کاربری اضافه کند». The checkout listed whatever addresses existed and had no
way to create one — worse, with none it sent a PLACEHOLDER id
(`addressId: 'checkout-address'`), which the orders API rejects (`addressId` is a
uuid), so a new customer could not place an order at all.

* `AuthContext` gained `addAddress` + `refreshAddresses` (both against
  `/api/me/addresses`, i.e. `POST /v1/customers/me/addresses`). The address belongs
  to the signed-in customer and is re-read after every write, so the profile page and
  the checkout can never disagree about the list.
* `CheckoutView` now has an inline «افزودن آدرس جدید» form (title, recipient, phone,
  postal code, province, city, full address) that saves, selects the new address and
  shows it in the same radio list. Required fields are validated with Persian
  messages before the request.
* With no address the card shows an actionable hint, and submitting opens the form
  instead of failing at the API: the fake fallback address is gone
  (`currentAddress` is now `UserAddress | undefined`).
* The ORDER carries the ADDRESS's recipient name/phone, not the account's — the
  buyer may ship to somebody else.
* Default-address handling: the first address becomes `isDefault`, the list shows a
  «پیش‌فرض» badge and the default is pre-selected.

### A race worth remembering

The freshly created address was saved but NOT selected: creating it updates the
shared auth user *and* the checkout's local state in separate ticks, so the
"keep the selection valid" effect could run with the new `selectedAddressId` while the
address list did not contain it yet — and "repair" the selection back to the old
default. The checkout now remembers the intended id in a ref and applies it as soon as
the refreshed list contains it (`pendingAddressIdRef`). Browser-verified.

### Verification

* `test-storefront-wiring.mjs` (24 checks, +4 new): create an address through the
  storefront proxy, see it listed, place an order with that `addressId` (asserted on
  the order row) and delete the address again.
* Browser: with zero addresses the checkout shows the hint; the inline form saves an
  address (09120000009 / تهران) which appears selected with the «پیش‌فرض» badge; the
  destination card block shows the publisher's real card. Test addresses were removed
  from the demo database afterwards.
* `npm run typecheck:all` clean, `npm run test:smoke` → 18/18 suites.

### Still open (reported, diagnosed, NOT fixed yet)

Coupons on campaign (pre-order) lines answer «یک یا چند محصول نامعتبر یا غیرفعال
است.» — reproduced: the cart line for a campaign sends `productId = <campaign id>`
because the public campaign payload never embeds its linked product (`game` is absent
on panel-created campaigns, and `App.tsx` falls back to `campaign.id`); the real
`campaign.productId` validates fine. Related gaps: the campaign page's image does not
fall back to the product's cover (`heroBannerUrl`/`prototypeUrls` are not mapped to
the storefront's `heroBanner`/`prototypeImages`), the linked product/vendor are not
embedded, real `campaign_tiers` are not exposed, and the «quick pledge» button crashes
on a campaign with no tiers (`c.tiers[0]`). This is the next piece of work.

---

## 4m. Reviews reachable by slug (2026-09-30, seventh pass)

Reported: «مشتریها نمیتوانند نظر ارسال کنند دیگه دکمه کار نمیکنه ارور میده شناسه محصول برای
دریافت نظرات لازم است». That message is emitted by the storefront's OWN reviews proxy
(`app/api/reviews/route.ts`) — the backend keys reviews by product **id**
(`/v1/reviews?productId=…`) and the product page only ever sent what it had. Every route
or session where the id was missing while the slug was known (a page fed from a `payload`,
products attached to a campaign, a deep link that only carries the slug) hit that error and
the write button could not be used at all.

* The proxy now accepts either identifier. `GET /api/reviews` takes `?productId=` **or**
  `?slug=` (the slug resolved through the public catalog,
  `GET /api/v1/catalog/products/:slug`) and always answers with the canonical `productId`
  in `data`; `POST /api/reviews` resolves a body `slug` into `productId` before forwarding.
  When neither can be resolved it answers 400 «محصول برای دریافت نظرها پیدا نشد. لطفاً
  صفحه را دوباره باز کنید.» — actionable text instead of a technical error.
* `useProductReviews(productId, productSlug?)` remembers the id the SERVER resolved
  (`serverProductId`) and writes with it, so a page that only knows the slug still posts a
  real id; with no identifier at all it stops the spinner with an explanation instead of
  hanging on a product page that never finishes loading.
* `ProductReviews` gained an optional `productSlug` prop and `GameDetailView` passes
  `game.slug`.

### Verification

* `test-storefront-wiring.mjs` (+3 → 27 checks): reviews load from a slug, the slug is
  resolved to the product id, and a request with no identifier answers the clear message.
  `npm run test:smoke` → 18/18 suites; `npm run typecheck:all` clean.
* curl: `?slug=dixit` → 200 with the resolved uuid; no params → 400 with the clear message;
  `?productId=…` unchanged; `POST /api/reviews` with `{ slug: 'rummikub', … }` → 201.
* Browser, end to end (customer `09121111111` on `/shop/dixit`): «نظرات» tab → «نوشتن نظر»
  → stars + body → «ثبت نظر» → «نظر شما ثبت شد» and the review appears in the list with
  the «نظر شما» badge. The test review was deleted afterwards, and the product's stored
  aggregate (`rating`/`reviews_count`) was re-synced to its live approved reviews.

---

## 4n. Wallet payment cards readable in light mode (2026-09-30, eighth pass)

Reported: «رنگ کارت پرداخت با کیف پول در تم لایت مشکل دارد». The theme's light-mode contrast
guard in `app/globals.css` covers `.text-violet/-purple-300/400/500/600` and
`.text-gray/-slate-300/400`, but NOT the emerald / amber / rose shades — so any surface
written with a pale shade meant for a dark background (`text-emerald-200`, `text-amber-200`,
`text-amber-300/90`, `text-rose-200`) rendered nearly invisible once the surface tokens
became light.

* `CheckoutView` — the wallet credit card «پرداخت کامل این سفارش از موجودی کیف پول»
  (`text-emerald-200` → `text-emerald-700 dark:text-emerald-300`) and the three rose
  notices in the same payment card (auth required, submit error and their sub-text) now use
  light-first shades with a dark variant.
* `UserProfileDashboard` — the «مزایای پرداخت با کیف پول» card was `text-amber-300/90` on
  `bg-amber-500/10`; now `text-amber-700 dark:text-amber-300/90`.
* `VendorAdminDashboard` — same defect on the read-only receipts notice (`text-amber-200`).

### Verification

* Repo-wide sweep for pale shades without a paired `dark:` variant: the only remaining ones
  sit on a deliberately dark background (`bg-rose-950/90` toast in `App.tsx`, the lightbox
  overlay) and are unchanged.
* `npm run typecheck` clean, `npm run build` + `next start -p 3000`, then in the browser in
  light mode: the checkout wallet card computed `color: rgb(4, 120, 87)` (emerald-700) on the
  pale emerald tint, and the profile wallet card resolved to amber-700 (both readable); in
  dark mode the profile card still resolves to the pale amber it had before.

## 4o. Throttled requests were reported as 500 instead of 429 (2026-09-30, ninth pass)

A load test of the storefront surfaced this: once the backend's rate limiter kicked in,
every rejected request came back as a **500 Internal Server Error** instead of the correct
429.

`@fastify/rate-limit` does not raise a Nest `HttpException`; it throws a plain `Error`
carrying `statusCode = 429` (`node_modules/@fastify/rate-limit/index.js:32`).
`AllExceptionsFilter` only checked `instanceof HttpException`, so it stamped throttle
rejections as `INTERNAL_SERVER_ERROR`. Clients could not tell "slow down" from "broken", the
monitor's error stream filled with fake 500s, and no `Retry-After` reached the client.

Fixed in `apps/backend/src/common/filters/all-exceptions.filter.ts`: read `statusCode` /
`status` off the thrown value when it is not an `HttpException`, keep it when it is a valid
4xx/5xx, and give 429 a Persian message plus a `TOO_MANY_REQUESTS` code. Verified by sending
700 requests from one IP: 599 × 200 + 101 × 429, zero 500s, `Retry-After: 56`,
`x-ratelimit-*` present, and the log line is now a WARN instead of an ERROR.

### The limit is now tunable

`RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW` are read in `configuration.ts` and used by `main.ts`.
The defaults stay 600 / "1 minute", so production behaviour is unchanged. This exists because
of an architecture detail worth remembering: `src/lib/backend-proxy.ts` calls the API
server-to-server **without forwarding the visitor's IP**, so every storefront visitor arrives
from the same address and shares the single 600 req/min bucket (~10 req/s for the whole
site). The limit is therefore reached long before the application is under real strain.
Raising it is a stopgap only — the real fix is forwarding the end-user IP.

## 4p. Receipts on disk, publisher-side receipt preview, and the phantom installment button (2026-09-30, tenth pass)

Three reports from the store owner, all in the card-to-card receipt path.

### 1. Receipts were stored in the database, not on the server's disk

`ReceiptImageUploader` read the chosen photo with `FileReader.readAsDataURL`, downscaled it on
a canvas and handed the resulting **base64 data URL** up the tree. That string is what
`POST /v1/orders/:id/receipt` and `POST /v1/installments/:id/pay` wrote into
`receipt_image_url`. So whole images lived in Postgres rows, every order/installment response
that mentioned a receipt carried hundreds of kilobytes of base64, and the file existed nowhere
an operator could reach.

Receipts now take the same on-disk path product media already used:

* `POST /v1/uploads/receipts` (`uploads.controller.ts`) stores the raw image bytes through
  `UploadsService.save` — i.e. into `UPLOAD_DIR` under a random name — and answers with the
  public URL. It is guarded by `AuthGuard` only: every logged-in customer uploads the receipt
  for their own order, so it needs no panel permission.
* `app/api/uploads/receipts/route.ts` is the storefront proxy. It requires a bearer token,
  rejects any non-`image/*` body, and forwards the bytes unchanged — no multipart on either
  side, matching the backend's raw-bytes contract.
* `ReceiptImageUploader` compresses to a JPEG blob (`canvas.toBlob`, 1200 px long edge, q0.85 —
  phone photos arrive at 3–8 MB and the backend refuses anything over 5 MB) and uploads it,
  reporting the returned URL through the same `onImageChange` prop, so its four callers are
  unchanged. A failed upload now clears the selection and shows the server's message instead
  of quietly keeping a receipt the server never received; with no session it asks the customer
  to log in first.

Verified against a real login: `POST /api/uploads/receipts` → 201 with a
`…/api/v1/uploads/20260930-….png` URL, the file present in `apps/backend/uploads/`, and a
`GET` of that URL byte-identical to what was uploaded. Unauthenticated → 401, non-image body
→ 400.

**Operational note:** the returned URL is built from `UPLOAD_PUBLIC_BASE_URL` when set,
otherwise from the calling host. In production that variable must name the public API origin,
because a browser cannot fetch `http://localhost:4000`. Product images already had the same
requirement.

### 2. A publisher could not actually look at a receipt

`apps/publisher-panel/src/app/(panel)/receipts/page.tsx` rendered each receipt as a bare
`<a href={receiptImageUrl} target="_blank">`. Against the base64 values above that link opens
nothing at all — browsers refuse top-level navigation to `data:` URLs — so a publisher was
being asked to approve a receipt they could not see.

Both the pending queue and the reviewed archive now render a **thumbnail inside the button**,
and clicking it opens a modal showing the receipt at full size, alongside the existing
approve/reject actions (the “open in a new tab” link stays, and now works for real URLs).

### 3. Cash orders offered a “پرداخت اقساط” button

In `src/components/UserProfileDashboard.tsx` the order card's installment button was rendered
for **every** order; only the badge above it was conditional. A cash order — one with no
installments at all — therefore showed “پرداخت اقساط” and opened the installments modal on an
empty schedule, inviting the customer to pay installments that do not exist.

The button now renders only when the order really has installments
(`allInstallments.filter(item => item.orderId === order.id)`), and when none of them is still
`pending` its label becomes “مشاهده اقساط” rather than “پرداخت اقساط”. `order-mapper.ts`
omits `installmentStages` entirely for cash orders, which is what makes the check reliable.
`OrdersTrackerView` already gated on the same data and needed no change.

Verified in the browser as the seeded customer who owns 9 orders: `ON-1001` and `ON-1005`
(zero installments) show no button, while the seven orders carrying a 3-stage schedule keep
it.

### Verification

* `npx tsc --noEmit` clean for the storefront, `apps/publisher-panel` and `apps/backend`.
* `npm run test:smoke` — **18/18 suites**, including `test-uploads.mjs` and
  `test-publisher-receipts.mjs`.
* `next build` for both front-ends, then browser checks: the publisher receipts page shows a
  thumbnail and opens the full image for order `ON-1002`; the customer's order list hides the
  installment button for the two orders that have no installments.

---

## 4q. One product, not two: a live campaign owns the product (2026-09-30, eleventh pass)

The report: «بین محصولات پیش‌خرید در کمپین و آماده فروش در فروشگاه یک فاصله وجود دارد» — the same
board game could be bought twice, once as a ready product and once as a pre-order, at two different
prices with two different images, and the pre-order line in the cart was not even the product.

### What was actually wrong

* `catalog/products` listed every active product, campaign or not, so a product being pre-sold sat
  in the shop grid next to its own campaign.
* `catalog/campaigns` embedded nothing but the legacy `payload` (and for panel-created campaigns,
  nothing at all), so the storefront never learned the linked product: a pledge/pre-order cart line
  fell back to `campaign.game?.id || campaign.gameId || campaign.id` and lost the product entirely.
  That is also the root of the old «کد تخفیف برای این سبد خرید قابل استفاده نیست.» — the order and
  the coupon engine both saw `productId = <campaign id>`.
* `campaign.basePriceToman` was an independent number while the order prices a campaign line from
  `products.price_toman`: the page advertised one price and the order charged another.
  `heroBannerUrl` and the product's cover were independent images that drifted the moment either was
  edited.
* `POST /v1/campaigns` never checked that the product belonged to the campaign's publisher.

### The rule now

A campaign and the product it pre-sells are ONE thing: the product is the price, the art and the
identity; the campaign is only how it is sold while it is being produced.

* `listProducts` excludes products with a LIVE campaign (`campaigns: { none: { status: "active" } }`)
  — such a product is a pre-order, so it belongs to its campaign page, not to the ready grid. The
  moment the campaign stops being active the product returns to the store on its own.
* `getProduct` recomputes `preorderCampaign` / `campaignId` / `isKickstarter` LAST, from the
  database, so a stale payload copy can no longer keep a product flagged as a pre-order and a live
  campaign can no longer be hidden.
* The public campaign payload (`presentCampaign`) now carries the linked product as `game` (the same
  columns + payload shape `/catalog/products` serves), `productId`/`gameId` = the product's id,
  `basePriceToman` = the product's price, the publisher as `vendor` (bank card included), and
  `heroBanner`/`prototypeImages` that fall back to the product's cover and gallery when the campaign
  has no art of its own — a panel-created campaign without a hero image now shows the product cover
  instead of a broken image.
* `CampaignsService.create` refuses a product that belongs to another publisher, and create/update
  always take `basePriceToman` from the linked product (a posted base price is ignored).
  `ProductsService.update` pushes a price change into that product's campaigns, so the panels show
  the same number the storefront charges.
* Both panel campaign forms render «قیمت پایه» as a read-only value taken from the selected product
  (the product picker now shows each price), and no longer send `basePriceToman` at all.
* Storefront: a pre-order/pledge cart line carries the PRODUCT id (`campaign.productId ||
  game.id || gameId || campaign.id`); `normalizeCampaign` derives `gameId`/`productId`/
  `basePriceToman` and the image fallbacks for payload-shaped records too; the product page of a
  pre-order product shows «در حال پیش‌خرید — از صفحهٔ کمپین سفارش دهید» with the add-to-cart button
  disabled and the campaign CTA in its place; and `App.tsx` fetches such a product by slug when it is
  absent from the catalog list, so a direct link opens the product page instead of silently falling
  back to the shop grid.
* Old carts keep working: a line carrying the CAMPAIGN id where the product id belongs is resolved
  through the campaign to its real product, in both `OrdersService.create` and the coupon pre-check,
  so a cart saved before this change can still be checked out.
* Deliberate boundary: the ORDER API itself stays permissive — it prices a plain line for a
  campaign-linked product like any other line. The storefront is the gate that routes a pre-order to
  its campaign page; rejecting the line server-side would break admin-created orders and the
  legacy-cart path above.

### Verification

* New suite `scripts/test-campaign-product-sync.mjs` (**26 checks**): the live-campaign product is
  absent from the ready catalog but reachable by slug with `preorderCampaign`; the campaign embeds
  the product with a matching price and the product's own art; a campaign for another publisher's
  product is refused with the ownership message; a posted base price is replaced by the product's; a
  product price change reaches both the panel view and the public payload immediately; and a legacy
  campaign-id line still checks out onto the real product.
* `npm run test:smoke` — **19/19 suites** (the new suite is in the runner; the storefront wiring
  suite still passes).
* Browser: the pre-order product page renders the notice, the disabled button and the campaign CTA;
  the campaign page shows the product's cover and ۱٬۵۰۰٬۰۰۰ تومان.

---

## 4r. Discount codes: ownership, scopes and per-buyer limits (2026-09-30, twelfth pass)

The report: «الان کد تخفیف فقط روی محصولات آماده اعمال می‌شود ... باید بتوان کد تخفیف را روی
پیش‌خرید، اقساط یا هرچیزی اعمال کرد ... هر ناشر فقط محصولات خودش ... ادمین می‌تواند کد تخفیف عمومی هم
بسازد ... ممکن است یک کد تخفیف نامحدود باشد ولی برای هر نفر فقط چند بار مصرف باشد.»

### What was actually wrong

* A code was rejected outright for a pre-order cart («محصول نامعتبر»), because the cart line carried
  the campaign id (see §4q) — and nothing in the engine told a ready line, a pre-order line and an
  installment line apart.
* There was no owner: `coupons` had no `publisher_id`, the publisher panel had no coupon page and the
  `publisher` role had no `coupons.*` permission, so only an admin could create a code — and an
  admin-created code automatically applied to every publisher's products.
* There was one usage counter and no per-buyer one: «نامحدود، ولی هر نفر یک بار» was impossible.
* A restricted coupon discounted the WHOLE cart as soon as one matching line was present, and the
  minimum purchase was measured against the whole cart as well.

### The rule now

* Migration `20260930150000_coupon_ownership_and_scopes` adds `coupons.publisher_id` (NULL = public),
  `coupons.per_customer_limit`, `coupons.applies_to` (JSON, default `["product", "preorder",
  "installment"]`) and the `coupon_redemptions` ledger (one row per application, both FKs cascade).
  Existing coupons become public, unlimited per buyer and valid on every line — nothing changes for
  them.
* Line scopes: a line is a `product` line or a `preorder` line (campaign lines) — the two are
  exclusive — and `installment` is a modifier for lines paying through a plan. So «محصولات آماده» no
  longer covers pre-orders, «پیش‌خرید» covers campaign lines only, and «اقساط» covers every line paid
  in installments. All three (the stored default) means any line.
* The discount is computed on the ELIGIBLE subtotal — the lines the coupon may actually touch (scope
  + publisher + restriction) — and the minimum purchase is measured against that same subtotal. A
  coupon restricted to one product no longer discounts the rest of the cart.
* Ownership: a publisher can only create, list, edit and deactivate their OWN codes, can only
  restrict them to their own products and campaigns (customer scope is admin-only), and can never
  mint a public code. Ownership cannot be transferred by an update. The admin list gained
  `owner=public|publisher` and an owner column.
* Per-buyer limit: counted from `coupon_redemptions`. The order transaction is now split into
  `prepareForOrder` (validate + `SELECT … FOR UPDATE` on the coupon row) and `consume` (usage count
  + ledger row, after the order exists, in the same transaction). A rolled-back order consumes
  nothing, and two simultaneous orders cannot both pass a one-use-per-customer limit.
* Restrictions must point at real rows and at rows the caller owns; a dangling restriction used to
  make a coupon silently unusable, and a publisher could previously have restricted a code to
  another publisher's product.
* Panels: the admin coupons page was rewritten (owner + scopes + per-person columns, an owner
  filter, and a dialog with the owner selector, the three scope checkboxes, the per-buyer limit and a
  restriction editor with product/campaign/category/customer pickers). The publisher panel gained a
  «کدهای تخفیف» page (sidebar entry + `/coupons`) with the same editor minus the owner selector and
  minus the admin-only scopes; its pickers list only their own products and campaigns.
* Seed: the `publisher` role now holds `coupons.read/create/update/delete`. **Re-run
  `npm run db:seed` after deploying** — without it the publisher panel's coupon page answers
  «دسترسی غیرمجاز» for every publisher account.

### Verification

* `scripts/test-coupons.mjs` grew to **52 checks**: the ownership matrix (403s for another
  publisher's code/product/owner, a NAMED refusal when a publisher's code meets someone else's cart,
  privacy of the two lists, non-transferable ownership), the scope matrix (preorder-only vs
  ready-only vs installment-only, each accepted on its own kind and refused on the others), the
  narrower discount base, the empty `appliesTo` refusal, the per-buyer limit, and a real concurrency
  race — two simultaneous orders on a one-use-per-customer code, exactly one succeeds and the
  database ends up with exactly one redemption and `usage_count = 1`.
* `npm run test:smoke` — **19/19 suites**.
* Browser: an admin-created «پیش‌خرید» code (`appliesTo: ["preorder"]`) discounted a campaign line in
  the cart (۱۸۰٬۰۰۰ تومان off ۱٬۵۰۰٬۰۰۰), while a «محصولات آماده» code was refused with «کد تخفیف برای
  نوع اقلام این سبد خرید قابل استفاده نیست.»; the publisher panel created a code through the UI
  (pinned to its own publisher, restricted to its own product) and the admin page listed it with the
  owner column; every test coupon and order was removed afterwards.

---

## 4s. Per-product cashback + discount/cashback advertising on the detail pages (2026-09-30, thirteenth pass)

The report: «کش‌بک درست کار نمی‌کند / اصلا به حساب کاربر برنمی‌گردد / برای هر محصول باید کش‌بک جداگانه تعریف کرد»
— and: the discount and the cashback must be shown prominently on the PRODUCT and CAMPAIGN detail pages.

### What was actually wrong

* Cashback existed as ONE global rate (`cashback` content setting). No product could carry its own rate, so
  «برای هر محصول جداگانه» was impossible.
* The default is seeded OFF (`db:seed` writes `isActive:false`), and no screen said so. With no per-product
  rate there was no other way to make a product pay — so on a freshly seeded database nothing ever credited,
  which is exactly the reported «به حساب کاربر برنمی‌گردد». The money path itself was verified END-TO-END
  first (a real order → receipt → admin approval → wallet + ledger; the suites below cover it): the ledger
  write, the idempotent `source_key` and the reversal all work. The gaps were the missing per-product
  control and the total invisibility of the offer in the storefront.
* `originalPriceToman` was already stored on products and tiers, but only the card grid used it — the detail
  pages never stated a discount.

### The rule now

* Migration `20260930180000_per_product_cashback` (additive, nullable): `products.cashback_percent` (NULL =
  use the default, 0 = this product earns nothing), `campaigns.cashback_percent` (a MIRROR of the product,
  like `base_price_toman`), `order_items.cashback_percent` (the effective rate **at checkout**).
* Effective rate = the product's own rate, else the policy rate while the policy is on, else 0. An explicit
  per-product rate is its OWN enablement: it is advertised and credited even while the default switch is
  off — the switch now reads «نرخ پیش‌فرض برای محصولات بدون نرخ اختصاصی فعال باشد». The `grant` blanket
  `isActive` gate was removed accordingly; with no per-product rates anywhere the old behaviour is
  unchanged (off ⇒ nothing credits).
* Campaign parity: `campaigns.service` pins the linked product's rate on create/update (a posted value is
  ignored) and `products.service.update` re-syncs the mirror on every change; the public
  `presentCampaign` pins `cashbackPercent` from the product and injects it into the embedded `game` too,
  applied LAST like the price and the pre-order flag.
* Snapshot: `orders.create` / `orders.addItem` resolve the effective rate once and store it on the order
  item; `grant` reads the snapshot, so an admin editing the product afterwards cannot change what an order
  already promised. Legacy NULL rows fall back to the policy rate.
* Grant math stays exact for a single rate; a MIXED-rate order weights each line's rate on its own eligible
  goods share (the coupon is spread over the lines proportionally, the last line absorbing the remainder),
  with the per-order cap = Σ line potential. The ledger title names the rate when uniform and just the
  order number otherwise.
* Public catalog: `/catalog/products` (+ detail) expose the effective `cashbackPercent` (DB truth applied
  after the payload merge); `/catalog/campaigns` pins the product's value. The storefront normalizers
  (`src/lib/store-shapes.ts`) coerce it, and `BoardGame`/`KickstarterCampaign` carry it.
* Panels: the admin product form has «کش‌بک اختصاصی این محصول (٪)» (empty = default, 0 = none); the admin
  and publisher product lists show a «٪X کش‌بک» badge; both campaign forms show the linked product's rate
  read-only (like its price); the cashback settings card is now labelled "default rate" and explains the
  per-product override and its independence from the switch.
* Storefront advertising: the product page and the campaign page render prominent gradient chips next to
  the price — «٪X تخفیف» with the toman saved (from `originalPriceToman`) and «٪X کش‌بک» with the exact
  toman that will reach the wallet — plus the struck-through original price. The advertised cashback amount
  is computed with the same rate the server snapshots, so the badge cannot over-promise.

### Verification

* NEW `scripts/test-product-cashback.mjs` — **37 checks, 0 failures**: per-product rate via the admin API,
  explicit 0%, campaign mirror (DB + public payload), catalog advertising (explicit / fallback / detail),
  order-item snapshot, single-rate credit at the product rate (5%, NOT the 7% default), 0% product leaves no
  ledger row and moves no money, a MIXED order credits only the 5% line, an order placed while the default
  was on keeps its snapshotted 7% after the switch is turned off, an explicit 5% product still credits while
  the default is off, and the report rows sum to the exact credits. All fixtures (orders, wallet numbers,
  product rates, campaign mirrors, the setting) are restored at the end.
* `scripts/test-cashback.mjs` — unchanged, ALL checks still pass (the single-rate path keeps the exact legacy
  formula and wording, including «کش‌بک 10٪ سفارش …»).
* `npm run typecheck:all` and the backend/storefront/panel builds are clean. NOTE: a stale `.next/dev/types`
  artifact from the removed music page broke `next build` until the generated `.next/dev` + `.next/types`
  directories were deleted — that was build cache, not source.
* `npm run test:smoke` — **20/20 suites** (the new suite is registered right after `test-cashback.mjs`).
* Browser: `/shop/catan` showed «٪۱۲ تخفیف ویژه — ۲۵۰٬۰۰۰ تومان سود شما نسبت به قیمت قبلی» next to «٪۳ کشبک نقدی —
  ۵۵٬۵۰۰ تومان به کیف پول شما برمی‌گردد» with the struck-through ۲٬۱۰۰٬۰۰۰ under the ۱٬۸۵۰٬۰۰۰ price, and
  `/kickstarter/persian-premier` showed the cashback chip (۴۵٬۰۰۰ تومان) under its base price. Then the real panel
  path was exercised: the admin product form (`/products/<id>/edit`) was used to set «کش‌بک اختصاصی این محصول» to 8
  on Catan, the storefront page immediately advertised «٪۸ کشبک — ۱۴۸٬۰۰۰ تومان» (and the public catalog returned
  `cashbackPercent: 8`), and the value was set back to empty (NULL) afterwards.

---

## 4t. The cashback promise stays visible: product page → cart → checkout → tracker → profile (2026-10-01, fourteenth pass)

§4s made the per-product rate real and advertised it on the product and campaign detail pages. It then
vanished: the drawer, the invoice, the order tracker and the profile said nothing about it. The offer was
made at the top of the funnel and never mentioned again — and nothing told a buyer WHY the wallet state
changed, which is what «به حساب کاربر برنمی‌گردد» partly was. This pass carries the SAME number all the way
down to the order card.

### One formula, three places

* `src/lib/pricing.ts` gained `cartCashback(lines, discountToman)` → `{ totalToman, byItemId }`. It mirrors
  the server grant exactly: the coupon is spread over the goods lines proportionally (the last line absorbs
  the rounding remainder), each line's snapshotted rate applies to its own eligible share, and
  `Math.round(eligible × rate / 100)` is summed. Shipping, installment interest and fees are excluded, as
  they are server-side.
* `src/lib/order-mapper.ts` gained the private `orderCashbackToman(itemsRaw, totalItemsToman, discountToman)`
  for a PLACED order: it reads the rate snapshotted on each `order_item` (not the product's rate today), so
  the tracker can never disagree with what the server granted. It is exposed as `Order.cashbackEarnedToman`
  and each item's `cashbackPercent` travels too.
* `CartItem.cashbackPercent`, `BoardGame.cashbackPercent` and `KickstarterCampaign.cashbackPercent` were added
  to `src/types.ts`.

### Where the rate comes from now

* Adding a product to the cart stamps the game's effective rate; a campaign line stamps
  `campaign.cashbackPercent ?? campaign.game?.cashbackPercent ?? 0` (both the cash and the installment
  branch). A cart is therefore self-describing — pricing never has to re-fetch the catalog.
* Carts persisted by an older build (no rate on the line) are BACKFILLED in `App.tsx` from the fetched
  catalog once it arrives, and they follow later catalog changes. Without this, every cart that predated
  this pass would silently show nothing.
* `apps/backend/src/orders/orders.service.ts`: the `myOrders` list select was missing `cashbackPercent` on
  its items, so the list endpoint dropped the snapshot and every order read as «no cashback» even when the
  grant had happened. It is now selected alongside `lineTotalToman` (`get()` already used a full include).

### The surfaces

* **Cart drawer** — a per-line «کشبک ٪X این قلم: +Y تومان» chip (Sparkles) and a total row «🎁 کشبک این سفارش:
  X تومان» with the explainer «پس از تأیید هر پرداخت … (بدون هزینهٔ ارسال و کارمزد اقساط)».
* **Checkout** — the invoice summary carries a «🎁 کشبک این سفارش» row and a notice box restating the toman
  amount and the per-approved-payment rule, so the number survives the last click before paying.
* **Order tracker** — «🎁 کشبک این سفارش: +X تومان» beside the invoice total of each order card.
* **Profile** — the order-card footer shows the same badge; the wallet benefits list no longer hides cashback
  when the default policy is off (it names the default rate, or falls back to «کشبک نقدی روی سفارشها», and
  points at the product page and the invoice for the per-product rate).
* Deliberate omission: a legacy order whose items predate the snapshot (or that simply earned 0) renders NO
  badge at all — the mapper returns 0 and the UI stays silent rather than inventing a number.
* Scope note: the tracker/profile figure is the PROMISE (gross, as of checkout). The wallet ledger stays the
  place where real credits and reversals are visible.

### Verification

* `npm run typecheck:all` clean (storefront, backend, shared-types, api-client, both panels, monitor).
* `npm run test:smoke` — **20/20 suites**; `scripts/test-product-cashback.mjs` (37 checks),
  `scripts/test-cashback.mjs` and `scripts/test-coupons.mjs` (52) unchanged and green after the display layer
  landed. The suites confirm the server math the storefront now mirrors line for line.
* Browser, signed in as `09121111111` (13 pre-existing orders), with the default policy at 3%:
  * A cart restored from an older build was backfilled — Persian Premier (۱٬۵۰۰٬۰۰۰) showed «کشبک ٪۳ این قلم:
    +۴۵٬۰۰۰ تومان» with a ۴۵٬۰۰۰ total.
  * A mixed cart with Catan (۱٬۸۵۰٬۰۰۰, a discounted line) showed ۴۵٬۰۰۰ + ۵۵٬۵۰۰ = «کشبک این سفارش: ۱۰۰٬۵۰۰
    تومان»; the checkout invoice showed the same ۱۰۰٬۵۰۰ in its summary row and its notice box.
  * A real order (ON-MUONED2P, ۳٬۳۵۰٬۰۰۰) was then placed through `/api/orders`; `/api/orders` returned
    `cashbackEarnedToman: 100500` with `cashback_percent: 3` on both items, the tracker rendered
    «🎁 کشبک این سفارش: +۱۰۰٬۵۰۰ تومان», and the profile's orders tab showed the same badge on that card.
  * Every one of the 13 legacy orders showed NO cashback badge (they predate the snapshot and map to 0), and
    the profile displayed «۳٪ نرخ پیشفرض کشبک نقدی … نرخ اختصاصی هر محصول در صفحهٔ آن و در فاکتور سفارش» in
    the wallet benefits list.

---

## 4u. The discount is a snapshot too: an order keeps the offer it was sold with (2026-10-01, fifteenth pass)

§4s/§4t snapshotted the CASHBACK rate on the order line. The discount was not: `order_items` stored
`unit_price_toman` (what the buyer pays — correct and already frozen) but nothing recorded what that price
was discounted FROM. `products.original_price_toman` is live and an admin can edit or clear it at any time,
so any "you saved X" claim read from it would silently rewrite history for every past order. The rule the
brief restated — «باید نرخ همان لحظه حساب شود و با تغییر کش‌بک تغییری نکند؛ تخفیف هم همین‌طور است» — is now
enforced for both numbers, and both are shown.

### The rule now

* Migration `20261001090000_order_discount_snapshot` (additive, nullable) adds
  `order_items.original_unit_price_toman`. Like `cashback_percent`, it is written ONCE at sale and never
  re-read from the product afterwards. NULL = the line carried no known discount (a legacy row, or a
  product with no original price) → advertise nothing, never the product's current discount.
* `discountBaseToman(original, soldUnitPrice)` in `orders.service` only keeps a value that is a REAL
  discount (`original > soldUnitPrice`); anything else is stored as NULL. The value comes from the SAME
  source as the price it is paired with — the chosen campaign tier's `originalPriceToman` when the line is
  priced from a tier, the product's otherwise — so the two can never describe different offers. Both
  pricing paths (create ~843 and add-item ~1340) snapshot it, and the `myOrders` list select returns it.
* `packages/shared-types` `orderItemSchema` gained `originalUnitPriceToman` (nullable tomans).
* Storefront: `CartItem.originalUnitPriceToman` is stamped when a line is added (together with the unit
  price, so the pair is from one moment) and backfilled for legacy carts only when the catalog's original
  price is still ABOVE that line's stored unit price. `cartSavedToman()` and `lineDiscountPercent()` in
  `lib/pricing.ts` price the saving; the order mapper derives `Order.savedToman` / `savedPercent` from each
  line's SNAPSHOT, and — importantly — omits the percentage on a mixed order (two lines at different rates
  have no single rate; only the toman sum is reported).
* Surfaces: the cart drawer shows a per-line «٪X تخفیف» chip with the struck-through original price plus a
  «Y تومان سود شما نسبت به قیمت قبلی» notice; the checkout repeats both (per line and in the invoice
  summary); the order tracker and the profile order card carry «🎯 سود شما از تخفیف (٪X): Y تومان» beside
  the cashback badge. The saving is informational — the unit prices are already net of it — so it is never
  subtracted a second time anywhere.

### Verification

* NEW `scripts/test-order-price-snapshot.mjs` — **26 checks, 0 failures**, registered in the smoke runner
  (21/21 suites now). It drives the real admin API to set a discount, places real orders and asserts: the
  line snapshots both prices; the storefront mapping reports the saving and the uniform 20%; **the
  invariance** — after the admin raises the price and removes the discount, the backend order AND the
  storefront's mapped saving are unchanged (۵۰۰٬۰۰۰ / ۲۰٪); a product with no discount and a legacy row with
  a NULL snapshot both claim nothing while the product IS discounted; a mixed order (۲۰٪ + ۱۰٪) reports the
  exact ۳۵۰٬۰۰۰ toman and no percentage; and a tier line prices from the tier and snapshots the TIER's
  ۱٬۶۰۰٬۰۰۰ original, surviving a later tier edit. All fixtures (prices, discounts, the tier, the orders,
  the wallet) are restored.
* `npm run typecheck:all` clean; `npm run test:smoke` — **21/21 suites**.
* Browser (customer `09121111111`, Catan at ۱٬۸۵۰٬۰۰۰ from ۲٬۱۰۰٬۰۰۰): the drawer showed «٪۱۲ تخفیف» with the
  struck-through ۲٬۱۰۰٬۰۰۰ (a cart line restored from the previous build was backfilled), «۲۵۰٬۰۰۰ تومان سود
  شما نسبت به قیمت قبلی» and «کشبک این سفارش: ۱۰۰٬۵۰۰ تومان»; the checkout showed «٪۱۲ تخفیف محصول» on the row
  and the saving in the summary; a real order (ON-MUOOI39L) then mapped to `savedToman: 250000`,
  `savedPercent: 12`, `cashbackEarnedToman: 100500`, and its tracker row and profile card rendered
  «🎯 سود شما از تخفیف (٪۱۲): ۲۵۰٬۰۰۰ تومان» next to «🎁 کشبک این سفارش: ۱۰۰٬۵۰۰ تومان».
* Fixed in passing: the cashback and saving banners in the drawer and the checkout notice printed
  «تومان» twice (`formatToman` already appends it).

---

## 4v. The wallet pays the FIRST installment only — and the plan catalog finally reaches the storefront (2026-10-01, sixteenth pass)

**Request (fa):** «اگر سفارش اقساطی بود باید بشود برای قسط اول هم از کیف پول یا کش‌بک استفاده کرد ولی برای بقیه اقساط نمی‌شود»

The wallet has exactly TWO jobs, and nothing else:

1. **A non-installment (cash) order can be settled IN FULL** from it — the old `paymentMethod: "wallet"` path.
2. **An installment order can have its FIRST installment (پیش‌پرداخت) paid from it**, at order creation, via the new
   `createOrderBodySchema.walletFirstInstallment: boolean`. Every later installment stays card-to-card with a receipt.
   There is deliberately NO wallet option for installment #2…n anywhere in the UI, and the API refuses it.

### Backend

* `installments.service.ts`: new **public** `settleAdvanceFromWallet(orderId, customerId, actorId?, tx?)`. It settles exactly the
  `installmentNumber === 1` rows of the order's plan lines: writes one `payments` row per installment (`method: "wallet"`,
  `status: "succeeded"`), links it, marks the installment `paid` with `paidAt`, debits the wallet with a
  `wallet_transactions` row (`type: "order_pay"`, «پیش‌پرداخت سفارش X از کیف پول»), grants cashback with
  `cashbackInstallmentSourceKey(id)` and re-derives the order state. A short balance aborts the whole transaction — no
  order, no debit («موجودی کیف پول برای پرداخت قسط اول این سفارش کافی نیست.»).
* The state derivation is now shared: the private `recomputeOrderState(tx, orderId, { promote, untouchedPaymentStatus, actorId, event })`
  is called by BOTH `verify()` (unchanged behaviour — the approved-receipt path) and `settleAdvanceFromWallet()`. Order
  status `processing`, payment status `partially_paid` (`paid` when everything is settled), stock `held`.
* `orders.service.ts`: `create()` accepts `walletFirstInstallment`; validation is explicit — the flag on a cart with no plan is
  a 400 («این سفارش قسطی نیست؛ برای پرداخت کامل از کیف پول، گزینهٔ پرداخت با کیف پول را انتخاب کنید.») and full wallet
  settlement of an installment order keeps its own 400 («پرداخت کامل با کیف پول برای سفارش‌های اقساطی امکان‌پذیر نیست؛
  قسط اول را با گزینهٔ کیف پول بپردازید و بقیه را کارت‌به‌کارت.»). The advance is settled AFTER
  `generateForOrderItems` + `applyDiscountToSchedule`, so the schedule it pays is the coupon-corrected one.
* `installments.pay()`: a later installment now refuses the wallet by name — 400 «…فقط قسط اول (پیش‌پرداخت) هنگام ثبت سفارش
  می‌تواند از کیف پول پرداخت شود…». Cashback fires for a wallet-paid advance exactly as for an approved receipt.

### Storefront

* `src/lib/pricing.ts`: `CartTotals.advanceToman` (the coupon-corrected first installment) — documented as the ONLY
  wallet-eligible part of an installment order; `payableTodayToman` = that advance + the amount owed outside the schedule.
* `CheckoutView.tsx`: the wallet card offers «پرداخت کامل این سفارش از موجودی کیف پول» on a cash cart and
  «پرداخت قسط اول (X) از موجودی کیف پول» on an installment cart (never both), with the balance and the rule spelled out;
  the summary row becomes «قسط اول از اعتبار کیف پول:»; the payload sends `walletFirstInstallment: true`; the CTA reads
  «ثبت سفارش و پرداخت قسط اول از کیف پول» when nothing is left to transfer today, and the receipt/deposit-time block is
  hidden then (with a line saying the LATER installments are card-to-card to that same card). The first-installment receipt
  upload is skipped for a wallet-paid advance — the server already marked those rows paid.
* `UserProfileDashboard.tsx`: the wallet intro and benefits list now state that the first installment IS payable from the
  wallet and that every later installment is card-to-card only.

### Three silent-drop bugs found while verifying this in a browser (all fixed)

1. **The plan catalog never reached the storefront.** `app/api/payment-plans/route.ts` called the backend's
   authenticated `/api/v1/payment-plans` WITHOUT forwarding the caller's token (the route's own "public GET" comment assumed
   an authenticated caller), and `src/lib/payment-plans.ts` never sent one. The proxy answered 401 → empty list → **every**
   plan picker showed «پرداخت نقدی» only, so an installment order could not be placed at all. The proxy now forwards
   `Authorization` (via `authHeader`), the client sends the stored session token, an EMPTY answer is no longer cached, and
   `AuthContext.saveTokens` dispatches `onito:auth-changed` so the catalog is re-read the moment a customer signs in
   (the app shell requests it once on boot, before login).
2. **`paymentMethod: "wallet"` was sent for installment orders.** The checkout compared `walletApplied === cardPayable`,
   which is TRUE on a pure-installment cart (today's payable IS the advance), so the order was refused with the
   "full wallet payment is not available" 400. It now keys off the `walletCoversAll` flag (`!hasInstallmentItems`).
3. **The orders proxy dropped the flag.** `app/api/orders/route.ts` builds an explicit field whitelist; `walletFirstInstallment`
   was not in it, so the order was created with every installment pending and no wallet debit — the customer saw
   "paid from the wallet" on the way in and an unpaid order afterwards.

### Verification

* NEW `scripts/test-wallet-advance.mjs` — **24 checks, 0 failures** (registered in the smoke runner). Live, against the real
  backend: both refusals with their Persian text, the empty-wallet refusal, the advance settled on every plan line with
  `paidAt`, later installments pending, order `partially_paid`, an `order_pay` ledger row and a wallet debit of EXACTLY the
  advance (cashback credited back into the same wallet is accounted for), succeeded `method: "wallet"` payments, advance <
  schedule total, a LATER installment refusing the wallet by name and then accepting a card-to-card receipt
  (`under_review`), and cashback granted on the advance at the product's rate (24,667 on 616,666 at 4%). Fixtures restored.
* `scripts/test-storefront-wiring.mjs` gained 7 checks for the two hops above: the plan catalog is served (and contains real
  installment plans) THROUGH the storefront proxy, and an order placed through the proxy with `walletFirstInstallment` has its
  installment #1 settled by a succeeded wallet payment, later ones pending, `partially_paid`, one ledgered `order_pay` equal
  to the advance and a wallet drop of exactly that amount. Cleanup now also removes the wallet rows and restores the balance.
  **36 checks, 0 failures.**
* Browser (customer `09121111111`, Persian Premier campaign, ۳ قسطی = ۳×۵۰۰٬۰۰۰, wallet funded to ۵٬۰۰۰٬۰۰۰): the campaign
  page showed the three real plans (it previously offered cash only); the checkout showed the advance checkbox, ticking it
  flipped the summary to «قسط اول از اعتبار کیف پول: - ۵۰۰٬۰۰۰ تومان», «مبلغ قابل پرداخت امروز: ۰ تومان» and the CTA to
  «ثبت سفارش و پرداخت قسط اول از کیف پول», and hid the receipt upload; the order came back `processing` /
  `partially_paid` with installment #1 `paid`, a ۵۰۰٬۰۰۰ `wallet` payment, an `order_pay` ledger row and a wallet of
  ۴٬۵۱۵٬۰۰۰ (۵٬۰۰۰٬۰۰۰ − ۵۰۰٬۰۰۰ + ۱۵٬۰۰۰ cashback); the tracker rendered «پیش‌پرداخت — پرداخت شده در ۱۴۰۵/۷/۹» for #1 and
  «واریز / ارسال رسید» (no wallet option) for #2 and #3. The test order and its wallet rows were deleted and the wallet
  restored to ۷۳۹٬۲۰۰.
* `npm run typecheck:all` clean.

---

## 4w. «سود شما از این خرید»: ONE gold card instead of two competing chips (2026-10-01, seventeenth pass)

§4s put the discount and the cashback «in the customer's face» as two separate chips under the price.
The numbers were right, but the same story was then told twice on one screen and the customer still
had to add it up. Both detail pages now carry ONE summary card instead.

- **`src/components/SavingsCard.tsx`** — a single gold card («سود شما از این خرید») that prints
  `discount + cashback` as the headline, spells the split out in parentheses
  (`قیمت − تخفیف − کش‌بک`), gives each term its own chip and says where the cashback money goes (the
  wallet). It renders nothing when neither term exists, so a product with no savings never shows an
  empty gold box, and it is deliberately theme-independent (explicit gold stops + dark brown text)
  because the amber Tailwind family is remapped per accent preset.
- **One source of truth for the numbers.** The card is fed by exactly the values §4s already pinned:
  `originalPriceToman` (or the campaign tier's) minus the payable price for the discount, and the
  backend-pinned `cashbackPercent` on the GOODS (game/edition + add-ons × quantity, no shipping, no
  plan interest) for the cashback — the same base `CashbackService` credits, so the card can never
  promise money the wallet will not receive. The campaign card multiplies the whole selection by the
  chosen quantity.
- **The two §4s chips were dropped here** from `GameDetailView`/`CampaignDetailView` (their content
  lives inside the card now), and the struck-through «قیمت بدون تخفیف» / «قیمت بازار» rows from both
  passes collapsed into one readable row per page. Nothing else from §4s–§4v changed. *(Superseded in
  §4y: the chips were put back and the card itself became a narrow strip.)*

### Verification

* `npx tsc --noEmit` clean for the storefront; `/shop/[slug]` and `/kickstarter/[slug]` answer 200 in
  dev and the served bundles contain the card.
* No backend change at all: the card only re-presents the numbers the catalog already pins, so an
  unreachable backend degrades to the same (empty, or discount-only) card as before.

---

## 4x. The production-target card counted fake pre-orders (2026-10-01, eighteenth pass)

The campaign page's «روند حدنصاب تولید (Production Target)» card was fed by constants, not by data:
`CampaignDetailView` fell back to `targetQuotaCount || 150` and
`currentPreordersCount || campaign.backersCount || 118`, and the seeded payloads themselves carried a
hand-written `currentPreordersCount: 118` / `92` next to a `backersCount` that **no order flow ever
updated**. Nothing in the system incremented those counters, so the card showed a fixed 118/150 = 79%
forever — including for a brand-new campaign with zero orders.

- **Backend: a live tally per campaign.** `CatalogService.preorderStats()` aggregates the REAL order
  lines (`OrderItem.campaignId` is written by checkout for every campaign line): units = Σ`quantity`,
  backers = distinct `order.customerId`, pledged = Σ`lineTotalToman`, excluding `cancelled`/`refunded`
  orders (the same rule the orders module uses for "alive" orders). `listCampaigns()` aggregates every
  listed campaign in one query, `getCampaign()` one. The public record is overlaid — LAST, so real data
  always beats the seeded payload copy — with `preordersCount` (units), `backersCount` (distinct
  customers) and `raisedToman` (pledged value of those lines). The stale `currentPreordersCount` key is
  removed from the response so no client can read it as a tally again. `targetQuotaCount` and
  `goalToman` stay what they always were: publisher-editable content.
- **Storefront shows the real numbers.** `CampaignDetailView` no longer invents 150/118: a campaign
  with no declared target says «حدنصاب هنوز اعلام نشده» and the bar stays empty, and the bar has no
  minimum width any more, so zero orders look like zero. The line under the bar spells out that the
  tally is live and counted from orders placed on the site (cancelled ones excluded).
- **Hero and cards.** The big metric reads `preordersCount` (units, «نسخه پیش‌ثبت‌نام شده») with
  `backersCount` as the customer count; the money bar is relabelled «٪ تأمین‌شده» because it measures
  `raisedToman / goalToman` — calling it «٪ از حدنصاب» / «٪ پیش‌ثبت‌نام تکمیل شده» was what made the
  production quota look like it moved with money. `KickstarterHero` only prints a quota when the
  campaign declares one.
- **Seeds/types.** `currentPreordersCount` was deleted from `src/data/mockData.ts` (the source of
  `prisma/seed.store.ts`), `src/types.ts` gained `preordersCount?: number` with `targetQuotaCount` now
  optional, and `normalizeCampaign()` drops the legacy counter defensively.

### Verification

* `npx tsc --noEmit` clean for the storefront. In `apps/backend`, `npm run db:generate` (the Prisma
  client had never been generated in this workspace) followed by `npx tsc --noEmit -p tsconfig.json`
  is clean too — the "284 pre-existing errors" this repo used to report were all missing-Prisma-client
  noise.
* `/kickstarter` and `/kickstarter/[slug]` answer 200 in dev and the served bundles contain the new
  copy and the `preordersCount` field.
* Real numbers need the backend deployed: an older backend sends no `preordersCount`, so the card
  honestly shows 0 instead of a stale counter. The campaign order flow already stamps
  `order_items.campaign_id` (checkout → `POST /orders`), so every new pre-order moves the bar.

---

## 4y. The §4s chips came back, the gold card shrank, and the production-target copy is per campaign (2026-10-01, nineteenth pass)

Three follow-ups to §4x, all from the storefront/panel side.

- **The §4s chips are back.** §4w had removed them because they duplicated the gold card, but on the
  page they read as the loudest, clearest statement of the offer and removing them made the discount
  easy to miss. `GameDetailView` shows them again under the payment-terms block (just above the price
  line) and `CampaignDetailView` right under the base price, with the merged variable names
  (`discountAmount`/`cashbackAmount`, `discountPercent`/`cashbackPercent`) and the same `hasPromo` gate:
  a rose chip with the discount percentage + «تخفیف ویژه» / «تخفیف پیش‌خرید» and an emerald chip with
  the cashback percentage + «کش‌بک نقدی».
- **The pre-discount price reads top-down.** On both detail pages the struck-through price
  («قیمت بدون تخفیف» / «قیمت بازار (بدون تخفیف کمپین)») now sits ABOVE the price actually being
  charged instead of under it, at one step below the headline price (`text-xl sm:text-2xl` on a
  product, `text-lg sm:text-xl` on a campaign) with a `text-xs` percentage badge, so the offer reads
  "was X → now Y" and the old price is legible without competing with the number charged.
- **`SavingsCard` is now a narrow strip, not a card.** As a full card (title, headline number, two
  chips, footnote) it took more vertical space than the price it annotates. It is now ONE compact gold
  row: «سود شما از این خرید» on one side, the total + «٪ سود» on the other, and the
  `(قیمت − تخفیف − کش‌بک)` formula on a small second line. Same props, same numbers, same
  render-nothing-when-there-is-no-saving rule; the separate chip rows and the long footnote are gone.
- **Per-campaign copy for the production-target card.** The «روند حدنصاب تولید (Production Target)»
  card's sentence is no longer hardcoded in the view: a new nullable column
  `campaigns.production_target_fa` (migration `20261001120000_add_campaign_production_target`,
  `productionTargetFa` in the API and in `campaignSchema`) is written from a new textarea in BOTH
  `CampaignForm`s (admin + publisher), exactly like `orderingGuideFa`/`productionProcessFa`, and added
  to `CAMPAIGN_UPDATE_FIELDS`. `CampaignDetailView` reads it with
  `campaign.productionTargetFa?.trim() ||` the built-in wording, so campaigns saved before the column
  existed — and payloads from an older backend — keep rendering the previous text. The LIVE tally
  (units, backers, percentage, bar) stays computed server-side and is not editable: the field is the
  publisher's sentence about the target, never the number itself, and the «آمار بالا زنده است…» line
  stays under it.

- **Dev-only demo catalog (`src/lib/dev-catalog.ts`).** The storefront keeps no catalog of its own,
  so with no backend running every `/api/*` proxy answered «fetch failed» and the pages rendered an
  empty shop — the UI could not be looked at in this workspace at all. The six public catalog routes
  (`/api/games`, `/api/games/[slug]`, `/api/campaigns`, `/api/campaigns/[slug]`, `/api/vendors`,
  `/api/vendors/[id]`) plus `/api/products/[slugOrId]/addons` now fall back to the repo's own
  `src/data/mockData.ts` fixtures **only when the backend request THROWS and `NODE_ENV !== 'production'`**,
  and they mark the response `demo: true`. A production build (or a live backend returning a genuinely
  empty list) never takes that path, so a real outage still degrades honestly. The fixtures are
  decorated in that module rather than in `mockData.ts` (the seed source), so the panels and the
  seeded store stay untouched: a demo-only cashback rate, `preorderCampaign` on the demo products, the
  demo campaign's new `productionTargetFa` copy, and one extra product —
  `demo-savings-test` / «بازی تستی: نمایش تخفیف، کش‌بک و کارت سود خرید» — carrying a 37% discount and
  a 7% cashback so both chips and the gold strip have something to show.

### Verification

* `npx tsc --noEmit` clean in the storefront, `apps/backend` (after `npm run db:generate`),
  `apps/admin-panel` and `apps/publisher-panel`.
* `/`, `/shop`, `/kickstarter`, `/shop/blood-rage-deluxe-persian` and
  `/kickstarter/blood-rage-deluxe-reprint-campaign` all answer 200 in dev.
* The panels need the migration applied (`npx prisma migrate deploy`) and the backend deployed before
  the new textarea's value round-trips to the storefront; until then it falls back to the default copy.
* With no backend in the workspace, `/api/games` answers `{"success":true,"count":5,…,demo:true}`
  (the 4 demo products + the test one), `/api/campaigns` carries the edited `productionTargetFa`, the
  add-ons route returns the demo product's 3 add-ons, and `/`, `/shop`, `/kickstarter`, `/vendors`,
  `/shop/demo-savings-test`, `/shop/blood-rage-deluxe-persian`,
  `/kickstarter/blood-rage-deluxe-reprint-campaign` and `/vendors/mastophil-games` all answer 200.

---

## 4z. The pre-order page is read on a phone: the buy card moved up, the story got real, targets got bigger (2026-10-01, twentieth pass)

A mobile review of `CampaignDetailView` (360–430px). The page was not broken — no horizontal
overflow, tiny text already clamped to 12px by `app/globals.css:273`, one clear CTA — but the ORDER was
wrong and the money story was told too many times in one card.

- **The purchase card is now the second block on a phone.** The single column used to be
  «media → quota → story → buy», so price, plan, quantity and the CTA sat four screens below the fold.
  The left column is `display: contents` below `lg`, which makes its three blocks children of the
  surrounding flex column, so `order` can interleave them: media (`order-1`), BUY (`order-2`), quota
  (`order-3`), story (`order-4`). From `lg` up the class set restores the original 7/5 grid —
  `lg:grid lg:grid-cols-12` on the parent, `lg:flex lg:flex-col lg:gap-6` on the column — with the
  sticky card on the left. No DOM duplication, no extra component.
- **A mobile-only sticky buy bar was added and then removed on request.** It kept «پرداخت امروز» + the
  amount + the CTA one tap away above the storefront's fixed `MobileBottomNav`
  (`fixed bottom-0 z-40`, 5rem + safe area, so the bar sat at
  `bottom-[calc(5rem+env(safe-area-inset-bottom))]` with the page carrying `pb-28`). The reordered
  purchase card made it redundant, so the page is back to one CTA and its normal `py-6`. The DESKTOP
  card still uses `lg:sticky lg:top-24` — that behaviour is unchanged.
- **The story section finally carries the story.** It is titled «داستان و معرفی این پروژه» but only
  `summaryFa` (two sentences) was rendered; `storyFa` — which the panels write in the same Markdown
  subset as a product description — was never shown. It now renders through `<RichText>` (headings,
  numbered lists, bold) under the summary, so the page gains content where it was thin instead of
  adding more prose to the buy card. The inert `space-y-4` on the summary wrapper went with it.
- **The pre-order CTA reads «افزودن به سبد خرید».** It used to print the amount being charged
  («ثبت پیش‌ثبت‌نام و پرداخت ۱٬۲۵۰٬۰۰۰ تومان»), which duplicated the figure right above it and made a
  long label out of a button that already sits under a live total that moves with the plan, the
  add-ons and the quantity.
- **Duplication trimmed, targets enlarged.** The `٪ تخفیف` badge in the price row is `hidden sm:inline-block`:
  the chip right below says the same thing WITH the amount, so on a phone it was the fourth
  restatement of the offer. Quantity `-`/`+` went from 28px (`w-7 h-7`) to `w-10 h-10 lg:w-8 lg:h-8`, the
  back/vendor/share buttons gained `min-h-11` (the game page already had it), the add-on title uses
  `line-clamp-2` instead of `truncate` (it was cutting long extras on a phone), the instalment schedule
  rows wrap instead of squeezing, and the add-on row is a real `role="checkbox" aria-checked tabIndex={0}`
  control that answers Space/Enter with the inner `<input>` made `readOnly aria-hidden`.
- **Hero on small screens.** The title is `line-clamp-2`, the English title and the decorative zoom
  badge are `hidden sm:*`, and the overlay insets tighten to `bottom-3 right-3 left-3` — a long Persian
  title used to cover most of the artwork and collide with the two corner badges.

### Verification

* `npx tsc --noEmit` clean; both detail pages and the campaign list answer 200 in dev and the served
  chunk carries the new markup.
* The demo catalog now also resolves add-ons through the linked CAMPAIGN when the product itself has
  none (`devAddonsForProduct`), so every demo pre-order page shows its own extras instead of a 500 and
  a hidden section.
* Mobile could not be rendered in a real browser from this workspace — the review is measured from the
  code (order, breakpoints, tap-target sizes) and the fixes are all breakpoint-level, worth a look on a
  real phone before shipping.

---

## 4aa. The receipt that vanished on refresh, and the order detail page (2026-10-05, twenty-first pass)

Reported: «گاهی مشتری رسیدی آپلود می‌کند و بعد از رفرش محو می‌شود — بیشتر برای رسیدهای
تاییدنشده و در انتظار تایید. اگر رسید در حال بررسی است باید منتظر بماند، و هنگام آپلود
یک لودینگ ببیند. چرا گاهی سفارش‌ها یا رسیدها محو می‌شوند؟» plus: the customer needs a
page that shows one order's details and its add-ons.

### 1. Why receipts really disappeared

Two independent holes, both in the storefront:

* `OrderInstallmentsModal` (profile → «پرداخت اقساط») **never called the server**. It ran
a 600 ms `setTimeout`, flipped the stage to `under_review` in React state and showed
«رسید با موفقیت ثبت شد و جهت تایید به ناشر ارسال گردید» — and App never even passed its
`onUploadReceipt` prop (the `UserProfileDashboard` wiring was missing), so no request existed
to fail. Every one of those receipts was gone on the next refresh.
* `App.handleUploadReceiptForOrder` (orders tracker) was fire-and-forget: it patched the
order in local state and toasted success BEFORE the response, then never reconciled with the
server. A refused upload (or an unresolvable installment id) left a receipt on screen that
the backend had never recorded.

Backend and mapping were verified sound (a receipt POSTed through the proxy survives a
re-read), so these were the causes — not data loss.

### 2. What changed

* **One server-first submit**: `App.submitReceipt(orderId, {receiptImageUrl, installmentNumber?, cartItemId?})`
resolves the installment id (re-reading the order once when the schedule is not in memory),
POSTs to `/api/installments/:id/pay` or `/api/orders/:id/upload-receipt`, treats only
`res.ok && body.success` as success, then re-reads the order list and returns the SERVER's
message. On 401 it rotates the access token (`AuthContext.refreshSession`) and retries once —
the 15-minute access token used to make every authenticated call fail until a reload.
* **Loading + honest errors**: the new shared `ReceiptUploadModal` (used by the tracker, the
detail page and the profile's installment modal) disables the buttons and shows «در حال ارسال
رسید...» while the request is in flight, keeps itself open with the backend's own message when
it is refused, and only closes on a confirmed upload.
* **Waiting is a state, not a button**: while a receipt is under review the order badge, the
installment row and the C2C box say «در حال بررسی / منتظر بمانید», no upload action is offered,
and the recorded receipt stays visible (thumbnail → full-size preview) so it cannot look lost.
`under_review`/`pending_receipt` order statuses now map to that badge instead of falling through
to «در انتظار تسویه یا فیش».
* **The order list can no longer look empty by accident**: `isOrdersLoading` / `ordersError` +
retry banner; a failed fetch keeps the previous list and says it could not be refreshed instead
of rendering «سفارشی ثبت نکرده‌اید».

### 3. Order detail page (`/orders/[id]`)

`OrderDetailView` + `app/orders/[id]/page.tsx` show one order in full: every line with its
cover, publisher, plan and **add-ons (with quantity and price)**, the money breakdown (items,
coupon, shipping, schedule total, cashback/saved), the installment schedule with each receipt
and its pay action, the publisher's card and the recipient/address. It paints instantly from
the list App already holds and falls back to `GET /api/orders/:id` for a deep link or a hard
refresh. Reached from the tracker accordion and the profile order card.

`GET /api/orders/[id]` now maps through `mapBackendOrder` (it returned raw backend rows: no
add-ons, no schedule, no receipt), `myOrders` selects the relational `addonLines` (the jsonb
snapshot is empty for modern orders, so the tracker showed no add-ons at all), and the order
detail include gained the line's `coverUrl`/`titleEn`/campaign banner, its `installmentPlan`
and each installment's `payment` (receipt/tracking), plus `quantity` on `SelectedAddon`.

### Verification (live stack: portable Postgres + backend :4000 + storefront :3000)

* Customer 09123333333, order ON-1003: uploaded a receipt in the tracker → «رسید در حال
بررسی ناشر», «در انتظار تایید ناشر — منتظر بمانید», receipt thumbnail on the server URL; a
hard reload kept all of it (the reported bug).
* Customer 09125555555, ON-1006: paid installment #2 from the profile modal → the submit
button showed the spinner, the DB row became `under_review` with a `pending` payment and the
image URL, and after a full page reload the stage still showed «فیش در حال بررسی» plus its
receipt thumbnail (previously a pure local fake).
* ON-1001 detail: add-ons «افزونه ۵–۶ نفره کاتان» + «دسته کارت اکسترا» with prices, the
840 000-toman add-on subtotal and the full money breakdown, surviving a hard refresh.
* `npm run typecheck`, `npm run typecheck:backend` and the storefront `npm run build` are clean;
the only console output on the inspected pages was HMR noise.

---

## 5. What remains (next steps)

Backend:
- **Closed 2026-09-27 (§4c):** approvals (`approval_requests`), content (blog/pages/faqs/banners/settings) and the audit-log read endpoint. The ONLY API in `docs/architecture.md` §6 that still has no module is `import/export` (CSV/Excel).
- **Removed 2026-09-27 (§4e):** the settlement payout engine. There is no admin-side settlement in Onito — the customer pays card-to-card straight to the publisher's own card and the publisher confirms the receipt — so `POST /v1/settlements`, `PATCH /v1/settlements/:id/status` and the `settlements.create/approve` permissions were deleted along with the admin and publisher settlement screens. Do not rebuild them without a product decision that changes the money flow.
- Wallet policy: credits come from super-admin adjustments, **system cashback (§4g)** or refunds (a refunded wallet payment is credited back automatically); customers cannot manually top up. Existing balance can be used as a server-side order credit with an atomic wallet debit and ledger entry; **installment wallet debit remains intentionally unsupported** — the wallet/cashback balance can never settle an installment (§4g). Manual deposits and online gateway payments are out of scope.
- New permission slugs `approvals.read` / `approvals.review` live in `prisma/seed.ts`; an existing database needs `npm run db:seed:demo` once to pick them up.
- Notifications stay **in-app only** — email delivery is explicitly out of
  scope; SMS remains limited to the OTP login flow, not notifications.
- Closed (2026-09-27): `POST /orders` REQUIRES `shippingMethodId` and always
  resolves the fee server-side (`ShippingService.feeForMethod`); a client-sent
  `shippingFeeToman` is ignored. The storefront checkout loads
  `/api/shipping/methods/public` and requires a selection before submitting.
- Phase 9: security/testing — auth/RBAC/payment/order/inventory tests, publisher
  isolation tests, performance review. CI now guards types and builds
  (`.github/workflows/ci.yml`), but there is still NO automated test runner: the
  `scripts/test-*.mjs` smoke tests need a live stack (Postgres + backend on :4000
  + storefront + panels) and are run by hand.

Frontend:
- Publisher panel: campaigns list / create / detail exist, and **since
  2026-09-29 a campaign can be edited** (shared `CampaignForm`, direct PATCH on
  the publisher's own campaign — the approval route in «درخواست‌های من» stays
  available for `Product`/`Campaign`/`Publisher` proposals) **and cancelled**
  from both the list and the detail page. There is still no UI to read
  notifications. (Change requests landed 2026-09-27 as the «درخواست‌های من» page.)
- Product page (§4h): tabs + rich descriptions + real availability are done, and
  **since 2026-09-29 (§4i) the «نظرات» tab is real** — customers write a review
  (star rating + pros/cons + body), reply to each other in a threaded (depth-capped)
  thread, mark reviews helpful, and admins moderate them from an admin-panel queue.
  Still open: a **live preview** of the description markup in the admin form (the
  syntax is only documented in a help line today), and using the same uploader for
  **campaign hero/cover images** in the publisher panel (only the admin product
  form has it so far).
- Reviews (§4i) deliberately out of scope for now: **no review images/photo
  attachments**, no per-reviewer history page, no CSV/Excel export of reviews, and
  no publisher-facing «my product's reviews» view — the publisher cannot yet reply
  as the brand (replies are customer + staff only). The two settings knobs that
  exist (`reviews.autoApprove`, `reviews.requireVerifiedPurchase`, `reviews.maxReplyDepth`)
  are stored in the `reviews` content setting; there is no admin UI for them yet,
  so changing them means editing the setting row directly.
- Admin panel: installments/coupons/shipping/notifications/payments pages exist,
  and approvals + audit-log screens landed 2026-09-27, plus the **reviews moderation
  queue (`/reviews`)** on 2026-09-29. There is still no UI to edit the `reviews`
  policy setting (see above). Still missing: management
  screens for **content** (posts/pages/faqs/banners/settings) — the endpoints,
  shared types and `packages/api-client` methods are ready, so that page is wiring
  only. There is deliberately no settlements screen (see §4e).
- Storefront (Phase 8 integration, still partly mock-based): real catalog mapping
  is still dependent on the legacy `payload` JSON field; customer addresses now have authenticated backend CRUD and are loaded by the storefront; direct online/gateway payments are not
  implemented. Wallet checkout credit is server-backed; manual top-up remains unsupported. The completed wiring now includes installment receipt payment via
  `/api/installments/:id/pay`, server coupon pre-validation via
  `/api/coupons/validate`, removal of the fake wallet checkout option, and public
  shipping methods via `/api/shipping/methods/public` with `shippingMethodId` in
  order creation.
- The profile wallet area displays balance/transaction information only. Customer manual wallet deposits are explicitly unsupported. Existing wallet credit may be used as an order payment credit through the server-side atomic debit flow; installment payments remain card-to-card receipt uploads only. Wallet credits may originate only from a super-admin adjustment or **system cashback** (the engine is documented in §4g: the rate comes from the `cashback` content setting, the base excludes shipping/interest/fees and the balance can never pay an installment).
  Installment payments are card-to-card receipt uploads only, reviewed by the
  relevant publisher. Online gateway payment is not part of this project.
- Current verification note (2026-09-27, second pass): `npm run typecheck:all`
  (storefront, backend, shared-types, api-client, both panels, monitor) passes, and
  `build:backend`, the storefront build, both panel builds and `build:monitor`
  all succeed — the same commands CI runs. The modules added that day (content,
  approvals, audit read) have since been run against a live database (§4d) — note
  the settlement engine was REMOVED afterwards (§4e). Live smoke tests require PostgreSQL, the backend on
  :4000 and the storefront on its configured port; when those are stopped the
  wiring test correctly fails with `ECONNREFUSED` rather than exercising the code.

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
- **PostgreSQL**: the project's own database is cloud-hosted on Aiven — set
  `DATABASE_URL` in `apps/backend/.env` (with `?sslmode=require`). The host is
  `pg-b5fa672-armangamemaker-b699.b.aivencloud.com:13350`, database `defaultdb`;
  the password stays local-only and must never be committed. Aiven connectivity,
  migration status, health, publisher login, authenticated orders, pending
  receipts and public shipping methods were verified on 2026-08-30.
  For a throwaway LOCAL database — what the 2026-09-27 live pass ran against —
  use the portable server in `scripts/dev-db.mjs`:
  ```bash
  npm run db:local             # installs portable Postgres into .local-pg-tool/ (once),
                               # initdb into .local-pgdata/, starts it on :55432, prints DATABASE_URL
  npm run db:local -- --stop   # stop it      (--status / --reset also work)
  ```
  Everything it writes (`.local-pgdata/`, `.local-pg-tool/`, `.local-pg.pid`,
  `.local-pg.pwfile`) is gitignored, and the Postgres binaries are deliberately NOT
  a repo dependency so CI and non-Windows machines never download them. It replaces
  the removed `scripts/start-local-pg.mjs`.
- **The ambient shell exports `PORT=0`.** `.env` never overrides an already-set
  variable, so the backend falls back to its default **4200** and Next.js picks a
  RANDOM free port for the storefront. Always start both with an explicit port:
  ```bash
  cd apps/backend && PORT=4000 node dist/main.js   # API on :4000 (what every script expects)
  PORT=3000 npm run dev                            # storefront on :3000
  ```
- **Never launch Postgres with Git Bash's PATH.** Its `/usr/bin` DLLs make every
  child backend die instantly with `0xC0000142` (DLL init failed), so connections
  answer `ECONNRESET` while the server looks healthy. `scripts/dev-db.mjs` spawns
  `pg_ctl` with a minimal Windows PATH for exactly this reason. Old Windows +
  antivirus also kills autovacuum children, so the script runs the server with
  `shared_buffers=64MB`, `max_connections=32`, `autovacuum=off`.
- The old npm 7.5.1 had a bug where `npm run typecheck -w apps/backend` ran the
  **root** `typecheck` script instead of the workspace one. With npm 10 (from
  Node 22) workspace dispatch works correctly.

---

## 7. Running the stack

```bash
export PATH="/d/tools/nodejs-v22:$PATH"   # if the shell predates the PATH change

npm install                 # installs all workspaces (root)
npm run db:generate         # Prisma client
# Option A — the cloud DB from §6: set DATABASE_URL in apps/backend/.env first.
# Option B — a portable LOCAL db (what the 2026-09-27 live pass used):
npm run db:local            # starts Postgres on :55432 and prints its DATABASE_URL
# then either way:
cd apps/backend && npx prisma migrate deploy   # creates/updates the tables
npm run db:seed             # 9 roles, 42 permissions (incl. approvals.*), super admin
npm run db:seed:demo        # demo publishers/products/customers/orders/campaign
                            # (no settlement rows: the payout flow does not exist)
npm run db:seed:store       # storefront catalog payloads (7/13/3)

# Ports: the ambient shell has PORT=0 (see §6), so pass them explicitly.
cd apps/backend && PORT=4000 node dist/main.js   # API on :4000 (npm run build:backend first)
npm run dev -w apps/admin-panel          # admin on :3001
npm run dev -w apps/publisher-panel      # publisher on :3002
PORT=3000 npm run dev                    # storefront on :3000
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
- Node must be ≥ 22 (older nodes fail on fastify/next).
