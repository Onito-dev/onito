/**
 * WooCommerce → Onito importer (one-shot, idempotent).
 *
 * Source : local MariaDB (XAMPP) with the phpMyAdmin dump loaded, db `wp_onito`
 * Target : Postgres pointed to by apps/backend/.env (DATABASE_URL)
 *
 * What it maps:
 *   wp_users (+wp_usermeta)              → users + customers (+customer_addresses from orders)
 *   wp_wc_orders type=shop_order         → orders  (YITH `wcdp_payment` children and
 *                                          custom-plugin installment shells are folded into
 *                                          installments/payments instead of being duplicated)
 *   wp_woocommerce_order_items           → order_items (missing products auto-created as
 *                                          draft placeholder products owned by iran-games)
 *   wp_wc_installment_orders             → payment_installments + payment_plans + paid Payments
 *   YITH `_wc_deposits_payment_schedule` → payment_installments (deposit + partial_payment rows)
 *   wp_woo_wallet_transactions           → wallets + wallet_transactions
 *
 * Idempotent: keyed by the `wp_*` reference columns (wp_user_id, wp_order_id,
 * sku `wp-<id>`, plan slug, payment reference_id). Re-running updates instead
 * of duplicating.
 *
 * Usage:  node scripts/import-woocommerce.mjs [--dry-run] [--reset]
 *         --reset    delete rows from a previous import before re-importing
 *         --dry-run  execute everything, then ROLLBACK
 */

import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installmentShell, legacyInstallmentGroups, importedOrderStatus } from "./lib/woocommerce-orders.mjs";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── env (backend DATABASE_URL) ─────────────────────────────────────────────
const backendEnv = fs.readFileSync(path.join(__dirname, "../apps/backend/.env"), "utf8");
const dbUrl =
  process.env.DATABASE_URL ||
  backendEnv.match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1];
if (!dbUrl) {
  console.error("DATABASE_URL not found (apps/backend/.env or env)");
  process.exit(1);
}

// ── deps ───────────────────────────────────────────────────────────────────
let mysql, Client;
try {
  mysql = require("mysql2/promise");
  ({ Client } = require("pg"));
} catch {
  console.error("Missing deps. Run from repo root:  npm i -D mysql2  (pg is already a dep)");
  process.exit(1);
}

const DRY = process.argv.includes("--dry-run");
const RESET = process.argv.includes("--reset");
const RESET_ONLY = process.argv.includes("--reset-only");

const METHOD = {
  WC_ZPal: "online",
  gateland: "online",
  gateland_1: "online",
  gateland_2: "online",
  gateland_3: "online",
  bacs: "card_to_card",
};

const toman = (v) => Math.round(Number(v || 0));
const uuid = () => crypto.randomUUID();
const normPhone = (raw) => {
  const m = String(raw || "").match(/^(?:\+?98|0)?(9\d{9})$/);
  return m ? "0" + m[1] : null;
};
const EMAIL_RE = /.+@.+\..+/;

// ═══════════════════════════════════════════════════════════════════════════
// Minimal PHP-unserialize parser — enough for YITH `_wc_deposits_payment_schedule`
// arrays (a:N:{...} with nested arrays, ints, doubles, strings).
// ═══════════════════════════════════════════════════════════════════════════
export function parsePhpUnserialize(input) {
  // PHP counts string lengths in UTF-8 BYTES, so parse a Buffer, not a string.
  const buf = Buffer.from(input, "utf8");
  let pos = 0;
  const expect = (byte) => {
    if (buf[pos] !== byte)
      throw new Error(`expected '${String.fromCharCode(byte)}' at byte ${pos}`);
    pos++;
  };
  const readUntil = (byte) => {
    const end = buf.indexOf(byte, pos);
    if (end < 0) throw new Error(`missing '${String.fromCharCode(byte)}' after byte ${pos}`);
    const out = buf.slice(pos, end);
    pos = end + 1;
    return out;
  };
  function value() {
    const tag = buf[pos];
    if (tag === 0x61 /* a: array */) {
      pos++;
      expect(0x3a);
      const n = parseInt(readUntil(0x3a).toString("ascii"), 10);
      expect(0x7b); // {
      const obj = {};
      for (let i = 0; i < n; i++) {
        const k = value();
        const v = value();
        obj[k] = v;
      }
      expect(0x7d); // }
      return obj;
    }
    if (tag === 0x69 /* i: int */) {
      pos++;
      expect(0x3a);
      return parseInt(readUntil(0x3b).toString("ascii"), 10);
    }
    if (tag === 0x64 /* d: double */) {
      pos++;
      expect(0x3a);
      return parseFloat(readUntil(0x3b).toString("ascii"));
    }
    if (tag === 0x73 /* s: string */) {
      pos++;
      expect(0x3a);
      const len = parseInt(readUntil(0x3a).toString("ascii"), 10);
      expect(0x22); // "
      const str = buf.slice(pos, pos + len).toString("utf8");
      pos += len;
      expect(0x22); // "
      expect(0x3b); // ;
      return str;
    }
    if (tag === 0x62 /* b: bool */) {
      pos++;
      expect(0x3a);
      const v = buf[pos] === 0x31;
      pos += 2; // digit + ';'
      return v;
    }
    if (tag === 0x4e /* N: null */) {
      pos += 2; // N;
      return null;
    }
    throw new Error(`unknown tag '${String.fromCharCode(tag)}' at byte ${pos}`);
  }
  return value();
}

// ═══════════════════════════════════════════════════════════════════════════
async function main() {
  const my = await mysql.createConnection({
    host: "127.0.0.1",
    port: 3306,
    user: "root",
    password: "",
    database: "wp_onito",
    charset: "utf8mb4",
  });
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();

  const stats = {};
  const bump = (k, n = 1) => (stats[k] = (stats[k] || 0) + n);

  // Always run inside a transaction so --dry-run truly rolls back and any
  // mid-run failure leaves no partial rows behind.
  await pg.query("BEGIN");

  // ── R) optional reset of a previous import ────────────────────────────
  if (RESET) {
    console.log("R) resetting previous WP import…");
    await pg.query(`
      DELETE FROM payment_installments pi
        USING payment_plans pp, orders o
        WHERE (pi.payment_plan_id = pp.id AND pp.slug LIKE 'wp-%')
           OR (pi.order_id = o.id AND o.order_number LIKE 'WP-%')
    `);
    await pg.query(`DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE 'WP-%')`);
    await pg.query(`DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE 'WP-%')`);
    await pg.query(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE 'WP-%')`);
    await pg.query(`DELETE FROM orders WHERE order_number LIKE 'WP-%'`);
    await pg.query(`DELETE FROM products WHERE slug LIKE 'wp-%'`);
    await pg.query(`DELETE FROM payment_plans WHERE slug LIKE 'wp-%'`);
    await pg.query(`DELETE FROM wallet_transactions WHERE title_fa LIKE '%(ووکامرس)'`);
    // balances for customers whose history was imported get recomputed after
    // the fresh import (see step 5) — no manual adjustment needed here.
    bump("reset.done");
  }

  if (RESET_ONLY) {
    await pg.query("COMMIT");
    console.log("reset done — nothing imported");
    console.log("── stats ──");
    for (const [k, v] of Object.entries(stats)) console.log(`  ${k}: ${v}`);
    await my.end();
    await pg.end();
    process.exit(0);
  }

  // ── 0) anchors: fallback publisher, customer role, panel.login permission ──
  const pub = await pg.query(`SELECT id FROM publishers WHERE slug='iran-games' LIMIT 1`);
  const fallbackPublisherId = pub.rows[0]?.id;
  if (!fallbackPublisherId) throw new Error("publisher 'iran-games' not found — run seed first");
  const roleRow = await pg.query(`SELECT id FROM roles WHERE slug='customer' LIMIT 1`);
  const customerRoleId = roleRow.rows[0]?.id;
  if (!customerRoleId) throw new Error("role 'customer' not found — run db:seed first");

  await pg.query(
    `INSERT INTO permissions (id, slug, description) VALUES ($1,$2,$3)
     ON CONFLICT (slug) DO NOTHING`,
    ["0e0f0e0f-0e0f-0e0f-0e0f-0e0f0e0f0e0f", "panel.login", "Allows migrated customers to enter the panel"]
  );
  const panelLoginPermId = (await pg.query(`SELECT id FROM permissions WHERE slug='panel.login'`)).rows[0].id;
  await pg.query(
    `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [customerRoleId, panelLoginPermId]
  );

  /** phone → {userId, customerId} */
  const custByPhone = new Map();
  /** WP customer_id → {userId, customerId} */
  const custByWpId = new Map();

  /**
   * Idempotent customer upsert — dedupes against demo/existing rows by
   * wp_user_id, then phone, then email. Reuses what's there, links wp_user_id,
   * and only inserts when nothing matches.
   */
  async function createCustomer({ phone, email, displayName, wpUserId }) {
    if (phone && custByPhone.has(phone)) return custByPhone.get(phone);
    if (wpUserId != null && custByWpId.has(wpUserId)) return custByWpId.get(wpUserId);

    let userId;
    if (wpUserId != null) {
      const byWp = await pg.query(`SELECT id FROM users WHERE wp_user_id=$1`, [wpUserId]);
      if (byWp.rows[0]) userId = byWp.rows[0].id;
    }
    if (!userId && phone && !phone.startsWith("wp-")) {
      const byPhone = await pg.query(`SELECT id FROM users WHERE phone=$1`, [phone]);
      if (byPhone.rows[0]) userId = byPhone.rows[0].id;
    }
    if (!userId && email) {
      const byEmail = await pg.query(`SELECT id FROM users WHERE email=$1`, [email]);
      if (byEmail.rows[0]) userId = byEmail.rows[0].id;
    }

    if (userId) {
      // adopt the existing account (demo or previous run) and stamp the WP ref
      await pg.query(
        `UPDATE users SET wp_user_id=COALESCE(wp_user_id,$2),
                           email=COALESCE(email,$3),
                           display_name=CASE WHEN display_name='' OR display_name IS NULL THEN $4 ELSE display_name END
         WHERE id=$1`,
        [userId, wpUserId, email, displayName]
      );
      bump("customers.adopted");
    } else {
      const ins = await pg.query(
        `INSERT INTO users (id, phone, email, display_name, wp_user_id, updated_at)
         VALUES ($1,$2,$3,$4,$5, NOW()) RETURNING id`,
        [uuid(), phone, email, displayName, wpUserId]
      );
      userId = ins.rows[0].id;
      bump("customers.created");
    }

    const c = await pg.query(`SELECT id FROM customers WHERE user_id=$1`, [userId]);
    let customerId = c.rows[0]?.id;
    if (!customerId) {
      const ci = await pg.query(
        `INSERT INTO customers (id, user_id, updated_at) VALUES ($1,$2,NOW()) RETURNING id`,
        [uuid(), userId]
      );
      customerId = ci.rows[0].id;
      bump("customers.created");
    }
    await pg.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [userId, customerRoleId]
    );
    const rec = { userId, customerId };
    if (phone) custByPhone.set(phone, rec);
    if (wpUserId != null) custByWpId.set(wpUserId, rec);
    return rec;
  }

  // ── 1) CUSTOMERS ───────────────────────────────────────────────────────
  console.log("1) customers…");
  const [wpUsers] = await my.query(
    `SELECT ID, user_login, display_name, user_email, user_registered FROM wp_users ORDER BY ID`
  );
  const [capRows] = await my.query(
    `SELECT user_id, meta_value FROM wp_usermeta WHERE meta_key='wp_capabilities'`
  );
  const [phoneRows] = await my.query(
    `SELECT user_id, meta_value FROM wp_usermeta
      WHERE meta_key IN ('pinova_mobile','billing_phone','mobile_number') AND meta_value<>''`
  );
  const capsByUser = new Map(capRows.map((r) => [r.user_id, r.meta_value || ""]));
  const phonesByUser = new Map();
  for (const r of phoneRows) {
    if (!phonesByUser.has(r.user_id)) {
      const p = normPhone(r.meta_value);
      if (p) phonesByUser.set(r.user_id, p);
    }
  }

  for (const u of wpUsers) {
    const caps = capsByUser.get(u.ID) || "";
    if (/administrator|seller|shop_manager/.test(caps)) continue; // staff — not a storefront customer
    let phone = phonesByUser.get(u.ID);
    if (!phone) phone = `wp-${u.ID}`; // synthetic unique phone keeps the account
    const displayName = (u.display_name || u.user_login || "").trim() || phone;
    const email = u.user_email && EMAIL_RE.test(u.user_email) ? u.user_email : null;

    const ex = await pg.query(`SELECT id AS user_id FROM users WHERE wp_user_id=$1`, [u.ID]);
    if (ex.rows[0]) {
      const userId = ex.rows[0].user_id;
      const c = await pg.query(`SELECT id FROM customers WHERE user_id=$1`, [userId]);
      let customerId = c.rows[0]?.id;
      if (!customerId) {
        // self-heal: users row exists but no CRM customer yet
        const ci = await pg.query(
          `INSERT INTO customers (id, user_id, updated_at) VALUES ($1,$2,NOW()) RETURNING id`,
          [uuid(), userId]
        );
        customerId = ci.rows[0].id;
        bump("customers.created");
      }
      const rec = { userId, customerId };
      custByWpId.set(u.ID, rec);
      if (!phone.startsWith("wp-")) custByPhone.set(phone, rec);
      continue;
    }
    const rec = await createCustomer({ phone, email, displayName, wpUserId: u.ID });
    if (!phone.startsWith("wp-")) custByPhone.set(phone, rec);
  }

  // guest phones that appear only on order billing addresses
  const [guestRows] = await my.query(
    `SELECT a.phone, MIN(a.first_name) fn, MIN(a.last_name) ln, MIN(a.email) email
       FROM wp_wc_orders o JOIN wp_wc_order_addresses a ON a.order_id=o.id AND a.address_type='billing'
      WHERE o.customer_id=0 AND a.phone<>''
      GROUP BY a.phone`
  );
  for (const g of guestRows) {
    const phone = normPhone(g.phone);
    if (!phone || custByPhone.has(phone)) continue;
    const displayName = [g.fn, g.ln].filter(Boolean).join(" ").trim() || phone;
    await createCustomer({
      phone,
      email: g.email && EMAIL_RE.test(g.email) ? g.email : null,
      displayName,
      wpUserId: null,
    });
    bump("customers.guest");
  }

  // ── 2) ORDER ITEMS (pre-grouped) ───────────────────────────────────────
  console.log("2) items + products…");
  const [itemRows] = await my.query(
    `SELECT i.order_item_id, i.order_id, i.order_item_name,
            MAX(CASE WHEN m.meta_key='_product_id' THEN m.meta_value END) product_id,
            MAX(CASE WHEN m.meta_key='_variation_id' THEN m.meta_value END) variation_id,
            MAX(CASE WHEN m.meta_key='_qty' THEN m.meta_value END) qty,
            MAX(CASE WHEN m.meta_key='_line_subtotal' THEN m.meta_value END) line_subtotal,
            MAX(CASE WHEN m.meta_key='_line_total' THEN m.meta_value END) line_total
       FROM wp_woocommerce_order_items i
       JOIN wp_woocommerce_order_itemmeta m ON m.order_item_id=i.order_item_id
      WHERE i.order_item_type='line_item'
      GROUP BY i.order_item_id, i.order_id, i.order_item_name`
  );
  const itemByOrder = new Map();
  for (const r of itemRows) {
    if (!itemByOrder.has(r.order_id)) itemByOrder.set(r.order_id, []);
    itemByOrder.get(r.order_id).push(r);
  }

  const productByWpId = new Map();
  async function resolveProduct(wpPid, item) {
    if (productByWpId.has(wpPid)) return productByWpId.get(wpPid);
    const existing = await pg.query(
      `SELECT id FROM products WHERE sku=$1 OR slug=$2 LIMIT 1`,
      [`wp-${wpPid}`, `wp-${wpPid}`]
    );
    let id = existing.rows[0]?.id;
    if (!id) {
      const name = (item?.order_item_name || "").trim() || `محصول ووکامرس #${wpPid}`;
      const ins = await pg.query(
        `INSERT INTO products
           (id, slug, publisher_id, title_fa, sku, product_type, status, price_toman,
            short_description_fa, payload, installment_supported, updated_at)
         VALUES ($1,$2,$3,$4,$5,'regular','draft',$6,$7,$8,false, NOW())
         RETURNING id`,
        [
          uuid(),
          `wp-${wpPid}`,
          fallbackPublisherId,
          `${name} (واردات ووکامرس)`,
          `wp-${wpPid}`,
          toman(item?.line_subtotal && item?.qty ? item.line_subtotal / item.qty : 0),
          "محصول وارداتی از فروشگاه قبلی ووکامرس — صرفاً برای حفظ تاریخچه سفارش‌ها.",
          JSON.stringify({
            imported: true,
            wpProductId: Number(wpPid),
            wpVariationId: Number(item?.variation_id || 0),
            orderItemName: item?.order_item_name || null,
          }),
        ]
      );
      id = ins.rows[0].id;
      await pg.query(
        `INSERT INTO inventory (product_id, current_stock, reserved_stock, minimum_stock, updated_at)
         VALUES ($1, 0, 0, 0, NOW()) ON CONFLICT (product_id) DO NOTHING`,
        [id]
      );
      bump("products.placeholder");
    }
    productByWpId.set(wpPid, id);
    return id;
  }

  // ── 3) ORDERS + ITEMS + YITH SCHEDULE ──────────────────────────────────
  console.log("3) orders…");
  const [orders] = await my.query(
    `SELECT o.id, o.status, o.currency, o.total_amount, o.customer_id,
            o.date_created_gmt, o.date_updated_gmt, o.payment_method, o.customer_note
       FROM wp_wc_orders o
      WHERE o.type='shop_order'
        AND o.status <> 'trash'
        AND o.id NOT IN (SELECT installment_order_id FROM wp_wc_installment_orders WHERE installment_order_id IS NOT NULL)
      ORDER BY o.id`
  );
  const orderIdMap = new Map(); // wp id → pg order id
  const orderCtxByWpId = new Map();
  const shellGroups = legacyInstallmentGroups(orders, itemByOrder);
  const shellIds = new Set([...shellGroups.values()].flatMap(group => group.children.map(child => child.id)));

  for (const o of orders) {
    if (shellIds.has(o.id)) { bump("orders.installment_shell_skipped"); continue; }
    const items = itemByOrder.get(o.id) || [];
    if (items.length === 1 && installmentShell(items[0])) {
      bump("orders.unresolved_installment_shell_skipped"); continue;
    }

    const [addrRows] = await my.query(
      `SELECT address_type, first_name, last_name, address_1, address_2, city, state,
              postcode, phone, email
         FROM wp_wc_order_addresses WHERE order_id=? ORDER BY id`,
      [o.id]
    );
    const ship = addrRows.find((a) => a.address_type === "shipping") || addrRows.find((a) => a.address_type === "billing");
    const bill = addrRows.find((a) => a.address_type === "billing") || ship;

    let cust = o.customer_id ? custByWpId.get(o.customer_id) : null;
    if (!cust && bill?.phone) {
      const phone = normPhone(bill.phone);
      if (phone) cust = custByPhone.get(phone) || (await createCustomer({
        phone,
        email: bill.email && EMAIL_RE.test(bill.email) ? bill.email : null,
        displayName: [bill.first_name, bill.last_name].filter(Boolean).join(" ").trim() || phone,
        wpUserId: null,
      }));
    }
    if (!cust) {
      bump("orders.skipped");
      continue;
    }

    let addressId = null;
    if (ship) {
      const fullAddress = [ship.address_1, ship.address_2].filter(Boolean).join("، ").trim();
      if (fullAddress || ship.city) {
        // idempotency: reuse an identical address already stored for this customer
        const exA = await pg.query(
          `SELECT id FROM customer_addresses WHERE customer_id=$1 AND full_address=$2 LIMIT 1`,
          [cust.customerId, fullAddress || String(ship.city || "").trim() || "—"]
        );
        if (exA.rows[0]) {
          addressId = exA.rows[0].id;
        } else {
        const insA = await pg.query(
          `INSERT INTO customer_addresses
             (id, customer_id, title, recipient_name, phone, province, city, postal_code, full_address, is_default)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false) RETURNING id`,
          [
            uuid(),
            cust.customerId,
            `آدرس سفارش WP-${o.id}`,
            [ship.first_name, ship.last_name].filter(Boolean).join(" ").trim() || "—",
            String(ship.phone || bill?.phone || "").trim() || "—",
            String(ship.state || "").trim() || "—",
            String(ship.city || "").trim() || "—",
            String(ship.postcode || "").trim() || null,
            fullAddress || String(ship.city || "").trim() || "—",
          ]
        );
        addressId = insA.rows[0].id;
        bump("addresses");
        }
      }
    }

    // YITH deposit meta
    const [depRows] = await my.query(
      `SELECT meta_key, meta_value FROM wp_wc_orders_meta WHERE order_id=? AND meta_key IN
        ('_wc_deposits_deposit_paid','_wc_deposits_second_payment_paid')`,
      [o.id]
    );
    const dep = Object.fromEntries(depRows.map((r) => [r.meta_key, r.meta_value]));

    // YITH schedule
    const [schedRows] = await my.query(
      `SELECT meta_value FROM wp_wc_orders_meta WHERE order_id=? AND meta_key='_wc_deposits_payment_schedule'`,
      [o.id]
    );
    // The store ran TWO installment systems. On 18 orders BOTH recorded a full
    // schedule for the same money. The custom plugin is the source of truth
    // (it drives due dates + per-installment status), so when it covers this
    // order we skip the parallel YITH rows to avoid double-counting.
    const [instCountRows] = await my.query(
      `SELECT COUNT(*) c FROM wp_wc_installment_orders WHERE original_order_id=?`, [o.id]
    );
    const hasCustomInstallments = Number(instCountRows[0].c) > 0;
    let yithRows = [];
    let usingShellSchedule = false;
    if (schedRows[0] && !hasCustomInstallments) {
      try {
        const sched = parsePhpUnserialize(String(schedRows[0].meta_value));
        const rows = [];
        const safeDate = (ts) => {
          const ms = Number(ts) * 1000;
          return Number.isFinite(ms) && ms > 0 ? new Date(ms) : null;
        };
        const deposit = sched["deposit"];
        if (deposit) {
          rows.push({
            type: "deposit",
            total: toman(deposit["total"]),
            dueAt: safeDate(deposit["timestamp"]),
            paid: dep._wc_deposits_deposit_paid === "yes",
          });
        }
        for (const key of Object.keys(sched).filter((k) => k !== "deposit")) {
          const r = sched[key];
          rows.push({
            type: "partial_payment",
            total: toman(r["total"]),
            dueAt: safeDate(r["timestamp"]),
            paid: dep._wc_deposits_second_payment_paid === "yes",
          });
        }
        // YITH marks the whole second-leg paid/not; per-row truth isn't stored.
        // A completed/cancelled parent overrides:
        if (o.status === "wc-completed") for (const r of rows) r.paid = true;
        if (o.status === "wc-cancelled") for (const r of rows) r.paid = false;
        yithRows = rows;
      } catch (e) {
        bump("schedule.parse_errors");
      }
    }

    // Old plugins also created ordinary shop_order rows with a synthetic
    // installment product. Fold their amounts into the parent's schedule.
    const shellGroup = shellGroups.get(Number(o.id));
    if (shellGroup && !hasCustomInstallments && yithRows.length === 0) {
      usingShellSchedule = true;
      const sourceStages = [o, ...shellGroup.children];
      yithRows = sourceStages.map((stage, index) => ({
        type: index === 0 ? "deposit" : "partial_payment",
        total: toman(stage.total_amount),
        dueAt: null,
        paid: ["wc-processing", "wc-completed"].includes(stage.status),
        referenceId: `wp-order-${stage.id}`,
        paidAt: stage.date_updated_gmt || stage.date_created_gmt,
      }));
    }
    let paymentStatus = importedOrderStatus(o.status)[0];
    if (["wc-cancelled", "wc-refunded", "trash"].includes(o.status)) paymentStatus = importedOrderStatus(o.status)[0];
    else if (o.status === "wc-partially-paid") paymentStatus = "partially_paid";
    else if (yithRows.length && yithRows.every((r) => r.paid)) paymentStatus = "paid";
    else if (yithRows.length && yithRows.some((r) => r.paid)) paymentStatus = "partially_paid";

    const [opRow] = await my.query(
      `SELECT date_paid_gmt FROM wp_wc_order_operational_data WHERE order_id=?`, [o.id]
    );

    const total = shellGroup ? shellGroup.invoice : toman(o.total_amount);
    const paidSoFar = yithRows.filter((r) => r.paid).reduce((s, r) => s + r.total, 0);

    const up = await pg.query(
      `INSERT INTO orders
         (id, order_number, customer_id, total_items_toman, discount_toman, shipping_fee_toman,
          final_payable_toman, payment_status, order_status, address_id, recipient_name,
          recipient_phone, customer_notes, wp_order_id, created_at, updated_at)
       VALUES ($1,$2,$3,$4,0,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (order_number) DO UPDATE SET wp_order_id=EXCLUDED.wp_order_id
       RETURNING id`,
      [
        uuid(),
        `WP-${o.id}`,
        cust.customerId,
        total,
        total,
        paymentStatus,
        importedOrderStatus(o.status)[1],
        addressId,
        ship ? [ship.first_name, ship.last_name].filter(Boolean).join(" ").trim() || null : null,
        ship?.phone ? String(ship.phone).trim() : null,
        o.customer_note || null,
        o.id,
        o.date_created_gmt ? new Date(o.date_created_gmt) : new Date(),
        o.date_updated_gmt ? new Date(o.date_updated_gmt) : new Date(),
      ]
    );
    const pgOrderId = up.rows[0].id;
    orderIdMap.set(o.id, pgOrderId);
    orderCtxByWpId.set(o.id, {
      pgOrderId,
      customerId: cust.customerId,
      total,
      method: METHOD[o.payment_method] || "online",
    });
    bump("orders");

    // items (idempotent: skip lines already imported for this order)
    const existingLines = new Set(
      (await pg.query(
        `SELECT title_fa, line_total_toman FROM order_items WHERE order_id=$1`,
        [pgOrderId]
      )).rows.map((r) => `${r.title_fa}|${r.line_total_toman}`)
    );
    for (const it of items) {
      if (installmentShell(it)) { bump("items.installment_shell_skipped"); continue; }
      if (!it.product_id) {
        bump("items.skipped_no_product");
        continue;
      }
      const qty = Math.max(1, Number(it.qty || 1));
      const lineTotal = toman(it.line_subtotal ?? it.line_total);
      const key = `${it.order_item_name}|${lineTotal}`;
      if (existingLines.has(key)) {
        bump("order_items.duplicate_skipped");
        continue;
      }
      const productId = await resolveProduct(it.product_id, it);
      const unit = Math.round(lineTotal / qty);
      await pg.query(
        `INSERT INTO order_items
           (id, order_id, product_id, title_fa, unit_price_toman, quantity, line_total_toman, addons_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'[]'::jsonb)`,
        [uuid(), pgOrderId, productId, it.order_item_name, unit, qty, lineTotal]
      );
      existingLines.add(key);
      bump("order_items");
    }

    // YITH schedule → installments + paid payments
    if (yithRows.length > 0) {
      const planId = await upsertPlan(usingShellSchedule ? `wp-shell-${o.id}` : `wp-yith-${o.id}`, `پرداخت ${yithRows.length} مرحله‌ای (سفارش WP-${o.id})`, yithRows.length);
      for (let idx = 0; idx < yithRows.length; idx++) {
        const r = yithRows[idx];
        // idempotency: (order, plan, number) already imported?
        const dup = await pg.query(
          `SELECT 1 FROM payment_installments WHERE payment_plan_id=$1 AND installment_number=$2 LIMIT 1`,
          [planId, idx + 1]
        );
        if (dup.rows[0]) {
          bump("installments.duplicate_skipped");
          continue;
        }
        const status = r.paid ? "paid" : r.dueAt && r.dueAt < new Date() ? "overdue" : "pending";
        const payId = r.paid
          ? await upsertPayment(pgOrderId, cust.customerId, r.total, r.paidAt ? new Date(r.paidAt) : r.dueAt || new Date(), METHOD[o.payment_method] || "online", r.referenceId || `wp-yith-${o.id}-${idx}`)
          : null;
        await pg.query(
          `INSERT INTO payment_installments
             (id, payment_plan_id, order_id, installment_number, amount_toman, due_at, due_label_fa, status, paid_at, payment_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [uuid(), planId, pgOrderId, idx + 1, r.total, r.dueAt, r.type === "deposit" ? "پیش‌پرداخت (ووکامرس)" : `قسط ${idx} (ووکامرس)`, status, r.paid ? (r.paidAt ? new Date(r.paidAt) : r.dueAt) : null, payId]
        );
        bump("installments");
      }
    } else if (["wc-completed", "wc-processing"].includes(o.status)) {
      // single full payment
      const paidAt = opRow[0]?.date_paid_gmt ? new Date(opRow[0].date_paid_gmt) : o.date_created_gmt ? new Date(o.date_created_gmt) : new Date();
      await upsertPayment(pgOrderId, cust.customerId, total, paidAt, METHOD[o.payment_method] || "online", `wp-order-${o.id}`);
    }

    await pg.query(
      `INSERT INTO order_events (id, order_id, to_status, note) VALUES ($1,$2,$3,$4)`,
      [uuid(), pgOrderId, importedOrderStatus(o.status)[1], `ایمپورت از ووکامرس — وضعیت اصلی: ${o.status}`]
    );
  }

  // ── 4) CUSTOM-PLUGIN INSTALLMENTS ──────────────────────────────────────
  console.log("4) custom installments…");
  const [insts] = await my.query(
    `SELECT id, original_order_id, installment_number, amount, due_date, status
       FROM wp_wc_installment_orders ORDER BY original_order_id, installment_number`
  );
  const instCount = new Map();
  for (const r of insts) instCount.set(r.original_order_id, (instCount.get(r.original_order_id) || 0) + 1);

  for (const inst of insts) {
    const ctx = orderCtxByWpId.get(inst.original_order_id);
    if (!ctx) {
      bump("installments.skipped_no_parent");
      continue;
    }
    const planId = await upsertPlan(
      `wp-inst-${inst.original_order_id}`,
      `پرداخت ${instCount.get(inst.original_order_id)} قسطی (سفارش WP-${inst.original_order_id})`,
      instCount.get(inst.original_order_id)
    );
    // idempotency: (order, plan, number) already imported?
    const dup = await pg.query(
      `SELECT 1 FROM payment_installments WHERE payment_plan_id=$1 AND installment_number=$2 LIMIT 1`,
      [planId, inst.installment_number]
    );
    if (dup.rows[0]) {
      bump("installments.duplicate_skipped");
      continue;
    }
    const paid = inst.status === "completed";
    const dueAt = inst.due_date ? new Date(inst.due_date) : null;
    const status = paid ? "paid" : dueAt && dueAt < new Date() ? "overdue" : "pending";
    const payId = paid
      ? await upsertPayment(ctx.pgOrderId, ctx.customerId, toman(inst.amount), dueAt, ctx.method, `wp-inst-${inst.id}`)
      : null;
    await pg.query(
      `INSERT INTO payment_installments
         (id, payment_plan_id, order_id, installment_number, amount_toman, due_at, due_label_fa, status, paid_at, payment_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [uuid(), planId, ctx.pgOrderId, inst.installment_number, toman(inst.amount), dueAt, `قسط ${inst.installment_number} (افزونه اقساط)`, status, paid ? dueAt : null, payId]
    );
    bump("installments");
  }

  // ── 5) WALLET ──────────────────────────────────────────────────────────
  console.log("5) wallet…");
  const [walletTx] = await my.query(
    `SELECT transaction_id, user_id, type, amount, details, date FROM wp_woo_wallet_transactions WHERE deleted=0`
  );
  for (const tx of walletTx) {
    const cust = custByWpId.get(tx.user_id);
    if (!cust) {
      bump("wallet_tx.skipped_no_customer");
      continue;
    }    const amount = toman(tx.amount);
    const title = `${tx.details || "تراکنش کیف پول"} (ووکامرس)`;
    // idempotency: same customer/title/amount/date already imported?
    const dup = await pg.query(
      `SELECT 1 FROM wallet_transactions
        WHERE customer_id=$1 AND title_fa=$2 AND amount_toman=$3 AND created_at=$4 LIMIT 1`,
      [cust.customerId, title, amount, tx.date ? new Date(tx.date) : new Date()]
    );
    if (dup.rows[0]) {
      bump("wallet_tx.duplicate_skipped");
      continue;
    }
    await pg.query(
      `INSERT INTO wallets (customer_id, balance_toman, cashback_toman, updated_at)
       VALUES ($1,$2,0,NOW()) ON CONFLICT (customer_id) DO UPDATE
         SET balance_toman = wallets.balance_toman + $2,
             updated_at = NOW()`,
      [cust.customerId, amount]
    );
    await pg.query(
      `INSERT INTO wallet_transactions (id, customer_id, type, amount_toman, status, title_fa, created_at)
       VALUES ($1,$2,$3,$4,'succeeded',$5,$6)`,
      [uuid(), cust.customerId, tx.type, amount, title, tx.date ? new Date(tx.date) : new Date()]
    );
    bump("wallet_tx");
  }

  // Recompute balances for every customer whose wallet history was imported
  // (sign-aware: credits add, debits subtract) — keeps re-runs consistent.
  await pg.query(`
    UPDATE wallets w SET
      balance_toman = GREATEST(COALESCE((
        SELECT SUM(CASE WHEN t.type='credit' THEN t.amount_toman ELSE -t.amount_toman END)
          FROM wallet_transactions t
         WHERE t.customer_id = w.customer_id AND t.status='succeeded'), 0), 0),
      updated_at = NOW()
    WHERE EXISTS (
      SELECT 1 FROM wallet_transactions t
       WHERE t.customer_id = w.customer_id AND t.title_fa LIKE '%(ووکامرس)')
  `);

  // ── 6) CRM aggregates ──────────────────────────────────────────────────
  console.log("6) customer aggregates…");
  await pg.query(`
    UPDATE customers c SET
      total_orders      = agg.cnt,
      total_spent_toman = agg.spent,
      first_order_at    = agg.first_at,
      last_order_at     = agg.last_at,
      outstanding_toman = agg.outstanding
    FROM (
      SELECT o.customer_id,
             COUNT(*)::int AS cnt,
             COALESCE(SUM(CASE WHEN o.payment_status IN ('paid','verified_paid') THEN o.final_payable_toman ELSE 0 END),0) AS spent,
             MIN(o.created_at) AS first_at,
             MAX(o.created_at) AS last_at,
             COALESCE(SUM(GREATEST(o.final_payable_toman
               - COALESCE((SELECT SUM(pi.amount_toman) FROM payment_installments pi
                            WHERE pi.order_id=o.id AND pi.status='paid'),0),0)),0) AS outstanding
      FROM orders o WHERE o.parent_order_id IS NULL GROUP BY o.customer_id
    ) agg
    WHERE c.id = agg.customer_id
  `);

  if (DRY) {
    await pg.query("ROLLBACK");
    console.log("(dry-run — rolled back)");
  } else {
    await pg.query("COMMIT");
  }

  console.log("── stats ──");
  for (const [k, v] of Object.entries(stats)) console.log(`  ${k}: ${v}`);
  await my.end();
  await pg.end();
  process.exit(0);

  // ═══ helpers (closures over pg) ═══
  async function upsertPlan(slug, nameFa, count) {
    const ex = await pg.query(`SELECT id FROM payment_plans WHERE slug=$1`, [slug]);
    if (ex.rows[0]) return ex.rows[0].id;
    const ins = await pg.query(
      `INSERT INTO payment_plans (id, slug, name_fa, installment_count, interest_rate_percent, is_active)
       VALUES ($1,$2,$3,$4,0,true) RETURNING id`,
      [uuid(), slug, nameFa, count]
    );
    bump("plans.created");
    return ins.rows[0].id;
  }

  async function upsertPayment(orderId, customerId, amount, paidAt, method, refId) {
    if (!amount || amount <= 0) return null;
    if (refId) {
      const ex = await pg.query(`SELECT id FROM payments WHERE order_id=$1 AND reference_id=$2`, [orderId, refId]);
      if (ex.rows[0]) return ex.rows[0].id;
    }
    const ins = await pg.query(
      `INSERT INTO payments (id, order_id, customer_id, amount_toman, method, status, reference_id, reviewed_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,'succeeded',$6,$7,$7,NOW()) RETURNING id`,
      [uuid(), orderId, customerId, amount, method, refId, paidAt || new Date()]
    );
    bump("payments.created");
    return ins.rows[0].id;
  }
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
