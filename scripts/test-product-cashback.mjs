/**
 * End-to-end smoke test for PER-PRODUCT cashback.
 *
 * The rules this suite locks in:
 *  1. A product can define its own cashback rate (`cashbackPercent`); the
 *     public catalog advertises exactly that rate, and a product WITHOUT one
 *     falls back to the global policy rate — 0 while the policy is off.
 *  2. A live campaign mirrors its linked product's rate (like its price), in
 *     the panel row and in the public pre-order payload.
 *  3. The rate is snapshotted onto the ORDER ITEM at checkout. A mixed order
 *     (one 5% line, one 0% line) credits only the 5% line's share — a single
 *     approved receipt, two different rates, no over-grant. A line whose
 *     product has 0% earns nothing at all.
 *  4. An explicit per-product rate is its own enablement: it is advertised and
 *     credited even while the global default is switched off. The global
 *     policy still governs products with no rate of their own, and an order
 *     placed while the policy was on keeps its snapshotted rate.
 *
 * Requires the backend on :4000 with a seeded DB. The cashback setting, the
 * products' rates, the campaigns' mirrors, the executed orders and the wallet
 * numbers are all restored at the end.
 *
 *   node scripts/test-product-cashback.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
const SETTING_KEY = "cashback";
const POLICY_RATE = 7;
const PRODUCT_RATE = 5;
const CUSTOMER_PHONE = "09121111111";
const ADMIN_PHONE = "09120000000";
const RECEIPT_URL =
  "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const p of ["apps/backend/.env", "../apps/backend/.env"]) {
    try {
      const line = readFileSync(p, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("DATABASE_URL="));
      if (line) {
        const v = line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
        return v.replace("sslmode=require", "");
      }
    } catch {
      /* try next path */
    }
  }
  return undefined;
}
const DATABASE_URL = readDatabaseUrl();
const isLocalDb = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL ?? "");
const PG = {
  connectionString: DATABASE_URL,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
};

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

const money = (v) => Number(v ?? 0);
const fa = (s) => (s ?? "").replace(/\u200c/g, "");
const percent = (amount, rate) => Math.round((amount * rate) / 100);

let db = null;
let customerId = null;
let adminToken = null;
let customerToken = null;
let freeShipMethodId = null;
const createdOrderIds = [];
/** productId → original cashback_percent (null or number). */
const rateRestore = new Map();
let settingExisted = false;
let previousSettingValue = null;
let walletSnapshot = null;

/** Create a card-to-card order, upload a receipt, approve it as admin. */
async function buyAndApprove(items, label) {
  const create = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items,
      shippingMethodId: freeShipMethodId,
      recipientName: "تست کشبک محصول",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderId = create.json?.data?.id;
  if (orderId) createdOrderIds.push(orderId);
  check(`${label}: order created`, create.status === 201 && Boolean(orderId), `status=${create.status}`);
  if (!orderId) return { orderId: null, payable: 0 };

  const upload = await req(`/v1/orders/${orderId}/receipt`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: RECEIPT_URL },
  });
  check(`${label}: receipt uploaded`, upload.status === 201, `status=${upload.status}`);

  const verify = await req(`/v1/orders/${orderId}/receipt/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });
  check(`${label}: receipt approved`, verify.status === 201, `status=${verify.status}`);

  return { orderId, payable: money(create.json?.data?.finalPayableToman) };
}

async function wallet() {
  const res = await req("/v1/wallet/me", { token: customerToken });
  return {
    balanceToman: money(res.json?.data?.balanceToman),
    cashbackToman: money(res.json?.data?.cashbackToman),
  };
}

try {
  db = new pg.Client(PG);
  await db.connect();

  // ── Fixtures ─────────────────────────────────────────────────────
  const aLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: ADMIN_PHONE, password: "Onito-Admin-1234" },
  });
  adminToken = aLogin.json?.data?.accessToken;
  check("admin login", Boolean(adminToken));

  const cLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: CUSTOMER_PHONE, password: "Demo-1234" },
  });
  customerToken = cLogin.json?.data?.accessToken;
  check("customer login", Boolean(customerToken));

  const customerRow = await db.query(
    "SELECT c.id FROM customers c JOIN users u ON u.id = c.user_id WHERE u.phone = $1",
    [CUSTOMER_PHONE]
  );
  customerId = customerRow.rows[0]?.id ?? null;
  check("customer row found", Boolean(customerId));

  const productsRes = await req("/v1/products?pageSize=100", { token: adminToken });
  const products = productsRes.json?.data?.data ?? [];
  const productA = products.find((p) => p.slug === "persian-premier");
  const productB = products.find((p) => p.slug === "catan");
  const plainProduct = products.find((p) => p.slug === "dixit");
  check(
    "fixture products found (persian-premier / catan / dixit)",
    Boolean(productA && productB && plainProduct)
  );
  if (!productA || !productB || !plainProduct) throw new Error("fixture products missing");

  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  freeShipMethodId = (methods.json?.data?.data ?? []).find(
    (m) => m.isActive && m.pricingMode === "free"
  )?.id;
  check("free shipping method available", Boolean(freeShipMethodId));

  const goodsA = money(productA.priceToman);
  const goodsB = money(productB.priceToman);
  const goodsPlain = money(plainProduct.priceToman);

  // ── 0. Snapshot state to restore later ───────────────────────────
  const before = await req(`/v1/content/settings/${SETTING_KEY}`, { token: adminToken });
  settingExisted = before.status === 200;
  previousSettingValue = settingExisted ? before.json?.data?.value ?? null : null;

  for (const p of [productA, productB, plainProduct]) {
    rateRestore.set(p.id, p.cashbackPercent ?? null);
  }

  // ── 1. Policy default ON + per-product overrides ─────────────────
  const enable = await req(`/v1/content/settings/${SETTING_KEY}`, {
    method: "PUT",
    token: adminToken,
    body: { value: { ratePercent: POLICY_RATE, isActive: true } },
  });
  check("default policy enabled at 7%", enable.status === 200, `status=${enable.status}`);

  const setA = await req(`/v1/products/${productA.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { cashbackPercent: PRODUCT_RATE },
  });
  check(
    "product A gets its own 5% rate",
    setA.status === 200 && Number(setA.json?.data?.cashbackPercent) === PRODUCT_RATE,
    `status=${setA.status} rate=${setA.json?.data?.cashbackPercent}`
  );
  const setB = await req(`/v1/products/${productB.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { cashbackPercent: 0 },
  });
  check(
    "product B gets an explicit 0% (no cashback)",
    setB.status === 200 && Number(setB.json?.data?.cashbackPercent) === 0,
    `status=${setB.status} rate=${setB.json?.data?.cashbackPercent}`
  );

  // ── 2. The campaign mirror follows the product ───────────────────
  const campaignRow = await db.query(
    "SELECT id, cashback_percent FROM campaigns WHERE product_id = $1",
    [productA.id]
  );
  check(
    "campaign mirror follows the product's rate (DB)",
    campaignRow.rows.length > 0 &&
      Number(campaignRow.rows[0].cashback_percent) === PRODUCT_RATE,
    `rows=${campaignRow.rows.length} mirror=${campaignRow.rows[0]?.cashback_percent}`
  );

  const publicCampaigns = await req("/v1/catalog/campaigns");
  const publicCampaign = (publicCampaigns.json?.data ?? []).find(
    (c) => c.slug === "persian-premier"
  );
  check(
    "public campaign advertises the product's rate (record + embedded game)",
    Number(publicCampaign?.cashbackPercent) === PRODUCT_RATE &&
      Number(publicCampaign?.game?.cashbackPercent) === PRODUCT_RATE,
    `record=${publicCampaign?.cashbackPercent} game=${publicCampaign?.game?.cashbackPercent}`
  );

  // ── 3. The public catalog advertises per-product rates ───────────
  const publicProducts = await req("/v1/catalog/products");
  const publicList = publicProducts.json?.data ?? [];
  const publicB = publicList.find((p) => p.id === productB.id);
  const publicPlain = publicList.find((p) => p.id === plainProduct.id);
  check(
    "product with an explicit 0% advertises 0",
    publicB != null && Number(publicB.cashbackPercent) === 0,
    `rate=${publicB?.cashbackPercent}`
  );
  check(
    "product without its own rate advertises the policy default (7)",
    publicPlain != null && Number(publicPlain.cashbackPercent) === POLICY_RATE,
    `rate=${publicPlain?.cashbackPercent}`
  );

  const publicDetailA = await req(`/v1/catalog/products/${productA.slug}`);
  check(
    "product detail (pre-order product) advertises its own rate",
    Number(publicDetailA.json?.data?.cashbackPercent) === PRODUCT_RATE,
    `rate=${publicDetailA.json?.data?.cashbackPercent}`
  );

  // ── 4. A single-rate order credits the PRODUCT's rate ────────────
  const w0 = await wallet();
  walletSnapshot = w0;

  const orderA = await buyAndApprove(
    [{ productId: productA.id, quantity: 1 }],
    "order A (5%)"
  );
  if (orderA.orderId) {
    const itemRow = await db.query(
      "SELECT cashback_percent FROM order_items WHERE order_id = $1",
      [orderA.orderId]
    );
    check(
      "order item snapshots the product rate (5)",
      Number(itemRow.rows[0]?.cashback_percent) === PRODUCT_RATE,
      `snapshot=${itemRow.rows[0]?.cashback_percent}`
    );
  }
  const expectedA = percent(goodsA, PRODUCT_RATE);
  const wA = await wallet();
  check(
    "single-line order credits round(goods × product rate) — 5%, not the 7% default",
    wA.cashbackToman - w0.cashbackToman === expectedA &&
      wA.balanceToman - w0.balanceToman === expectedA,
    `credited=${wA.cashbackToman - w0.cashbackToman} expected=${expectedA}`
  );

  // ── 5. An explicit 0% product earns nothing ──────────────────────
  const orderB = await buyAndApprove(
    [{ productId: productB.id, quantity: 1 }],
    "order B (0%)"
  );
  const zeroRows = orderB.orderId
    ? await db.query(
        "SELECT count(*)::int AS n FROM wallet_transactions WHERE related_order_id = $1 AND type = 'cashback'",
        [orderB.orderId]
      )
    : { rows: [{ n: -1 }] };
  const wB = await wallet();
  check(
    "0% product: no ledger row and no wallet movement",
    zeroRows.rows[0]?.n === 0 && wB.cashbackToman === wA.cashbackToman,
    `rows=${zeroRows.rows[0]?.n} cashback=${wB.cashbackToman}`
  );

  // ── 6. A MIXED order credits each line's own rate ────────────────
  const orderMix = await buyAndApprove(
    [
      { productId: productA.id, quantity: 1 },
      { productId: productB.id, quantity: 1 },
    ],
    "mixed order (A 5% + B 0%)"
  );
  const expectedMix = percent(goodsA, PRODUCT_RATE); // B contributes 0
  const wMix = await wallet();
  check(
    "mixed order credits only the 5% line (0% line earns nothing)",
    wMix.cashbackToman - wB.cashbackToman === expectedMix,
    `credited=${wMix.cashbackToman - wB.cashbackToman} expected=${expectedMix}`
  );
  const mixTitle = orderMix.orderId
    ? await db.query(
        "SELECT title_fa FROM wallet_transactions WHERE related_order_id = $1 AND type = 'cashback'",
        [orderMix.orderId]
      )
    : { rows: [] };
  check(
    "mixed-rate ledger row names the order without one single rate",
    (mixTitle.rows[0]?.title_fa ?? "").includes("سفارش") &&
      !fa(mixTitle.rows[0]?.title_fa ?? "").includes("5٪"),
    `title=${mixTitle.rows[0]?.title_fa}`
  );

  // ── 7. Explicit rate is its own enablement; default switch is not ─
  //    An order placed while the default was on keeps its snapshot (7%),
  //    even if the switch is turned off before its receipt is approved.
  const wBeforeSwitch = await wallet();
  const orderPlain = await (async () => {
    const create = await req("/v1/orders", {
      method: "POST",
      token: customerToken,
      body: {
        items: [{ productId: plainProduct.id, quantity: 1 }],
        shippingMethodId: freeShipMethodId,
        recipientName: "تست کشبک پیش‌فرض",
        recipientPhone: CUSTOMER_PHONE,
      },
    });
    const orderId = create.json?.data?.id;
    if (orderId) createdOrderIds.push(orderId);
    return orderId;
  })();
  check("order on a no-rate product created while the default is on", Boolean(orderPlain));

  const disable = await req(`/v1/content/settings/${SETTING_KEY}`, {
    method: "PUT",
    token: adminToken,
    body: { value: { ratePercent: POLICY_RATE, isActive: false } },
  });
  check("default policy switched OFF", disable.status === 200, `status=${disable.status}`);

  const publicAfterOff = await req("/v1/catalog/products");
  const publicPlainAfterOff = (publicAfterOff.json?.data ?? []).find(
    (p) => p.id === plainProduct.id
  );
  const publicDetailAAfterOff = await req(`/v1/catalog/products/${productA.slug}`);
  check(
    "with the default off: no-rate product advertises 0, explicit-rate product keeps advertising its rate",
    Number(publicPlainAfterOff?.cashbackPercent) === 0 &&
      Number(publicDetailAAfterOff.json?.data?.cashbackPercent) === PRODUCT_RATE,
    `plain=${publicPlainAfterOff?.cashbackPercent} explicit=${publicDetailAAfterOff.json?.data?.cashbackPercent}`
  );

  if (orderPlain) {
    await req(`/v1/orders/${orderPlain}/receipt`, {
      method: "POST",
      token: customerToken,
      body: { receiptImageUrl: RECEIPT_URL },
    });
    await req(`/v1/orders/${orderPlain}/receipt/verify`, {
      method: "POST",
      token: adminToken,
      body: { action: "approve" },
    });
  }
  const wPlain = await wallet();
  check(
    "order placed while the default was ON still credits its snapshotted 7%",
    wPlain.cashbackToman - wBeforeSwitch.cashbackToman === percent(goodsPlain, POLICY_RATE),
    `credited=${wPlain.cashbackToman - wBeforeSwitch.cashbackToman} expected=${percent(goodsPlain, POLICY_RATE)}`
  );

  const orderA2 = await buyAndApprove(
    [{ productId: productA.id, quantity: 1 }],
    "order A again (default still off)"
  );
  const wA2 = await wallet();
  check(
    "explicit 5% product still credits 5% while the default switch is OFF",
    wA2.cashbackToman - wPlain.cashbackToman === percent(goodsA, PRODUCT_RATE),
    `credited=${wA2.cashbackToman - wPlain.cashbackToman} expected=${percent(goodsA, PRODUCT_RATE)}`
  );
  check("order A2 snapshot is 5", Boolean(orderA2.orderId));
  const orderA2Row = orderA2.orderId
    ? await db.query("SELECT cashback_percent FROM order_items WHERE order_id = $1", [
        orderA2.orderId,
      ])
    : { rows: [] };
  check(
    "its order item snapshotted 5 even with the default off",
    Number(orderA2Row.rows[0]?.cashback_percent) === PRODUCT_RATE,
    `snapshot=${orderA2Row.rows[0]?.cashback_percent}`
  );

  // ── 8. Reported totals moved exactly with the ledger ──────────────
  const report = await req("/v1/reports/cashback", { token: adminToken });
  const rowsForOrders = (report.json?.data?.rows ?? []).filter((r) =>
    createdOrderIds.includes(r.orderId)
  );
  const expectedTotal =
    percent(goodsA, PRODUCT_RATE) * 3 + percent(goodsPlain, POLICY_RATE);
  const grantedTotal = rowsForOrders.reduce((s, r) => s + money(r.grantedToman), 0);
  check(
    "report rows for the executed orders sum to the exact credits",
    grantedTotal === expectedTotal,
    `granted=${grantedTotal} expected=${expectedTotal}`
  );
} catch (err) {
  check("test ran without exception", false, err?.message ?? String(err));
} finally {
  // ── Cleanup: orders, wallet numbers, product rates, mirrors, setting ──
  try {
    if (db && customerId) {
      for (const oid of createdOrderIds) {
        await releaseOrderStock(db, oid);
        await db.query("DELETE FROM wallet_transactions WHERE related_order_id = $1", [oid]);
        await db.query("DELETE FROM payment_installments WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM payments WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM order_events WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM order_items WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM orders WHERE id = $1", [oid]);
      }
      if (walletSnapshot) {
        await db.query(
          "UPDATE wallets SET balance_toman = $2, cashback_toman = $3 WHERE customer_id = $1",
          [customerId, walletSnapshot.balanceToman, walletSnapshot.cashbackToman]
        );
      }
      await db.query(
        "DELETE FROM notifications WHERE type IN ('cashback_credited', 'cashback_reverted') AND user_id = (SELECT user_id FROM customers WHERE id = $1)",
        [customerId]
      );

      for (const [productId, original] of rateRestore.entries()) {
        await db.query("UPDATE products SET cashback_percent = $2 WHERE id = $1", [
          productId,
          original,
        ]);
        await db.query(
          "UPDATE campaigns SET cashback_percent = $2 WHERE product_id = $1",
          [productId, original]
        );
      }
    }
    if (createdOrderIds.length) {
      console.log("🧹 test orders cleaned up:", createdOrderIds.length);
    }
    if (rateRestore.size) {
      console.log("🧹 product cashback rates restored");
    }
  } catch (err) {
    console.error("⚠️ cleanup failed:", err?.message ?? String(err));
  } finally {
    if (db) await db.end().catch(() => {});
  }

  // The setting is restored over the API (needs the admin token).
  try {
    if (adminToken) {
      if (settingExisted) {
        await req(`/v1/content/settings/${SETTING_KEY}`, {
          method: "PUT",
          token: adminToken,
          body: { value: previousSettingValue },
        });
      } else {
        await req(`/v1/content/settings/${SETTING_KEY}`, {
          method: "DELETE",
          token: adminToken,
        });
      }
      console.log("🧹 cashback setting restored");
    }
  } catch (err) {
    console.error("⚠️ setting restore failed:", err?.message ?? String(err));
  }
}

console.log(
  failures === 0 ? "\n🎉 ALL PRODUCT CASHBACK CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`
);
process.exit(failures === 0 ? 0 : 1);
