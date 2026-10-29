/** Local integration regression: requires a migrated, seeded backend on :4000. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID, randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const env = Object.fromEntries(readFileSync("apps/backend/.env", "utf8").split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => {
    const index = line.indexOf("=");
    return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, "")];
  }));
const databaseUrl = process.env.DATABASE_URL || env.DATABASE_URL;
assert.ok(["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname), "This test only writes disposable fixtures to a local database.");
const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const base = "http://localhost:4000/api/v1";
const prefix = `shipping-test-${randomUUID()}`;
const products = [], publishers = [], users = [], orders = [], globals = [], campaigns = [];
let adminToken;
let checks = 0;

async function request(path, { method = "GET", body, token = adminToken, status = 200 } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
  checks++;
  return result.data;
}

const fixed = (nameFa, cost) => ({ nameFa, carrier: "post", pricingMode: "fixed", baseCostToman: cost });
const free = { nameFa: "ارسال رایگان", pricingMode: "free", baseCostToman: 999 };
const recipient = { nameFa: "تیپاکس پس‌کرایه", carrier: "tipax", pricingMode: "recipient_pays", baseCostToman: 999 };
const bodyMethods = methods => methods.map(({ id, nameFa, carrier, pricingMode, baseCostToman }) => ({ id, nameFa, carrier, pricingMode, baseCostToman }));

try {
  const login = await request("/auth/login", { method: "POST", token: null, status: 201,
    body: { phone: process.env.TEST_ADMIN_PHONE || "09120000000", password: process.env.TEST_ADMIN_PASSWORD || "Onito-Admin-1234" } });
  adminToken = login.accessToken;
  for (const suffix of ["a", "b"]) {
    publishers.push((await db.publisher.create({ data: { slug: `${prefix}-${suffix}`, nameFa: `ناشر آزمایشی ${suffix}` } })).id);
  }
  const customerUser = await db.user.create({ data: { displayName: "مشتری آزمایش ارسال", customer: { create: {} } }, include: { customer: true } });
  users.push(customerUser.id);
  const address = await db.customerAddress.create({ data: {
    customerId: customerUser.customer.id, recipientName: "آزمایش", phone: "09120000001",
    province: "تهران", city: "تهران", fullAddress: "نشانی آزمایشی", postalCode: "1234567890",
  } });

  async function createProduct(suffix, publisherId, extra = {}) {
    const product = await request("/products", { method: "POST", status: 201, body: {
      slug: `${prefix}-${suffix}`, titleFa: `محصول آزمایشی ${suffix}`, publisherId,
      status: "active", priceToman: 100000, ...extra,
    } });
    products.push(product.id);
    return product;
  }
  let a = await createProduct("a", publishers[0], { useCustomShipping: true, shippingMethods: [fixed("پست محصول اول", 80000), free] });
  const b = await createProduct("b", publishers[1], { useCustomShipping: true, shippingMethods: [fixed("پست محصول دوم", 120000), recipient] });
  const legacy = await createProduct("legacy", publishers[0]);
  const campaign = await db.campaign.create({ data: {
    slug: `${prefix}-campaign`, publisherId: publishers[0], productId: a.id,
    titleFa: "پیش‌خرید آزمایشی", status: "active",
  } });
  campaigns.push(campaign.id);
  const global = await request("/shipping/methods", { method: "POST", status: 201, body: fixed(`${prefix}-global`, 30000) });
  globals.push(global.id);
  const aFixed = a.shippingMethods.find(method => method.pricingMode === "fixed");
  const bFixed = b.shippingMethods.find(method => method.pricingMode === "fixed");
  const aFree = a.shippingMethods.find(method => method.pricingMode === "free");
  const bRecipient = b.shippingMethods.find(method => method.pricingMode === "recipient_pays");
  assert.equal(aFree.baseCostToman, 0);
  assert.equal(bRecipient.baseCostToman, 0);
  const publicFor = id => request(`/shipping/methods/public?productId=${id}`, { token: null });
  assert.deepEqual((await publicFor(a.id)).map(method => method.id).sort(), a.shippingMethods.map(method => method.id).sort());
  assert.deepEqual((await publicFor(campaign.id)).map(method => method.id).sort(), a.shippingMethods.map(method => method.id).sort());
  assert.deepEqual((await publicFor(b.id)).map(method => method.id).sort(), b.shippingMethods.map(method => method.id).sort());
  assert.ok((await publicFor(legacy.id)).some(method => method.id === global.id));
  assert.ok((await request("/shipping/methods/public", { token: null })).every(method => !method.productId));
  assert.ok((await request("/shipping/methods?pageSize=100")).data.every(method => !method.productId));
  await request("/shipping/methods/public?productId=invalid", { token: null, status: 400 });
  await request(`/shipping/methods/public?productId=${randomUUID()}`, { token: null, status: 404 });
  await request(`/shipping/methods/${aFixed.id}`, { status: 404 });
  await request(`/shipping/methods/${aFixed.id}`, { method: "PATCH", body: { baseCostToman: 1 }, status: 404 });

  await request("/products", { method: "POST", status: 400, body: {
    slug: `${prefix}-invalid`, titleFa: "نامعتبر", publisherId: publishers[0], useCustomShipping: true, shippingMethods: [],
  } });
  assert.equal(await db.product.count({ where: { slug: `${prefix}-invalid` } }), 0, "Invalid create is atomic");
  for (const methods of [[fixed("", 1)], [fixed("منفی", -1)], [fixed("اعشاری", 1.5)], []]) {
    await request(`/products/${a.id}`, { method: "PATCH", body: { shippingMethods: methods }, status: 400 });
  }
  await request(`/products/${b.id}`, { method: "PATCH", body: { titleFa: "نباید ذخیره شود", shippingMethods: [bodyMethods(a.shippingMethods)[0]] }, status: 400 });
  assert.equal((await db.product.findUnique({ where: { id: b.id } })).titleFa, b.titleFa);

  async function order(items, extra = {}, expectedStatus = 201) {
    const created = await request("/orders/on-behalf", { method: "POST", status: expectedStatus, body: {
      customerId: customerUser.customer.id, addressId: address.id, paymentMethod: "card_to_card", items, ...extra,
    } });
    if (expectedStatus === 201) orders.push(created.id);
    return created;
  }
  const mixed = await order([
    { productId: a.id, quantity: 3, shippingMethodId: aFixed.id },
    { productId: b.id, quantity: 2, shippingMethodId: bFixed.id },
  ], { shippingFeeToman: 1 });
  const stored = await db.order.findUnique({ where: { id: mixed.id }, include: { items: true, shipments: true } });
  assert.equal(stored.shippingFeeToman, 200000n, "Each row pays its own fee once, regardless of quantity or submitted total");
  assert.equal(stored.finalPayableToman, 700000n);
  assert.equal(stored.shipments.length, 2);
  assert.deepEqual(stored.items.map(item => item.shippingMethodId).sort(), [aFixed.id, bFixed.id].sort());
  const previousCount = await db.order.count({ where: { customerId: customerUser.customer.id } });
  for (const methodId of [bFixed.id, global.id]) {
    await order([{ productId: a.id, quantity: 1, shippingMethodId: methodId }], {}, 400);
  }
  await order([{ productId: legacy.id, quantity: 1, shippingMethodId: aFixed.id }], {}, 400);
  await order([{ productId: a.id, quantity: 1 }], { shippingMethodId: global.id }, 400);
  assert.equal(await db.order.count({ where: { customerId: customerUser.customer.id } }), previousCount, "Rejected delivery choices create no orders");
  const noUpfront = await order([
    { productId: a.id, quantity: 1, shippingMethodId: aFree.id },
    { productId: b.id, quantity: 1, shippingMethodId: bRecipient.id },
  ]);
  assert.equal((await db.order.findUnique({ where: { id: noUpfront.id } })).shippingFeeToman, 0n);
  const withLegacy = await order([
    { productId: a.id, quantity: 1, shippingMethodId: aFixed.id },
    { productId: legacy.id, quantity: 1, shippingMethodId: global.id },
  ]);
  assert.equal((await db.order.findUnique({ where: { id: withLegacy.id } })).shippingFeeToman, 110000n);
  const legacyOrder = await order([{ productId: legacy.id, quantity: 2 }], { shippingMethodId: global.id });
  assert.equal((await db.order.findUnique({ where: { id: legacyOrder.id } })).shippingFeeToman, 30000n);
  const campaignOrder = await order([{ productId: campaign.id, quantity: 1, shippingMethodId: aFixed.id }]);
  assert.equal((await db.order.findUnique({ where: { id: campaignOrder.id } })).shippingFeeToman, 80000n);
  assert.equal((await db.orderItem.findFirst({ where: { orderId: campaignOrder.id } })).productId, a.id);

  const revised = bodyMethods(a.shippingMethods).map(method => method.id === aFixed.id ? { ...method, nameFa: "پست جدید", baseCostToman: 95000 } : method);
  a = await request(`/products/${a.id}`, { method: "PATCH", body: { shippingMethods: revised } });
  const oldMethod = await db.shippingMethod.findUnique({ where: { id: aFixed.id } });
  assert.equal(oldMethod.isActive, false);
  assert.equal(oldMethod.nameFa, "پست محصول اول");
  assert.equal(oldMethod.baseCostToman, 80000n);
  assert.ok(a.shippingMethods.some(method => method.id === aFree.id), "Unchanged options retain their identifiers");
  assert.equal((await publicFor(b.id)).find(method => method.id === bFixed.id).baseCostToman, 120000);
  const historicalLine = await db.orderItem.findFirst({ where: { orderId: mixed.id, productId: a.id }, include: { shippingMethod: true } });
  assert.equal(historicalLine.shippingMethod.nameFa, "پست محصول اول");
  assert.equal((await db.order.findUnique({ where: { id: mixed.id } })).shippingFeeToman, 200000n);
  await order([{ productId: a.id, quantity: 1, shippingMethodId: aFixed.id }], {}, 400);
  const aNew = a.shippingMethods.find(method => method.pricingMode === "fixed");
  await request(`/products/${a.id}`, { method: "PATCH", body: { useCustomShipping: false } });
  assert.ok((await publicFor(a.id)).some(method => method.id === global.id));
  await order([{ productId: a.id, quantity: 1, shippingMethodId: aNew.id }], {}, 400);
  await request(`/products/${a.id}`, { method: "PATCH", body: { useCustomShipping: true } });
  assert.ok((await publicFor(a.id)).some(method => method.id === aNew.id));

  // Exercise the publisher's real login, ownership checks and draft/review workflow.
  const role = await db.role.findUniqueOrThrow({ where: { slug: "publisher" } });
  const salt = randomBytes(16).toString("hex");
  const password = randomUUID();
  const pubUser = await db.user.create({ data: {
    phone: `09${String(Date.now()).slice(-9)}`, displayName: "ناشر آزمایش ارسال",
    passwordHash: `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`,
    roles: { create: { roleId: role.id } }, publisherMemberships: { create: { publisherId: publishers[1] } },
  } });
  users.push(pubUser.id);
  const pubLogin = await request("/auth/login", { method: "POST", token: null, status: 201, body: { phone: pubUser.phone, password } });
  const publisherToken = pubLogin.accessToken;
  await request(`/products/${a.id}`, { method: "PATCH", token: publisherToken, body: { useCustomShipping: false }, status: 403 });
  const owned = await request(`/products/${b.id}`, { method: "PATCH", token: publisherToken,
    body: { useCustomShipping: true, shippingMethods: bodyMethods(b.shippingMethods) } });
  assert.equal(owned.status, "draft");
  assert.equal(owned.shippingMethods.length, 2);
  await request(`/shipping/methods/public?productId=${b.id}`, { token: null, status: 404 });
  await request(`/products/${b.id}`, { method: "PATCH", body: { status: "active" } });
  assert.equal((await publicFor(b.id)).length, 2);
  console.log(`PASS: ${checks} HTTP checks; per-product methods, fixed/free/recipient-pays fees, mixed orders, legacy fallback, validation, rollback, publisher isolation and historical shipping choices.`);
} finally {
  // Remove only fixtures owned by this run; never alter seeded products/customers.
  const methodRows = products.length ? await db.shippingMethod.findMany({ where: { productId: { in: products } }, select: { id: true } }) : [];
  const entityIds = [...products, ...orders, ...globals, ...methodRows.map(method => method.id)];
  await db.notification.deleteMany({ where: { entityId: { in: entityIds } } });
  await db.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
  await db.order.deleteMany({ where: { id: { in: orders } } });
  await db.approvalRequest.deleteMany({ where: { entityId: { in: products } } });
  await db.campaign.deleteMany({ where: { id: { in: campaigns } } });
  await db.product.deleteMany({ where: { id: { in: products } } });
  await db.shippingMethod.deleteMany({ where: { id: { in: globals } } });
  await db.publisher.deleteMany({ where: { id: { in: publishers } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
}
