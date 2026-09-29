/**
 * End-to-end smoke test for order-driven stock.
 *
 * The rules this suite locks in:
 *  1. a TRACKED product with no available stock CANNOT be ordered (400)
 *  2. ordering a tracked product RESERVES it — available drops by the quantity
 *     while `currentStock` is untouched
 *  3. approving the receipt converts the reservation into a SALE
 *     (`currentStock` drops, `reservedStock` returns to its old value)
 *  4. refunding the payment puts the unit BACK on the shelf
 *  5. cancelling an order releases what it held
 *  6. an UNTRACKED product (no inventory row) stays buyable and never blocks
 *  7. the public catalog reflects real availability (`inStock`/`stockCount`)
 *
 * Requires the backend on :4000 with a seeded DB. Every stock number, the
 * created orders and their ledger rows are restored at the end.
 *
 *   node scripts/test-inventory-orders.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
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

const db = new pg.Client(PG);
await db.connect();

const createdOrders = [];
/** productId → original row, so the test can restore it exactly. */
const stockSnapshot = new Map();
/** A product temporarily made "untracked" (row detached) for the last checks. */
let borrowed = null;
let borrowedSnapshot = null;

async function stockOf(productId) {
  const r = await db.query(
    "SELECT current_stock, reserved_stock, minimum_stock FROM inventory WHERE product_id = $1",
    [productId]
  );
  if (!r.rows[0]) return null;
  return {
    currentStock: Number(r.rows[0].current_stock),
    reservedStock: Number(r.rows[0].reserved_stock),
    minimumStock: Number(r.rows[0].minimum_stock),
  };
}

try {
  const adminToken = (
    await req("/v1/auth/login", {
      method: "POST",
      body: { phone: ADMIN_PHONE, password: "Onito-Admin-1234" },
    })
  ).json?.data?.accessToken;
  const customerToken = (
    await req("/v1/auth/login", {
      method: "POST",
      body: { phone: CUSTOMER_PHONE, password: "Demo-1234" },
    })
  ).json?.data?.accessToken;
  check("admin + customer login", Boolean(adminToken && customerToken));

  // A tracked product WITH stock, a tracked one with ZERO, and an untracked one.
  const rows = await db.query(
    `SELECT p.id, p.title_fa, p.slug,
            i.current_stock, i.reserved_stock
       FROM products p
       LEFT JOIN inventory i ON i.product_id = p.id
      WHERE p.status = 'active'
      ORDER BY p.title_fa`
  );
  const tracked = rows.rows.filter(
    (r) => r.current_stock !== null && Number(r.current_stock) - Number(r.reserved_stock) > 2
  );
  const zero = rows.rows.filter(
    (r) => r.current_stock !== null && Number(r.current_stock) - Number(r.reserved_stock) <= 0
  );
  const untracked = rows.rows.filter((r) => r.current_stock === null);

  check("a tracked in-stock product exists", tracked.length > 0, tracked[0]?.title_fa);
  check("a tracked out-of-stock product exists", zero.length > 0, zero[0]?.title_fa);

  const stocked = tracked[0];
  const soldOut = zero[0];

  // The storefront's real availability surface.
  const catalog = await req("/v1/catalog/products");
  const listed = (catalog.json?.data ?? []).find((p) => p.id === soldOut.id);
  check(
    "catalog marks an out-of-stock product as not in stock",
    Boolean(listed) && listed.inStock === false && listed.stockCount === 0,
    `inStock=${listed?.inStock} stockCount=${listed?.stockCount}`
  );
  const listedStocked = (catalog.json?.data ?? []).find((p) => p.id === stocked.id);
  check(
    "catalog reports the real available count",
    Number(listedStocked?.stockCount) ===
      Number(stocked.current_stock) - Number(stocked.reserved_stock) &&
      listedStocked?.inStock === true,
    `stockCount=${listedStocked?.stockCount}`
  );

  const freeMethod = (
    (await req("/v1/shipping/methods?pageSize=100", { token: adminToken })).json?.data?.data ??
    []
  ).find((m) => m.isActive && m.pricingMode === "free");

  // ── 1. A sold-out tracked product cannot be ordered ───────────────
  const refused = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: soldOut.id, quantity: 1 }],
      shippingMethodId: freeMethod.id,
      recipientName: "تست انبار",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  check(
    "ordering an out-of-stock tracked product is refused",
    refused.status === 400,
    `status=${refused.status} msg=${refused.json?.error?.message ?? ""}`
  );

  // ── 2. Ordering reserves; 3. paying sells; 4. refund restocks ─────
  const before = await stockOf(stocked.id);
  stockSnapshot.set(stocked.id, before);

  const created = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: stocked.id, quantity: 1 }],
      shippingMethodId: freeMethod.id,
      recipientName: "تست انبار",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderId = created.json?.data?.id;
  if (orderId) createdOrders.push(orderId);
  check("tracked product can be ordered", created.status === 201 && Boolean(orderId));

  const afterReserve = await stockOf(stocked.id);
  check(
    "ordering RESERVES the unit (available drops, currentStock untouched)",
    afterReserve.currentStock === before.currentStock &&
      afterReserve.reservedStock === before.reservedStock + 1,
    `current ${before.currentStock}→${afterReserve.currentStock}, reserved ${before.reservedStock}→${afterReserve.reservedStock}`
  );

  await req(`/v1/orders/${orderId}/receipt`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: RECEIPT_URL },
  });
  await req(`/v1/orders/${orderId}/receipt/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });

  const afterSale = await stockOf(stocked.id);
  check(
    "paying turns the reservation into a SALE",
    afterSale.currentStock === before.currentStock - 1 &&
      afterSale.reservedStock === before.reservedStock,
    `current ${before.currentStock}→${afterSale.currentStock}, reserved ${before.reservedStock}→${afterSale.reservedStock}`
  );

  const paymentId = (
    await db.query(
      "SELECT id FROM payments WHERE order_id = $1 AND status = 'succeeded' ORDER BY created_at LIMIT 1",
      [orderId]
    )
  ).rows[0]?.id;
  await req(`/v1/payments/${paymentId}/refund`, { method: "POST", token: adminToken });

  const afterRefund = await stockOf(stocked.id);
  check(
    "refunding puts the unit back on the shelf",
    afterRefund.currentStock === before.currentStock &&
      afterRefund.reservedStock === before.reservedStock,
    `current ${before.currentStock}→${afterRefund.currentStock}`
  );

  const ledger = await db.query(
    "SELECT kind, quantity FROM inventory_transactions WHERE order_id = $1 ORDER BY created_at",
    [orderId]
  );
  check(
    "every movement is recorded in the ledger",
    ledger.rows.map((r) => r.kind).join(",") === "reserved,sold,released",
    ledger.rows.map((r) => r.kind).join(",")
  );

  // ── 5. Cancelling releases what the order held ────────────────────
  const created2 = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: stocked.id, quantity: 1 }],
      shippingMethodId: freeMethod.id,
      recipientName: "تست انبار لغو",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderId2 = created2.json?.data?.id;
  if (orderId2) createdOrders.push(orderId2);
  const held = await stockOf(stocked.id);
  await req(`/v1/orders/${orderId2}`, { method: "DELETE", token: adminToken });
  const released = await stockOf(stocked.id);
  check(
    "cancelling an unpaid order releases its hold",
    held.reservedStock === before.reservedStock + 1 &&
      released.reservedStock === before.reservedStock,
    `reserved ${held.reservedStock} to ${released.reservedStock}`
  );

  // ── 6. Untracked products never block ─────────────────────────────
  // "Untracked" = no inventory row. The seeded catalog may track every active
  // game, so if there is no genuinely-untracked product, BORROW one: detach a
  // tracked product's row for these checks and restore it afterwards. This is
  // the only way to cover the path deterministically.
  borrowed = untracked[0] ?? tracked.find((r) => r.id !== stocked.id) ?? null;
  if (borrowed && borrowed.current_stock !== null) {
    borrowedSnapshot = await stockOf(borrowed.id);
    await db.query("DELETE FROM inventory WHERE product_id = $1", [borrowed.id]);
  }
  check("an untracked product is available to test", Boolean(borrowed), borrowed?.title_fa);

  const untrackedOrder = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: borrowed.id, quantity: 1 }],
      shippingMethodId: freeMethod.id,
      recipientName: "تست بدون انبار",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const untrackedOrderId = untrackedOrder.json?.data?.id;
  if (untrackedOrderId) createdOrders.push(untrackedOrderId);
  check(
    "an untracked product stays buyable",
    untrackedOrder.status === 201,
    `status=${untrackedOrder.status}`
  );
  check(
    "an untracked product writes no inventory rows",
    Number(
      (
        await db.query(
          "SELECT COUNT(*)::int AS n FROM inventory_transactions WHERE order_id = $1",
          [untrackedOrderId]
        )
      ).rows[0].n
    ) === 0
  );
} catch (err) {
  check("test ran without exception", false, err?.message ?? String(err));
} finally {
  try {
    for (const orderId of createdOrders) {
      await releaseOrderStock(db, orderId);
      await db.query("DELETE FROM wallet_transactions WHERE related_order_id = $1", [orderId]);
      await db.query("DELETE FROM payment_installments WHERE order_id = $1", [orderId]);
      await db.query("DELETE FROM payments WHERE order_id = $1", [orderId]);
      await db.query("DELETE FROM order_events WHERE order_id = $1", [orderId]);
      await db.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
      await db.query("DELETE FROM orders WHERE id = $1", [orderId]);
    }
    for (const [productId, snap] of stockSnapshot) {
      await db.query(
        "UPDATE inventory SET current_stock = $2, reserved_stock = $3, minimum_stock = $4 WHERE product_id = $1",
        [productId, snap.currentStock, snap.reservedStock, snap.minimumStock]
      );
    }
    // Put back the inventory row we detached for the untracked checks.
    if (borrowed && borrowedSnapshot) {
      await db.query(
        // `updated_at` is NOT NULL and Prisma's @updatedAt is client-side, so a
        // raw INSERT has to set it itself.
        `INSERT INTO inventory (product_id, current_stock, reserved_stock, minimum_stock, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (product_id) DO UPDATE
           SET current_stock = $2, reserved_stock = $3, minimum_stock = $4, updated_at = NOW()`,
        [
          borrowed.id,
          borrowedSnapshot.currentStock,
          borrowedSnapshot.reservedStock,
          borrowedSnapshot.minimumStock,
        ]
      );
    }
    if (createdOrders.length) console.log("🧹 cleaned up orders:", createdOrders.length);
  } catch (err) {
    console.error("⚠️ cleanup failed:", err?.message ?? String(err));
  } finally {
    await db.end().catch(() => {});
  }
}

console.log(failures === 0 ? "\n🎉 ALL INVENTORY CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
