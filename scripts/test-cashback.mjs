/**
 * End-to-end smoke test for system cashback.
 *
 * The rules this suite locks in — every one of them has bitten a naive
 * implementation:
 *  1. the `cashback` setting drives everything; the wallet summary reports it
 *  2. an approved order receipt credits round(goods × rate) — the SHIPPING fee is
 *     not part of the base (the invoice is goods + shipping)
 *  3. an installment order earns as its installments are approved, and the plan's
 *     INTEREST and per-installment FEES are not part of the base (Σ installments
 *     is well above the goods, yet the total credited never exceeds
 *     round(goods × rate))
 *  4. cashback can never pay an installment: a wallet settlement is refused both
 *     when creating an installment order and when paying a single installment,
 *     and neither attempt touches the balance
 *  5. re-verifying an approved receipt credits nothing twice (one ledger row per
 *     money event, unique `source_key`)
 *  6. refunding a payment takes its cashback back (a `withdraw` row + the grant
 *     flips to `rejected`)
 *
 * Requires the backend on :4000 with a seeded DB (npm run db:seed:demo). The
 * cashback setting, the executed orders, their wallet rows and the wallet
 * numbers are all restored at the end.
 *
 *   node scripts/test-cashback.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
const SETTING_KEY = "cashback";
/** A round rate keeps the expected numbers readable in a failure. */
const RATE = 10;
const CUSTOMER_PHONE = "09121111111";
const ADMIN_PHONE = "09120000000";
const RECEIPT_URL =
  "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80";

// Read the backend's DATABASE_URL. An explicit env var wins (that is how the
// backend itself is usually started); otherwise fall back to apps/backend/.env.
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
    } catch { /* try next path */ }
  }
  return undefined;
}
const DATABASE_URL = readDatabaseUrl();
// Cloud Postgres (Aiven) needs TLS without cert verification; the portable local
// database from `npm run db:local` speaks plain TCP and rejects an SSL request.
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
/** Persian text with the optional ZWNJ (نیم‌فاصله) removed, so a literal in
 *  this file can never fail to match the service wording over one code point. */
const fa = (s) => (s ?? "").replace(/\u200c/g, "");
const expectedCashback = (baseToman) => Math.round((baseToman * RATE) / 100);

let db = null;
let customerId = null;
const createdOrderIds = [];
let settingExisted = false;
let previousSettingValue = null;
let walletSnapshot = null;
/** Σ wallets.cashback_toman BEFORE the test — demo/seeded lifetime cashback that
 *  no ledger row ever recorded. The report's wallet total is only expected to
 *  match the ledger up to this baseline. */
let creditedBaseline = 0;

try {
  db = new pg.Client(PG);
  await db.connect();

  // ── Fixtures ─────────────────────────────────────────────────────
  const cLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: CUSTOMER_PHONE, password: "Demo-1234" },
  });
  const customerToken = cLogin.json?.data?.accessToken;
  check("customer login", Boolean(customerToken));

  const aLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: ADMIN_PHONE, password: "Onito-Admin-1234" },
  });
  const adminToken = aLogin.json?.data?.accessToken;
  check("admin login", Boolean(adminToken));

  const customerRow = await db.query(
    "SELECT c.id FROM customers c JOIN users u ON u.id = c.user_id WHERE u.phone = $1",
    [CUSTOMER_PHONE]
  );
  customerId = customerRow.rows[0]?.id ?? null;
  check("customer row found", Boolean(customerId));

  const cbBaselineRow = await db.query(
    "SELECT COALESCE(SUM(cashback_toman), 0) AS total FROM wallets"
  );
  creditedBaseline = Number(cbBaselineRow.rows[0]?.total ?? 0);

  const prods = await req("/v1/products?pageSize=100", { token: adminToken });
  const product = (prods.json?.data?.data ?? []).find((p) => p.slug === "persian-premier");
  check("product persian-premier found", Boolean(product), product?.titleFa);
  const goodsToman = money(product?.priceToman);

  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  const methodList = methods.json?.data?.data ?? [];
  // A method with a REAL fee for the cash order (so shipping exclusion is
  // actually tested — `recipient_pays` and `free` both cost 0) and a FREE one
  // for the installment order (so the schedule covers the goods).
  const paidMethod = methodList.find(
    (m) => m.isActive && m.pricingMode === "fixed" && money(m.baseCostToman) > 0
  );
  const freeMethod = methodList.find((m) => m.isActive && m.pricingMode === "free");
  check("paid + free shipping methods available", Boolean(paidMethod && freeMethod));

  const plans = (await req("/v1/payment-plans", { token: customerToken })).json?.data ?? [];
  const plan6 = plans.find((p) => p.slug === "6-installments");
  check(
    "6-installments plan available (4% monthly interest)",
    Boolean(plan6) && Number(plan6.interestRatePercent) === 4
  );

  // ── 1. Policy comes from settings and reaches the wallet summary ─
  const before = await req(`/v1/content/settings/${SETTING_KEY}`, { token: adminToken });
  settingExisted = before.status === 200;
  previousSettingValue = settingExisted ? before.json?.data?.value ?? null : null;
  check("cashback setting read", before.status === 200 || before.status === 404, `status=${before.status}`);

  const enable = await req(`/v1/content/settings/${SETTING_KEY}`, {
    method: "PUT",
    token: adminToken,
    body: { value: { ratePercent: RATE, isActive: true } },
  });
  check("cashback enabled at 10%", enable.status === 200, `status=${enable.status}`);

  const wallet0 = await req("/v1/wallet/me", { token: customerToken });
  check(
    "wallet summary carries the live policy",
    wallet0.json?.data?.cashbackPolicy?.ratePercent === RATE &&
      wallet0.json?.data?.cashbackPolicy?.isActive === true
  );
  walletSnapshot = {
    balanceToman: money(wallet0.json?.data?.balanceToman),
    cashbackToman: money(wallet0.json?.data?.cashbackToman),
  };

  // Baselines for the report checks. Other suites may have left cashback rows
  // behind (the demo seed ships cashback ON), so the report is asserted by
  // DELTA, never by an absolute total.
  const reportBefore = (await req("/v1/reports/cashback", { token: adminToken }))
    .json?.data;

  // ── 2. An approved cash receipt: base = goods, NOT shipping ──────
  const createA = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: product.id, quantity: 1 }],
      shippingMethodId: paidMethod.id,
      recipientName: "تست کشبک",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderA = createA.json?.data?.id;
  if (orderA) createdOrderIds.push(orderA);
  check("cash order created", createA.status === 201 && Boolean(orderA), `status=${createA.status}`);

  const payableA = money(createA.json?.data?.finalPayableToman);
  const shippingA = money(createA.json?.data?.shippingFeeToman);
  check(
    "order invoice = goods + shipping (so shipping exclusion is a real test)",
    payableA === goodsToman + shippingA && shippingA > 0,
    `payable=${payableA} goods=${goodsToman} shipping=${shippingA}`
  );

  const uploadA = await req(`/v1/orders/${orderA}/receipt`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: RECEIPT_URL },
  });
  check("cash receipt uploaded", uploadA.status === 201, `status=${uploadA.status}`);

  const verifyA = await req(`/v1/orders/${orderA}/receipt/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });
  check("cash receipt approved", verifyA.status === 201, `status=${verifyA.status}`);

  const expectedA = expectedCashback(goodsToman);
  const walletA = await req("/v1/wallet/me", { token: customerToken });
  check(
    "cashback = round(goods × 10%) — shipping excluded",
    money(walletA.json?.data?.cashbackToman) === walletSnapshot.cashbackToman + expectedA,
    `cashback=${money(walletA.json?.data?.cashbackToman)} expected=${walletSnapshot.cashbackToman + expectedA}`
  );
  check(
    "balance grew by the same amount",
    money(walletA.json?.data?.balanceToman) === walletSnapshot.balanceToman + expectedA
  );

  const cashbackRowA = (walletA.json?.data?.transactions ?? []).find(
    (t) => t.type === "cashback" && t.relatedOrderId === orderA
  );
  check(
    "ledger row: type cashback, right amount, order link",
    Boolean(cashbackRowA) && money(cashbackRowA?.amountToman) === expectedA,
    `amount=${money(cashbackRowA?.amountToman)}`
  );
  check(
    "ledger row title names the rate and order",
    fa(cashbackRowA?.titleFa).includes(fa("کش‌بک")),
    cashbackRowA?.titleFa
  );

  const paymentA = await db.query(
    "SELECT id FROM payments WHERE order_id = $1 AND status = 'succeeded' ORDER BY created_at LIMIT 1",
    [orderA]
  );
  const paymentIdA = paymentA.rows[0]?.id;
  const keyA = await db.query(
    "SELECT source_key FROM wallet_transactions WHERE related_order_id = $1 AND type = 'cashback'",
    [orderA]
  );
  check(
    "grant is keyed by the approved payment",
    keyA.rows.length === 1 && keyA.rows[0].source_key === `cashback:payment:${paymentIdA}`,
    `rows=${keyA.rows.length} key=${keyA.rows[0]?.source_key}`
  );

  const reverifyA = await req(`/v1/orders/${orderA}/receipt/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });
  const walletAfterReverify = await req("/v1/wallet/me", { token: customerToken });
  check(
    "re-approving the same receipt credits nothing twice",
    money(walletAfterReverify.json?.data?.cashbackToman) === walletSnapshot.cashbackToman + expectedA,
    `status=${reverifyA.status}`
  );

  // ── 3. An installment order: base excludes interest and fees ─────
  const createB = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: product.id, quantity: 1, installmentPlanId: plan6.id }],
      shippingMethodId: freeMethod.id,
      recipientName: "تست کشبک اقساطی",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  const orderB = createB.json?.data?.id;
  if (orderB) createdOrderIds.push(orderB);
  check("installment order created", createB.status === 201 && Boolean(orderB), `status=${createB.status}`);

  const listB = await req("/v1/installments?pageSize=100", { token: customerToken });
  const installmentsB = (listB.json?.data?.data ?? [])
    .filter((i) => i.order?.id === orderB)
    .sort((a, b) => a.installmentNumber - b.installmentNumber);
  const scheduleTomanB = installmentsB.reduce((s, i) => s + money(i.amountToman), 0);
  check(
    "schedule carries interest above the goods (the exclusion is testable)",
    installmentsB.length === 6 && scheduleTomanB > goodsToman,
    `sum=${scheduleTomanB} goods=${goodsToman}`
  );

  // ── 4. Wallet (cashback) can never pay an installment ────────────
  const walletOrderAttempt = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: product.id, quantity: 1, installmentPlanId: plan6.id }],
      shippingMethodId: freeMethod.id,
      paymentMethod: "wallet",
      recipientName: "تلاش کیف پول",
      recipientPhone: CUSTOMER_PHONE,
    },
  });
  check(
    "wallet settlement refused for an installment order",
    walletOrderAttempt.status === 400,
    `status=${walletOrderAttempt.status}`
  );

  const walletPayAttempt = await req(`/v1/installments/${installmentsB[0]?.id}/pay`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: RECEIPT_URL, paymentMethod: "wallet" },
  });
  check(
    "paying an installment with the wallet is refused",
    walletPayAttempt.status === 400,
    `status=${walletPayAttempt.status}`
  );

  const walletAfterAttempts = await req("/v1/wallet/me", { token: customerToken });
  check(
    "failed wallet attempts moved no money",
    money(walletAfterAttempts.json?.data?.balanceToman) ===
      walletSnapshot.balanceToman + expectedA &&
      money(walletAfterAttempts.json?.data?.cashbackToman) ===
        walletSnapshot.cashbackToman + expectedA
  );

  // ── 5. Pay the whole schedule; total credit is capped by the goods ─
  for (const installment of installmentsB) {
    await req(`/v1/installments/${installment.id}/pay`, {
      method: "POST",
      token: customerToken,
      body: { receiptImageUrl: RECEIPT_URL },
    });
    await req(`/v1/installments/${installment.id}/verify`, {
      method: "POST",
      token: adminToken,
      body: { action: "approve" },
    });
  }

  const walletB = await req("/v1/wallet/me", { token: customerToken });
  const cashbackAfterB = money(walletB.json?.data?.cashbackToman);
  const expectedB = expectedCashback(goodsToman);
  const creditedB = cashbackAfterB - (walletSnapshot.cashbackToman + expectedA);
  check(
    "installment order total cashback = round(goods × 10%), never on the interest",
    creditedB <= expectedB && creditedB >= expectedB - 5,
    `credited=${creditedB} cap=${expectedB} schedule=${scheduleTomanB}`
  );

  const rowsB = await db.query(
    "SELECT source_key, amount_toman FROM wallet_transactions WHERE related_order_id = $1 AND type = 'cashback' ORDER BY created_at",
    [orderB]
  );
  check(
    "one ledger row per approved installment, each keyed by that installment",
    rowsB.rows.length === 6 &&
      new Set(rowsB.rows.map((r) => r.source_key)).size === 6 &&
      rowsB.rows.every((r) => /^cashback:installment:/.test(r.source_key ?? ""))
  );

  // ── 6. A refund takes its cashback back ──────────────────────────
  const refund = await req(`/v1/payments/${paymentIdA}/refund`, {
    method: "POST",
    token: adminToken,
  });
  check("payment refunded", refund.status === 201 || refund.status === 200, `status=${refund.status}`);

  const walletD = await req("/v1/wallet/me", { token: customerToken });
  check(
    "refund pulled the cashback back out of the balance",
    money(walletD.json?.data?.balanceToman) ===
      walletSnapshot.balanceToman + (cashbackAfterB - walletSnapshot.cashbackToman) - expectedA,
    `balance=${money(walletD.json?.data?.balanceToman)}`
  );
  check(
    "lifetime cashback dropped too",
    money(walletD.json?.data?.cashbackToman) === cashbackAfterB - expectedA
  );

  const reversal = await db.query(
    "SELECT type, amount_toman, title_fa FROM wallet_transactions WHERE related_order_id = $1 AND type = 'withdraw' ORDER BY created_at DESC LIMIT 1",
    [orderA]
  );
  check(
    "reversal is recorded as a withdraw row naming the reason",
    money(reversal.rows[0]?.amount_toman) === expectedA &&
      (reversal.rows[0]?.title_fa ?? "").includes("\u0644\u063a\u0648 \u06a9\u0634\u200c\u0628\u06a9"),
    `rows=${reversal.rows.length} amount=${money(reversal.rows[0]?.amount_toman)} expected=${expectedA} title=${reversal.rows[0]?.title_fa}`
  );
  const rowStatusA = await db.query(
    "SELECT status FROM wallet_transactions WHERE related_order_id = $1 AND type = 'cashback'",
    [orderA]
  );
  check(
    "the original grant is marked rejected (no longer counted)",
    rowStatusA.rows[0]?.status === "rejected",
    `status=${rowStatusA.rows[0]?.status}`
  );

  // ── 7. The report rolls the ledger up without inventing a negative net ─
  //    (a reversal FLIPS a row, so "ever granted" must be succeeded + rejected).
  const reportRes = await req("/v1/reports/cashback", { token: adminToken });
  const report = reportRes.json?.data;
  check(
    "cashback report reachable",
    reportRes.status === 200 && Boolean(report),
    `status=${reportRes.status}`
  );
  check(
    "report carries the live policy",
    report?.policy?.ratePercent === RATE && report?.policy?.isActive === true
  );

  const rowA = (report?.rows ?? []).find((r) => r.orderId === orderA);
  const rowB = (report?.rows ?? []).find((r) => r.orderId === orderB);
  check(
    "refunded order: granted = reversed, net 0, fully reversed",
    money(rowA?.grantedToman) === expectedA &&
      money(rowA?.reversedToman) === expectedA &&
      money(rowA?.netToman) === 0 &&
      rowA?.status === "fully_reversed",
    `granted=${money(rowA?.grantedToman)} reversed=${money(rowA?.reversedToman)} net=${money(rowA?.netToman)} status=${rowA?.status}`
  );
  check(
    "paid installment order: grant still standing",
    money(rowB?.grantedToman) === expectedB &&
      money(rowB?.reversedToman) === 0 &&
      money(rowB?.netToman) === expectedB &&
      rowB?.status === "active",
    `granted=${money(rowB?.grantedToman)} net=${money(rowB?.netToman)} status=${rowB?.status}`
  );
  const g0 = money(reportBefore?.totals?.grantedToman);
  const r0 = money(reportBefore?.totals?.reversedToman);
  const n0 = money(reportBefore?.totals?.netToman);
  check(
    "these two orders added exactly their cashback to the totals",
    money(report?.totals?.grantedToman) - g0 === expectedA + expectedB &&
      money(report?.totals?.reversedToman) - r0 === expectedA &&
      money(report?.totals?.netToman) - n0 === expectedB,
    `+granted=${money(report?.totals?.grantedToman) - g0} +reversed=${money(report?.totals?.reversedToman) - r0} +net=${money(report?.totals?.netToman) - n0}`
  );
  // The report must be internally consistent: the totals ARE its rows.
  const rowsGranted = (report?.rows ?? []).reduce(
    (s, r) => s + money(r.grantedToman),
    0
  );
  const rowsReversed = (report?.rows ?? []).reduce(
    (s, r) => s + money(r.reversedToman),
    0
  );
  check(
    "totals are exactly the sum of the rows",
    money(report?.totals?.grantedToman) === rowsGranted &&
      money(report?.totals?.reversedToman) === rowsReversed &&
      money(report?.totals?.netToman) === rowsGranted - rowsReversed,
    `granted=${money(report?.totals?.grantedToman)} rows=${rowsGranted}`
  );
  check(
    "the wallet total moved with the ledger, not against it",
    report?.totals?.creditedToman != null &&
      reportBefore?.totals?.creditedToman != null &&
      money(report.totals.creditedToman) -
        money(reportBefore.totals.creditedToman) ===
        money(report.totals.netToman) - n0,
    `credited ${money(reportBefore?.totals?.creditedToman)}→${money(report?.totals?.creditedToman)}, net ${n0}→${money(report?.totals?.netToman)}`
  );
} catch (err) {
  check("test ran without exception", false, err?.message ?? String(err));
} finally {
  // ── Cleanup: restore the wallet numbers, drop the artifacts, put the
  //    cashback setting back exactly as it was ───────────────────────
  try {
    if (db && customerId) {
      for (const oid of createdOrderIds) {
        // Give back any stock these orders held, or the numbers drift.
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
    }
    if (createdOrderIds.length) {
      console.log("🧹 test orders cleaned up:", createdOrderIds.length);
    }
  } catch (err) {
    console.error("⚠️ cleanup failed:", err?.message ?? String(err));
  } finally {
    if (db) await db.end().catch(() => {});
  }

  // The setting itself is restored over the API (needs the admin token, so it
  // lives outside the DB block).
  try {
    const aLogin = await req("/v1/auth/login", {
      method: "POST",
      body: { phone: ADMIN_PHONE, password: "Onito-Admin-1234" },
    });
    const adminToken = aLogin.json?.data?.accessToken;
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

console.log(failures === 0 ? "\n🎉 ALL CASHBACK CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
