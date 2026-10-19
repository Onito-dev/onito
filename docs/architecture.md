# Onito Commerce Platform — Architecture & Design (Phase 1)

> Status review updated: **2026-08-28**. The backend commerce foundation is
> implemented; storefront integration is in progress and remains partly legacy.
>
> Target: keep the **existing store** intact and build a production-grade
> management ecosystem (Backend + Admin Panel + Publisher Panel + CRM) next to it.
> The store is **not** rewritten.

Companion file: [`docs/schema.sql`](./schema.sql) — full PostgreSQL DDL.

---

## 1. Current architecture (what exists today)

### Stack

| Layer | Choice |
|---|---|
| Framework | Next.js **16.3.2** (App Router, Turbopack), React **19**, TypeScript **5.8** |
| Styling | Tailwind CSS **v4** (PostCSS) + custom CSS-variable theme system (`ThemeContext`) |
| Database | **PostgreSQL via Prisma** for the backend (cloud-hosted on Aiven); no local or Supabase DB in the storefront |
| Backend | **NestJS 11 (Modular Monolith) on Fastify 5 adapter** + **Prisma** + PostgreSQL |
| Data layer | `src/data/mockData.ts` fixtures → `src/lib/store.ts` in-memory global store (demo fallback only) |
| Auth | Backend has password/OTP login, JWT access/refresh, RBAC and publisher isolation; some legacy storefront SSO/mock paths remain |
| Observability | `@onito/logger` (console + remote batch transport) → `apps/monitor` (port 3003): log stream, live service/database/OTP-gateway status, retention in `data/logs.jsonl` — see `docs/monitoring.md` |
| Integrations | Gemini (unused) |
| UI | `src/App.tsx` single client component holding **all** state + business logic |

### Pages (13)

`/`, `/kickstarter`, `/kickstarter/[slug]`, `/shop`, `/shop/[slug]`,
`/vendors`, `/vendors/[slug]`, `/profile`, `/orders`, `/admin`, `/checkout`,
plus legacy `/games` + `/games/[slug]`.

### API routes (16)

| Route | Purpose |
|---|---|
| `GET /api/games`, `/api/campaigns`, `/api/vendors` | Catalog reads (filters on games) |
| `GET/POST /api/orders`, `GET /api/orders/[id]` | Order list/create/read |
| `POST /api/orders/[id]/upload-receipt` | Attach card-to-card receipt |
| `POST /api/orders/[id]/verify-receipt` | Approve/reject receipt |
| `GET /api/health` | Liveness |

### 1a. What is fully ready (keep as-is)

- Storefront UI, design system, RTL/fa, responsive layout, theme switcher.
- Catalog browsing, campaign detail, game detail, vendor profiles.
- Cart (localStorage), checkout, per-line installment selection, card-to-card
  receipt upload + review flow, wallet, orders tracking.
- SEO (metadata + JSON-LD) and the sleeve calculator.

### 1b. Remaining backend/integration work

- Online payment gateway is not implemented (by design: card-to-card receipts).
- **Built since this plan was written:** the customer wallet ledger + wallet
  payment credit, the audit-log read API, the content module (`/v1/content`),
  publisher change approvals (`/v1/approvals`) and the admin screens for
  approvals/content/audit. The only remaining unwritten API in §6 is
  `import/export` (CSV/Excel).
- **Removed by design (2026-09-27): the settlements payout engine.** There is no
  admin-side settlement in Onito. The customer transfers card-to-card straight
  into the PUBLISHER's own card (`publishers.bank_card_number`) and the PUBLISHER
  confirms the receipt — money never passes through the platform, so
  `POST /v1/settlements` and `PATCH /v1/settlements/:id/status`
  (`settlements.create` / `settlements.approve`) were deleted instead of being
  finished. The `settlements` table and `GET /v1/settlements` remain read-only
  for the rows written before that decision.
- Storefront wallet/addresses/catalog now use authenticated backend proxies;
  no Supabase persistence remains in the storefront.

### 1c. What must move to PostgreSQL

Orders, order items, payments, installments, wallet, inventory, campaign stats,
customers, publishers, coupons, shipments, audit logs, content
(plus the read-only historical `settlements` rows — see §1b).
All persistence now lives in the backend PostgreSQL (cloud-hosted on Aiven);
the storefront keeps no durable state of its own.

### 1d. What must integrate with the new system

`src/App.tsx` (state + handlers) and the `app/api/**` routes are the two seams.
The store's API routes become thin proxies to the new backend during Phase 8,
so the storefront UI stays untouched.

---

## 2. Target architecture

Four independent applications + shared packages (monorepo layout chosen because
the current repo is a single Next.js app; the store stays at the repo root to
avoid a risky migration — see §7 decision). The backend is a **Modular
Monolith**: one NestJS app where every domain is its own module
(`src/<domain>/`) sharing the Prisma service in-process — no microservices.

```text
repo root
├── app/ src/ ...            ← EXISTING STORE (untouched)
├── docs/                     ← schema.sql, architecture.md
├── apps/
│   ├── admin-panel/          ← planned Next.js app (independent)
│   ├── publisher-panel/      ← planned Next.js app (independent)
│   └── backend/              ← NestJS modular monolith (independent)
└── packages/
    ├── shared-types/         ← zod schemas + TS types
    ├── api-client/           ← typed fetch client
    └── shared-utils/         ← (future) money/date/permission helpers
```

Backend module map (`apps/backend/src/`):

```text
app.module.ts          ← composes all modules (Modular Monolith root)
common/                ← guards, decorators, zod pipe, serializer, pagination
prisma/ audit/         ← global infrastructure modules
health/                ← GET /api/health
auth/ users/ roles/    ← identity + RBAC (Phase 2 ✓)
products/ publishers/ customers/ payment-plans/   ← Phase 2 ✓
orders/ payments/ installments/ shipping/ coupons/  ← implemented
campaigns/             ← implemented
inventory/ notifications/ reports/   ← implemented
settlements/           ← READ-ONLY historical rows (no payout flow — see §1b)
```

Deployment:

```text
store.onito.ir        → EXISTING STORE
admin.onito.ir        → apps/admin-panel
publisher.onito.ir    → apps/publisher-panel
api.onito.ir          → apps/backend
```

Rules:

- Each app builds and deploys independently; own env, own routing.
- UI never crosses apps (no store↔admin, admin↔publisher imports).
- Only `shared-*` packages are imported across apps — never UI components.
- Frontends only reach PostgreSQL through the backend API.

---

## 3. ERD (core relationships)

```text
users 1─1 customers 1─* customer_addresses
users *─* roles *─* permissions        (RBAC)
users *─* publishers                   (publisher_members)
publishers 1─* products 1─* product_variants
products *─* categories / tags
publishers 1─* campaigns 1─* campaign_tiers / stretch_goals / updates / faqs
campaigns *─1 products
customers 1─* orders 1─* order_items *─1 products
orders 1─* payments 1─* payment_installments
order_items *─1 payment_plans          (per-line installment plan)
orders 1─* shipments
customers 1─1 wallets 1─* wallet_transactions
products 1─1 inventory 1─* inventory_transactions
publishers 1─* settlements 1─* settlement_items *─1 orders   (historical, read-only)
users 1─* notifications / audit_logs / approval_requests
```

Key normalisation decisions:

- `customers` is a 1:1 extension of `users` (auth identity vs. CRM profile).
- Money is `BIGINT` tomans everywhere — never floats.
- Order/line/payment fields are **snapshots** at purchase time so later catalog
  edits never mutate history.
- Installments hang off `order_items` (per product line), satisfying the
  "each product may have a different plan; never a cart-wide plan" rule.

---

## 4. RBAC matrix

Roles: `super_admin`, `admin`, `sales_manager`, `content_manager`,
`support_agent`, `warehouse_manager`, `finance_manager`, `publisher`,
`customer`.

Permission slugs are `<entity>.<verb>`; enforcement is **server-side** on every
request (frontend hiding is cosmetic only).

| Permission | super_admin | admin | sales_mgr | content | support | warehouse | finance | publisher |
|---|---|---|---|---|---|---|---|---|
| dashboard.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | (own) |
| products.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | own |
| products.create/update/delete | ✅ | ✅ | — | update | — | update | — | submit |
| orders.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | own |
| orders.create | ✅ | ✅ | ✅ | — | ✅ | ✅ | — | own |
| orders.update/cancel | ✅ | ✅ | ✅ | — | update | update | — | update |
| orders.refund | ✅ | ✅ | — | — | — | — | ✅ | — |
| customers.read/update | ✅ | ✅ | ✅ | — | ✅ | — | — | — |
| publishers.read/create/update | ✅ | ✅ | ✅ | — | — | — | ✅ | profile |
| settlements.read | ✅ | ✅ | — | — | — | — | ✅ | — |

(There is no `settlements.create/approve`: the platform never pays a publisher
out — the customer pays card-to-card into the publisher's own card and the
publisher confirms the receipt, so `settlements.read` now only exposes
historical rows to staff.)
| campaigns.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | own |
| campaigns.create/update/publish | ✅ | ✅ | — | ✅ | — | — | — | submit |
| payments.read | ✅ | ✅ | ✅ | — | ✅ | — | ✅ | own |
| payments.verify | ✅ | ✅ | — | — | — | — | ✅ | — |
| inventory.read/adjust | ✅ | ✅ | — | — | — | ✅ | — | own |
| coupons.* | ✅ | ✅ | ✅ | — | — | — | — | — |
| content.* | ✅ | ✅ | — | ✅ | — | — | — | — |
| approvals.read | ✅ | ✅ | ✅ | ✅ | — | — | ✅ | own |
| approvals.review | ✅ | ✅ | ✅ | ✅ | — | — | — | — |
| users_roles.read/manage | ✅ | — | — | — | — | — | — | — |
| audit.read | ✅ | ✅ | — | — | — | — | ✅ | — |

Publisher Isolation (hard requirement): every `own` access is scoped by the
publisher_id of the authenticated user; changing an ID in the URL must return
404/403, never another publisher's data (enforced in the backend, covered by
tests).

---

## 5. Workflows

### Order lifecycle

```text
cart → checkout → order(pending_payment)
  ├─ full payment (gateway)   → paid → processing → preparing → ready_to_ship
  │   → shipped → delivered → completed
  └─ card_to_card             → pending_receipt → (upload receipt)
      → receipt_uploaded/under_review → (finance verify) → verified_paid
        → processing → ... → completed
  reject → rejected (customer notified, order can re-upload)
cancel (before ship) → cancelled · refund (after paid) → refunded / partially_refunded
```

### Payment (card-to-card is receipt-first)

```text
customer selects card_to_card
  → order pending_receipt
  → customer uploads receipt image ONLY (no tracking code / card number)
  → status under_review
  → finance approves → verified_paid (+ payment record succeeded)
     or rejects → rejected (reason stored)
```

No payment is ever marked paid without an uploaded receipt image for
card-to-card. Wallet/gateway paths are the only non-receipt methods.

### Installment

```text
product page selects plan (per product) → stored on the CartItem
  → order creates payment_installments per order_item per plan stage
  → first installment = card_to_card + receipt upload (no auto-paid)
  → each later installment: notify → customer pays (gateway/wallet/card-to-card
     with receipt) → verify → mark paid → outstanding recomputed
  → overdue if due_at passes unpaid
```

### Kickstarter / pre-order

```text
admin creates campaign (product, publisher, goal, capacity, tiers, timeline)
  → scheduled → active
  → orders (pre-orders, never donations) accumulate → raised/capacity update
  → funded → producing (quota) → estimated_delivery → fulfilled
  → or ended/failed (no charge, cancellations handled)
```

### Publisher

```text
publisher edits own product description/images/specs → approval_request(pending)
  → admin approve → applied / reject → reason
publisher views only own orders/sales (server-scoped)
publisher verifies the CARD-TO-CARD receipts of its own products — the money
landed in the publisher's own card, so the publisher is the confirmer
```

### Publisher money — there is no settlement step

```text
customer checkout → card_to_card
  → the customer transfers to the PUBLISHER's own card
    (publishers.bank_card_number / bank_sheba)
  → the customer uploads the receipt (payments rows: pending → under_review)
  → the PUBLISHER approves or rejects it (payments.verify, scoped to orders
    containing its own products)
```

Because the money never passes through the platform there is nothing for
finance to compute, approve or pay out: `POST /v1/settlements` and the
`settlements.create/approve` permissions were removed. Do not reintroduce a
payout mutation — it would pay a second time for money the publisher already
received.

---

## 6. API architecture

REST, versioned under `/v1`, JSON, paginated + filterable + sortable, JWT
(access + refresh, httpOnly cookies for browser apps), zod validation,
mass-assignment protection (whitelist fields), per-route permission checks,
audit log on every mutating call.

```text
POST /v1/auth/login|refresh|logout
GET  /v1/me

/v1/products            CRUD + filters + bulk actions
/v1/categories          CRUD
/v1/tags                CRUD
/v1/publishers          CRUD
/v1/customers           CRUD + CRM metrics + tags + timeline
/v1/orders              CRUD + search/filter + internal notes + timeline
/v1/orders/:id/pay|refund|cancel
/v1/orders/:id/receipt  upload + verify
/v1/payments            list + verify + refund
/v1/installments        list + pay + verify + overdue
/v1/payment-plans       CRUD
/v1/campaigns           CRUD + publish + stats
/v1/inventory           read + transactions + adjust
/v1/coupons             CRUD
/v1/shipments           CRUD + tracking
/v1/settlements         read-only historical rows (no payout route)
/v1/notifications       list + mark-read
/v1/approvals           list + review (approve/reject)
/v1/reports             sales/products/publishers/campaigns/financial + export
/v1/audit-logs          read
/v1/users-roles         CRUD (super_admin)
/v1/content             blog/pages/faqs/banners
/v1/import-export       CSV/Excel import + export
```

Shared pagination contract: `?page=1&pageSize=20&sort=-createdAt&filter[...]=...`.

---

## 7. Store → backend integration plan (Phase 8)

1. Keep the storefront UI and `src/App.tsx` behavior stable while replacing
   legacy data seams incrementally.
2. Add `NEXT_PUBLIC_API_URL` to the store.
3. Replace the bodies of `app/api/**` route handlers with typed calls to the
   backend (using `packages/api-client`), preserving response shapes so no
   component changes are needed.
4. Point checkout's order POST at the backend `POST /v1/orders` and receipt
   upload/verify at `/v1/orders/:id/receipt`. The current storefront now also
   routes installment receipts to `/api/installments/:id/pay`, validates coupons
   through `/api/coupons/validate`, and loads shipping methods from the backend.
5. Add real login (OTP/password) behind the mock SSO route; keep the mock as a
   dev fallback only. **Done:** customer login is OTP-only through the central
   sms-gateway with no local/dev fallback, and staff log in with password.
6. Run the existing store end-to-end against the backend before deleting any
   in-memory store usage. `src/lib/store.ts` (the legacy in-memory store no route
   imported any more) was deleted on 2026-09-27 together with the temporary
   `.fb-stub` design-review server; the fixtures in `src/data/mockData.ts` stay,
   since `src/lib/store-shapes` still normalizes catalog payloads with them.

---

## 8. Implementation phases

1. **Analysis** — this document + `schema.sql`.
2. **Backend** — PostgreSQL + ORM (Prisma), auth/JWT, RBAC, users/roles/
   permissions, products/categories, customers, publishers.
3. **Admin** — dashboard, products, orders, customers/CRM, publishers, inventory.
4. **Commerce** — payments, refunds, coupons, shipping, orders.
5. **Kickstarter** — campaigns, pre-orders, installments, payment plans.
6. **Publisher** — dashboard, products, orders, sales, reports, receipt
   verification, approvals. (No settlements: the publisher receives the money
directly, card-to-card.)
7. **Business tools** — reports, notifications, audit logs, import/export, content.
8. **Integration** — connect the store (see §7) without losing features.
9. **Security & testing** — auth/RBAC/payment/order/inventory tests +
   Publisher Isolation tests + performance review.

Security baseline (enforced, not cosmetic): server-side validation, rate
limiting, secure httpOnly cookies, argon2id/bcrypt password hashing, IDOR +
mass-assignment protection, audit logs for every sensitive mutation, and
publisher isolation tested end-to-end.
