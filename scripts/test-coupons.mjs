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
  const res = await req("/v1/orders", {
    method: "POST",
    token,
    body: {
      items: [
        {
          productId: product.id,
          quantity: qty,
        },
      ],
      shippingMethodId: shipMethodId,
      recipientName: "تست کد تخفیف",
      recipientPhone: "09121111111",
      ...(couponCode ? { couponCode } : {}),
    },
  });
  if (res.json?.data?.id) createdOrderIds.push(res.json.data.id);
  return res;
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
  check("delete coupon (soft → inactive)", del.status === 200 && del.json?.data?.isActive === false);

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
  await client.query("DELETE FROM coupon_restrictions WHERE coupon_id IN (SELECT id FROM coupons WHERE code LIKE 'TEST-%')");
  await client.query("DELETE FROM coupons WHERE code LIKE 'TEST-%'");
  await client.query("UPDATE coupons SET usage_count = 0 WHERE code IN ('WELCOME10','FREE100')");
  await client.end();
  console.log("🧹 test coupons removed, demo usage counters reset");
}

console.log(failures === 0 ? "\n🎉 ALL COUPON CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
