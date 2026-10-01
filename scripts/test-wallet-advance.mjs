/**
 * Live verification of WALLET PAYMENT FOR THE FIRST INSTALLMENT.
 *
 * The rule: the wallet has exactly two jobs —
 *  · a cash (non-installment) order can be settled IN FULL from it, and
 *  · an INSTALLMENT order can have its first installment («پیش‌پرداخت») paid from
 *    it. Every later installment is card-to-card only.
 *
 * What is asserted:
 *  1. The flag is refused on a cart with no plan (that case is the full-settlement
 *     `paymentMethod: "wallet"`), and full wallet settlement is still refused on
 *     an installment order.
 *  2. Placing an installment order with the flag: the first installment of EVERY
 *     plan line becomes paid with a `payments` row whose method is "wallet", the
 *     later ones stay pending, the order reads partially_paid, and the wallet
 *     dropped by EXACTLY the sum of those first installments (ledgered).
 *  3. A short balance is refused — no order, no debit.
 *  4. A LATER installment still refuses the wallet on /pay, while accepting a
 *     card-to-card receipt.
 *  5. The advance still earns its cashback (the grant fires for a wallet-paid
 *     installment exactly as it does for an approved receipt).
 *
 * Requires the backend on :4000 with a seeded DB. The wallet balance/ledger,
 * order rows, stock and the product's cashback rate are restored at the end.
 *
 *   node scripts/test-wallet-advance.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
const CUSTOMER_PHONE = "09121111111";
const ADMIN_PHONE = "09120000000";
const RECEIPT_URL =
  "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80";
/** Enough for any advance in this suite; the real balance is restored at the end. */
const FUNDED_BALANCE = 5_000_000n;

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

let db = null;
let adminToken = null;
let customerToken = null;
let customerId = null;
let freeShipMethodId = null;
let plan = null;
let walletSnapshot = null;
const createdOrderIds = [];
/** productId → { current, reserved } stock to restore (see ensureStock). */
const stockRestore = new Map();

/**
 * Make sure the fixture products have enough FREE stock for this run: multiple
 * plan lines create several holds at once, and the seeded catalog is small — a
 * developer's own orders can legitimately hold the rest. Restored at the end.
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

async function wallet() {
  const res = await req("/v1/wallet/me", { token: customerToken });
  return {
    balanceToman: money(res.json?.data?.balanceToman),
    cashbackToman: money(res.json?.data?.cashbackToman),
  };
}

/** The API envelope is `{ success, statusCode, error: { code, message } }`. */
function apiMessage(json) {
  return (
    json?.error?.message ??
    json?.message ??
    (typeof json?.error === "string" ? json.error : undefined) ??
    ""
  );
}

/**
 * Place an order. `expect` is the status the caller wants — several cases here
 * are DELIBERATE refusals, and counting those as failures would hide real ones.
 */
async function createOrder(items, extra = {}, label = "order", expect = 201) {
  const res = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items,
      shippingMethodId: freeShipMethodId,
      recipientName: "تست قسط اول",
      recipientPhone: CUSTOMER_PHONE,
      ...extra,
    },
  });
  const orderId = res.json?.data?.id;
  if (orderId) createdOrderIds.push(orderId);
  check(
    `${label} → ${expect}`,
    res.status === expect && (expect !== 201 || Boolean(orderId)),
    `status=${res.status} ${apiMessage(res.json)}`
  );
  return { orderId: orderId ?? null, data: res.json?.data ?? null, status: res.status, message: apiMessage(res.json) };
}

try {
  db = new pg.Client(PG);
  await db.connect();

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

  // This endpoint answers with a plain array (not a paginated envelope) — the
  // 3-installment plan has no interest, which keeps the money math readable.
  const plans = await req("/v1/payment-plans?pageSize=50", { token: adminToken });
  const planList = Array.isArray(plans.json?.data) ? plans.json.data : [];
  plan =
    planList.find((p) => p.isActive && p.slug === "3-installments") ??
    planList.find((p) => p.isActive && Number(p.installmentCount) >= 2);
  check("an active multi-installment plan exists", Boolean(plan), `plan=${plan?.nameFa}`);

  const productsRes = await req("/v1/products?pageSize=100", { token: adminToken });
  const products = productsRes.json?.data?.data ?? [];
  const productA = products.find((p) => p.slug === "catan");
  const productB = products.find((p) => p.slug === "dixit");
  check("fixture products found (catan / dixit)", Boolean(productA && productB));
  if (!plan || !productA || !productB) throw new Error("fixtures missing");

  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  freeShipMethodId = (methods.json?.data?.data ?? []).find(
    (m) => m.isActive && m.pricingMode === "free"
  )?.id;
  check("free shipping method available", Boolean(freeShipMethodId));

  await ensureStock([productA.id, productB.id]);

  const walletRow = await db.query(
    "SELECT balance_toman, cashback_toman FROM wallets WHERE customer_id = $1",
    [customerId]
  );
  walletSnapshot = {
    balanceToman: walletRow.rows[0]?.balance_toman ?? 0n,
    cashbackToman: walletRow.rows[0]?.cashback_toman ?? 0n,
  };
  /** productId → cashback_percent, to restore. */
  const rateRestore = new Map();
  const productRows = await db.query(
    "SELECT id, cashback_percent FROM products WHERE id = ANY($1::uuid[])",
    [[productA.id, productB.id]]
  );
  for (const row of productRows.rows) rateRestore.set(row.id, row.cashback_percent);

  // ── 1. The two refusals ──────────────────────────────────────────────────
  const noPlan = await createOrder(
    [{ productId: productA.id, quantity: 1 }],
    { walletFirstInstallment: true },
    "wallet advance flag on a cart with no plan",
    400
  );
  check(
    "the flag is refused when no line carries a plan",
    /قسطی نیست/.test(noPlan.message),
    `message=${noPlan.message}`
  );

  const fullWallet = await createOrder(
    [{ productId: productA.id, quantity: 1, installmentPlanId: plan.id }],
    { paymentMethod: "wallet" },
    "full wallet settlement of an installment order",
    400
  );
  check(
    "full wallet settlement is still refused on an installment order",
    fullWallet.status === 400,
    `status=${fullWallet.status} message=${fullWallet.message ?? ""}`
  );

  // ── 2. A short balance is refused ────────────────────────────────────────
  await db.query("UPDATE wallets SET balance_toman = 0 WHERE customer_id = $1", [customerId]);
  const short = await createOrder(
    [{ productId: productA.id, quantity: 1, installmentPlanId: plan.id }],
    { walletFirstInstallment: true },
    "advance with an empty wallet",
    400
  );
  check(
    "an advance the balance cannot cover is refused",
    short.status === 400 && /کیف پول/.test(short.message ?? ""),
    `status=${short.status} message=${short.message ?? ""}`
  );

  // ── 3. The happy path: two plan lines, both advances from the wallet ─────
  await db.query("UPDATE wallets SET balance_toman = $2 WHERE customer_id = $1", [
    customerId,
    FUNDED_BALANCE,
  ]);
  const before = await wallet();
  const advanceOrder = await createOrder(
    [
      { productId: productA.id, quantity: 1, installmentPlanId: plan.id },
      { productId: productB.id, quantity: 1, installmentPlanId: plan.id },
    ],
    { walletFirstInstallment: true },
    "wallet advance"
  );
  const order = advanceOrder.orderId
    ? (await req(`/v1/orders/${advanceOrder.orderId}`, { token: customerToken })).json?.data
    : null;
  const installments = order?.installments ?? [];
  const firsts = installments.filter((i) => i.installmentNumber === 1);
  const later = installments.filter((i) => i.installmentNumber > 1);

  check(
    "every plan line's first installment is paid",
    firsts.length === 2 && firsts.every((i) => i.status === "paid" && i.paidAt),
    `firsts=${JSON.stringify(firsts.map((i) => ({ n: i.installmentNumber, s: i.status })))}`
  );
  check(
    "the later installments stay pending and card-to-card",
    later.length === 2 * (Number(plan.installmentCount) - 1) &&
      later.every((i) => i.status === "pending"),
    `later=${later.length}`
  );
  check(
    "the order reads partially_paid, not paid",
    order?.paymentStatus === "partially_paid",
    `paymentStatus=${order?.paymentStatus}`
  );

  const advanceTotal = firsts.reduce((sum, i) => sum + money(i.amountToman), 0);
  const after = await wallet();
  // Cashback is credited straight into the spendable balance (and tracked in
  // `cashbackToman`), so the debit is exact once that credit is accounted for:
  // what LEFT the wallet equals the advance minus what the advance earned.
  const cashbackCredited = after.cashbackToman - before.cashbackToman;
  const debited = before.balanceToman - after.balanceToman + cashbackCredited;
  check(
    "the wallet dropped by exactly the first installments",
    debited === advanceTotal,
    `debited=${debited} advance=${advanceTotal} cashbackCredited=${cashbackCredited}`
  );

  const ledger = await db.query(
    "SELECT amount_toman, type, status FROM wallet_transactions WHERE related_order_id = $1 AND type = 'order_pay'",
    [advanceOrder.orderId]
  );
  check(
    "the debit is ledgered against the order",
    ledger.rows.length === 1 &&
      money(ledger.rows[0].amount_toman) === advanceTotal &&
      ledger.rows[0].status === "succeeded",
    `rows=${JSON.stringify(ledger.rows)}`
  );

  const walletPayments = await db.query(
    `SELECT p.amount_toman, p.method, p.status
       FROM payments p
      WHERE p.order_id = $1`,
    [advanceOrder.orderId]
  );
  check(
    "each advance has a real succeeded wallet payment row",
    walletPayments.rows.length === firsts.length &&
      walletPayments.rows.every((r) => r.method === "wallet" && r.status === "succeeded"),
    `rows=${JSON.stringify(walletPayments.rows)}`
  );

  // The advance must be the SAME figure the checkout shows: the first
  // installment of each line, fee/interest included, and never the whole line.
  const scheduleTotal = installments.reduce((sum, i) => sum + money(i.amountToman), 0);
  check(
    "the advance is a fraction of the order, not the whole price",
    advanceTotal > 0 && advanceTotal < scheduleTotal,
    `advance=${advanceTotal} schedule=${scheduleTotal}`
  );

  // ── 4. A later installment still refuses the wallet ──────────────────────
  const secondId = later[0]?.id;
  if (secondId) {
    const walletPay = await req(`/v1/installments/${secondId}/pay`, {
      method: "POST",
      token: customerToken,
      body: { receiptImageUrl: RECEIPT_URL, paymentMethod: "wallet" },
    });
    check(
      "a LATER installment refuses the wallet, naming the rule",
      walletPay.status === 400 && /فقط قسط اول/.test(apiMessage(walletPay.json)),
      `status=${walletPay.status} message=${apiMessage(walletPay.json)}`
    );

    const cardPay = await req(`/v1/installments/${secondId}/pay`, {
      method: "POST",
      token: customerToken,
      body: { receiptImageUrl: RECEIPT_URL },
    });
    check(
      "the same installment still accepts a card-to-card receipt",
      cardPay.status === 201 &&
        cardPay.json?.data?.status === "under_review",
      `status=${cardPay.status}`
    );
  } else {
    check("a later installment exists to test", false, "no later installment found");
  }

  // ── 5. The advance earns its cashback ────────────────────────────────────
  const RATE = 4;
  await req(`/v1/products/${productA.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { cashbackPercent: RATE },
  });
  await db.query("UPDATE wallets SET balance_toman = $2 WHERE customer_id = $1", [
    customerId,
    FUNDED_BALANCE,
  ]);
  const cbBefore = await wallet();
  const cbOrder = await createOrder(
    [{ productId: productA.id, quantity: 1, installmentPlanId: plan.id }],
    { walletFirstInstallment: true },
    "cashback on the advance"
  );
  const cbAfter = await wallet();
  const granted = cbAfter.cashbackToman - cbBefore.cashbackToman;
  const cbOrderData = cbOrder.orderId
    ? (await req(`/v1/orders/${cbOrder.orderId}`, { token: customerToken })).json?.data
    : null;
  const cbAdvance = money(
    (cbOrderData?.installments ?? []).find((i) => i.installmentNumber === 1)?.amountToman
  );
  const expectedGrant = Math.round((cbAdvance * RATE) / 100);
  check(
    "the advance earns cashback at the product's rate",
    granted === expectedGrant && granted > 0,
    `granted=${granted} expected=${expectedGrant} advance=${cbAdvance}`
  );

  // ── Cleanup ──────────────────────────────────────────────────────────────
  for (const [productId, original] of rateRestore.entries()) {
    await db.query("UPDATE products SET cashback_percent = $2 WHERE id = $1", [
      productId,
      original,
    ]);
    await db.query("UPDATE campaigns SET cashback_percent = $2 WHERE product_id = $1", [
      productId,
      original,
    ]);
  }
} catch (err) {
  console.error("⚠️ suite error:", err?.message ?? String(err));
  failures++;
} finally {
  try {
    if (db) {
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
        await db.query(
          "UPDATE wallets SET balance_toman = $2, cashback_toman = $3 WHERE customer_id = $1",
          [customerId, walletSnapshot.balanceToman, walletSnapshot.cashbackToman]
        );
      }
      await db.query(
        "DELETE FROM notifications WHERE type IN ('cashback_credited', 'cashback_reverted', 'new_order') AND user_id = (SELECT user_id FROM customers WHERE id = $1)",
        [customerId]
      );
      for (const [productId, before] of stockRestore.entries()) {
        await db.query(
          "UPDATE inventory SET current_stock = $2, reserved_stock = $3 WHERE product_id = $1",
          [productId, before.current, before.reserved]
        );
      }
      if (createdOrderIds.length) {
        console.log("🧹 test orders cleaned up:", createdOrderIds.length);
      }
      console.log("🧹 wallet balance/ledger, inventory and product rates restored");
    }
  } catch (err) {
    console.error("⚠️ cleanup failed:", err?.message ?? String(err));
  } finally {
    if (db) await db.end().catch(() => {});
  }
}

console.log(
  failures === 0 ? "\n🎉 ALL WALLET ADVANCE CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`
);
process.exit(failures === 0 ? 0 : 1);
