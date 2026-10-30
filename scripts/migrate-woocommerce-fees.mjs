#!/usr/bin/env node
/**
 * Migration & Reconciliation Script: WooCommerce Fees & Installments
 *
 * Problem:
 * 1. WooCommerce fee items (e.g. "برد صحافی", extra maps, addons) were not
 *    imported into `order_items` during the initial migration, although the
 *    order's `total_amount` in WooCommerce included them.
 * 2. When items or fees were added in WooCommerce after 1 or 2 installments were
 *    already paid, the total order payable increased, but remaining installments
 *    in `payment_installments` were never adjusted to cover the difference.
 * 3. Shipping costs (typically 150,000 Toman) were lumped into `total_items_toman`
 *    with `shipping_fee_toman = 0`.
 *
 * Rules & Safety Guarantees:
 * 1. Extract fee items and shipping costs from the WooCommerce SQL dump.
 * 2. Insert missing positive fee items into `order_items` (idempotent).
 * 3. Set `total_items_toman = sum(order_items.line_total_toman)`.
 * 4. Set `shipping_fee_toman` and verify `final_payable_toman`.
 * 5. INSTALLMENTS SAFETY:
 *    - Any installment where `status = 'paid'` OR `paid_at IS NOT NULL` OR `payment_id IS NOT NULL`
 *      is strictly PRESERVED and NEVER modified.
 *    - The remaining unpaid balance (`final_payable_toman - sum(paid_installments)`)
 *      is distributed evenly across the remaining unpaid installments.
 *    - Integer division remainders are assigned to the last unpaid installment so
 *      the sum of all installments equals `final_payable_toman` to the exact Toman.
 *
 * Usage:
 *   node scripts/migrate-woocommerce-fees.mjs
 *   node scripts/migrate-woocommerce-fees.mjs --dry-run
 *   SQL_PATH="path/to/dump.sql" DATABASE_URL="postgres://..." node scripts/migrate-woocommerce-fees.mjs
 */

import fs from "node:fs";
import readline from "node:readline";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const isDryRun = process.argv.includes("--dry-run");

// ── 1. Configuration & Paths ────────────────────────────────────────────────
let dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  const envPath = path.join(__dirname, "../apps/backend/.env");
  if (fs.existsSync(envPath)) {
    const backendEnv = fs.readFileSync(envPath, "utf8");
    dbUrl = backendEnv.match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1];
  }
}
if (!dbUrl) {
  dbUrl = "postgresql://postgres:postgres@127.0.0.1:55432/onito";
}

const DEFAULT_SQL_PATHS = [
  "C:\\Users\\diamond\\Desktop\\database\\onito.sql",
  path.join(__dirname, "../onito.sql"),
  path.join(__dirname, "onito.sql"),
];

const SQL_PATH =
  process.env.SQL_PATH || DEFAULT_SQL_PATHS.find((p) => fs.existsSync(p));

if (!SQL_PATH || !fs.existsSync(SQL_PATH)) {
  console.error("✖ SQL dump file not found! Provide via SQL_PATH environment variable.");
  process.exit(1);
}

const uuid = () => crypto.randomUUID();

// ── 2. Parse onito.sql ──────────────────────────────────────────────────────
async function parseWooCommerceDump(filePath) {
  console.log(`→ Reading WooCommerce SQL dump: ${filePath}…`);
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath),
    crlfDelay: Infinity,
  });

  let inItems = false;
  let inItemMeta = false;

  const rawFeeItems = [];
  const itemMetaTotals = new Map(); // itemId -> number
  const shippingCosts = new Map(); // wpOrderId -> cost

  for await (const line of rl) {
    if (line.includes("INSERT INTO `wp_woocommerce_order_itemmeta`")) inItemMeta = true;
    else if (line.startsWith("INSERT INTO `")) inItemMeta = false;

    if (inItemMeta) {
      const regex = /\((\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'\)/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        const key = m[3];
        if (key === "_line_total" || key === "_fee_amount" || key === "cost") {
          const val = Math.round(Number(m[4] || 0));
          if (val !== 0) itemMetaTotals.set(m[2], val);
        }
      }
    }

    if (line.includes("INSERT INTO `wp_woocommerce_order_items`")) inItems = true;
    else if (line.startsWith("INSERT INTO `")) inItems = false;

    if (inItems) {
      const regex = /\((\d+),\s*'((?:[^'\\]|\\.)*)',\s*'([^']*)',\s*(\d+)\)/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        const itemId = m[1];
        const itemName = m[2];
        const itemType = m[3];
        const wpOrderId = m[4];

        if (itemType === "fee" && !itemName.startsWith("پرداخت اقساطی")) {
          rawFeeItems.push({ id: itemId, name: itemName, wpOrderId });
        } else if (itemType === "shipping") {
          const cost = itemMetaTotals.get(itemId) || 0;
          if (!shippingCosts.has(wpOrderId) || cost > 0) {
            shippingCosts.set(wpOrderId, cost);
          }
        }
      }
    }
  }

  // Group fees by wpOrderId
  const feesByWpOrder = new Map();
  for (const f of rawFeeItems) {
    const amount = itemMetaTotals.get(f.id) || 0;
    if (amount !== 0) {
      if (!feesByWpOrder.has(f.wpOrderId)) feesByWpOrder.set(f.wpOrderId, []);
      feesByWpOrder.get(f.wpOrderId).push({ id: f.id, name: f.name, amount });
    }
  }

  console.log(`✔ Dump parsed: ${rawFeeItems.length} fee lines, ${feesByWpOrder.size} orders with fees, ${shippingCosts.size} shipping lines.`);
  return { feesByWpOrder, shippingCosts };
}

// ── 3. Main Migration Routine ───────────────────────────────────────────────
async function runMigration() {
  console.log(`\n======================================================`);
  console.log(`   Onito WooCommerce Fee & Installment Reconciler     `);
  console.log(`   Mode: ${isDryRun ? "DRY-RUN (No changes saved)" : "LIVE APPLY"} `);
  console.log(`======================================================\n`);

  const { feesByWpOrder, shippingCosts } = await parseWooCommerceDump(SQL_PATH);

  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();
  console.log(`✔ Connected to database: ${dbUrl.replace(/:[^:@]+@/, ":***@")}`);

  if (!isDryRun) {
    await pg.query("BEGIN");
  }

  try {
    const ordersRes = await pg.query(`
      SELECT o.id, o.order_number, o.wp_order_id, o.total_items_toman,
             o.shipping_fee_toman, o.discount_toman, o.final_payable_toman
      FROM orders o
      WHERE o.wp_order_id IS NOT NULL
      ORDER BY o.created_at ASC
    `);

    const fallbackProductRes = await pg.query(`SELECT id FROM products WHERE status = 'active' LIMIT 1`);
    const defaultGlobalProductId = fallbackProductRes.rows[0]?.id || null;

    let totalItemsAdded = 0;
    let totalOrdersUpdated = 0;
    let totalInstallmentsUpdated = 0;
    let preservedPaidInstallments = 0;

    for (const order of ordersRes.rows) {
      const wpOrderId = String(order.wp_order_id);
      const orderFees = feesByWpOrder.get(wpOrderId) || [];

      // Fetch existing order items
      const existingItemsRes = await pg.query(`
        SELECT id, product_id, title_fa, line_total_toman, installment_plan_id, line_kind, wp_order_item_id
        FROM order_items
        WHERE order_id = $1
      `, [order.id]);
      const currentItems = existingItemsRes.rows;
      const purchaseItem = currentItems.find(item => item.line_kind === "product");
      const orderProductId = purchaseItem?.product_id || defaultGlobalProductId;
      const orderPlanId = purchaseItem?.installment_plan_id || null;

      // 1) Insert missing positive fee items into order_items
      for (const fee of orderFees) {
        if (fee.amount > 0) {
          const exists = currentItems.find(
            (it) => it.title_fa === fee.name && BigInt(it.line_total_toman) === BigInt(fee.amount)
          );
          if (exists && !isDryRun) {
            await pg.query("UPDATE order_items SET line_kind='fee', wp_order_item_id=$1 WHERE id=$2", [fee.id, exists.id]);
          }
          if (!exists) {
            const newItemId = uuid();
            if (!isDryRun) {
              await pg.query(`
                INSERT INTO order_items (
                  id, order_id, product_id, title_fa, unit_price_toman, quantity,
                  addons_total_toman, line_total_toman, installment_plan_id, addons_json, has_addons,
                  line_kind, wp_order_item_id
                ) VALUES ($1, $2, $3, $4, $5, 1, 0, $5, $6, '[]'::jsonb, false, 'fee', $7)
              `, [newItemId, order.id, orderProductId, fee.name, fee.amount, orderPlanId, fee.id]);
            }
            currentItems.push({
              id: newItemId,
              product_id: orderProductId,
              title_fa: fee.name,
              line_total_toman: String(fee.amount),
              installment_plan_id: orderPlanId,
              line_kind: "fee",
            });
            totalItemsAdded++;
          }
        }
      }

      // 2) Reconcile Order Totals
      // In WooCommerce, final_payable_toman was imported from WooCommerce total_amount.
      // We ensure total_items_toman equals the sum of order_items, and shipping covers the remainder.
      const newItemsSum = currentItems.reduce((acc, it) => acc + BigInt(it.line_total_toman), 0n);
      const originalPayable = BigInt(order.final_payable_toman);
      const discount = BigInt(order.discount_toman);

      let shipping = 0n;
      if (shippingCosts.has(wpOrderId) && shippingCosts.get(wpOrderId) > 0) {
        shipping = BigInt(shippingCosts.get(wpOrderId));
      } else if (originalPayable > newItemsSum - discount) {
        shipping = originalPayable - (newItemsSum - discount);
      }

      // Ensure final_payable_toman = total_items + shipping - discount
      const expectedFinalPayable = newItemsSum + shipping - discount;
      const targetFinalPayable = expectedFinalPayable >= 0n ? expectedFinalPayable : originalPayable;

      const oldTotalItems = BigInt(order.total_items_toman);
      const oldShipping = BigInt(order.shipping_fee_toman);
      const oldFinalPayable = BigInt(order.final_payable_toman);

      if (
        newItemsSum !== oldTotalItems ||
        shipping !== oldShipping ||
        targetFinalPayable !== oldFinalPayable
      ) {
        if (!isDryRun) {
          await pg.query(`
            UPDATE orders
            SET total_items_toman = $1,
                shipping_fee_toman = $2,
                final_payable_toman = $3,
                updated_at = NOW()
            WHERE id = $4
          `, [
            newItemsSum.toString(),
            shipping.toString(),
            targetFinalPayable.toString(),
            order.id,
          ]);
        }
        totalOrdersUpdated++;
      }

      // 3) Reconcile Installments
      const instRes = await pg.query(`
        SELECT id, installment_number, amount_toman, status, paid_at, payment_id, order_item_id
        FROM payment_installments
        WHERE order_id = $1
        ORDER BY installment_number ASC
      `, [order.id]);

      const allInsts = instRes.rows;
      if (allInsts.length > 0) {
        // STRICT SAFETY: Paid installments (including live-paid online) are preserved untouched!
        const paidInsts = allInsts.filter(
          (i) => i.status === "paid" || i.paid_at !== null || i.payment_id !== null
        );
        const unpaidInsts = allInsts.filter(
          (i) => i.status !== "paid" && i.paid_at === null && i.payment_id === null
        );

        preservedPaidInstallments += paidInsts.length;

        if (unpaidInsts.length > 0) {
          const paidSum = paidInsts.reduce((acc, i) => acc + BigInt(i.amount_toman), 0n);
          const remainingToPay = targetFinalPayable - paidSum;

          const n = BigInt(unpaidInsts.length);

          if (remainingToPay > 0n) {
            const share = remainingToPay / n;
            const remainder = remainingToPay % n;

            for (let i = 0; i < unpaidInsts.length; i++) {
              const isLast = i === unpaidInsts.length - 1;
              const targetAmount = share + (isLast ? remainder : 0n);
              const currentAmount = BigInt(unpaidInsts[i].amount_toman);

              if (targetAmount !== currentAmount) {
                if (!isDryRun) {
                  await pg.query(`
                    UPDATE payment_installments
                    SET amount_toman = $1,
                        order_item_id = COALESCE(order_item_id, $2)
                    WHERE id = $3
                  `, [
                    targetAmount.toString(),
                    currentItems[0]?.id || null,
                    unpaidInsts[i].id,
                  ]);
                }
                totalInstallmentsUpdated++;
              }
            }
          } else {
            // Already paid in full; surplus unpaid installments set to 0.
            for (const u of unpaidInsts) {
              if (BigInt(u.amount_toman) !== 0n) {
                if (!isDryRun) {
                  await pg.query(`
                    UPDATE payment_installments
                    SET amount_toman = 0
                    WHERE id = $1
                  `, [u.id]);
                }
                totalInstallmentsUpdated++;
              }
            }
          }
        }
      }
    }

    if (!isDryRun) {
      await pg.query("COMMIT");
      console.log(`✔ Transaction committed successfully.`);
    } else {
      console.log(`ℹ Dry-run mode: changes were not committed.`);
    }

    console.log(`\n======================================================`);
    console.log(`               Summary of Migration                   `);
    console.log(`======================================================`);
    console.log(`• Order items added:           ${totalItemsAdded}`);
    console.log(`• Orders recalculated:         ${totalOrdersUpdated}`);
    console.log(`• Installments adjusted:       ${totalInstallmentsUpdated}`);
    console.log(`• Paid installments preserved: ${preservedPaidInstallments} (STRICTLY UNTOUCHED)`);
    console.log(`======================================================\n`);
  } catch (err) {
    if (!isDryRun) {
      await pg.query("ROLLBACK");
    }
    console.error("✖ Migration failed with error:", err);
    process.exit(1);
  } finally {
    await pg.end();
  }
}

runMigration().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
