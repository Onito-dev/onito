/**
 * Live verification of the ORDER DISCOUNT SNAPSHOT.
 *
 * The promise this locks in: the discount (and the cashback rate) a line is
 * sold with is decided ONCE, at checkout, and is never re-derived from the live
 * catalog afterwards. `products.original_price_toman` stays editable, so any
 * "you saved X" claim read from it would silently rewrite history for every past
 * order the moment an admin edits a product.
 *
 * What is asserted:
 *  1. A line sold with a discount snapshots BOTH numbers — the charged unit
 *     price and the pre-discount unit price — and the public storefront view of
 *     the order reports the saving (and the uniform percentage) from that pair.
 *  2. INVARIANCE: after the product's price and discount are changed (or the
 *     discount removed outright), the order's unit price, original price and
 *     saving are byte-for-byte the same — through both the backend and the
 *     storefront mapping.
 *  3. A line with no known discount claims nothing (a legacy row with a NULL
 *     snapshot, and a product that simply has no original price).
 *  4. A MIXED order (two lines at different percentages) reports the exact toman
 *     saving but NO single percentage — one number would be a lie.
 *  5. A campaign TIER line snapshots the TIER's original price, not the linked
 *     product's, exactly as it is priced from the tier.
 *
 * Requires the backend on :4000 with a seeded DB. The storefront mapping block
 * runs only when the store server is reachable (STORE_URL). Fixture prices,
 * discount values, the tier's original price, the created orders and the wallet
 * numbers are restored at the end.
 *
 *   node scripts/test-order-price-snapshot.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
// The storefront dev/start port (override with STORE_URL when running elsewhere).
const STORE = process.env.STORE_URL || "http://localhost:3000";
const CUSTOMER_PHONE = "09121111111";
const ADMIN_PHONE = "09120000000";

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

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

const money = (v) => Number(v ?? 0);
/** The storefront's own rounding, so the two agree by construction. */
const percentOf = (original, unit) => Math.round(((original - unit) / original) * 100);

async function req(path, { method = "GET", token, body, base = BASE } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

let db = null;
let adminToken = null;
let customerToken = null;
let freeShipMethodId = null;
let customerId = null;
let storeUp = false;
let walletSnapshot = null;

/** productId → { priceToman, originalPriceToman } to restore over the API. */
/** productId → { current, reserved } stock to restore (see ensureStock). */
const stockRestore = new Map();
const productRestore = new Map();
const createdOrderIds = [];
/**
 * campaignTierId → { priceToman, originalPriceToman } to restore. BOTH, not just
 * the original: this suite moves the tier price as well, and leaving that behind
 * would quietly re-price a demo campaign for every later run.
 */
const tierRestore = new Map();

/** A card-to-card order with NO coupon (so the saving is the product discount). */
async function placeOrder(items, label) {
  const res = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items,
      shippingMethodId: freeShipMethodId,
      recipientName: "تست قفل تخفیف",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderId = res.json?.data?.id;
  if (orderId) createdOrderIds.push(orderId);
  check(
    `${label}: order created`,
    res.status === 201 && Boolean(orderId),
    // The envelope is `{ success, statusCode, error: { message } }`.
    `status=${res.status} ${res.json?.error?.message ?? res.json?.message ?? ""}`
  );
  return orderId ?? null;
}

/** The backend's own view of one order. */
async function backendOrder(orderId) {
  const res = await req(`/v1/orders/${orderId}`, { token: customerToken });
  return res.json?.data ?? null;
}

/** The STOREFRONT's mapped view (the numbers the UI renders), or null. */
async function storefrontOrder(orderId) {
  if (!storeUp) return null;
  const res = await req("/api/orders", { token: customerToken, base: STORE });
  const list = res.json?.data ?? [];
  return list.find((o) => o.id === orderId) ?? null;
}

/**
 * Make sure the fixture products have enough FREE stock for this run.
 *
 * The seeded catalog is small (and a developer's own orders hold units of it),
 * so a suite that creates several orders would fail with «موجود نیست» for a
 * reason that has nothing to do with what it tests. The remembered numbers are
 * written back at the end, so the top-up leaves no trace.
 */
async function ensureStock(productIds, needed = 25) {
  const rows = await db.query(
    "SELECT product_id, current_stock, reserved_stock FROM inventory WHERE product_id = ANY($1::uuid[])",
    [productIds]
  );
  for (const row of rows.rows) {
    stockRestore.set(row.product_id, {
      current: row.current_stock,
      reserved: row.reserved_stock,
    });
    const free = Number(row.current_stock) - Number(row.reserved_stock);
    if (free < needed) {
      await db.query("UPDATE inventory SET current_stock = current_stock + $2 WHERE product_id = $1", [
        row.product_id,
        needed - free,
      ]);
    }
  }
}

/** Set a product's price + discount through the admin API (the real panel path). */
async function setDiscount(productId, priceToman, originalPriceToman) {
  const res = await req(`/v1/products/${productId}`, {
    method: "PATCH",
    token: adminToken,
    body: { priceToman, originalPriceToman },
  });
  check(
    `admin set price=${priceToman} original=${originalPriceToman}`,
    res.status === 200 && money(res.json?.data?.priceToman) === priceToman,
    `status=${res.status}`
  );
}

try {
  db = new pg.Client(PG);
  await db.connect();

  // The storefront mapping block is optional: the suite must pass with only the
  // backend up (`--only=` runs), so probe the store server first.
  storeUp = await fetch(`${STORE}/api/health`)
    .then((r) => r.ok)
    .catch(() => false);

  // ── Fixtures ─────────────────────────────────────────────────────────────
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
  const productA = products.find((p) => p.slug === "catan");
  const productB = products.find((p) => p.slug === "dixit");
  check("fixture products found (catan / dixit)", Boolean(productA && productB));
  if (!productA || !productB) throw new Error("fixture products missing");

  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  freeShipMethodId = (methods.json?.data?.data ?? []).find(
    (m) => m.isActive && m.pricingMode === "free"
  )?.id;
  check("free shipping method available", Boolean(freeShipMethodId));

  for (const p of [productA, productB]) {
    productRestore.set(p.id, {
      priceToman: money(p.priceToman),
      originalPriceToman: p.originalPriceToman == null ? null : money(p.originalPriceToman),
    });
  }
  await ensureStock([productA.id, productB.id]);

  const walletRow = await db.query(
    "SELECT balance_toman, cashback_toman FROM wallets WHERE customer_id = $1",
    [customerId]
  );
  if (walletRow.rows[0]) {
    walletSnapshot = {
      balanceToman: walletRow.rows[0].balance_toman,
      cashbackToman: walletRow.rows[0].cashback_toman,
    };
  }

  // ── 1. A discounted line snapshots the offer it was sold with ────────────
  const PRICE_A = 1_000_000;
  const ORIGINAL_A = 1_250_000;
  await setDiscount(productA.id, PRICE_A, ORIGINAL_A);

  const orderA = await placeOrder([{ productId: productA.id, quantity: 2 }], "discounted");
  const soldA = orderA ? await backendOrder(orderA) : null;
  const itemA = soldA?.items?.[0];
  check(
    "the line snapshotted the pre-discount unit price",
    money(itemA?.originalUnitPriceToman) === ORIGINAL_A,
    `original=${itemA?.originalUnitPriceToman} expected=${ORIGINAL_A}`
  );
  check(
    "the line still charges the discounted unit price",
    money(itemA?.unitPriceToman) === PRICE_A && money(itemA?.lineTotalToman) === PRICE_A * 2,
    `unit=${itemA?.unitPriceToman} line=${itemA?.lineTotalToman}`
  );

  const expectedSavingA = (ORIGINAL_A - PRICE_A) * 2;
  const mappedA = await storefrontOrder(orderA);
  if (storeUp) {
    check(
      "the storefront reports the saving from the snapshot",
      money(mappedA?.savedToman) === expectedSavingA,
      `saved=${mappedA?.savedToman} expected=${expectedSavingA}`
    );
    check(
      "the storefront reports the uniform percentage",
      mappedA?.savedPercent === percentOf(ORIGINAL_A, PRICE_A),
      `percent=${mappedA?.savedPercent} expected=${percentOf(ORIGINAL_A, PRICE_A)}`
    );
  } else {
    console.log("⏭ storefront mapping checks skipped (store server not reachable)");
  }

  // ── 2. The invariance: the catalog moves, the order does not ─────────────
  await setDiscount(productA.id, 1_400_000, 1_400_000); // price raised, discount GONE
  const afterBackend = orderA ? await backendOrder(orderA) : null;
  const itemAfter = afterBackend?.items?.[0];
  check(
    "backend: the order keeps its sold unit price after the catalog changed",
    money(itemAfter?.unitPriceToman) === PRICE_A,
    `unit=${itemAfter?.unitPriceToman} expected=${PRICE_A}`
  );
  check(
    "backend: the order keeps its snapshotted original price",
    money(itemAfter?.originalUnitPriceToman) === ORIGINAL_A,
    `original=${itemAfter?.originalUnitPriceToman} expected=${ORIGINAL_A}`
  );
  const mappedAfter = await storefrontOrder(orderA);
  if (storeUp) {
    check(
      "storefront: the reported saving did not move",
      money(mappedAfter?.savedToman) === expectedSavingA &&
        mappedAfter?.savedPercent === percentOf(ORIGINAL_A, PRICE_A),
      `saved=${mappedAfter?.savedToman} percent=${mappedAfter?.savedPercent}`
    );
  }

  // ── 3. Nothing is claimed when there is nothing to claim ─────────────────
  const PRICE_B = 900_000;
  await setDiscount(productB.id, PRICE_B, PRICE_B); // no discount at all
  const orderB = await placeOrder([{ productId: productB.id, quantity: 1 }], "undiscounted");
  const soldB = orderB ? await backendOrder(orderB) : null;
  check(
    "a product with no discount snapshots nothing",
    soldB?.items?.[0]?.originalUnitPriceToman == null,
    `original=${soldB?.items?.[0]?.originalUnitPriceToman}`
  );
  const mappedB = await storefrontOrder(orderB);
  if (storeUp) {
    check(
      "a line with no discount claims no saving",
      !money(mappedB?.savedToman) && mappedB?.savedPercent == null,
      `saved=${mappedB?.savedToman} percent=${mappedB?.savedPercent}`
    );
  }

  // A legacy row (sold before the snapshot column existed) must stay silent even
  // though the product it points at DOES have a discount right now.
  await setDiscount(productA.id, PRICE_A, ORIGINAL_A);
  await db.query("UPDATE order_items SET original_unit_price_toman = NULL WHERE order_id = $1", [
    orderA,
  ]);
  const legacyMapped = await storefrontOrder(orderA);
  if (storeUp) {
    check(
      "a legacy line (NULL snapshot) claims no saving even though the product is discounted",
      !money(legacyMapped?.savedToman) && legacyMapped?.savedPercent == null,
      `saved=${legacyMapped?.savedToman} percent=${legacyMapped?.savedPercent}`
    );
  }
  const legacyBackend = orderA ? await backendOrder(orderA) : null;
  check(
    "the legacy line's money is untouched by the missing snapshot",
    money(legacyBackend?.items?.[0]?.lineTotalToman) === PRICE_A * 2,
    `line=${legacyBackend?.items?.[0]?.lineTotalToman}`
  );

  // ── 4. A mixed order: exact toman, no invented percentage ────────────────
  const ORIGINAL_B = 1_000_000; // dixit: 900,000 from 1,000,000 → 10%
  await setDiscount(productB.id, PRICE_B, ORIGINAL_B);
  const orderMixed = await placeOrder(
    [
      { productId: productA.id, quantity: 1 }, // 1,000,000 from 1,250,000 → 20%
      { productId: productB.id, quantity: 1 }, //   900,000 from 1,000,000 → 10%
    ],
    "mixed"
  );
  const expectedMixed =
    ORIGINAL_A - PRICE_A + (ORIGINAL_B - PRICE_B);
  const mappedMixed = await storefrontOrder(orderMixed);
  if (storeUp) {
    check(
      "a mixed order sums each line's own discount",
      money(mappedMixed?.savedToman) === expectedMixed,
      `saved=${mappedMixed?.savedToman} expected=${expectedMixed}`
    );
    check(
      "a mixed order reports no single percentage",
      mappedMixed?.savedPercent == null,
      `percent=${mappedMixed?.savedPercent}`
    );
  }

  // ── 5. A campaign tier line snapshots the TIER's original price ──────────
  // Only a LIVE campaign's tier can be ordered (the engine rejects the rest).
  const tierRow = await db.query(
    `SELECT t.id, t.price_toman, t.original_price_toman, t.campaign_id, c.product_id
       FROM campaign_tiers t
       JOIN campaigns c ON c.id = t.campaign_id
       JOIN products p ON p.id = c.product_id AND p.status = 'active'
      WHERE c.status = 'active'
      ORDER BY t.price_toman ASC
      LIMIT 1`
  );
  const tier = tierRow.rows[0];
  if (tier) {
    const tierPrice = money(tier.price_toman);
    const tierOriginal = tierPrice + 100_000;
    tierRestore.set(tier.id, {
      priceToman: tier.price_toman,
      originalPriceToman: tier.original_price_toman,
    });
    await db.query("UPDATE campaign_tiers SET original_price_toman = $2 WHERE id = $1", [
      tier.id,
      tierOriginal,
    ]);

    const orderTier = await placeOrder(
      [{ productId: tier.product_id, quantity: 1, campaignId: tier.campaign_id, campaignTierId: tier.id }],
      "tier"
    );
    const soldTier = orderTier ? await backendOrder(orderTier) : null;
    check(
      "a tier line prices from the tier and snapshots the tier's original price",
      money(soldTier?.items?.[0]?.unitPriceToman) === tierPrice &&
        money(soldTier?.items?.[0]?.originalUnitPriceToman) === tierOriginal,
      `unit=${soldTier?.items?.[0]?.unitPriceToman} original=${soldTier?.items?.[0]?.originalUnitPriceToman}`
    );

    // …and moving the tier afterwards does not move the order.
    await db.query("UPDATE campaign_tiers SET price_toman = $2, original_price_toman = $3 WHERE id = $1", [
      tier.id,
      tierPrice + 500_000,
      null,
    ]);
    const tierAfter = orderTier ? await backendOrder(orderTier) : null;
    check(
      "the tier order keeps its snapshotted prices after the tier changed",
      money(tierAfter?.items?.[0]?.unitPriceToman) === tierPrice &&
        money(tierAfter?.items?.[0]?.originalUnitPriceToman) === tierOriginal,
      `unit=${tierAfter?.items?.[0]?.unitPriceToman} original=${tierAfter?.items?.[0]?.originalUnitPriceToman}`
    );
  } else {
    console.log("⏭ tier checks skipped (no campaign tier in the seeded DB)");
  }
} catch (err) {
  console.error("⚠️ suite error:", err?.message ?? String(err));
  failures++;
} finally {
  // ── Cleanup ──────────────────────────────────────────────────────────────
  try {
    if (db) {
      for (const [tierId, before] of tierRestore.entries()) {
        await db.query(
          "UPDATE campaign_tiers SET price_toman = $2, original_price_toman = $3 WHERE id = $1",
          [tierId, before.priceToman, before.originalPriceToman]
        );
      }
      for (const oid of createdOrderIds) {
        await releaseOrderStock(db, oid);
        await db.query("DELETE FROM wallet_transactions WHERE related_order_id = $1", [oid]);
        await db.query("DELETE FROM payment_installments WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM payments WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM order_events WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM order_items WHERE order_id = $1", [oid]);
        await db.query("DELETE FROM orders WHERE id = $1", [oid]);
      }
      if (walletSnapshot && customerId) {
        await db.query("UPDATE wallets SET balance_toman = $2, cashback_toman = $3 WHERE customer_id = $1", [
          customerId,
          walletSnapshot.balanceToman,
          walletSnapshot.cashbackToman,
        ]);
      }
      await db.query(
        "DELETE FROM notifications WHERE type IN ('cashback_credited', 'cashback_reverted') AND user_id = (SELECT user_id FROM customers WHERE id = $1)",
        [customerId]
      );
      // Stock is restored AFTER the orders released theirs, so both columns land
      // back on the values this run found.
      for (const [productId, before] of stockRestore.entries()) {
        await db.query(
          "UPDATE inventory SET current_stock = $2, reserved_stock = $3 WHERE product_id = $1",
          [productId, before.current, before.reserved]
        );
      }
      if (createdOrderIds.length) {
        console.log("🧹 test orders cleaned up:", createdOrderIds.length);
      }
      if (tierRestore.size) console.log("🧹 campaign tier prices restored");
      if (stockRestore.size) console.log("🧹 inventory restored");
    }
  } catch (err) {
    console.error("⚠️ cleanup failed:", err?.message ?? String(err));
  } finally {
    if (db) await db.end().catch(() => {});
  }

  // Prices/discounts are restored over the admin API (the real panel path).
  try {
    if (adminToken) {
      for (const [productId, before] of productRestore.entries()) {
        await req(`/v1/products/${productId}`, {
          method: "PATCH",
          token: adminToken,
          body: {
            priceToman: before.priceToman,
            originalPriceToman: before.originalPriceToman,
          },
        });
      }
      if (productRestore.size) console.log("🧹 product prices/discounts restored");
    }
  } catch (err) {
    console.error("⚠️ product restore failed:", err?.message ?? String(err));
  }
}

console.log(
  failures === 0 ? "\n🎉 ALL ORDER DISCOUNT SNAPSHOT CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`
);
process.exit(failures === 0 ? 0 : 1);
