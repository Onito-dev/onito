/**
 * Undo one order's stock effects before its rows are deleted.
 *
 * The order engine drives stock through `inventory_transactions`, so a smoke
 * test that cleans up with raw SQL (`DELETE FROM orders`) would otherwise leave
 * late ledger rows behind AND permanently inflate `reserved_stock`/deflate
 * `current_stock` — slowly making the seeded catalog look sold out.
 *
 * Only the LAST state row per product says what the order currently holds, so
 * undoing exactly that restores the original numbers. Safe to call for an order
 * that never touched stock (untracked products): it just deletes nothing.
 *
 *   import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";
 *   await releaseOrderStock(db, orderId);
 */
export async function releaseOrderStock(db, orderId) {
  if (!orderId) return;

  const latest = await db.query(
    `SELECT DISTINCT ON (product_id) product_id, kind, quantity
       FROM inventory_transactions
      WHERE order_id = $1 AND kind IN ('reserved', 'sold', 'released')
      ORDER BY product_id, created_at DESC`,
    [orderId]
  );

  for (const row of latest.rows) {
    const qty = Math.abs(Number(row.quantity));
    if (row.kind === "reserved") {
      // The order currently HOLDS these units.
      await db.query(
        "UPDATE inventory SET reserved_stock = GREATEST(reserved_stock - $2, 0) WHERE product_id = $1",
        [row.product_id, qty]
      );
    } else if (row.kind === "sold") {
      // The units already left the shelf; put them back.
      await db.query(
        "UPDATE inventory SET current_stock = current_stock + $2 WHERE product_id = $1",
        [row.product_id, qty]
      );
    }
    // `released` is already a no-op state — nothing held, nothing sold.
  }

  await db.query("DELETE FROM inventory_transactions WHERE order_id = $1", [orderId]);
}
