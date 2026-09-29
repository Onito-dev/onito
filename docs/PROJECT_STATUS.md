# Onito — Project Status & Agent Guide

> Written for future agents (AI or human) that pick up this repository.
> Companion docs: [`docs/architecture.md`](architecture.md) (design + phases),
> [`docs/schema.sql`](schema.sql) (PostgreSQL DDL),
> [`docs/monitoring.md`](monitoring.md) (logs + service status), [`README.md`](../README.md),
> [`../.freebuff/run.md`](../.freebuff/run.md) (machine-specific runbook).
> Last updated: **2026-09-29**.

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
| `apps/publisher-panel` | Next.js RTL publisher app (own dashboard, receipts queue + reviewed-receipts archive, products, orders, «درخواست‌های من» approvals) | 3002 |
| `packages/shared-types` | **zod** schemas + TS types shared across apps (single source of truth for request/response shapes) | — |
| `packages/api-client` | typed fetch client for the backend (`createClient({ baseUrl, getAccessToken, onUnauthorized })`) | — |
| `docs/` | `architecture.md` (design, phases, RBAC matrix), `schema.sql`, this file | — |
| `scripts/` | smoke tests: campaigns/payments, installments, coupons, inventory, shipping, notifications, publisher receipts, pricing security, order mapping, and storefront wiring | — |

Rules: apps never import each other's UI; only `shared-*` packages cross app
boundaries; frontends only reach the DB through the backend API.

---

## 3. Backend module map (as of 2026-08-27)

**Implemented (controllers + services):**

| Module | Routes (all under `/api/v1`) | Notes |
|---|---|---|
| `health` | `GET /api/health` | liveness |
| `auth` | `/auth/login`, `/auth/register`, `/auth/request-otp`, `/auth/refresh`, `/auth/logout` | password OR OTP; JWT access+refresh; customer OTP is issued & verified by the central sms-gateway (no local/dev codes) |
| `me` | `GET /me` | current user + roles/permissions/publisherId |
| `users` / `roles` | `GET /users`, `GET /roles` | `users_roles.read` |
| `products` | CRUD `/products` | publisher isolation on list/update |
| `catalog` | `GET /catalog/products|publishers|campaigns(/:slug)` | **public** storefront shapes merged from `payload` JSONB column; only payload-bearing rows are served; **campaigns with status `cancelled` are excluded** (that status is how the panels "delete" a campaign) |
| `publishers` | CRUD `/publishers` | |
| `customers` | `GET /customers`, `GET/PATCH /customers/:id` | CRM tags/notes |
| `payment-plans` | `GET /payment-plans` | public read for checkout |
| `orders` | `GET /orders`, `POST /orders`, `GET /orders/my`, `GET /orders/receipts/pending`, `GET /orders/receipts/reviewed`, `GET /orders/:id`, `POST /orders/:id/receipt`, `POST /orders/:id/receipt/verify` | publisher isolation; card-to-card receipt flow; reviewed receipts are archived (approve/reject/refund history with reviewer name) and stay auditable from the publisher panel's archive tab |
| `payments` | `GET /payments`, `GET /payments/:id`, `POST /payments/:id/refund` | **built 2026-08-27**; publisher isolation; refund only on `succeeded` |
| `campaigns` | `GET /campaigns`, `GET /campaigns/:id`, `POST /campaigns`, `PATCH /campaigns/:id`, `POST /campaigns/:id/publish`, `DELETE /campaigns/:id` | **built 2026-08-27**; nested tiers/stretchGoals/updates/faqs — on update they are **synced in place by id** so a tier keeps its `backersCount` and the order lines pointing at it (a list sent without ids still replaces the whole set; the update is id-aware since 2026-09-29); publisher isolation; DELETE = soft cancel and the campaign then leaves the public catalog |
| `installments` | `GET /installments`, `GET /installments/overdue`, `GET /installments/:id`, `POST /installments/:id/pay`, `POST /installments/:id/verify` | **built 2026-08-27**; installments auto-generated at order time from per-line `installmentPlanId` (last part absorbs remainder); customer pay via receipt → under_review; verify (`payments.verify`) recomputes order `paymentStatus` (paid only when all paid); lazy overdue detection (pending + dueAt < now → overdue); customer/publisher/staff isolation. **Interest model (2026-08-27):** `interestRatePercent` is a **monthly** rate — simple interest over the whole term (principal × monthlyRate% × installmentCount) — plus an optional `fixedFeeToman` charged on every installment; both may be combined or zero (e.g. 3-plan 0%, 6-plan 4%/month, 12-plan 2%/month + 30 000 toman flat) |
| `coupons` | `GET /coupons`, `GET /coupons/:id`, `POST /coupons`, `PATCH /coupons/:id`, `DELETE /coupons/:id` | **built 2026-08-27**; percentage/fixed with min-purchase, max-discount, usage limit, date range and product/category/customer/campaign restrictions; `DELETE` = soft deactivate; **applied server-side at order time** (`applyToOrder` increments usageCount atomically inside the order transaction — the client never decides the discount) |
| `inventory` | `GET /inventory`, `GET /inventory/transactions`, `GET /inventory/:productId`, `POST /inventory/:productId/adjust` | **built 2026-08-27**; product-centric stock list (every non-archived product, current/reserved/available, sorted by availability asc), `lowStock`/`outOfStock` filters, transaction feed (`productId`/`kind` filters), adjust by signed quantity (never negative; creates the inventory row on first add; optional `minimumStock` update in the same call); every adjust writes an `inventory_transaction` + audit log; admin only (`inventory.read`/`inventory.adjust`). Admin panel page at `/inventory` with inline adjust form |
| `shipping` | `GET /shipping/methods`, `GET /shipping/methods/public`, `GET/POST/PATCH/DELETE /shipping/methods/:id`, `GET /shipping/shipments`, `GET /shipping/shipments/:id`, `PATCH /shipping/shipments/:id` | **built 2026-08-27**; method CRUD (soft delete = deactivate; admin only `shipping.*`), unauthenticated public method list for checkout (active only, cheapest first), shipment list/get with publisher isolation (publisher sees only shipments of orders containing their own products), `PATCH` sets tracking number + moves status (pending → shipped → in_transit → delivered / returned), stamps `shippedAt`/`deliveredAt`, syncs the parent order `orderStatus` (shipped/delivered) and writes an order timeline event. Shipping methods support three pricing modes: `free`, `fixed`, and `recipient_pays` (پس‌کرایه; producer/carrier collects on delivery). **Order integration:** `POST /orders` accepts `shippingMethodId` — fixed fees are read server-side from the active method (client-sent `shippingFeeToman` is ignored), while free and recipient-paid methods contribute zero at checkout; the shipment record is created inside the order transaction |
| `notifications` | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all` | **built 2026-08-27**; per-user in-app notifications (rows are keyed by `userId`, so customers, publisher members and staff each see only their own — no extra permission slug); list (unread-first, `isRead` filter), unread badge count, mark-one-read (owner only, others get 404), mark-all-read. **Event wiring** via `NotificationsService.notifyForOrder(orderId, { toPublishers | toCustomer, type, titleFa, bodyFa, entityKind })`: new order + receipt upload → the order's publisher members; receipt verify, installment verify, refund, shipment shipped/delivered → the customer (shipping notification includes the tracking number) |
| `settlements` | `GET /settlements`, `GET /settlements/:id` | **READ-ONLY (write engine removed 2026-09-27)**. Onito has no admin-side payout: the customer pays card-to-card into the *publisher's own card* and the **publisher** confirms the receipt, so money never passes through the platform and there is nothing for finance to compute or pay. `POST /settlements` + `PATCH /settlements/:id/status` and the `settlements.create`/`settlements.approve` permissions were deleted; the table and these two read routes stay so rows written earlier remain queryable by staff (`settlements.read`). Publishers have no settlements surface at all |
| `audit` | `GET /audit-logs`, `GET /audit-logs/:id` | **built 2026-09-27**; read-only trail (`audit.read`) over everything `AuditService.write` already recorded, enriched with the actor's display name, filters: action/entityKind/entityId/userId/from/to/search. No update/delete route by design |
| `content` | CRUD `/content/posts`, `/content/pages`, `/content/faqs`, `/content/banners`, `GET/PUT/DELETE /content/settings(/:key)` | **built 2026-09-27**; `content.*` permissions, unique slugs (409), publish stamps `publishedAt` (cleared when a post returns to draft), pagination/search/status filters, every mutation audited. Settings are whole-document JSON replacements |
| `approvals` | `GET /approvals`, `POST /approvals`, `GET /approvals/:id`, `PATCH /approvals/:id/review`, `PATCH /approvals/:id/withdraw` | **built 2026-09-27**; a publisher proposes a change to an entity it owns; review (approve/reject) needs `approvals.review` and an approval is APPLIED through the owning service (`ProductsService.update` / `CampaignsService.update` / `PublishersService.update`) with the reviewer as audit actor; only `pending` rows can be decided; duplicate pending requests for the same entity → 409; requester-only withdraw; requester notified with the decision |
| `reports` | `GET /reports/dashboard` | publisher-scoped stats; money metrics («وصول‌شده»/امروز/این ماه) read the payment LEDGER via `receivedTotals`, not order totals |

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
gateway health card. See [`docs/monitoring.md`](monitoring.md).

Verification: `npm run typecheck:all`, `build:backend`, storefront `build` and
`build:monitor` all pass; the logger → monitor wire, the 401-requeue path, the
windowed stats and the new services tab were exercised against a locally running
monitor (which correctly reported the deployed backend as *missing*
`/api/health/monitor`, the OTP gateway as healthy and `publisher-panel` as a
silent log sender).

---

## 5. What remains (next steps)

Backend:
- **Closed 2026-09-27 (§4c):** approvals (`approval_requests`), content (blog/pages/faqs/banners/settings) and the audit-log read endpoint. The ONLY API in `docs/architecture.md` §6 that still has no module is `import/export` (CSV/Excel).
- **Removed 2026-09-27 (§4e):** the settlement payout engine. There is no admin-side settlement in Onito — the customer pays card-to-card straight to the publisher's own card and the publisher confirms the receipt — so `POST /v1/settlements`, `PATCH /v1/settlements/:id/status` and the `settlements.create/approve` permissions were deleted along with the admin and publisher settlement screens. Do not rebuild them without a product decision that changes the money flow.
- Wallet policy: credits come from super-admin adjustments, cashback or refunds (a refunded wallet payment is credited back automatically); customers cannot manually top up. Existing balance can be used as a server-side order credit with an atomic wallet debit and ledger entry; installment wallet debit remains intentionally unsupported. Manual deposits and online gateway payments are out of scope.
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
- Admin panel: installments/coupons/shipping/notifications/payments pages exist,
  and approvals + audit-log screens landed 2026-09-27. Still missing: management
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
- The profile wallet area displays balance/transaction information only. Customer manual wallet deposits are explicitly unsupported. Existing wallet credit may be used as an order payment credit through the server-side atomic debit flow; installment payments remain card-to-card receipt uploads only. Wallet credits may originate only from a super-admin adjustment or cashback.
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
