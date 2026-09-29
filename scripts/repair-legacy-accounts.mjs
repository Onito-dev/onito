#!/usr/bin/env node
/**
 * Legacy account repair — the DATA side of "logging in registers me again".
 *
 * The storefront finds an account by the phone number the customer types, so an
 * account whose `users.phone` was imported as `+98912…`, `98912…`,
 * `0912 345 6789`, Persian digits, or as the `wp-<id>` placeholder (used when
 * WooCommerce had no mobile meta at all) is invisible to login. The customer is
 * then read as a first-time visitor and a SECOND account is created for them, so
 * their orders, wallet and addresses look deleted while the original row sits
 * there untouched.
 *
 * (The login path itself now matches every one of those formats, so importing
 * can no longer orphan an account — this tool is for the rows already imported.)
 *
 * It NEVER deletes, merges or renames an account. It reports:
 *   1. `users.phone` values that are not canonical `09xxxxxxxxx` (with how much
 *      data each account holds)
 *   2. duplicate accounts sharing one subscriber number — a human decides
 *   3. accounts still on a `wp-<id>` placeholder, including the phone numbers
 *      their own addresses and orders carry, so the number can be restored
 *      deliberately (printing the exact UPDATE, never running it)
 *   4. accounts with no CRM `customers` row (they would see no orders/addresses
 *      even after signing in correctly)
 *
 * `--apply` performs the one write that is provably safe: rewriting a
 * non-canonical phone to the canonical `09xxxxxxxxx` the whole system compares
 * against — only when that value is not already taken by another account.
 *
 * Usage:
 *   node scripts/repair-legacy-accounts.mjs            # report only (default)
 *   node scripts/repair-legacy-accounts.mjs --apply    # also normalize phones
 *
 * Database: DATABASE_URL, else the backend's apps/backend/.env.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");

// ── phone helpers (mirror @onito/shared-types) ─────────────────────────────
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC = "٠١٢٣٤٥٦٧٨٩";

/**
 * The subscriber number: digit characters only (either alphabet), last ten.
 * Two phones with the same one are the same human, however the row was written.
 */
export function subscriberDigits(raw) {
  return String(raw ?? "")
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)))
    .replace(/\D/g, "")
    .slice(-10);
}

/**
 * Normalize an Iranian mobile to the canonical `09xxxxxxxxx` the API stores and
 * compares against, or `null` when the value is not a mobile at all (which is how
 * the importer's `wp-<id>` placeholders are recognised).
 */
export function canonicalPhone(raw) {
  const value = String(raw ?? "")
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)))
    .replace(/[\s\-().+]/g, "");

  let national = null;
  const m = /^(?:0098|98|0)?(9\d{9})$/.exec(value);
  if (m) national = m[1];
  if (!national) return null;
  return `0${national}`;
}

export const isCanonical = (raw) => canonicalPhone(raw) === String(raw ?? "");

/**
 * Decide what the report and (on `--apply`) the writes should be, from plain
 * rows — no database access, so the logic is testable on its own.
 *
 * `orderStats`/`walletByUser` only feed the report (so a human can see which
 * account holds the history); `phonesByUser` are the numbers found on that
 * account's own addresses/orders, used as hints for placeholder accounts.
 */
export function planRepair(users, { customerUserIds = [], orderStats = {}, walletByUser = {}, phonesByUser = {} } = {}) {
  const customerSet = new Set(customerUserIds.map((row) => row.user_id ?? row));
  const canonicalOwner = new Map();
  for (const user of users) {
    const canonical = canonicalPhone(user.phone);
    if (canonical && !canonicalOwner.has(canonical)) canonicalOwner.set(canonical, user.id);
  }

  const normalizable = [];
  const conflicts = [];
  const placeholders = [];
  const withoutCustomer = [];
  const groups = new Map();

  for (const user of users) {
    const phone = user.phone;
    const canonical = canonicalPhone(phone);
    const held = orderStats[user.id] ?? { orders: 0, total: "0" };
    const wallet = walletByUser[user.id] ?? "0";

    if (!canonical) {
      // A placeholder (or an empty phone) is not a mobile number: only a human
      // can decide which number belongs to this account.
      const hints = (phonesByUser[user.id] ?? [])
        .map((row) => ({ phone: row.phone, seen: Number(row.n ?? row.seen ?? 0) }))
        .filter((row) => canonicalPhone(row.phone))
        .sort((a, b) => b.seen - a.seen);
      placeholders.push({ id: user.id, phone, name: user.full_name || user.display_name, hints, ...held, wallet });
    } else if (!isCanonical(phone)) {
      const owner = canonicalOwner.get(canonical);
      if (owner && owner !== user.id) {
        conflicts.push({ id: user.id, from: phone, to: canonical, takenBy: owner, ...held, wallet });
      } else {
        normalizable.push({ id: user.id, from: phone, to: canonical, ...held, wallet });
      }
    }

    if (canonical) {
      const key = subscriberDigits(phone);
      const group = groups.get(key) ?? [];
      group.push({ id: user.id, phone, name: user.full_name || user.display_name, ...held, wallet });
      groups.set(key, group);
    }

    if (!customerSet.has(user.id)) withoutCustomer.push({ id: user.id, phone, name: user.full_name || user.display_name });
  }

  const duplicates = [...groups.entries()]
    .filter(([, accounts]) => accounts.length > 1)
    // The oldest account is the keeper: imported orders/wallet hang off it (the
    // login path picks it too).
    .map(([digits, accounts]) => {
      const [keeper, ...others] = [...accounts].sort((a, b) => Number(b.orders) - Number(a.orders) || String(a.id).localeCompare(String(b.id)));
      return { digits, keeper, others };
    });

  return { normalizable, conflicts, placeholders, withoutCustomer, duplicates };
}

// ── database ───────────────────────────────────────────────────────────────
function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envFile = path.join(__dirname, "../apps/backend/.env");
  if (fs.existsSync(envFile)) {
    const found = fs.readFileSync(envFile, "utf8").match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
    if (found) return found[1];
  }
  console.error("DATABASE_URL not found (env or apps/backend/.env)");
  process.exit(1);
}

/**
 * Connect, retrying once without chain verification: a `sslmode=require` URL
 * (Aiven style) makes pg verify a chain that cannot be verified off-host.
 */
async function connect(pg, url) {
  const first = new pg.Client({ connectionString: url });
  try {
    await first.connect();
    return first;
  } catch {
    await first.end().catch(() => {});
    const relaxedUrl = new URL(url);
    relaxedUrl.search = "";
    const client = new pg.Client({
      connectionString: relaxedUrl.toString(),
      ssl: { rejectUnauthorized: false },
    });
    await client.connect();
    return client;
  }
}

// Exported so the tests can run the exact statements against a real Postgres.
export const QUERIES = {
  users: `SELECT id, phone, display_name, full_name, status, created_at
            FROM users ORDER BY created_at ASC`,
  customers: `SELECT id, user_id FROM customers`,
  orderStats: `SELECT c.user_id, count(o.id)::int AS orders,
                      coalesce(sum(o.final_payable_toman), 0)::text AS total
                 FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
                GROUP BY c.user_id`,
  wallets: `SELECT c.user_id, w.balance_toman::text AS balance
              FROM wallets w JOIN customers c ON c.id = w.customer_id`,
  addressPhones: `SELECT c.user_id, a.phone, count(*)::int AS n
                    FROM customer_addresses a JOIN customers c ON c.id = a.customer_id
                   WHERE a.phone IS NOT NULL AND a.phone <> ''
                   GROUP BY c.user_id, a.phone`,
  orderPhones: `SELECT c.user_id, o.recipient_phone AS phone, count(*)::int AS n
                  FROM orders o JOIN customers c ON c.id = o.customer_id
                 WHERE o.recipient_phone IS NOT NULL AND o.recipient_phone <> ''
                 GROUP BY c.user_id, o.recipient_phone`,
};

const row = (label, account) =>
  `   ${account.id}  ${JSON.stringify(account.phone ?? account.from)}` +
  `${account.to ? ` → ${account.to}` : ""}` +
  `  orders=${account.orders ?? 0} wallet=${account.wallet ?? "0"}  ${account.name || ""}`;

/**
 * Rewrite one phone, only if the canonical value is still free — the check is in
 * the WHERE clause so a concurrent write can never cause a unique violation.
 */
export async function applyNormalization(client, account) {
  const result = await client.query(
    `UPDATE users SET phone = $1, updated_at = NOW()
      WHERE id = $2 AND NOT EXISTS (SELECT 1 FROM users other WHERE other.phone = $1)`,
    [account.to, account.id]
  );
  return result.rowCount === 1;
}

async function main() {
  const pg = require("pg");
  const client = await connect(pg, databaseUrl());

  try {
    const q = async (sql) => (await client.query(sql)).rows;
    const [users, customers, orderRows, walletRows, addressRows, orderPhoneRows] = await Promise.all([
      q(QUERIES.users),
      q(QUERIES.customers),
      q(QUERIES.orderStats),
      q(QUERIES.wallets),
      q(QUERIES.addressPhones),
      q(QUERIES.orderPhones),
    ]);

    const orderStats = Object.fromEntries(orderRows.map((r) => [r.user_id, { orders: r.orders, total: r.total }]));
    const walletByUser = Object.fromEntries(walletRows.map((r) => [r.user_id, r.balance]));
    const phonesByUser = {};
    for (const r of [...addressRows, ...orderPhoneRows]) {
      (phonesByUser[r.user_id] ??= []).push(r);
    }

    const plan = planRepair(users, {
      customerUserIds: customers,
      orderStats,
      walletByUser,
      phonesByUser,
    });

    console.log(
      APPLY
        ? "LEGACY ACCOUNT REPAIR — apply mode (only phone normalization is written)"
        : "LEGACY ACCOUNT REPAIR — dry run, nothing was written (add --apply to normalize phones)"
    );

    console.log(`\n1) Non-canonical account phones: ${plan.normalizable.length}`);
    for (const account of plan.normalizable) console.log(row("normalize", account));

    console.log(`\n2) Non-canonical phones already taken by another account: ${plan.conflicts.length}`);
    console.log("   (renaming would collide — these need a merge, see section 3)");
    for (const account of plan.conflicts) {
      console.log(row("conflict", account) + `  takenBy=${account.takenBy}`);
    }

    console.log(`\n3) Duplicate accounts sharing one subscriber number: ${plan.duplicates.length}`);
    console.log("   (nothing is merged or deleted automatically)");
    for (const group of plan.duplicates) {
      console.log(`   0${group.digits.slice(1)}`);
      console.log(row("keeper", group.keeper));
      for (const other of group.others) console.log(row("duplicate", other));
    }

    console.log(`\n4) Accounts with a placeholder / empty phone (need a manual decision): ${plan.placeholders.length}`);
    for (const account of plan.placeholders) {
      console.log(row("placeholder", account));
      for (const hint of account.hints.slice(0, 3)) {
        console.log(`     candidate from its own rows: ${hint.phone}  (seen ${hint.seen}x)`);
        console.log(
          `       UPDATE users SET phone='${canonicalPhone(hint.phone)}' WHERE id='${account.id}';  -- verify the person first`
        );
      }
    }

    console.log(`\n5) Accounts with no CRM customer row: ${plan.withoutCustomer.length}`);
    for (const account of plan.withoutCustomer) console.log(row("no-customer", account));

    let normalized = 0;
    if (APPLY && plan.normalizable.length) {
      console.log("\nApplying phone normalization…");
      for (const account of plan.normalizable) {
        const ok = await applyNormalization(client, account);
        console.log(`   ${ok ? "normalized" : "SKIPPED (taken meanwhile)"} ${account.id} → ${account.to}`);
        if (ok) normalized++;
      }
    }

    console.log("\nSUMMARY");
    console.log(`users=${users.length}`);
    console.log(`non_canonical=${plan.normalizable.length}`);
    console.log(`conflicts=${plan.conflicts.length}`);
    console.log(`duplicates=${plan.duplicates.length}`);
    console.log(`placeholders=${plan.placeholders.length}`);
    console.log(`without_customer=${plan.withoutCustomer.length}`);
    console.log(`normalized=${normalized}`);
    if (plan.normalizable.length && !APPLY) {
      console.log("\nTake a database backup, then re-run with --apply to normalize the phone formats.");
    }
  } finally {
    await client.end();
  }
}

// Run only when invoked as a script: the file is imported by its own tests too.
const invokedAsScript = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  const resolve = (value) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
})();

if (invokedAsScript) {
  await main();
}
