/**
 * End-to-end test: publishers see the card-to-card receipts of orders that
 * contain their own products and can approve/reject them — but only those.
 * Isolation is enforced server-side (not in the UI).
 *
 * Scenario:
 *   1. Customer orders an iran-games product (rummikub) → uploads receipt.
 *   2. Publisher (ایران گیمز) sees it in /orders/receipts/pending and approves.
 *   3. Customer orders a board-game-hub product (kingdomino) → uploads receipt.
 *   4. Publisher (ایران گیمز) must NOT see it, and verify → 403.
 * Cleans up after itself.
 */
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api/v1";

let passed = 0;
let failed = 0;
let adminToken = null;
let customerToken = null;
let publisherToken = null;
const createdOrderIds = [];

function ok(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

async function api(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const hasBody = body !== undefined;
  if (hasBody) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text };
}

const RECEIPT_URL = "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80";

/** The direct-DB cleanup needs DATABASE_URL, which Prisma Client never loads itself. */
function readDatabaseUrl() {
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
  return process.env.DATABASE_URL;
}
const DB_URL = readDatabaseUrl();

async function main() {
  const login = await api("/auth/login", { method: "POST", body: { phone: "09120000000", password: "Onito-Admin-1234" } });
  adminToken = login.json?.data?.accessToken;
  ok("admin login", (login.status === 200 || login.status === 201) && !!adminToken, `status=${login.status}`);

  const cust = await api("/auth/login", { method: "POST", body: { phone: "09121111111", password: "Demo-1234" } });
  customerToken = cust.json?.data?.accessToken;
  ok("customer login", (cust.status === 200 || cust.status === 201) && !!customerToken, `status=${cust.status}`);

  const pub = await api("/auth/login", { method: "POST", body: { phone: "09130000000", password: "Demo-1234" } });
  publisherToken = pub.json?.data?.accessToken;
  ok("publisher login (ایران گیمز)", (pub.status === 200 || pub.status === 201) && !!publisherToken, `status=${pub.status}`);

  // Products: rummikub → iran-games (publisher's own), kingdomino → board-game-hub.
  const prods = await api("/products?pageSize=100", { token: adminToken });
  const list = prods.json?.data?.data ?? [];
  const rummikub = list.find((p) => p.slug === "rummikub");
  const kingdomino = list.find((p) => p.slug === "kingdomino");
  ok("rummikub (iran-games) found", !!rummikub);
  ok("kingdomino (board-game-hub) found", !!kingdomino);

  // POST /orders REQUIRES a shipping method (the fee is priced server-side).
  // Without it every order below answers 400 and the receipt calls all follow
  // `/orders/undefined/...` into 500s — pick the free method.
  const methodsRes = await api("/shipping/methods/public");
  const methodList = methodsRes.json?.data ?? [];
  const freeMethod =
    methodList.find((m) => m.pricingMode === "free") ?? methodList[0];
  const shippingMethodId = freeMethod?.id;
  ok("shipping method available", !!shippingMethodId, `mode=${freeMethod?.pricingMode}`);

  async function makeOrder(product, name) {
    const res = await api("/orders", {
      method: "POST",
      token: customerToken,
      body: {
        items: [{ productId: product.id, quantity: 1 }],
        shippingMethodId,
        recipientName: name,
        recipientPhone: "09121111111",
      },
    });
    const id = res.json?.data?.id;
    if (id) createdOrderIds.push(id);
    return { status: res.status, id };
  }

  // ── Own product (rummikub): full verify flow ────────────────────────────
  const own = await makeOrder(rummikub, "رسید محصول خود ناشر");
  ok("own-product order created", own.status === 201 && !!own.id, `status=${own.status}`);

  const up = await api(`/orders/${own.id}/receipt`, { method: "POST", token: customerToken, body: { receiptImageUrl: RECEIPT_URL } });
  ok("receipt uploaded", up.status === 201, `status=${up.status}`);

  const pending = await api("/orders/receipts/pending?pageSize=100", { token: publisherToken });
  const pendingRows = pending.json?.data?.data ?? [];
  ok("publisher sees own receipt in pending queue", pendingRows.some((o) => o.id === own.id), `count=${pendingRows.length}`);

  const verifyOwn = await api(`/orders/${own.id}/receipt/verify`, { method: "POST", token: publisherToken, body: { action: "approve" } });
  ok("publisher approves own receipt", verifyOwn.status === 201 && verifyOwn.json?.data?.paymentStatus === "verified_paid", `status=${verifyOwn.status}`);

  const ownAfter = await api(`/orders/${own.id}`, { token: adminToken });
  ok("order moved to processing", ownAfter.json?.data?.orderStatus === "processing", `orderStatus=${ownAfter.json?.data?.orderStatus}`);

  // ── Other publisher's product (kingdomino): must be hidden + 403 ─────────
  const other = await makeOrder(kingdomino, "رسید محصول ناشر دیگر");
  ok("other-publisher order created", other.status === 201 && !!other.id, `status=${other.status}`);

  const up2 = await api(`/orders/${other.id}/receipt`, { method: "POST", token: customerToken, body: { receiptImageUrl: RECEIPT_URL } });
  ok("other receipt uploaded", up2.status === 201, `status=${up2.status}`);

  const pending2 = await api("/orders/receipts/pending?pageSize=100", { token: publisherToken });
  ok("publisher does NOT see other publisher's receipt", !(pending2.json?.data?.data ?? []).some((o) => o.id === other.id));

  const verifyOther = await api(`/orders/${other.id}/receipt/verify`, { method: "POST", token: publisherToken, body: { action: "approve" } });
  ok("publisher cannot verify other's receipt (403)", verifyOther.status === 403, `status=${verifyOther.status}`);

  // ── Reject path on a fresh own order ────────────────────────────────────
  const rej = await makeOrder(rummikub, "رسید ردشونده");
  ok("reject-test order created", rej.status === 201 && !!rej.id, `status=${rej.status}`);
  await api(`/orders/${rej.id}/receipt`, { method: "POST", token: customerToken, body: { receiptImageUrl: RECEIPT_URL } });
  const rejectRes = await api(`/orders/${rej.id}/receipt/verify`, { method: "POST", token: publisherToken, body: { action: "reject", reason: "رسید نامشخص است" } });
  ok("publisher rejects own receipt", rejectRes.status === 201 && rejectRes.json?.data?.paymentStatus === "rejected", `status=${rejectRes.status}`);

  // ── Cleanup ──────────────────────────────────────────────────────────────
  const { PrismaClient } = await import("@prisma/client");
  // Prisma Client does not load apps/backend/.env on its own.
  const prisma = new PrismaClient(
    DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
  );
  for (const id of createdOrderIds) {
    await prisma.shipment.deleteMany({ where: { orderId: id } });
    await prisma.orderItem.deleteMany({ where: { orderId: id } });
    await prisma.orderEvent.deleteMany({ where: { orderId: id } });
    await prisma.payment.deleteMany({ where: { orderId: id } });
    await prisma.paymentInstallment.deleteMany({ where: { orderId: id } });
    await prisma.order.delete({ where: { id } });
  }
  await prisma.$disconnect();
  console.log(`🧹 test orders cleaned up: ${createdOrderIds.length}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
