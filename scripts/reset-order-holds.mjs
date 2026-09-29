/**
 * DEV UTILITY — release the stock reservations held by orders that were never
 * closed (still unpaid). These are what a smoke suite leaves behind when it
 * creates an order and never pays or cancels it.
 *
 * WHY THIS IS NARROW
 * The order engine is idempotent by reading each order's LAST ledger row
 * (`reserved` / `sold` / `released`) back from `inventory_transactions`. Deleting
 * a `sold` row would therefore make a later re-approval deduct the same units a
 * second time, and deleting a `released` row would make a repeated cancel try to
 * give back stock that is already back. So this only touches `reserved` rows of
 * orders that are currently holding, and leaves everything else exactly alone.
 *
 *   node scripts/reset-order-holds.mjs        # show + release
 *   node scripts/reset-order-holds.mjs --dry  # show only
 */
import pg from "pg";
import { readFileSync } from "node:fs";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const p of ["apps/backend/.env", "../apps/backend/.env"]) {
    try {
      const line = readFileSync(p, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("DATABASE_URL="));
      if (line) return line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
    } catch {
      /* try next path */
    }
  }
  return undefined;
}
const url = readDatabaseUrl();
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url ?? "");
if (!isLocal) {
  console.error("❌ refusing to run against a non-local database");
  process.exit(1);
}

const dry = process.argv.includes("--dry");
const db = new pg.Client({ connectionString: url });
await db.connect();

/** Every order whose newest ledger movement is a `reserved` hold. */
const held = await db.query(
  `SELECT t.order_id, t.product_id, p.title_fa, ABS(t.quantity)::int AS quantity
     FROM inventory_transactions t
     JOIN products p ON p.id = t.product_id
    WHERE t.order_id IS NOT NULL
      AND t.kind IN ('reserved', 'sold', 'released')
      AND t.kind = 'reserved'
      AND t.id = (
            SELECT t2.id FROM inventory_transactions t2
             WHERE t2.order_id = t.order_id AND t2.product_id = t.product_id
               AND t2.kind IN ('reserved', 'sold', 'released')
             ORDER BY t2.created_at DESC, t2.id DESC
             LIMIT 1
          )
    ORDER BY p.title_fa`
);

if (!held.rows.length) {
  console.log("✅ nothing held — every open order's reservation is already released");
  await db.end();
  process.exit(0);
}

console.table(held.rows.map((r) => ({ product: r.title_fa, units: r.quantity })));

if (dry) {
  console.log(`(--dry) would release ${held.rows.length} reservation(s)`);
  await db.end();
  process.exit(0);
}

await db.query("BEGIN");
for (const row of held.rows) {
  // Give the units back to the sellable pool, then mark the order as released
  // so the engine reads `none` and a later cancel stays a no-op.
  await db.query(
    `UPDATE inventory SET reserved_stock = GREATEST(reserved_stock - $2, 0) WHERE product_id = $1`,
    [row.product_id, row.quantity]
  );
  await db.query(
    `UPDATE inventory_transactions SET kind = 'released', reason = 'آزادسازی موجودی سفارش (ابزار توسعه)'
      WHERE order_id = $1 AND product_id = $2 AND kind = 'reserved'`,
    [row.order_id, row.product_id]
  );
}
await db.query("COMMIT");

console.log(`🧹 released ${held.rows.length} reservation(s) held by open orders`);

await db.end();
