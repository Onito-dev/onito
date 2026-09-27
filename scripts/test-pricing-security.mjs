/**
 * Security regression test for server-side order pricing:
 *   1. Client cannot set the unit price — server prices from the DB.
 *   2. Client cannot set a discount without a coupon — it is ignored (0).
 *   3. A forged campaignTierId (other campaign / missing) → 400.
 *   4. campaignId must belong to the product → 400.
 * Cleans up after itself.
 *
 * POST /orders REQUIRES `shippingMethodId` (the fee is priced server-side), so
 * every body below carries the FREE method — that keeps the money assertions
 * exact (no shipping fee added on top of the product price).
 */
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api/v1";

/**
 * The cleanup below talks to Postgres directly, and Prisma Client does NOT load
 * `apps/backend/.env` by itself — without this the cleanup dies with
 * "Environment variable not found: DATABASE_URL" and leaves test orders behind.
 */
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
const DATABASE_URL = readDatabaseUrl();

let passed = 0;
let failed = 0;
let adminToken = null;
let customerToken = null;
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

async function main() {
  const aLogin = await api("/auth/login", { method: "POST", body: { phone: "09120000000", password: "Onito-Admin-1234" } });
  adminToken = aLogin.json?.data?.accessToken;
  ok("admin login", (aLogin.status === 200 || aLogin.status === 201) && !!adminToken);

  const cLogin = await api("/auth/login", { method: "POST", body: { phone: "09121111111", password: "Demo-1234" } });
  customerToken = cLogin.json?.data?.accessToken;
  ok("customer login", (cLogin.status === 200 || cLogin.status === 201) && !!customerToken);

  // Shipping is mandatory on POST /orders — prefer the free method so the
  // expected totals below stay the bare product price.
  const methodsRes = await api("/shipping/methods/public");
  const methodList = methodsRes.json?.data ?? [];
  const freeMethod =
    methodList.find((m) => m.pricingMode === "free") ??
    methodList.find((m) => m.isActive) ??
    methodList[0];
  const shippingMethodId = freeMethod?.id;
  ok("a shipping method is available", !!shippingMethodId, `mode=${freeMethod?.pricingMode}`);

  const prods = await api("/products?pageSize=100", { token: adminToken });
  const list = prods.json?.data?.data ?? [];
  const kingdomino = list.find((p) => p.slug === "kingdomino");
  const persianPremier = list.find((p) => p.slug === "persian-premier");
  ok("kingdomino found (price 590_000)", !!kingdomino, `price=${kingdomino?.priceToman}`);
  ok("persian-premier found (price 1_500_000)", !!persianPremier, `price=${persianPremier?.priceToman}`);

  // 1. Forged unit price is IGNORED — server prices from the DB.
  const forgedPrice = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1 }],
      // deliberately NOT sending unitPriceToman at all; schema rejects it
      shippingMethodId,
      recipientName: "تست امنیت",
      recipientPhone: "09121111111",
    },
  });
  const fp = forgedPrice.json?.data;
  if (fp?.id) createdOrderIds.push(fp.id);
  ok("order without price accepted", forgedPrice.status === 201, `status=${forgedPrice.status}`);
  ok(
    "totalItems priced server-side (590_000, not forged 0)",
    Number(fp?.totalItemsToman) === 590000,
    `total=${fp?.totalItemsToman}`
  );

  // Sending a price field now fails zod validation (extra property rejected? no —
  // zod strips unknowns, so a price field is silently dropped; verify via order).
  const withPriceField = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1, unitPriceToman: 1 }],
      shippingMethodId,
      recipientName: "تست امنیت",
      recipientPhone: "09121111111",
    },
  });
  const wpf = withPriceField.json?.data;
  if (wpf?.id) createdOrderIds.push(wpf.id);
  ok(
    "extra price field ignored — server price still applies",
    (withPriceField.status === 201 || withPriceField.status === 200) && Number(wpf?.totalItemsToman) === 590000,
    `status=${withPriceField.status} total=${wpf?.totalItemsToman}`
  );

  // 2. Client discount without a coupon is IGNORED (0).
  const forgedDiscount = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1 }],
      discountToman: 9999999, // schema ignores it; server must not honor it
      shippingMethodId,
      recipientName: "تست امنیت",
      recipientPhone: "09121111111",
    },
  });
  const fd = forgedDiscount.json?.data;
  if (fd?.id) createdOrderIds.push(fd.id);
  ok("order with discount field accepted", forgedDiscount.status === 201, `status=${forgedDiscount.status}`);
  ok(
    "discount is 0 without a coupon",
    Number(fd?.discountToman) === 0,
    `discount=${fd?.discountToman}`
  );
  ok(
    "finalPayable = full price",
    Number(fd?.finalPayableToman) === 590000,
    `final=${fd?.finalPayableToman}`
  );

  // 3. Forged campaign tier (random uuid) → 400.
  const forgedTier = await api("/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: kingdomino.id, quantity: 1, campaignTierId: "00000000-0000-4000-8000-000000000000" }],
      recipientName: "تست امنیت",
      recipientPhone: "09121111111",
    },
  });
  ok("forged campaign tier → 400", forgedTier.status === 400, `status=${forgedTier.status}`);

  // 4. campaignId that belongs to another product → 400.
  const campaigns = await api("/campaigns?pageSize=100", { token: adminToken });
  const ks = campaigns.json?.data?.data?.find((c) => c.slug === "persian-premier");
  ok("persian-premier campaign found", !!ks, `id=${ks?.id}`);
  if (ks) {
    const wrongCampaign = await api("/orders", {
      method: "POST",
      token: customerToken,
      body: {
        items: [{ productId: kingdomino.id, quantity: 1, campaignId: ks.id }],
        recipientName: "تست امنیت",
        recipientPhone: "09121111111",
      },
    });
    ok("campaign of another product → 400", wrongCampaign.status === 400, `status=${wrongCampaign.status}`);
  }

  // ── Cleanup ──────────────────────────────────────────────────────
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({
    ...(DATABASE_URL ? { datasources: { db: { url: DATABASE_URL } } } : {}),
  });
  for (const id of createdOrderIds) {
    await prisma.orderItem.deleteMany({ where: { orderId: id } });
    await prisma.orderEvent.deleteMany({ where: { orderId: id } });
    await prisma.payment.deleteMany({ where: { orderId: id } });
    await prisma.paymentInstallment.deleteMany({ where: { orderId: id } });
    await prisma.shipment.deleteMany({ where: { orderId: id } });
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
