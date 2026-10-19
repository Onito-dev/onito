/**
 * Smoke test: a panel operator (publisher) creating an order FOR a customer.
 *
 * Covers:
 *   POST /v1/orders/customers          — create/reuse the customer
 *   GET  /v1/orders/customers/search   — find the customer by phone
 *   POST /v1/orders/on-behalf          — create the order (card-to-card and
 *                                        mark-as-paid paths, publisher
 *                                        isolation, address requirement)
 *
 * Cleans up after itself: deletes the orders it created (releasing the stock
 * they held) and restores any stock it forced so the product was orderable.
 */
const BASE = "http://localhost:4000/api/v1";

let pass = 0;
let fail = 0;

function check(name, cond, extra = "") {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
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
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty body is fine */
  }
  return { status: res.status, json };
}

async function login(phone, password) {
  const r = await api("/auth/login", { method: "POST", body: { phone, password } });
  const token = r.json?.data?.accessToken;
  if (!token) throw new Error(`login failed for ${phone}: ${JSON.stringify(r.json).slice(0, 200)}`);
  return token;
}

const createdOrderIds = [];

async function main() {
  const adminToken = await login("09120000000", "Onito-Admin-1234");
  const pubToken = await login("09130000000", "Demo-1234");
  check("admin + publisher login", Boolean(adminToken && pubToken));

  // ── The publisher's own active catalog ─────────────────────────────────────
  const ownRes = await api("/products?status=active&pageSize=100", { token: pubToken });
  const ownProducts = ownRes.json?.data?.data ?? ownRes.json?.data ?? [];
  const own = ownProducts.find((p) => p.slug === "dixit") ?? ownProducts[0];
  check("publisher has an active own product", Boolean(own), `count=${ownProducts.length}`);
  if (!own) {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }

  // ── Shipping method (public catalog) ───────────────────────────────────────
  const shipRes = await api("/shipping/methods/public");
  const shipMethods = shipRes.json?.data ?? [];
  const ship = Array.isArray(shipMethods) ? shipMethods[0] : null;
  check("a public shipping method exists", Boolean(ship), `status=${shipRes.status}`);
  if (!ship) {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }

  // ── Create (or reuse) the customer for the order ───────────────────────────
  const TEST_PHONE = "09129999999";
  const custRes = await api("/orders/customers", {
    method: "POST",
    token: pubToken,
    body: { phone: TEST_PHONE, displayName: "مشتری آزمایشی" },
  });
  const customer = custRes.json?.data;
  check(
    "POST /orders/customers returns a customer",
    (custRes.status === 201 || custRes.status === 200) && Boolean(customer?.customerId),
    `status=${custRes.status} body=${JSON.stringify(custRes.json).slice(0, 160)}`
  );
  if (!customer?.customerId) {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }

  // Idempotent: the same phone resolves to the same customer.
  const againRes = await api("/orders/customers", {
    method: "POST",
    token: pubToken,
    body: { phone: TEST_PHONE },
  });
  check(
    "re-posting the same phone reuses the customer",
    againRes.json?.data?.customerId === customer.customerId,
    `got=${againRes.json?.data?.customerId}`
  );

  // ── Search finds the customer ──────────────────────────────────────────────
  const searchRes = await api(`/orders/customers/search?q=${encodeURIComponent(TEST_PHONE)}`, {
    token: pubToken,
  });
  const found = (searchRes.json?.data?.data ?? []).find((c) => c.customerId === customer.customerId);
  check("customer search finds the created customer", Boolean(found), `status=${searchRes.status}`);

  // ── Make sure the product is orderable (topping up tracked stock if needed)─
  const invRes = await api(`/inventory/${own.id}`, { token: pubToken });
  const inv = invRes.json?.data?.inventory;
  let restoreStock = null;
  if (inv && inv.availableStock < 5) {
    restoreStock = { current: inv.currentStock, minimum: inv.minimumStock };
    const top = await api(`/inventory/${own.id}/adjust`, {
      method: "POST",
      token: pubToken,
      body: { mode: "set", quantity: inv.reservedStock + 10, reason: "smoke: make orderable" },
    });
    check("topped up stock for the order", top.status === 201, `status=${top.status}`);
  }

  const address = {
    recipientName: "گیرنده آزمایشی",
    recipientPhone: "09121112233",
    province: "تهران",
    city: "تهران",
    fullAddress: "خیابان آزمایشی، پلاک ۱، واحد ۲",
    postalCode: "1234567890",
  };

  // ── Path 1: card-to-card (awaits a receipt) ────────────────────────────────
  const pendingRes = await api("/orders/on-behalf", {
    method: "POST",
    token: pubToken,
    body: {
      customerId: customer.customerId,
      items: [{ productId: own.id, quantity: 1 }],
      shippingMethodId: ship.id,
      paymentMethod: "card_to_card",
      ...address,
    },
  });
  const pendingOrder = pendingRes.json?.data;
  check(
    "on-behalf card-to-card order created",
    pendingRes.status === 201 && Boolean(pendingOrder?.id),
    `status=${pendingRes.status} body=${JSON.stringify(pendingRes.json).slice(0, 200)}`
  );
  if (pendingOrder?.id) {
    createdOrderIds.push(pendingOrder.id);
    check("order is pending payment", pendingOrder.paymentStatus === "pending", `got=${pendingOrder.paymentStatus}`);
    check("order belongs to the chosen customer", pendingOrder.customerId === customer.customerId, `got=${pendingOrder.customerId}`);
  }

  // The publisher sees their own order.
  if (pendingOrder?.id) {
    const pubGet = await api(`/orders/${pendingOrder.id}`, { token: pubToken });
    check("publisher can open the order it created", pubGet.status === 200, `status=${pubGet.status}`);
  }

  // ── Path 2: mark as paid (counter / phone sale) ────────────────────────────
  const paidRes = await api("/orders/on-behalf", {
    method: "POST",
    token: pubToken,
    body: {
      customerId: customer.customerId,
      items: [{ productId: own.id, quantity: 1 }],
      shippingMethodId: ship.id,
      paymentMethod: "card_to_card",
      markAsPaid: true,
      ...address,
    },
  });
  const paidOrder = paidRes.json?.data;
  check(
    "on-behalf mark-as-paid order created",
    paidRes.status === 201 && Boolean(paidOrder?.id),
    `status=${paidRes.status} body=${JSON.stringify(paidRes.json).slice(0, 200)}`
  );
  if (paidOrder?.id) {
    createdOrderIds.push(paidOrder.id);
    check("paid order has paymentStatus=paid", paidOrder.paymentStatus === "paid", `got=${paidOrder.paymentStatus}`);
    check("paid order is processing", paidOrder.orderStatus === "processing", `got=${paidOrder.orderStatus}`);

    const detail = await api(`/orders/${paidOrder.id}`, { token: adminToken });
    const payments = detail.json?.data?.payments ?? [];
    check(
      "a succeeded `manual` payment was recorded",
      payments.some((p) => p.method === "manual" && p.status === "succeeded"),
      `payments=${JSON.stringify(payments.map((p) => [p.method, p.status]))}`
    );
  }

  // ── Validation: delivery address is required ───────────────────────────────
  const noAddr = await api("/orders/on-behalf", {
    method: "POST",
    token: pubToken,
    body: {
      customerId: customer.customerId,
      items: [{ productId: own.id, quantity: 1 }],
      shippingMethodId: ship.id,
      paymentMethod: "card_to_card",
    },
  });
  check("missing delivery address rejected 400", noAddr.status === 400, `status=${noAddr.status}`);

  // ── Publisher isolation: cannot order another publisher's product ──────────
  const allRes = await api("/products?status=active&pageSize=100", { token: adminToken });
  const allProducts = allRes.json?.data?.data ?? allRes.json?.data ?? [];
  const foreign = allProducts.find((p) => p.publisherId && p.publisherId !== own.publisherId);
  if (foreign) {
    const foreignRes = await api("/orders/on-behalf", {
      method: "POST",
      token: pubToken,
      body: {
        customerId: customer.customerId,
        items: [{ productId: foreign.id, quantity: 1 }],
        shippingMethodId: ship.id,
        paymentMethod: "card_to_card",
        ...address,
      },
    });
    check(
      "publisher cannot sell another publisher's product (403)",
      foreignRes.status === 403,
      `status=${foreignRes.status} body=${JSON.stringify(foreignRes.json).slice(0, 140)}`
    );
  } else {
    console.log("  ℹ️ no foreign product available — isolation check skipped");
  }

  // ── Wallet is not a panel payment method ───────────────────────────────────
  const walletRes = await api("/orders/on-behalf", {
    method: "POST",
    token: pubToken,
    body: {
      customerId: customer.customerId,
      items: [{ productId: own.id, quantity: 1 }],
      shippingMethodId: ship.id,
      paymentMethod: "wallet",
      ...address,
    },
  });
  check("wallet on a panel order rejected 400", walletRes.status === 400, `status=${walletRes.status}`);

  // ── Auth gate ──────────────────────────────────────────────────────────────
  const anon = await api("/orders/on-behalf", {
    method: "POST",
    body: {
      customerId: customer.customerId,
      items: [{ productId: own.id, quantity: 1 }],
      shippingMethodId: ship.id,
      ...address,
    },
  });
  check("anonymous on-behalf blocked (401)", anon.status === 401, `status=${anon.status}`);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  for (const id of createdOrderIds) {
    const del = await api(`/orders/${id}`, { method: "DELETE", token: adminToken });
    check(`cleanup deletes order ${id.slice(0, 8)}…`, del.status === 200, `status=${del.status}`);
  }
  if (restoreStock) {
    await api(`/inventory/${own.id}/adjust`, {
      method: "POST",
      token: pubToken,
      body: {
        mode: "set",
        quantity: restoreStock.current,
        minimumStock: restoreStock.minimum,
        reason: "smoke cleanup",
      },
    });
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
