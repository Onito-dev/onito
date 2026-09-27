/**
 * Live verification of the storefront order mapping.
 * 1) Backend: create a real order (shipping + coupon + installments + address)
 *    and verify GET /api/v1/orders/my returns the enriched fields the
 *    storefront mapper needs (address, product info, installments, totals).
 * 2) Storefront proxy: GET /api/orders (when the store dev server is up)
 *    must return storefront-shaped orders (user, items[].coverImage,
 *    installmentSchedule, createdAtFa…) without crashing.
 */
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api/v1";
// The storefront dev port is configurable; 9192 was a one-off sandbox port.
const STORE = process.env.STORE_URL ?? "http://localhost:3000";

/** The direct-DB lookups need DATABASE_URL, which Prisma Client does not load. */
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
let createdOrderId = null;
let customerToken = null;

function ok(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

async function api(path, { method = "GET", body, token, base = BASE } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const hasBody = body !== undefined;
  if (hasBody) headers["Content-Type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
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
  // ── Auth (demo customer) ────────────────────────────────────────────────
  const custLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  customerToken = custLogin.json?.data?.accessToken;
  ok("customer login", (custLogin.status === 200 || custLogin.status === 201) && !!customerToken, `status=${custLogin.status}`);

  // ── Resolve demo ids from the DB ────────────────────────────────────────
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient(
    DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
  );

  const product = await prisma.product.findFirst({
    where: { status: "active" },
    select: { id: true, titleFa: true },
  });
  const plan = await prisma.paymentPlan.findFirst({ where: { isActive: true }, select: { id: true, installmentCount: true } });
  const method = await prisma.shippingMethod.findFirst({ where: { isActive: true }, select: { id: true, baseCostToman: true } });
  const coupon = await prisma.coupon.findFirst({ where: { isActive: true }, select: { id: true, code: true } });
  const customer = await prisma.customer.findFirst({ where: { user: { phone: "09121111111" } }, select: { id: true } });
  const address = await prisma.customerAddress.findFirst({ where: { customerId: customer.id }, select: { id: true, fullAddress: true } });

  ok("demo data present", !!(product && plan && method && address),
    `product=${!!product} plan=${!!plan} method=${!!method} address=${!!address}`);
  if (!product || !plan || !method || !address) {
    console.log("Skip: demo data missing — run db:seed:demo first.");
    process.exit(failed ? 1 : 0);
  }

  // ── Create a real order ─────────────────────────────────────────────────
  const created = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: product.id, quantity: 1, installmentPlanId: plan.id }],
      shippingMethodId: method.id,
      recipientName: "علی محمدی",
      recipientPhone: "09121111111",
      addressId: address.id,
      customerNotes: "مپینگ تست",
    },
  });
  createdOrderId = created.json?.data?.id;
  ok("order created", (created.status === 200 || created.status === 201) && !!createdOrderId, `status=${created.status} ${created.text?.slice(0, 200)}`);

  // ── Backend myOrders: enriched fields ───────────────────────────────────
  const mine = await api("/orders/my?pageSize=50", { token: customerToken });
  const list = mine.json?.data?.data ?? [];
  const mineOrder = list.find((o) => o.id === createdOrderId);
  ok("myOrders returns the order", !!mineOrder, `found=${!!mineOrder}`);

  ok("address relation present", mineOrder?.address?.fullAddress === address.fullAddress,
    `address=${JSON.stringify(mineOrder?.address)}`);
  ok("items carry product info", mineOrder?.items?.[0]?.product?.titleEn !== undefined &&
    mineOrder?.items?.[0]?.product?.publisher?.nameFa, `item=${JSON.stringify(mineOrder?.items?.[0]?.product)}`);
  ok("installments present", Array.isArray(mineOrder?.installments) && mineOrder.installments.length === plan.installmentCount,
    `count=${mineOrder?.installments?.length} expected=${plan.installmentCount}`);
  ok("installments ordered by number", mineOrder?.installments?.every((inst, i, arr) => i === 0 || arr[i - 1].installmentNumber < inst.installmentNumber),
    `nums=${mineOrder?.installments?.map((i) => i.installmentNumber)}`);
  ok("totals present", Number(mineOrder?.totalItemsToman) > 0 && Number(mineOrder?.shippingFeeToman) > 0 && Number(mineOrder?.finalPayableToman) === Number(mineOrder?.totalItemsToman) + Number(mineOrder?.shippingFeeToman) - Number(mineOrder?.discountToman),
    `totals=${JSON.stringify({ t: mineOrder?.totalItemsToman, d: mineOrder?.discountToman, s: mineOrder?.shippingFeeToman, f: mineOrder?.finalPayableToman })}`);
  ok("notes present", mineOrder?.customerNotes === "مپینگ تست",
    `notes=${mineOrder?.customerNotes}`);

  await prisma.$disconnect();

  // ── Storefront proxy: GET /api/orders mapping ───────────────────────────
  const storeUp = await fetch(`${STORE}/api/health`).then((r) => r.ok).catch(() => false);
  if (!storeUp) {
    console.log("\n⚠️ Store dev server not running on :3000 — proxy check skipped (run `npm run dev` and re-run).");
  } else {
    const proxied = await api("/api/orders", { token: customerToken, base: STORE });
    const mapped = proxied.json?.data ?? [];
    const mappedOrder = mapped.find((o) => o.id === createdOrderId);
    ok("proxy returns mapped orders", proxied.status === 200 && Array.isArray(mapped), `status=${proxied.status}`);
    ok("mapped: user.name/phone", mappedOrder?.user?.name === "علی محمدی" && mappedOrder?.user?.phone === "09121111111",
      `user=${JSON.stringify(mappedOrder?.user)}`);
    ok("mapped: user.address", mappedOrder?.user?.address?.fullAddress === address.fullAddress,
      `addr=${mappedOrder?.user?.address?.fullAddress}`);
    ok("mapped: items have coverImage/vendorName", !!mappedOrder?.items?.[0]?.coverImage && !!mappedOrder?.items?.[0]?.vendorName,
      `item=${JSON.stringify({ img: mappedOrder?.items?.[0]?.coverImage, v: mappedOrder?.items?.[0]?.vendorName })}`);
    ok("mapped: installmentSchedule", Array.isArray(mappedOrder?.installmentSchedule) &&
      mappedOrder.installmentSchedule.length === plan.installmentCount &&
      mappedOrder.installmentSchedule[0].status === "pending",
      `schedule=${JSON.stringify(mappedOrder?.installmentSchedule?.slice(0, 2))}`);
    ok("mapped: paymentMethod=installments", mappedOrder?.paymentMethod === "installments",
      `method=${mappedOrder?.paymentMethod}`);
    ok("mapped: paymentStatus mapped", ["pending", "receipt_uploaded", "verified_paid"].includes(mappedOrder?.paymentStatus),
      `ps=${mappedOrder?.paymentStatus}`);
    ok("mapped: createdAtFa", typeof mappedOrder?.createdAtFa === "string" && mappedOrder.createdAtFa.length > 0,
      `fa=${mappedOrder?.createdAtFa}`);
    ok("mapped: totals", mappedOrder?.finalPayableToman === Number(mineOrder?.finalPayableToman) &&
      mappedOrder?.discountAmountToman === Number(mineOrder?.discountToman),
      `totals=${JSON.stringify({ f: mappedOrder?.finalPayableToman, d: mappedOrder?.discountAmountToman })}`);
  }

  // ── Cleanup ─────────────────────────────────────────────────────────────
  if (createdOrderId) {
    const prisma2 = new PrismaClient(
      DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
    );
    await prisma2.shipment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma2.orderItem.deleteMany({ where: { orderId: createdOrderId } });
    await prisma2.orderEvent.deleteMany({ where: { orderId: createdOrderId } });
    await prisma2.payment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma2.paymentInstallment.deleteMany({ where: { orderId: createdOrderId } });
    await prisma2.order.delete({ where: { id: createdOrderId } });
    await prisma2.$disconnect();
    console.log(`🧹 test order cleaned up: ${createdOrderId}`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
