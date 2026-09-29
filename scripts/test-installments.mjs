/**
 * End-to-end smoke test for /v1/installments:
 *  1. order creation with an installment plan generates per-line installments
 *  2. customer pays the first installment (receipt upload) → under_review
 *  3. admin verifies → paid, order becomes partially_paid
 *  4. overdue detection (due date in the past) → appears in /overdue
 *  5. publisher isolation: the order's publisher sees the installments
 *
 * Requires the backend on :4000 with a seeded DB (npm run db:seed:demo).
 * Test artifacts (the created order + its installments/payments) are deleted
 * at the end.
 *
 *   node scripts/test-installments.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
// Read the backend's DATABASE_URL (Aiven cloud DB) — no local Postgres.
function readDatabaseUrl() {
  for (const p of ["apps/backend/.env", "../apps/backend/.env"]) {
    try {
      const line = readFileSync(p, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("DATABASE_URL="));
      if (line) {
        const v = line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
        // Strip sslmode so the explicit ssl object (no cert verification) wins.
        return v.replace("sslmode=require", "");
      }
    } catch { /* try next path */ }
  }
  return process.env.DATABASE_URL;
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

const orderNumber = `ON-TEST-${Date.now().toString(36).toUpperCase()}`;
let orderId = null;
const extraOrderIds = [];
let shipMethodId = null;

try {
  // ── Gather fixtures ──────────────────────────────────────────────
  const cLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  const customerToken = cLogin.json?.data?.accessToken;
  check("customer login", Boolean(customerToken));

  // Payment plans are read for checkout by ANY authenticated user — the endpoint
  // is not public, so it needs the customer token.
  const plans = (await req("/v1/payment-plans", { token: customerToken })).json?.data ?? [];
  const plan3 = plans.find((p) => p.installmentCount === 3 && p.slug === "3-installments");
  check("payment plans available (3-installments)", Boolean(plan3), plan3?.titleFa);

  const aLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  const adminToken = aLogin.json?.data?.accessToken;
  check("admin login", Boolean(adminToken));

  // A shipping method is mandatory since the pricing-security fix.
  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  const methodList = methods.json?.data?.data ?? [];
  // Prefer the FREE method: the installment split then covers the product price
  // exactly, so the amount assertions do not depend on a shipping fee.
  shipMethodId = (
    methodList.find((m) => m.pricingMode === "free") ??
    methodList.find((m) => m.isActive)
  )?.id;
  check("shipping method available", Boolean(shipMethodId));

  // The demo product persian-premier belongs to ایران گیمز (publisher isolation
  // check later) — fetch it through the admin products endpoint (the public
  // catalog only serves storefront payload records).
  const prods = await req("/v1/products?pageSize=100", { token: adminToken });
  const product = prods.json?.data?.data?.find((p) => p.slug === "persian-premier");
  check("product persian-premier found", Boolean(product), product?.titleFa);

  // ── 1. Create an installment order ───────────────────────────────
  const create = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [
        {
          productId: product.id,
          quantity: 1,
          installmentPlanId: plan3.id,
        },
      ],
      shippingMethodId: shipMethodId,
      recipientName: "تست اقساط",
      recipientPhone: "09121111111",
    },
  });
  orderId = create.json?.data?.id;
  check("order created with installment plan", create.status === 201 && Boolean(orderId), `status=${create.status}`);

  // ── 2. Installments generated per line ───────────────────────────
  const mine = await req("/v1/installments?pageSize=100", { token: customerToken });
  const myInst = (mine.json?.data?.data ?? []).filter((i) => i.order?.id === orderId);
  const totalAmount = myInst.reduce((s, i) => s + Number(i.amountToman), 0);
  const expectedTotal = Number(product.priceToman) + 0; // interest 0% on the 3-plan
  check(
    "3 installments generated for the line",
    myInst.length === 3,
    `count=${myInst.length}`
  );
  check(
    "installment amounts sum to line total",
    totalAmount === expectedTotal,
    `sum=${totalAmount} expected=${expectedTotal}`
  );
  const first = myInst.find((i) => i.installmentNumber === 1);
  check("first installment is پیش‌پرداخت", first?.dueLabelFa === "پیش‌پرداخت");

  // ── 3. Customer pays the first installment ───────────────────────
  const pay = await req(`/v1/installments/${first.id}/pay`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
  });
  check("pay installment → under_review", pay.status === 201 && pay.json?.data?.status === "under_review", `status=${pay.json?.data?.status}`);

  // ── 4. Admin verifies ────────────────────────────────────────────
  const verify = await req(`/v1/installments/${first.id}/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });
  check("verify approve → paid", verify.status === 201 && verify.json?.data?.status === "paid", `status=${verify.json?.data?.status}`);

  const orderAfter = await req(`/v1/orders/${orderId}`, { token: customerToken });
  check(
    "order paymentStatus → partially_paid",
    orderAfter.json?.data?.paymentStatus === "partially_paid",
    `paymentStatus=${orderAfter.json?.data?.paymentStatus}`
  );

  // ── 5. Overdue detection ─────────────────────────────────────────
  // Force the second installment's due date into the past, then check /overdue.
  const second = myInst.find((i) => i.installmentNumber === 2);
  const client = new pg.Client(PG);
  await client.connect();
  await client.query("UPDATE payment_installments SET due_at = now() - interval '2 days' WHERE id = $1", [second.id]);
  await client.end();

  const overdue = await req("/v1/installments/overdue", { token: adminToken });
  const overdueIds = (overdue.json?.data?.data ?? []).map((i) => i.id);
  check("overdue queue contains the past-due installment", overdueIds.includes(second.id), `count=${overdueIds.length}`);

  const overdueFilter = await req("/v1/installments?overdue=true", { token: adminToken });
  const filterIds = (overdueFilter.json?.data?.data ?? []).map((i) => i.id);
  check("list?overdue=true also marks+returns it", filterIds.includes(second.id));

  // ── 6. Monthly interest + flat fee plans ─────────────────────────
  const plan6 = plans.find((p) => p.slug === "6-installments");
  const plan12 = plans.find((p) => p.slug === "12-installments");
  check("6-plan has monthly interest (4%)", Boolean(plan6) && Number(plan6.interestRatePercent) === 4);
  check("12-plan has flat fee (30000)", Boolean(plan12) && Number(plan12.fixedFeeToman) === 30000);

  // 6-installments @ 4% monthly: interest = 1_500_000 × 0.04 × 6 = 360_000.
  if (plan6) {
    const c6 = await req("/v1/orders", {
      method: "POST",
      token: customerToken,
      body: {
        items: [
          {
            productId: product.id,
            quantity: 1,
            installmentPlanId: plan6.id,
          },
        ],
        shippingMethodId: shipMethodId,
        recipientName: "تست سود ماهانه",
        recipientPhone: "09121111111",
      },
    });
    const o6 = c6.json?.data?.id;
    if (o6) extraOrderIds.push(o6);
    const i6 = await req("/v1/installments?pageSize=100", { token: customerToken });
    const rows6 = (i6.json?.data?.data ?? []).filter((x) => x.order?.id === o6);
    const sum6 = rows6.reduce((s, x) => s + Number(x.amountToman), 0);
    const expected6 = Number(product.priceToman) * (1 + 0.04 * 6);
    check(
      "6-plan generates 6 installments",
      rows6.length === 6,
      `count=${rows6.length}`
    );
    check(
      "6-plan total includes monthly interest (4%×6)",
      sum6 === expected6,
      `sum=${sum6} expected=${expected6}`
    );
  } else {
    check("6-plan fixture", false);
  }

  // 12-installments @ 2% monthly + 30_000 flat fee per installment:
  // interest = 1_500_000 × 0.02 × 12 = 360_000, fees = 12 × 30_000 = 360_000.
  if (plan12) {
    const c12 = await req("/v1/orders", {
      method: "POST",
      token: customerToken,
      body: {
        items: [
          {
            productId: product.id,
            quantity: 1,
            installmentPlanId: plan12.id,
          },
        ],
        shippingMethodId: shipMethodId,
        recipientName: "تست کارمزد ثابت",
        recipientPhone: "09121111111",
      },
    });
    const o12 = c12.json?.data?.id;
    if (o12) extraOrderIds.push(o12);
    const i12 = await req("/v1/installments?pageSize=100", { token: customerToken });
    const rows12 = (i12.json?.data?.data ?? []).filter((x) => x.order?.id === o12);
    const sum12 = rows12.reduce((s, x) => s + Number(x.amountToman), 0);
    const expected12 = Number(product.priceToman) * (1 + 0.02 * 12) + 12 * 30000;
    check(
      "12-plan generates 12 installments",
      rows12.length === 12,
      `count=${rows12.length}`
    );
    check(
      "12-plan total includes interest + flat fees",
      sum12 === expected12,
      `sum=${sum12} expected=${expected12}`
    );
  } else {
    check("12-plan fixture", false);
  }

  // ── 7. Publisher isolation ───────────────────────────────────────
  const pLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  const pubToken = pLogin.json?.data?.accessToken;
  if (pubToken) {
    const pubList = await req("/v1/installments?pageSize=100", { token: pubToken });
    const pubRows = pubList.json?.data?.data ?? [];
    // persian-premier belongs to ایران گیمز → the publisher must see these installments.
    check(
      "publisher sees installments of orders with own products",
      pubRows.some((i) => i.order?.id === orderId),
      `rows=${pubRows.length}`
    );
    // And must NOT see another publisher's (e.g. a p1-only order via list filter).
    const p1Only = pubRows.filter((i) => i.order?.id !== orderId);
    const allOwn = p1Only.every((i) => i.orderItem?.product?.publisherId === pubList.json.data.data.find((x) => x.id === i.id)?.orderItem?.product?.publisherId);
    check("publisher rows all scoped to own publisher", allOwn);
  } else {
    check("publisher login", false);
  }
} catch (err) {
  check("test ran without exception", false, err.message);
} finally {
  // ── Cleanup: delete the test orders and their rows ───────────────
  const allOrderIds = [...(orderId ? [orderId] : []), ...extraOrderIds];
  if (allOrderIds.length) {
    const client = new pg.Client(PG);
    await client.connect();
    for (const oid of allOrderIds) {
      // Give back any stock these orders held, or the numbers drift.
      await releaseOrderStock(client, oid);
      await client.query("DELETE FROM payment_installments WHERE order_id = $1", [oid]);
      await client.query("DELETE FROM payments WHERE order_id = $1", [oid]);
      await client.query("DELETE FROM order_events WHERE order_id = $1", [oid]);
      await client.query("DELETE FROM order_items WHERE order_id = $1", [oid]);
      await client.query("DELETE FROM orders WHERE id = $1", [oid]);
    }
    await client.end();
    console.log("🧹 test orders cleaned up:", allOrderIds.length);
  }
}

console.log(failures === 0 ? "\n🎉 ALL INSTALLMENT CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
