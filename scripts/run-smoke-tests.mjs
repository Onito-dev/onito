#!/usr/bin/env node
/**
 * Runner for the live smoke suites in `scripts/test-*.mjs`.
 *
 * Each suite talks to a RUNNING stack (backend on :4000, storefront on :3000)
 * and asserts through the public API — they are the only end-to-end coverage
 * this repo has, and running them one by one by hand is why they rot. This
 * script is the single entry point used by CI and by developers:
 *
 *   npm run test:smoke              # everything, in order
 *   npm run test:smoke -- --only=shipping
 *
 * Order matters in two ways: `storefront-wiring` needs the storefront dev/start
 * server, so it runs LAST; the rest are independent but cheap-first.
 *
 * Exits non-zero if ANY suite fails, and prints a summary table either way.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");

const BACKEND = process.env.SMOKE_BACKEND_URL || "http://localhost:4000";

/** Everything in this list must be self-contained: it seeds/cleans its own data. */
const SUITES = [
  "test-pricing-security.mjs",
  "test-installments.mjs",
  "test-installment-merge.mjs",
  "test-publisher-receipts.mjs",
  "test-publishers.mjs",
  "test-uploads.mjs",
  "test-reviews.mjs",
  "test-cashback.mjs",
  "test-product-cashback.mjs",
  "test-order-price-snapshot.mjs",
  "test-wallet-advance.mjs",
  "test-coupons.mjs",
  "test-order-edit.mjs",
  "test-publisher-order-create.mjs",
  "test-shipping.mjs",
  "test-inventory.mjs",
  "test-inventory-orders.mjs",
  "test-notifications.mjs",
  "test-campaigns-payments.mjs",
  "test-campaign-product-sync.mjs",
  "test-order-mapping.mjs",
  "test-content-approvals-settlements.mjs",
  // Needs the storefront server on STORE_URL — keep it last.
  "test-storefront-wiring.mjs",
];

const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? onlyArg.slice("--only=".length) : null;
const suites = only ? SUITES.filter((s) => s.includes(only)) : SUITES;

if (!suites.length) {
  console.error(`❌ no smoke suite matches --only=${only}`);
  process.exit(1);
}

async function reachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

function runSuite(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(here, file)], {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    child.on("close", (code) => {
      resolve({ file, code: code ?? 1, ms: Date.now() - started });
    });
  });
}

const healthy = await reachable(`${BACKEND}/api/health`);
if (!healthy) {
  console.error(
    `❌ backend is not answering on ${BACKEND}/api/health — start it first ` +
      "(npm run build:backend && node apps/backend/dist/main.js) and seed the database."
  );
  process.exit(1);
}

console.log(`\n▶ running ${suites.length} smoke suite(s) against ${BACKEND}\n`);

/**
 * Release every stock reservation still held by an ORDER THAT WAS NEVER CLOSED,
 * between suites.
 *
 * Orders reserve stock the moment they are placed and give it back when they are
 * paid or cancelled. A suite that creates an order and only deletes its rows
 * with raw SQL leaves that reservation behind — which does not just skew a
 * number any more, it makes the NEXT suite's order fail with «موجودی کافی
 * نیست». That is why running the suites one by one passed 12/12 while a single
 * back-to-back batch failed a different handful every time.
 *
 * Only `reserved` rows of still-holding orders are touched; `sold` rows are left
 * alone (deleting one would make a later re-approval deduct stock twice).
 */
async function releaseOrderHolds() {
  const child = spawn(process.execPath, [join(here, "reset-order-holds.mjs")], {
    cwd: repoRoot,
    stdio: "ignore",
    env: process.env,
  });
  await new Promise((resolve) => child.on("close", resolve));
}

const results = [];
for (const file of suites) {
  console.log(`\n──────────────────────────────────────────────\n▶ ${file}\n`);
  results.push(await runSuite(file));
  await releaseOrderHolds();
}

const failed = results.filter((r) => r.code !== 0);

console.log("\n══════════════════ smoke summary ══════════════════");
for (const r of results) {
  const secs = (r.ms / 1000).toFixed(1);
  console.log(`${r.code === 0 ? "✅" : "❌"} ${r.file.padEnd(42)} ${secs}s`);
}
console.log(
  `\n${results.length - failed.length}/${results.length} suites passed\n`
);

if (failed.length) {
  console.error(`❌ failing: ${failed.map((f) => f.file).join(", ")}\n`);
  process.exit(1);
}
console.log("✅ all smoke suites passed\n");
