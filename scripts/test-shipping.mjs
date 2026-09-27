/**
 * End-to-end test for the shipping module (/api/v1/shipping).
 * Covers: methods CRUD, public checkout list, shipment created at order time
 * with server-side fee, tracking + status progression syncing the order,
 * and publisher isolation. Cleans up after itself.
 */
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api/v1";

/** The direct-DB cleanup needs DATABASE_URL, which Prisma Client does not load. */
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

let passed = 0;
let failed = 0;
let adminToken = null;
let customerToken = null;
let publisherToken = null;
let createdOrderId = null;
let createdShipmentId = null;
let createdMethodId = null;
let customerAddressId = null;
let productId = null;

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

async function main() {
  // ── Auth ────────────────────────────────────────────────────────────────
  const login = await api("/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  adminToken = login.json?.data?.accessToken;
  ok("admin login", (login.status === 200 || login.status === 201) && !!adminToken, `status=${login.status}`);

  const custLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  customerToken = custLogin.json?.data?.accessToken;
  ok("customer login", (custLogin.status === 200 || custLogin.status === 201) && !!customerToken, `status=${custLogin.status}`);

  const pubLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  publisherToken = pubLogin.json?.data?.accessToken;
  ok("publisher login", (pubLogin.status === 200 || pubLogin.status === 201) && !!publisherToken, `status=${pubLogin.status}`);

  // ── Methods: admin list ─────────────────────────────────────────────────
  const methods = await api("/shipping/methods?pageSize=100", { token: adminToken });
  const methodList = methods.json?.data?.data ?? [];
  ok("methods list", methods.status === 200 && Array.isArray(methodList), `status=${methods.status}`);
  ok(
    "seed methods present",
    methodList.some((m) => m.pricingMode === "fixed" && Number(m.baseCostToman) === 80000) &&
      methodList.some((m) => m.pricingMode === "free") &&
      methodList.some((m) => m.pricingMode === "recipient_pays")
  );

  // ── Public list (no auth) — only active ─────────────────────────────────
  const pub = await api("/shipping/methods/public");
  ok("public methods no auth", pub.status === 200, `status=${pub.status}`);
  ok(
    "public returns active only",
    Array.isArray(pub.json?.data) &&
      pub.json.data.length > 0 &&
      pub.json.data.every((m) => m.isActive === true)
  );

  // ── Create method ───────────────────────────────────────────────────────
  const created = await api("/shipping/methods", {
    method: "POST",
    token: adminToken,
    body: { nameFa: "ارسال اکسپرس", carrier: "اسنپ باکس", baseCostToman: 150000 },
  });
  ok("create method", created.status === 201 && !!created.json?.data?.id, `status=${created.status}`);
  createdMethodId = created.json?.data?.id;

  // ── Update method ───────────────────────────────────────────────────────
  const updated = await api(`/shipping/methods/${createdMethodId}`, {
    method: "PATCH",
    token: adminToken,
    body: { baseCostToman: 140000 },
  });
  ok("update method", updated.status === 200 && Number(updated.json?.data?.baseCostToman) === 140000, `status=${updated.status}`);

  // ── Delete method (soft) ────────────────────────────────────────────────
  const removed = await api(`/shipping/methods/${createdMethodId}`, { method: "DELETE", token: adminToken });
  ok("delete method (soft)", removed.status === 200 && removed.json?.data?.isActive === false, `status=${removed.status}`);
  const pubAfterDelete = await api("/shipping/methods/public");
  ok(
    "deleted method leaves public list",
    !(pubAfterDelete.json?.data ?? []).some((m) => m.id === createdMethodId)
  );

  // ── Validation: empty name rejected ─────────────────────────────────────
  const bad = await api("/shipping/methods", {
    method: "POST",
    token: adminToken,
    body: { nameFa: "", baseCostToman: 1000 },
  });
  ok("empty name rejected 400", bad.status === 400, `status=${bad.status}`);

  // ── Pick a product + customer address for the test order ────────────────
  const products = await api("/products?pageSize=100", { token: adminToken });
  const product = (products.json?.data?.data ?? []).find((p) => p.status === "active");
  ok("product found", !!product);
  productId = product?.id;

  const me = await api("/me", { token: customerToken });
  ok("customer /me", me.status === 200, `status=${me.status}`);

  // ── Create order WITH shippingMethodId (fee must come from the server) ──
  // Pricing MODE is the stable contract — the seed names this method
  // "پست پیشتاز — مبلغ ثابت", so matching the old display name found nothing.
  const postMethod =
    methodList.find((m) => m.pricingMode === "fixed" && Number(m.baseCostToman) === 80000) ??
    methodList.find((m) => m.pricingMode === "fixed");
  if (!postMethod) throw new Error("no fixed-fee shipping method in the seed");
  const orderRes = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId, quantity: 1 }],
      shippingMethodId: postMethod.id,
      shippingFeeToman: 0, // client-sent fee must be IGNORED
      recipientName: "علی محمدی",
      recipientPhone: "09121111111",
    },
  });
  ok("create order with shipping method", orderRes.status === 201 && !!orderRes.json?.data?.id, `status=${orderRes.status}`);
  createdOrderId = orderRes.json?.data?.id;
  ok(
    `server-side shipping fee applied (${Number(postMethod.baseCostToman)})`,
    Number(orderRes.json?.data?.shippingFeeToman) === Number(postMethod.baseCostToman),
    `got ${orderRes.json?.data?.shippingFeeToman}`
  );
  ok("shipment created with order", !!orderRes.json?.data?.shipment?.id, JSON.stringify(orderRes.json?.data?.shipment ?? null));
  createdShipmentId = orderRes.json?.data?.shipment?.id;

  // ── Shipments list (admin sees all incl. seed ones) ─────────────────────
  const shipments = await api("/shipping/shipments?pageSize=100", { token: adminToken });
  const shipmentList = shipments.json?.data?.data ?? [];
  ok("shipments list", shipments.status === 200 && shipmentList.length >= 1, `status=${shipments.status}`);
  ok(
    "test shipment in list",
    shipmentList.some((s) => s.id === createdShipmentId && s.order?.orderNumber)
  );

  // ── Shipment detail ─────────────────────────────────────────────────────
  const detail = await api(`/shipping/shipments/${createdShipmentId}`, { token: adminToken });
  ok("shipment detail", detail.status === 200 && detail.json?.data?.order?.id === createdOrderId, `status=${detail.status}`);
  ok(
    "method resolved on detail",
    detail.json?.data?.method?.id === postMethod.id
  );

  // ── Update shipment: tracking + shipped (order status syncs) ────────────
  const shipUpdate = await api(`/shipping/shipments/${createdShipmentId}`, {
    method: "PATCH",
    token: adminToken,
    body: { trackingNumber: "TRK-E2E-777", status: "shipped" },
  });
  ok("shipment -> shipped", shipUpdate.status === 200 && shipUpdate.json?.data?.status === "shipped", `status=${shipUpdate.status}`);
  ok("tracking saved", shipUpdate.json?.data?.trackingNumber === "TRK-E2E-777");
  ok("shippedAt stamped", !!shipUpdate.json?.data?.shippedAt);

  const orderAfterShip = await api(`/orders/${createdOrderId}`, { token: adminToken });
  ok(
    "order status synced to shipped",
    orderAfterShip.json?.data?.orderStatus === "shipped",
    `got ${orderAfterShip.json?.data?.orderStatus}`
  );

  // ── Same status rejected ────────────────────────────────────────────────
  const same = await api(`/shipping/shipments/${createdShipmentId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "shipped" },
  });
  ok("same status rejected 400", same.status === 400, `status=${same.status}`);

  // ── Deliver ─────────────────────────────────────────────────────────────
  const delivered = await api(`/shipping/shipments/${createdShipmentId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "delivered" },
  });
  ok("shipment -> delivered", delivered.status === 200 && delivered.json?.data?.deliveredAt, `status=${delivered.status}`);
  const orderAfterDeliver = await api(`/orders/${createdOrderId}`, { token: adminToken });
  ok("order status synced to delivered", orderAfterDeliver.json?.data?.orderStatus === "delivered", `got ${orderAfterDeliver.json?.data?.orderStatus}`);

  // ── Publisher isolation ─────────────────────────────────────────────────
  // Publisher (ایران گیمز) must see only shipments of orders containing its
  // own products — the seed has exactly one (ON-1004, persian-premier).
  const pubShipments = await api("/shipping/shipments?pageSize=100", { token: publisherToken });
  const pubList = pubShipments.json?.data?.data ?? [];
  ok("publisher sees only own shipments", pubShipments.status === 200 && pubList.length >= 1, `status=${pubShipments.status}`);
  ok(
    "test order (kingdomino, other publisher) hidden from publisher",
    !pubList.some((s) => s.id === createdShipmentId)
  );

  const pubDetail = await api(`/shipping/shipments/${createdShipmentId}`, { token: publisherToken });
  ok("publisher cannot open other's shipment (403)", pubDetail.status === 403, `status=${pubDetail.status}`);

  const pubCreate = await api("/shipping/methods", {
    method: "POST",
    token: publisherToken,
    body: { nameFa: "hack", baseCostToman: 0 },
  });
  ok("publisher cannot create method (403)", pubCreate.status === 403, `status=${pubCreate.status}`);

  // ── No auth guards ──────────────────────────────────────────────────────
  const anon = await api("/shipping/methods");
  ok("methods require auth (401)", anon.status === 401, `status=${anon.status}`);
  const anonShip = await api("/shipping/shipments");
  ok("shipments require auth (401)", anonShip.status === 401, `status=${anonShip.status}`);

  // ── Cleanup (no DELETE endpoint on orders — remove via Prisma) ──────────
  if (createdOrderId) {
    const { PrismaClient } = await import("@prisma/client");
    // Prisma Client never loads apps/backend/.env by itself.
    const prisma = new PrismaClient(
      DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
    );
    await prisma.shipment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma.orderItem.deleteMany({ where: { orderId: createdOrderId } });
    await prisma.orderEvent.deleteMany({ where: { orderId: createdOrderId } });
    await prisma.payment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma.paymentInstallment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma.order.delete({ where: { id: createdOrderId } });
    await prisma.$disconnect();
    console.log(`🧹 test order cleaned up: ${createdOrderId}`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
