/**
 * End-to-end test for the notifications module (/api/v1/notifications).
 * Verifies the module itself (list / unread-count / markRead / read-all,
 * own-only isolation) AND the event wiring: new order → publisher,
 * receipt upload → publisher, receipt verify → customer, shipment shipped →
 * customer, payment refund → customer. Cleans up after itself.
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
let customerUserId = null;
let publisherUserId = null;
let createdOrderId = null;
let createdShipmentId = null;
let createdPaymentId = null;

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
  const custMe = await api("/me", { token: customerToken });
  customerUserId = custMe.json?.data?.user?.id;
  ok("customer login", (custLogin.status === 200 || custLogin.status === 201) && !!customerUserId, `status=${custLogin.status}`);

  const pubLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  publisherToken = pubLogin.json?.data?.accessToken;
  const pubMe = await api("/me", { token: publisherToken });
  publisherUserId = pubMe.json?.data?.user?.id;
  ok("publisher login", (pubLogin.status === 200 || pubLogin.status === 201) && !!publisherUserId, `status=${pubLogin.status}`);

  // ── Sanity: endpoint works (list may already hold rows from other tests) ─
  const adminN = await api("/notifications", { token: adminToken });
  ok("admin notifications list", adminN.status === 200, `status=${adminN.status}`);

  // ── 1. New order → publishers of the order's products (ایران گیمز) ──────
  const products = await api("/products?pageSize=100", { token: adminToken });
  const product = (products.json?.data?.data ?? []).find((p) => p.slug === "rummikub");
  ok("rummikub found (iran-games product)", !!product);

  const methods = await api("/shipping/methods?pageSize=100", { token: adminToken });
  // Match the pricing MODE: the seed calls it "پست پیشتاز — مبلغ ثابت".
  const postMethod =
    (methods.json?.data?.data ?? []).find((m) => m.pricingMode === "fixed") ??
    (methods.json?.data?.data ?? [])[0];
  ok("a shipping method is available", !!postMethod, `name=${postMethod?.nameFa}`);

  const orderRes = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: product.id, quantity: 1 }],
      shippingMethodId: postMethod.id,
      recipientName: "علی محمدی",
      recipientPhone: "09121111111",
    },
  });
  ok("order created", orderRes.status === 201 && !!orderRes.json?.data?.id, `status=${orderRes.status}`);
  createdOrderId = orderRes.json?.data?.id;
  createdShipmentId = orderRes.json?.data?.shipment?.id;

  // Publisher should now have a "new_order" notification.
  const pubAfterOrder = await api("/notifications", { token: publisherToken });
  const pubOrderList = pubAfterOrder.json?.data?.data ?? [];
  ok(
    "publisher got new_order notification",
    pubOrderList.some((n) => n.type === "new_order" && n.titleFa === "سفارش جدید"),
    JSON.stringify(pubOrderList.map((n) => n.type))
  );

  // Customer must NOT have it (isolation).
  const custAfterOrder = await api("/notifications", { token: customerToken });
  ok(
    "customer does not see publisher notification",
    !(custAfterOrder.json?.data?.data ?? []).some((n) => n.type === "new_order")
  );

  // ── 2. Receipt upload → publisher "receipt_uploaded" ─────────────────────
  const upload = await api(`/orders/${createdOrderId}/receipt`, {
    method: "POST",
    token: customerToken,
    body: { receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
  });
  ok("receipt uploaded", upload.status === 201, `status=${upload.status}`);

  const pubAfterReceipt = await api("/notifications", { token: publisherToken });
  ok(
    "publisher got receipt_uploaded notification",
    (pubAfterReceipt.json?.data?.data ?? []).some((n) => n.type === "receipt_uploaded")
  );

  // ── 3. Receipt verify (approve) → customer "payment_approved" ────────────
  const verify = await api(`/orders/${createdOrderId}/receipt/verify`, {
    method: "POST",
    token: adminToken,
    body: { action: "approve" },
  });
  ok("receipt approved", verify.status === 201, `status=${verify.status}`);
  createdPaymentId = verify.json?.data?.verifiedPayments ? undefined : undefined;

  const custAfterVerify = await api("/notifications?pageSize=20", { token: customerToken });
  const custVerifyList = custAfterVerify.json?.data?.data ?? [];
  ok(
    "customer got payment_approved notification",
    custVerifyList.some((n) => n.type === "payment_approved"),
    JSON.stringify(custVerifyList.map((n) => n.type))
  );

  // ── 4. Unread count + markRead (own only) ────────────────────────────────
  const unread = await api("/notifications/unread-count", { token: customerToken });
  ok("customer unread count > 0", unread.json?.data?.count > 0, `count=${unread.json?.data?.count}`);

  const target = custVerifyList.find((n) => n.type === "payment_approved");
  const readRes = await api(`/notifications/${target.id}/read`, { method: "POST", token: customerToken });
  ok("markRead sets isRead", readRes.status === 201 && readRes.json?.data?.isRead === true, `status=${readRes.status}`);

  const unreadAfter = await api("/notifications/unread-count", { token: customerToken });
  ok("unread count decreased", unreadAfter.json?.data?.count === unread.json?.data?.count - 1, `count=${unreadAfter.json?.data?.count}`);

  // Isolation: publisher cannot read the customer's notification (404).
  const crossRead = await api(`/notifications/${target.id}/read`, { method: "POST", token: publisherToken });
  ok("publisher cannot read customer's notification (404)", crossRead.status === 404, `status=${crossRead.status}`);

  // ── 5. Shipment shipped → customer "order_shipped" ───────────────────────
  const ship = await api(`/shipping/shipments/${createdShipmentId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "shipped", trackingNumber: "TRK-NTF-1" },
  });
  ok("shipment shipped", ship.status === 200 && ship.json?.data?.status === "shipped", `status=${ship.status}`);

  const custAfterShip = await api("/notifications?pageSize=20", { token: customerToken });
  const shipNotif = (custAfterShip.json?.data?.data ?? []).find((n) => n.type === "order_shipped");
  ok(
    "customer got order_shipped notification with tracking",
    !!shipNotif && (shipNotif.bodyFa ?? "").includes("TRK-NTF-1"),
    shipNotif ? `body=${shipNotif.bodyFa}` : "missing"
  );

  // ── 6. Refund → customer "payment_refunded" ──────────────────────────────
  // Find the succeeded payment of this order and refund it.
  const orderDetail = await api(`/orders/${createdOrderId}`, { token: adminToken });
  const payment = (orderDetail.json?.data?.payments ?? []).find((p) => p.status === "succeeded");
  ok("succeeded payment found", !!payment);
  createdPaymentId = payment?.id;

  const refund = await api(`/payments/${createdPaymentId}/refund`, { method: "POST", token: adminToken });
  ok("payment refunded", refund.status === 201 && refund.json?.data?.status === "refunded", `status=${refund.status}`);

  const custAfterRefund = await api("/notifications?pageSize=20", { token: customerToken });
  ok(
    "customer got payment_refunded notification",
    (custAfterRefund.json?.data?.data ?? []).some((n) => n.type === "payment_refunded")
  );

  // ── 7. read-all ──────────────────────────────────────────────────────────
  const beforeAll = await api("/notifications/unread-count", { token: customerToken });
  const readAll = await api("/notifications/read-all", { method: "POST", token: customerToken });
  ok("read-all", readAll.status === 201 && readAll.json?.data?.count === beforeAll.json?.data?.count, `status=${readAll.status}`);
  const afterAll = await api("/notifications/unread-count", { token: customerToken });
  ok("unread count now 0", afterAll.json?.data?.count === 0, `count=${afterAll.json?.data?.count}`);

  // ── Auth guard ───────────────────────────────────────────────────────────
  const anon = await api("/notifications");
  ok("notifications require auth (401)", anon.status === 401, `status=${anon.status}`);

  // ── Cleanup (order + its notifications) ──────────────────────────────────
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient(
    DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
  );
  await prisma.notification.deleteMany({
    where: {
      OR: [
        { userId: customerUserId, entityId: createdOrderId },
        { userId: publisherUserId, entityId: createdOrderId },
      ],
    },
  });
  await prisma.shipment.deleteMany({ where: { orderId: createdOrderId } });
  await prisma.orderItem.deleteMany({ where: { orderId: createdOrderId } });
  await prisma.orderEvent.deleteMany({ where: { orderId: createdOrderId } });
  await prisma.payment.deleteMany({ where: { orderId: createdOrderId } });
  await prisma.paymentInstallment.deleteMany({ where: { orderId: createdOrderId } });
  await prisma.order.delete({ where: { id: createdOrderId } });
  await prisma.$disconnect();
  console.log(`🧹 test order + notifications cleaned up: ${createdOrderId}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
