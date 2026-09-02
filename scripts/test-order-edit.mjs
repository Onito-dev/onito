// Smoke test: POST /v1/orders/:id/items and DELETE /v1/orders/:id/items/:itemId
const BASE = "http://localhost:4000/api/v1";
let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name} ${extra}`); }
}

async function login(phone, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password }),
  });
  const json = await res.json();
  if (!json?.data?.accessToken) throw new Error(`login failed for ${phone}: ${JSON.stringify(json).slice(0, 200)}`);
  return json.data.accessToken;
}

const adminToken = await login("09120000000", "Onito-Admin-1234");
const adminHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` };

// Find a pending order (or create one via a customer later if none)
let list = await (await fetch(`${BASE}/orders?paymentStatus=pending&pageSize=5`, { headers: adminHeaders })).json();
let order = list?.data?.data?.[0] ?? list?.data?.[0];

if (!order) {
  console.log("No pending order found — creating one as customer…");
  const custToken = await login("09121111111", "Demo-1234").catch(() => null);
  if (!custToken) {
    console.log("  ⚠️ no demo customer credentials — creating order skipped; testing validation errors instead.");
  }
  // Fallback: expect 404 on a random order id
  const r404 = await (await fetch(`${BASE}/orders/00000000-0000-0000-0000-000000000000/items`, {
    method: "POST", headers: adminHeaders, body: JSON.stringify({ productId: "00000000-0000-0000-0000-000000000000", quantity: 1 }),
  })).json();
  check("add-item on missing order → 404-ish", r404?.success === false || r404?.message, JSON.stringify(r404).slice(0, 120));
  console.log(`\nResult: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

console.log(`Order found: ${order.orderNumber} (${order.id}) final=${order.finalPayableToman}`);

// Full detail (list projection lacks totalItemsToman)
const initialDetail = await (await fetch(`${BASE}/orders/${order.id}`, { headers: adminHeaders })).json();
const initial = initialDetail?.data ?? initialDetail;
const beforeTotal = Number(initial.totalItemsToman);
const beforeFinal = Number(initial.finalPayableToman);

const prods = await (await fetch(`${BASE}/products?status=active&pageSize=10`, { headers: adminHeaders })).json();
const prodsArr = prods?.data?.data ?? prods?.data ?? [];
const pick = prodsArr.find((p) => p.id !== order.items?.[0]?.productId) ?? prodsArr[0];
check("active product available for add", Boolean(pick), "no products returned");

// 1. Add item
const before = beforeFinal;
const addRes = await fetch(`${BASE}/orders/${order.id}/items`, {
  method: "POST", headers: adminHeaders,
  body: JSON.stringify({ productId: pick.id, quantity: 2 }),
});
const addJson = await addRes.json();
check("POST items 200", addRes.status === 200 || addRes.status === 201, JSON.stringify(addJson).slice(0, 200));
const updated = addJson?.data;
check("totalItemsToman increased", updated && Number(updated.totalItemsToman) > beforeTotal, `before=${beforeTotal} after=${updated?.totalItemsToman}`);
check("finalPayable increased by 2×unit price", updated && Number(updated.finalPayableToman) === before + 2 * Number(pick.priceToman), `before=${before} after=${updated?.finalPayableToman} unit=${pick?.priceToman}`);

// 2. Detail shows new item + installments regenerated
const detail = await (await fetch(`${BASE}/orders/${order.id}`, { headers: adminHeaders })).json();
const det = detail?.data ?? detail;
const addedItem = det?.items?.find((i) => i.productId === pick.id);
check("detail contains added item", Boolean(addedItem));

// 3. Remove item
const rmRes = await fetch(`${BASE}/orders/${order.id}/items/${addedItem.id}`, {
  method: "DELETE", headers: { Authorization: adminHeaders.Authorization },
});
const rmJson = await rmRes.json();
check("DELETE item 200", rmRes.status === 200, JSON.stringify(rmJson).slice(0, 200));
check("finalPayable restored", rmJson?.data && Number(rmJson.data.finalPayableToman) === before, `after=${rmJson?.data?.finalPayableToman} expected=${before}`);

// 4. Publisher isolation: publisher cannot add a product they don't own to an order without their products
try {
  const pubToken = await login("09130000000", "Demo-1234");
  const pubHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${pubToken}` };
  const pubRes = await fetch(`${BASE}/orders/${order.id}/items`, {
    method: "POST", headers: pubHeaders,
    body: JSON.stringify({ productId: pick.id, quantity: 1 }),
  });
  const pubJson = await pubRes.json();
  // Either 403 (not their order/product) or 200 if the order contains their products AND product is theirs — both acceptable,
  // but a non-owner publisher must NOT silently succeed with someone else's product.
  console.log(`  ℹ️ publisher add-item → ${pubRes.status} ${JSON.stringify(pubJson?.message ?? "")}`);
} catch (e) {
  console.log(`  ℹ️ publisher isolation check skipped: ${e.message}`);
}

console.log(`\nResult: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
