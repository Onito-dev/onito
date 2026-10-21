/**
 * End-to-end smoke test for /v1/coupons:
 *  1. list seeded coupons, create / update / soft-delete a coupon
 *  2. server-side application at order time (percentage, capped)
 *  3. invalid / expired / out-of-minimum / restriction-mismatch → 400
 *  4. product restriction applies only when the cart contains that product
 *  5. usageLimit is enforced and incremented atomically
 *
 * Requires the backend on :4000 with a seeded DB (npm run db:seed:demo).
 * Test coupons (code TEST-*) and test orders are cleaned up at the end; the
 * usage counters of the demo coupons are reset.
 *
 *   node scripts/test-coupons.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";

// Each run uses its own code suffix: a crashed run used to leave TEST-* coupons
// behind, and the next run then died on the unique `code` constraint.
const SUFFIX = `-${Date.now().toString(36).toUpperCase()}`;
// Read the backend's DATABASE_URL (Aiven cloud DB) — no local Postgres.
function readDatabaseUrl() {
  for (const p of ["apps/backend/.env", "../apps/backend/.env"]) {
    try {
      const line = readFileSync(p, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("DATABASE_URL="));
      if (line) {
        const v = line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
        // Strip sslmode so the explicit ssl object (no cert verification) wins.
        return v.replace("sslmode=require", "");
      }
    } catch { /* try next path */ }
  }
  return process.env.DATABASE_URL;
}
const DATABASE_URL = readDatabaseUrl();

async function req(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

const createdOrderIds = [];
let createdCouponIds = [];
let shipMethodId = null;

async function makeOrder(token, product, qty = 1, couponCode) {
  return makeOrderLines(
    token,
    [{ productId: product.id, quantity: qty }],
    couponCode
  );
}

/** Multi-line orders — a campaign line or an installment line is a different KIND of
 *  line, and the discount is computed on the eligible subset of the cart. */
async function makeOrderLines(token, items, couponCode) {
  const res = await req("/v1/orders", {
    method: "POST",
    token,
    body: {
      items,
      shippingMethodId: shipMethodId,
      recipientName: "تست کد تخفیف",
      recipientPhone: "09121111111",
      ...(couponCode ? { couponCode } : {}),
    },
  });
  if (res.json?.data?.id) createdOrderIds.push(res.json.data.id);
  return res;
}

async function createCoupon(token, body) {
  const res = await req("/v1/coupons", { method: "POST", token, body });
  if (res.json?.data?.id) createdCouponIds.push(res.json.data.id);
  return res.json?.data;
}

/** The stored state of one test coupon, straight from the database. */
async function couponState(client, code) {
  const { rows } = await client.query(
    "SELECT usage_count, per_customer_limit, (SELECT count(*)::int FROM coupon_redemptions r WHERE r.coupon_id = c.id) AS redemptions FROM coupons c WHERE code = $1",
    [code]
  );
  return rows[0];
}

try {
  // ── Auth + fixtures ─────────────────────────────────────────────
  const aLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  const adminToken = aLogin.json?.data?.accessToken;
  check("admin login", Boolean(adminToken));

  const cLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  const customerToken = cLogin.json?.data?.accessToken;
  check("customer login", Boolean(customerToken));

  const prods = await req("/v1/products?pageSize=100", { token: adminToken });
  const kingdomino = prods.json?.data?.data?.find((p) => p.slug === "kingdomino");
  const persianPremier = prods.json?.data?.data?.find((p) => p.slug === "persian-premier");
  check("products found", Boolean(kingdomino) && Boolean(persianPremier));

  // A shipping method is mandatory since the pricing-security fix.
  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  shipMethodId = methods.json?.data?.data?.find((m) => m.isActive)?.id;
  check("shipping method available", Boolean(shipMethodId));

  // ── 1. CRUD ─────────────────────────────────────────────────────
  const list = await req("/v1/coupons", { token: adminToken });
  const seeded = list.json?.data?.data ?? [];
  check(
    "seeded coupons listed (WELCOME10, FREE100)",
    seeded.some((c) => c.code === "WELCOME10") && seeded.some((c) => c.code === "FREE100"),
    `count=${seeded.length}`
  );

  const create = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: {
      code: `TEST-PERCENT${SUFFIX}`,
      kind: "percentage",
      value: 15,
      minPurchaseToman: 100000,
      maxDiscountToman: 150000,
      usageLimit: 5,
      isActive: true,
      restrictions: [{ scope: "product", entityId: persianPremier.id }],
    },
  });
  const coupon = create.json?.data;
  createdCouponIds.push(coupon?.id);
  check("create coupon with restriction", create.status === 201 && coupon?.code === `TEST-PERCENT${SUFFIX}`, `status=${create.status}`);

  const detail = await req(`/v1/coupons/${coupon.id}`, { token: adminToken });
  check(
    "get coupon includes restriction",
    detail.status === 200 && detail.json?.data?.restrictions?.[0]?.scope === "product",
    `restrictions=${detail.json?.data?.restrictions?.length}`
  );

  const upd = await req(`/v1/coupons/${coupon.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { value: 20 },
  });
  check("update coupon value → 20", upd.status === 200 && Number(upd.json?.data?.value) === 20, `value=${upd.json?.data?.value}`);

  const del = await req(`/v1/coupons/${coupon.id}`, { method: "DELETE", token: adminToken });
  const gone = await req(`/v1/coupons/${coupon.id}`, { token: adminToken });
  check(
    "delete coupon (hard → row removed)",
    del.status === 200 && del.json?.data?.id === coupon.id && gone.status === 404,
    `delete=${del.status} getAfterDelete=${gone.status}`
  );

  // ── 2. Server-side application at order time ────────────────────
  // WELCOME10: 10% of 590000 = 59000 (below the 200000 cap).
  const order1 = await makeOrder(customerToken, kingdomino, 1, "WELCOME10");
  check(
    "WELCOME10 applied: 10% of 590000",
    order1.status === 201 && Number(order1.json?.data?.discountToman) === 59000,
    `discount=${order1.json?.data?.discountToman}`
  );

  // ── 3. Invalid / expired / min-purchase ─────────────────────────
  const bad = await makeOrder(customerToken, kingdomino, 1, "NOPE-NOT-EXIST");
  check("unknown coupon → 400", bad.status === 400, `status=${bad.status}`);

  const expired = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: {
      code: `TEST-EXPIRED${SUFFIX}`,
      kind: "fixed_amount",
      value: 50000,
      isActive: true,
      expiresAt: new Date(Date.now() - 86400000).toISOString(),
    },
  });
  createdCouponIds.push(expired.json?.data?.id);
  const orderExpired = await makeOrder(customerToken, kingdomino, 1, `TEST-EXPIRED${SUFFIX}`);
  check("expired coupon → 400", orderExpired.status === 400, `status=${orderExpired.status}`);

  const tooSmall = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: { code: `TEST-MIN${SUFFIX}`, kind: "fixed_amount", value: 50000, minPurchaseToman: 100000000, isActive: true },
  });
  createdCouponIds.push(tooSmall.json?.data?.id);
  const orderMin = await makeOrder(customerToken, kingdomino, 1, `TEST-MIN${SUFFIX}`);
  check("min-purchase not met → 400", orderMin.status === 400, `status=${orderMin.status}`);

  // ── 4. Product restriction ──────────────────────────────────────
  const restrict = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: {
      code: `TEST-RESTRICT${SUFFIX}`,
      kind: "percentage",
      value: 10,
      isActive: true,
      restrictions: [{ scope: "product", entityId: persianPremier.id }],
    },
  });
  createdCouponIds.push(restrict.json?.data?.id);

  const orderWrong = await makeOrder(customerToken, kingdomino, 1, `TEST-RESTRICT${SUFFIX}`);
  check("restriction mismatch (kingdomino) → 400", orderWrong.status === 400, `status=${orderWrong.status}`);

  const orderRight = await makeOrder(customerToken, persianPremier, 1, `TEST-RESTRICT${SUFFIX}`);
  check(
    "restriction matches (persian-premier) → applied",
    orderRight.status === 201 && Number(orderRight.json?.data?.discountToman) === 150000,
    `discount=${orderRight.json?.data?.discountToman}`
  );

  // ── 5. usageLimit ───────────────────────────────────────────────
  const limited = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: { code: `TEST-LIMIT${SUFFIX}`, kind: "fixed_amount", value: 10000, usageLimit: 1, isActive: true },
  });
  createdCouponIds.push(limited.json?.data?.id);

  const use1 = await makeOrder(customerToken, kingdomino, 1, `TEST-LIMIT${SUFFIX}`);
  check("usageLimit 1: first use ok", use1.status === 201 && Number(use1.json?.data?.discountToman) === 10000);
  const use2 = await makeOrder(customerToken, kingdomino, 1, `TEST-LIMIT${SUFFIX}`);
  check("usageLimit 1: second use → 400", use2.status === 400, `status=${use2.status}`);

  // ── 6. Publisher ownership ──────────────────────────────────────
  const pLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  const publisherToken = pLogin.json?.data?.accessToken;
  check("publisher login", Boolean(publisherToken));

  const pubProducts = await req("/v1/products?pageSize=100", { token: publisherToken });
  const ownProduct = pubProducts.json?.data?.data?.[0];
  // Must be ACTIVE: the order would otherwise be refused for the product itself
  // and the ownership rule would never be reached.
  const otherProduct = prods.json?.data?.data?.find(
    (p) => p.publisherId !== ownProduct?.publisherId && p.status === "active"
  );
  check(
    "fixtures: own + other publisher products",
    Boolean(ownProduct) && Boolean(otherProduct),
    `own=${ownProduct?.slug} other=${otherProduct?.slug}`,
  );

  // No `usageLimit` key at all: `null` fails the body schema (an omitted limit
  // is what "unlimited" means on the wire).
  const pubCoupon = await createCoupon(publisherToken, {
    code: `TEST-PUB${SUFFIX}`,
    kind: "percentage",
    value: 10,
  });
  check(
    "publisher coupon is pinned to their own publisherId",
    Boolean(pubCoupon?.publisherId) && pubCoupon.publisherId === ownProduct?.publisherId,
    `publisherId=${pubCoupon?.publisherId}`,
  );

  const pubList = await req("/v1/coupons?pageSize=100", { token: publisherToken });
  const pubRows = pubList.json?.data?.data ?? [];
  check(
    "publisher list contains only their own codes (no public WELCOME10)",
    pubRows.length > 0 &&
      pubRows.every((c) => c.publisherId === ownProduct.publisherId) &&
      !pubRows.some((c) => c.code === "WELCOME10"),
    `count=${pubRows.length}`,
  );

  const pubForeignOwner = await req("/v1/coupons", {
    method: "POST",
    token: publisherToken,
    body: {
      code: `TEST-PUBOWNER${SUFFIX}`,
      kind: "percentage",
      value: 5,
      publisherId: otherProduct.publisherId,
    },
  });
  check(
    "publisher cannot mint a coupon for another publisher → 403",
    pubForeignOwner.status === 403,
    `status=${pubForeignOwner.status}`,
  );

  const pubForeignProduct = await req("/v1/coupons", {
    method: "POST",
    token: publisherToken,
    body: {
      code: `TEST-PUBFOREIGN${SUFFIX}`,
      kind: "percentage",
      value: 5,
      restrictions: [{ scope: "product", entityId: otherProduct.id }],
    },
  });
  check(
    "publisher cannot restrict to another publisher's product → 403",
    pubForeignProduct.status === 403,
    `status=${pubForeignProduct.status}`,
  );

  const pubCustomerScope = await req("/v1/coupons", {
    method: "POST",
    token: publisherToken,
    body: {
      code: `TEST-PUBCUST${SUFFIX}`,
      kind: "percentage",
      value: 5,
      restrictions: [{ scope: "customer", entityId: "11111111-1111-1111-1111-111111111111" }],
    },
  });
  check(
    "customer-scoped restriction is admin-only → 403",
    pubCustomerScope.status === 403,
    `status=${pubCustomerScope.status}`,
  );

  const adminPublicList = await req("/v1/coupons?pageSize=100&owner=public", { token: adminToken });
  const adminPublisherList = await req("/v1/coupons?pageSize=100&owner=publisher", {
    token: adminToken,
  });
  check(
    "admin owner=public filter excludes publisher codes",
    (adminPublicList.json?.data?.data ?? []).every((c) => !c.publisherId) &&
      (adminPublicList.json?.data?.data ?? []).some((c) => c.code === "WELCOME10"),
  );
  check(
    "admin owner=publisher filter finds the publisher's code",
    (adminPublisherList.json?.data?.data ?? []).some((c) => c.code === `TEST-PUB${SUFFIX}`),
  );

  const pubOnOther = await makeOrder(customerToken, otherProduct, 1, `TEST-PUB${SUFFIX}`);
  check(
    "publisher coupon on another publisher's product → 400 (named)",
    pubOnOther.status === 400 && /ناشر/.test(pubOnOther.json?.error?.message ?? ""),
    `status=${pubOnOther.status} message=${pubOnOther.json?.error?.message}`,
  );
  const pubOnOwn = await makeOrder(customerToken, ownProduct, 1, `TEST-PUB${SUFFIX}`);
  check(
    "publisher coupon on their own product → applied (10%)",
    pubOnOwn.status === 201 &&
      Number(pubOnOwn.json?.data?.discountToman) ===
        Math.round(Number(ownProduct.priceToman) * 0.1),
    `discount=${pubOnOwn.json?.data?.discountToman}`,
  );

  const pubStealsAdminCoupon = await req(`/v1/coupons/${seeded[0]?.id}`, {
    method: "PATCH",
    token: publisherToken,
    body: { value: 99 },
  });
  check(
    "publisher cannot edit a public coupon → 403",
    pubStealsAdminCoupon.status === 403,
    `status=${pubStealsAdminCoupon.status}`,
  );

  const pubIds = await req("/v1/coupons?pageSize=100", { token: publisherToken });
  const pubCouponId = (pubIds.json?.data?.data ?? []).find(
    (c) => c.code === `TEST-PUB${SUFFIX}`,
  )?.id;
  const transferOwner = await req(`/v1/coupons/${pubCouponId}`, {
    method: "PATCH",
    token: adminToken,
    body: { publisherId: null },
  });
  check(
    "ownership is not transferable through an update → 400",
    transferOwner.status === 400,
    `status=${transferOwner.status}`,
  );

  // ── 7. Line scopes (appliesTo) ──────────────────────────────────
  const catalogCampaigns = await req("/v1/catalog/campaigns");
  const liveCampaign = (catalogCampaigns.json?.data ?? []).find((c) => c.status === "active");
  const campaignProductId = liveCampaign?.productId ?? liveCampaign?.gameId;
  const campaignProduct = prods.json?.data?.data?.find((p) => p.id === campaignProductId);
  check(
    "fixtures: live campaign + its product",
    Boolean(liveCampaign) && Boolean(campaignProduct),
    `campaign=${liveCampaign?.slug}`,
  );
  const campaignLine = {
    productId: campaignProductId,
    campaignId: liveCampaign.id,
    quantity: 1,
  };

  const plans = await req("/v1/payment-plans", { token: adminToken });
  const activePlan = (plans.json?.data ?? []).find((p) => p.isActive !== false);
  check("fixtures: active payment plan", Boolean(activePlan), `plan=${activePlan?.id}`);
  const planLine = { productId: kingdomino.id, quantity: 1, installmentPlanId: activePlan?.id };

  const emptyScopes = await req("/v1/coupons", {
    method: "POST",
    token: adminToken,
    body: { code: `TEST-EMPTYSCOPE${SUFFIX}`, kind: "percentage", value: 5, appliesTo: [] },
  });
  check("empty appliesTo is refused → 400", emptyScopes.status === 400, `status=${emptyScopes.status}`);

  const preorderOnly = await createCoupon(adminToken, {
    code: `TEST-PREORDER${SUFFIX}`,
    kind: "percentage",
    value: 10,
    appliesTo: ["preorder"],
  });
  check("preorder-only coupon created", Boolean(preorderOnly?.id));

  const preorderOnCash = await makeOrder(customerToken, kingdomino, 1, `TEST-PREORDER${SUFFIX}`);
  check(
    "preorder-only coupon on a ready product → 400",
    preorderOnCash.status === 400,
    `status=${preorderOnCash.status} message=${preorderOnCash.json?.error?.message}`,
  );
  const preorderOnCampaign = await makeOrderLines(
    customerToken,
    [campaignLine],
    `TEST-PREORDER${SUFFIX}`,
  );
  check(
    "preorder-only coupon on a campaign line → applied",
    preorderOnCampaign.status === 201 && Number(preorderOnCampaign.json?.data?.discountToman) > 0,
    `discount=${preorderOnCampaign.json?.data?.discountToman}`,
  );

  const readyOnly = await createCoupon(adminToken, {
    code: `TEST-READY${SUFFIX}`,
    kind: "percentage",
    value: 10,
    appliesTo: ["product"],
  });
  check("ready-only coupon created", Boolean(readyOnly?.id));
  const readyOnCampaign = await makeOrderLines(customerToken, [campaignLine], `TEST-READY${SUFFIX}`);
  check(
    "ready-only coupon on a campaign line → 400",
    readyOnCampaign.status === 400,
    `status=${readyOnCampaign.status}`,
  );
  const readyOnCash = await makeOrder(customerToken, kingdomino, 1, `TEST-READY${SUFFIX}`);
  check("ready-only coupon on a ready product → applied", readyOnCash.status === 201);

  const installmentOnly = await createCoupon(adminToken, {
    code: `TEST-PLAN${SUFFIX}`,
    kind: "percentage",
    value: 10,
    appliesTo: ["installment"],
  });
  check("installment-only coupon created", Boolean(installmentOnly?.id));
  const planOnCash = await makeOrder(customerToken, kingdomino, 1, `TEST-PLAN${SUFFIX}`);
  check(
    "installment-only coupon on a cash line → 400",
    planOnCash.status === 400,
    `status=${planOnCash.status}`,
  );
  const planOnPlan = await makeOrderLines(customerToken, [planLine], `TEST-PLAN${SUFFIX}`);
  check(
    "installment-only coupon on a plan line → applied",
    planOnPlan.status === 201 && Number(planOnPlan.json?.data?.discountToman) > 0,
    `status=${planOnPlan.status} discount=${planOnPlan.json?.data?.discountToman}`,
  );

  // ── 8. Discount base = the eligible lines only ───────────────────
  const narrowBase = await createCoupon(adminToken, {
    code: `TEST-BASE${SUFFIX}`,
    kind: "percentage",
    value: 50,
    restrictions: [{ scope: "product", entityId: persianPremier.id }],
  });
  check("restricted coupon created", Boolean(narrowBase?.id));
  const twoLineOrder = await makeOrderLines(
    customerToken,
    [
      { productId: kingdomino.id, quantity: 1 },
      { productId: persianPremier.id, quantity: 1 },
    ],
    `TEST-BASE${SUFFIX}`,
  );
  check(
    "discount is computed on the RESTRICTED line, not the whole cart",
    twoLineOrder.status === 201 &&
      Number(twoLineOrder.json?.data?.discountToman) ===
        Math.round(Number(persianPremier.priceToman) * 0.5),
    `discount=${twoLineOrder.json?.data?.discountToman} expected=${Math.round(Number(persianPremier.priceToman) * 0.5)}`,
  );

  // ── 9. Per-customer limit (independent of the global one) ────────
  const perPerson = await createCoupon(adminToken, {
    code: `TEST-PERPERSON${SUFFIX}`,
    kind: "fixed_amount",
    value: 10000,
    perCustomerLimit: 1,
  });
  check(
    "unlimited coupon with per-buyer limit 1 created (usageLimit=null)",
    Boolean(perPerson?.id) && perPerson.usageLimit == null && perPerson.perCustomerLimit === 1,
    `usageLimit=${perPerson?.usageLimit} perCustomer=${perPerson?.perCustomerLimit}`,
  );

  const person1 = await makeOrder(customerToken, kingdomino, 1, `TEST-PERPERSON${SUFFIX}`);
  check("per-buyer limit: first use ok", person1.status === 201 && Number(person1.json?.data?.discountToman) === 10000);
  const person2 = await makeOrder(customerToken, kingdomino, 1, `TEST-PERPERSON${SUFFIX}`);
  check(
    "per-buyer limit: second use by the same customer → 400 (already used)",
    person2.status === 400 && /قبلاً/.test(person2.json?.error?.message ?? ""),
    `status=${person2.status} message=${person2.json?.error?.message}`,
  );

  const raceCoupon = await createCoupon(adminToken, {
    code: `TEST-RACE${SUFFIX}`,
    kind: "fixed_amount",
    value: 10000,
    perCustomerLimit: 1,
  });
  check("race coupon created", Boolean(raceCoupon?.id));
  const [raceA, raceB] = await Promise.all([
    makeOrder(customerToken, kingdomino, 1, `TEST-RACE${SUFFIX}`),
    makeOrder(customerToken, kingdomino, 1, `TEST-RACE${SUFFIX}`),
  ]);
  const raceWins = [raceA, raceB].filter((r) => r.status === 201).length;
  const raceLoser = [raceA, raceB].find((r) => r.status !== 201);
  check(
    "two simultaneous orders on a per-buyer-1 coupon: exactly one succeeds",
    raceWins === 1,
    `statuses=${raceA.status},${raceB.status}`,
  );
  // The loser must be rejected BY THE COUPON (not, say, by stock): a row lock on
  // the coupon is what makes the per-buyer count exact under concurrency.
  check(
    "the losing concurrent order was rejected by the coupon rule",
    /قبلاً/.test(raceLoser?.json?.error?.message ?? ""),
    `message=${raceLoser?.json?.error?.message}`,
  );
} catch (err) {
  check("test ran without exception", false, err.message);
} finally {
  // ── Cleanup ─────────────────────────────────────────────────────
  // TLS only for a remote DB: the portable local Postgres rejects an SSL request.
  const isLocalDb = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL ?? "");
  const client = new pg.Client({
    connectionString: DATABASE_URL,
    ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
  });
  await client.connect();
  if (createdOrderIds.length) {
    for (const orderId of createdOrderIds) {
      // Give back any stock these orders held, or the numbers drift.
      await releaseOrderStock(client, orderId);
      await client.query("DELETE FROM payment_installments WHERE order_id = $1", [orderId]);
      await client.query("DELETE FROM payments WHERE order_id = $1", [orderId]);
      await client.query("DELETE FROM order_events WHERE order_id = $1", [orderId]);
      await client.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
      await client.query("DELETE FROM orders WHERE id = $1", [orderId]);
    }
    console.log(`🧹 cleaned ${createdOrderIds.length} test order(s)`);
  }
  // Ledger assertions BEFORE the fixtures are removed: the counters and the
  // redemption rows are what the limits are enforced from.
  const raceState = await couponState(client, `TEST-RACE${SUFFIX}`);
  const personState = await couponState(client, `TEST-PERPERSON${SUFFIX}`);
  if (raceState) {
    check(
      "race coupon recorded exactly one use (usage_count + redemptions)",
      Number(raceState.usage_count) === 1 && Number(raceState.redemptions) === 1,
      `usage=${raceState.usage_count} redemptions=${raceState.redemptions}`,
    );
  }
  if (personState) {
    check(
      "per-buyer coupon recorded exactly one use",
      Number(personState.usage_count) === 1 && Number(personState.redemptions) === 1,
      `usage=${personState.usage_count} redemptions=${personState.redemptions}`,
    );
  }

  await client.query("DELETE FROM coupon_restrictions WHERE coupon_id IN (SELECT id FROM coupons WHERE code LIKE 'TEST-%')");
  await client.query("DELETE FROM coupons WHERE code LIKE 'TEST-%'");
  // The demo coupons' usage counters are reset because this suite consumed them;
  // their redemption rows (which named the now-deleted test orders) go with them
  // so the per-buyer counters cannot drift from the counters.
  await client.query(
    "DELETE FROM coupon_redemptions WHERE coupon_id IN (SELECT id FROM coupons WHERE code IN ('WELCOME10','FREE100'))"
  );
  await client.query("UPDATE coupons SET usage_count = 0 WHERE code IN ('WELCOME10','FREE100')");
  await client.end();
  console.log("🧹 test coupons removed, demo usage counters reset");
}

console.log(failures === 0 ? "\n🎉 ALL COUPON CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
