/**
 * Live test for the four storefront-wiring tasks:
 *  1. Coupon validation: POST /api/coupons/validate (backend + storefront proxy)
 *     returns the SERVER discount and does NOT consume usage.
 *  2. Shipping methods: GET /api/shipping/methods/public (proxy, no auth);
 *     creating an order WITH shippingMethodId charges the method's fee and
 *     creates a shipment (displayed fee == charged fee).
 *  3. Installment payment: paying an installment via /api/installments/:id/pay
 *     sets the installment to under_review (receipt lands on the installment).
 *  4. Addresses: the CHECKOUT can create a delivery address itself (the profile
 *     page used to be the only place), and an order placed with that freshly
 *     created address is accepted and carries its recipient.
 *  5. Wallet: (verified by code review — the checkout no longer offers it).
 */
import { readFileSync } from "node:fs";

const BACKEND = "http://localhost:4000/api/v1";
// The storefront dev port (override with STORE_URL when running elsewhere).
const STORE = process.env.STORE_URL || "http://localhost:3000";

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
const createdOrderIds = [];
/** Wallet as it was before this run funded it — restored during cleanup. */
let walletBefore = null;

function ok(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

async function api(path, { method = "GET", body, token, base = BACKEND } = {}) {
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
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient(
    DB_URL ? { datasources: { db: { url: DB_URL } } } : {}
  );

  // ── Auth ───────────────────────────────────────────────────────────────
  const login = await api("/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  const token = login.json?.data?.accessToken;
  ok("customer login", !!token, `status=${login.status}`);

  const customer = await prisma.customer.findFirst({
    where: { user: { phone: "09121111111" } },
    select: { id: true },
  });
  const products = await prisma.product.findMany({
    where: { status: "active" },
    select: { id: true, titleFa: true, priceToman: true },
  });
  const kingdomino = products.find((p) => p.titleFa === "قلمروها") || products[0];
  const catan = products.find((p) => p.titleFa === "کاتان") || products[1];
  const plan = await prisma.paymentPlan.findFirst({
    where: { isActive: true },
    select: { id: true, installmentCount: true },
  });
  const methods = await prisma.shippingMethod.findMany({
    where: { isActive: true },
    orderBy: { baseCostToman: "asc" },
    select: { id: true, nameFa: true, baseCostToman: true },
  });
  const postMethod = methods.find((m) => m.nameFa === "پست پیشتاز") || methods[0];
  const welcome = await prisma.coupon.findUnique({
    where: { code: "WELCOME10" },
    select: { id: true, usageCount: true },
  });

  ok("demo data present", !!(customer && kingdomino && catan && plan && postMethod && welcome));

  // ── 0a) Installment plans reach the storefront ─────────────────────────
  // The plans endpoint is behind the backend AuthGuard, so the proxy MUST
  // forward the caller's token. When it did not, every plan picker silently
  // fell back to "cash only" and no installment order could be placed at all.
  const plansViaStore = await api("/api/payment-plans", { base: STORE, token });
  const storePlans = plansViaStore.json?.data ?? [];
  ok("installment plans are served through the storefront proxy",
    plansViaStore.status === 200 && storePlans.length > 0,
    `status=${plansViaStore.status} count=${storePlans.length}`);
  ok("the catalog contains real installment plans (not just cash)",
    storePlans.some((p) => p.installmentCount > 1),
    `counts=${storePlans.map((p) => p.installmentCount).join(",")}`);

  // ── 0) Delivery address from the checkout ──────────────────────────────
  // The same endpoint + payload the checkout's inline form posts.
  const newAddress = await api("/api/me/addresses", {
    method: "POST",
    token,
    base: STORE,
    body: {
      title: "آدرس تست تسویه",
      recipientName: "گیرنده تست",
      phone: "09120000009",
      province: "تهران",
      city: "تهران",
      postalCode: "1234567890",
      fullAddress: "تهران، خیابان تست، پلاک ۱۲",
      isDefault: false,
    },
  });
  const addressId = newAddress.json?.data?.id;
  ok("checkout can create an address (proxy)", (newAddress.status === 201 || newAddress.status === 200) && !!addressId,
    `status=${newAddress.status} ${newAddress.text?.slice(0, 140)}`);

  const listOwn = await api("/api/me/addresses", { token, base: STORE });
  ok("the new address is listed", (listOwn.json?.data ?? []).some((a) => a.id === addressId),
    `count=${(listOwn.json?.data ?? []).length}`);

  // ── 1) Coupon validation (backend) ─────────────────────────────────────
  const cart = [
    { productId: kingdomino.id, quantity: 1 },
    { productId: catan.id, quantity: 1 },
  ];
  const expected10 = Math.min(Math.round((Number(kingdomino.priceToman) + Number(catan.priceToman)) * 0.1), 200000);

  const val = await api("/coupons/validate", {
    method: "POST",
    token,
    body: { code: "WELCOME10", items: cart },
  });
  ok("validate WELCOME10 valid", val.status === 201 || val.status === 200, `status=${val.status} ${val.text?.slice(0, 120)}`);
  ok("validate returns server discount", val.json?.data?.valid === true && Number(val.json?.data?.discountToman) === expected10,
    `discount=${val.json?.data?.discountToman} expected=${expected10}`);

  // Through the STOREFRONT proxy: that is the path a user actually takes, and it
  // must surface the backend's Persian reason (not "Backend returned 400").
  const invalid = await api("/api/coupons/validate", {
    method: "POST",
    token,
    base: STORE,
    body: { code: "BOGUS123", items: cart },
  });
  const invalidMsg = invalid.json?.message || invalid.json?.error?.message || "";
  ok("invalid code rejected (400)", invalid.status === 400 && /نامعتبر/.test(invalidMsg),
    `status=${invalid.status} msg=${invalidMsg}`);

  const welcomeAfter = await prisma.coupon.findUnique({
    where: { code: "WELCOME10" },
    select: { usageCount: true },
  });
  ok("validate does NOT consume usage", welcomeAfter.usageCount === welcome.usageCount,
    `before=${welcome.usageCount} after=${welcomeAfter.usageCount}`);

  const fixed = await api("/coupons/validate", {
    method: "POST",
    token,
    body: { code: "FREE100", items: cart },
  });
  ok("validate FREE100 = 100000", Number(fixed.json?.data?.discountToman) === 100000,
    `discount=${fixed.json?.data?.discountToman}`);

  // ── 2) Shipping methods public (proxy, no auth) ────────────────────────
  const pub = await api("/api/shipping/methods/public", { base: STORE });
  const pubList = pub.json?.data ?? [];
  ok("public methods (no auth)", pub.status === 200 && Array.isArray(pubList) && pubList.length >= 2,
    `status=${pub.status} count=${pubList.length}`);
  ok("methods sorted cheapest first", pubList.length > 1 && Number(pubList[0].baseCostToman) <= Number(pubList[1].baseCostToman),
    `costs=${pubList.map((m) => m.baseCostToman)}`);
  ok("method has id + nameFa", !!pubList[0]?.id && !!pubList[0]?.nameFa);

  // ── 3) Order with shippingMethodId + coupon (via storefront proxy) ─────
  const created = await api("/api/orders", {
    method: "POST",
    base: STORE,
    token,
    body: {
      items: [
        { productId: kingdomino.id, quantity: 1 },
        { productId: catan.id, quantity: 1 },
      ],
      shippingMethodId: postMethod.id,
      couponCode: "WELCOME10",
      // Exactly what the checkout now sends after creating an address inline:
      // the id of that brand-new address (+ its recipient, not the account's).
      addressId,
      recipientName: "گیرنده تست",
      recipientPhone: "09120000009",
    },
  });
  const orderId = created.json?.data?.id;
  createdOrderIds.push(orderId);
  ok("order created via proxy", !!orderId, `status=${created.status} ${created.text?.slice(0, 160)}`);

  const dbOrder = await prisma.order.findUnique({
    where: { id: orderId },
    include: { shipments: true },
  });
  ok("server charged the method fee", dbOrder && Number(dbOrder.shippingFeeToman) === Number(postMethod.baseCostToman),
    `fee=${dbOrder?.shippingFeeToman} expected=${postMethod.baseCostToman}`);
  ok("server applied WELCOME10 (10%, capped 200k)", dbOrder && Number(dbOrder.discountToman) === expected10,
    `discount=${dbOrder?.discountToman} expected=${expected10}`);
  ok("shipment created", dbOrder && dbOrder.shipments.length === 1 && dbOrder.shipments[0].status === "pending",
    `shipments=${dbOrder?.shipments?.length}`);
  ok("order is linked to the address created at checkout", dbOrder?.addressId === addressId,
    `addressId=${dbOrder?.addressId} expected=${addressId}`);

  // The address created above is test data: remove it again (the order keeps a
  // snapshot of the shipping address, so deleting it is safe).
  const delAddress = await api(`/api/me/addresses/${addressId}`, { method: "DELETE", token, base: STORE });
  ok("the checkout address can be removed again", delAddress.status === 200,
    `status=${delAddress.status}`);

  // ── 4) Installment pay via the storefront proxy ────────────────────────
  const instCreated = await api("/api/orders", {
    method: "POST",
    base: STORE,
    token,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1, selectedInstallmentPlanId: plan.id }],
      shippingMethodId: postMethod.id,
      recipientName: "علی محمدی",
      recipientPhone: "09121111111",
    },
  });
  const instOrderId = instCreated.json?.data?.id;
  createdOrderIds.push(instOrderId);
  ok("installment order created", !!instOrderId, `status=${instCreated.status} ${instCreated.text?.slice(0, 160)}`);

  const inst = await prisma.paymentInstallment.findFirst({
    where: { orderId: instOrderId, installmentNumber: 1 },
  });
  ok("first installment exists (pending)", inst && inst.status === "pending", `status=${inst?.status}`);

  if (inst) {
    const pay = await api(`/api/installments/${inst.id}/pay`, {
      method: "POST",
      base: STORE,
      token,
      body: { receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    });
    ok("installment pay via proxy", pay.status === 200 || pay.status === 201, `status=${pay.status} ${pay.text?.slice(0, 160)}`);

    const after = await prisma.paymentInstallment.findUnique({ where: { id: inst.id } });
    ok("installment now under_review", after.status === "under_review", `status=${after?.status}`);
    ok("installment has payment (receipt attached to the installment)",
      after.paymentId && (await prisma.payment.findUnique({ where: { id: after.paymentId } }))?.receiptImageUrl,
      `paymentId=${after?.paymentId}`);

    const payAgain = await api(`/api/installments/${inst.id}/pay`, {
      method: "POST",
      base: STORE,
      token,
      body: { receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    });
    ok("paying a non-pending installment rejected (400)", payAgain.status === 400,
      `status=${payAgain.status}`);
  }

  // ── 4b) The wallet settles the FIRST installment, through the proxy ────
  // Two hops can drop this silently: the storefront's orders proxy (it builds
  // an explicit field whitelist) and the payload itself. When either did, the
  // order was created with every installment pending and no wallet debit — the
  // customer saw "paid from the wallet" on the way in and an unpaid order after.
  walletBefore = await prisma.wallet.findUnique({ where: { customerId: customer.id } });
  const FUNDED = 5_000_000n;
  await prisma.wallet.upsert({
    where: { customerId: customer.id },
    create: { customerId: customer.id, balanceToman: FUNDED, cashbackToman: 0n },
    update: { balanceToman: FUNDED },
  });

  const advanceOrder = await api("/api/orders", {
    method: "POST",
    base: STORE,
    token,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1, selectedInstallmentPlanId: plan.id }],
      shippingMethodId: postMethod.id,
      recipientName: "علی محمدی",
      recipientPhone: "09121111111",
      walletFirstInstallment: true,
    },
  });
  const advanceOrderId = advanceOrder.json?.data?.id;
  createdOrderIds.push(advanceOrderId);
  ok("installment order with walletFirstInstallment created via proxy", !!advanceOrderId,
    `status=${advanceOrder.status} ${advanceOrder.text?.slice(0, 160)}`);

  if (advanceOrderId) {
    const schedule = await prisma.paymentInstallment.findMany({
      where: { orderId: advanceOrderId },
      orderBy: { installmentNumber: "asc" },
    });
    const firstInst = schedule[0];
    ok("the advance (installment 1) is settled from the wallet",
      firstInst?.status === "paid" && !!firstInst?.paidAt,
      `status=${firstInst?.status} paidAt=${firstInst?.paidAt}`);
    ok("every later installment stays pending — card-to-card only",
      schedule.slice(1).length > 0 && schedule.slice(1).every((i) => i.status === "pending"),
      `later=${schedule.slice(1).map((i) => i.status).join(",")}`);

    const walletPayment = firstInst?.paymentId
      ? await prisma.payment.findUnique({ where: { id: firstInst.paymentId } })
      : null;
    ok("the settlement is a succeeded wallet payment",
      walletPayment?.method === "wallet" && walletPayment?.status === "succeeded",
      `method=${walletPayment?.method} status=${walletPayment?.status}`);

    const ledgerRow = await prisma.walletTransaction.findFirst({
      where: { relatedOrderId: advanceOrderId, type: "order_pay" },
    });
    ok("the wallet debit is ledgered for exactly the advance",
      !!ledgerRow && Number(ledgerRow.amountToman) === Number(firstInst?.amountToman),
      `ledger=${ledgerRow?.amountToman} advance=${firstInst?.amountToman}`);

    const orderRow = await prisma.order.findUnique({
      where: { id: advanceOrderId },
      select: { paymentStatus: true, orderStatus: true },
    });
    ok("the order reads partially_paid after the advance",
      orderRow?.paymentStatus === "partially_paid",
      `payment=${orderRow?.paymentStatus} status=${orderRow?.orderStatus}`);

    // Cashback on the advance lands in the same wallet, so it has to be added
    // back before comparing the drop to the advance itself.
    const walletAfter = await prisma.wallet.findUnique({ where: { customerId: customer.id } });
    const cashbackGranted = (await prisma.walletTransaction.findMany({
      where: { relatedOrderId: advanceOrderId, type: "cashback" },
      select: { amountToman: true },
    })).reduce((sum, row) => sum + Number(row.amountToman), 0);
    const debited = Number(FUNDED) - Number(walletAfter.balanceToman) + cashbackGranted;
    ok("the wallet dropped by exactly the advance",
      debited === Number(firstInst?.amountToman), `debited=${debited} advance=${firstInst?.amountToman}`);
  }

  // ── 5) Reviews by slug ─────────────────────────────────────────────────
  // The reviews tab reads a product by ID, but a page (or a storefront payload)
  // may only know the SLUG — answering «شناسهٔ محصول لازم است» there was the
  // reported «مشتری‌ها نمی‌توانند نظر بدهند» failure.
  const bySlug = await api("/api/reviews?slug=rummikub&page=1&pageSize=2", { base: STORE });
  ok("reviews load with a product SLUG", bySlug.status === 200 && !!bySlug.json?.data?.productId,
    `status=${bySlug.status} ${bySlug.text?.slice(0, 120)}`);
  ok("the slug is resolved to the product id",
    bySlug.json?.data?.productId === (products.find((p) => p.titleFa === "رمیکوب") || {}).id,
    `resolved=${bySlug.json?.data?.productId}`);

  const noIdentifier = await api("/api/reviews", { base: STORE });
  ok("reviews with no identifier answer a clear message",
    noIdentifier.status === 400 && /پیدا نشد/.test(noIdentifier.json?.message || ""),
    `status=${noIdentifier.status} msg=${noIdentifier.json?.message}`);

  // ── Cleanup ────────────────────────────────────────────────────────────
  for (const id of createdOrderIds) {
    if (!id) continue;
    await prisma.shipment.deleteMany({ where: { orderId: id } });
    await prisma.orderItem.deleteMany({ where: { orderId: id } });
    await prisma.orderEvent.deleteMany({ where: { orderId: id } });
    await prisma.payment.deleteMany({ where: { orderId: id } });
    await prisma.paymentInstallment.deleteMany({ where: { orderId: id } });
    await prisma.order.delete({ where: { id } });
  }

  // A coupon application left a redemption row behind. Removing the order must
  // take that row with it AND give the code's counter back, or the ledger and
  // `usage_count` drift apart run after run (and a per-buyer limit would later
  // be counted from phantom uses pointing at orders that no longer exist).
  const orderIds = createdOrderIds.filter(Boolean);
  if (orderIds.length) {
    const redemptions = await prisma.couponRedemption.findMany({
      where: { orderId: { in: orderIds } },
      select: { id: true, couponId: true },
    });
    if (redemptions.length) {
      await prisma.couponRedemption.deleteMany({
        where: { id: { in: redemptions.map((r) => r.id) } },
      });
      for (const couponId of new Set(redemptions.map((r) => r.couponId))) {
        await prisma.coupon.update({
          where: { id: couponId },
          data: {
            usageCount: {
              decrement: redemptions.filter((r) => r.couponId === couponId).length,
            },
          },
        });
      }
    }
  }
  // The wallet advance left a debit + a cashback credit behind, and this run
  // funded the balance: undo both, or each smoke run would leave the demo
  // wallet richer and its ledger full of rows pointing at deleted orders.
  if (orderIds.length) {
    await prisma.walletTransaction.deleteMany({
      where: { relatedOrderId: { in: orderIds } },
    });
  }
  if (walletBefore) {
    await prisma.wallet.update({
      where: { customerId: customer.id },
      data: {
        balanceToman: walletBefore.balanceToman,
        cashbackToman: walletBefore.cashbackToman,
        blockedToman: walletBefore.blockedToman,
      },
    });
  }

  await prisma.$disconnect();
  console.log(`🧹 cleaned up ${createdOrderIds.filter(Boolean).length} test orders`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
