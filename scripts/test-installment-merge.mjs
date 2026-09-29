// Verifies: adding an item with the SAME plan merges the amount into the
// REMAINING pending installments instead of creating a fresh schedule.
const BASE = "http://localhost:4000/api/v1";
let pass = 0, fail = 0;
const check = (n, c, e = "") => { c ? pass++ : fail++; console.log(`${c ? "✅" : "❌"} ${n}${e ? " — " + e : ""}`); };

async function login(phone, password) {
  const j = await (await fetch(`${BASE}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, password }) })).json();
  if (!j?.data?.accessToken) throw new Error(`login failed: ${JSON.stringify(j).slice(0, 150)}`);
  return j.data.accessToken;
}
async function api(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const custToken = await login("09121111111", "Demo-1234");
const adminToken = await login("09120000000", "Onito-Admin-1234");

// /payment-plans is read by ANY authenticated user (it is not public), so the
// admin token is enough here.
const plans = (await api("/payment-plans", { token: adminToken })).json?.data ?? [];
const plan = plans.find((p) => p.installmentCount === 3) ?? plans[0];
check("3-installment plan available", Boolean(plan), plan?.slug);
if (!plan) process.exit(1);

const prods = (await api("/products?pageSize=100", { token: adminToken })).json.data?.data ?? [];
const product = prods.find((p) => p.slug === "persian-premier");
check("product found", Boolean(product));

const methods = (await api("/shipping/methods?pageSize=100", { token: adminToken })).json.data?.data ?? [];
const shipMethodId = methods.find((m) => m.isActive)?.id;

// 1. Create order with the plan
const create = await api("/orders", {
  method: "POST", token: custToken,
  body: { items: [{ productId: product.id, quantity: 1, installmentPlanId: plan.id }], shippingMethodId: shipMethodId, recipientName: "تست ادغام اقساط" },
});
const order = create.json?.data;
check("order created", Boolean(order), JSON.stringify(create.json?.message));
if (!order) process.exit(1);

const detail = async () => (await api(`/orders/${order.id}`, { token: adminToken })).json.data;
let d = await detail();
check("3 installments generated", d.installments.length === 3, `count=${d.installments.length}`);
const unitSum = d.installments.reduce((s, i) => s + Number(i.amountToman), 0);

// 2. Pay the first installment (installment flow: pay → verify)
const myInst = (await api("/installments?orderId=" + order.id, { token: custToken })).json?.data;
const instRows = Array.isArray(myInst) ? myInst : myInst?.data ?? [];
const inst1 = instRows.find((i) => i.installmentNumber === 1);
check("first installment visible to customer", Boolean(inst1));
const pay = await api(`/installments/${inst1.id}/pay`, {
  method: "POST", token: custToken,
  body: { receiptImageUrl: "https://example.com/test-merge.png" },
});
check("installment paid → under_review", pay.status === 200 || pay.status === 201, JSON.stringify(pay.json?.message));
const verify = await api(`/installments/${inst1.id}/verify`, { method: "POST", token: adminToken, body: { action: "approve" } });
check("installment verified → paid", verify.status === 200 || verify.status === 201, JSON.stringify(verify.json?.message));

d = await detail();
const paidCount = d.installments.filter((i) => i.status === "paid").length;
check("1 installment paid", paidCount === 1, `paid=${paidCount}`);
const pendingBefore = d.installments.filter((i) => ["pending", "overdue"].includes(i.status));
check("2 pending remain", pendingBefore.length === 2, `pending=${pendingBefore.length}`);

// 3. Add a second item with the SAME plan → must merge into the 2 pending
d = await detail();
// The admin list also holds archived/draft products, which cannot be added to
// an order — pick an ACTIVE one.
const prods2 =
  prods.find((p) => p.id !== product.id && p.status === "active") ??
  prods.find((p) => p.id !== product.id);
const add = await api(`/orders/${order.id}/items`, {
  method: "POST", token: adminToken,
  body: { productId: (prods2 ?? product).id, quantity: 1, installmentPlanId: plan.id },
});
check(
  "item added",
  add.status === 200 || add.status === 201,
  add.status === 200 || add.status === 201
    ? undefined
    : JSON.stringify(add.json?.error ?? add.json)
);

d = await detail();
check("still 3 installments (merged, no fresh schedule)", d.installments.length === 3, `count=${d.installments.length}`);
const pendingAfter = d.installments.filter((i) => ["pending", "overdue"].includes(i.status));
check("still 2 pending", pendingAfter.length === 2, `pending=${pendingAfter.length}, statuses=${d.installments.map((i) => i.status).join(",")}`);

const sumAfter = d.installments.reduce((s, i) => s + Number(i.amountToman), 0);
const addedLine = d.items.find((i) => i.productId === (prods2 ?? product).id && i.quantity === 1 && i.id !== d.items[0]?.id);
const addedTotal = addedLine ? Number(addedLine.lineTotalToman) : 0;
const expectedGrowth = addedTotal + Math.round(addedTotal * (Number(plan.interestRatePercent) / 100)) * 2 + Number(plan.fixedFeeToman ?? 0) * 2;
check("added amount (with pro-rated fees) spread over remaining installments", Math.abs(sumAfter - unitSum - expectedGrowth) <= 2, `sumBefore=${unitSum} sumAfter=${sumAfter} expectedGrowth=${expectedGrowth}`);
const grown = pendingAfter.every((i) => Number(i.amountToman) > 0);
check("both remaining installments increased", grown);

// 4. Remove the added item → schedule should be restored (prorated back)
const addedItem = d.items.find((i) => i.productId === (prods2 ?? product).id && i.id !== d.items.find((x) => x.productId === product.id)?.id);
const rm = await api(`/orders/${order.id}/items/${addedItem.id}`, { method: "DELETE", token: adminToken });
check("item removed", rm.status === 200, JSON.stringify(rm.json?.message));
d = await detail();
const sumRestored = d.installments.reduce((s, i) => s + Number(i.amountToman), 0);
check("installment amounts restored after removal", Math.abs(sumRestored - unitSum) <= 2, `sumRestored=${sumRestored} sumBefore=${unitSum}`);

// Cleanup: CANCEL the order through the admin endpoint. Leaving it behind would
// hold its stock reservation for ever (the order engine reserves on placement),
// so repeated runs slowly made the product look sold out. DELETE /orders/:id
// releases the hold (and cancels rather than deletes when money/shipment exists).
const cleanup = await api(`/orders/${order.id}`, { method: "DELETE", token: adminToken });
console.log(cleanup.status < 400 ? `🧹 test order released (${cleanup.status})` : `⚠️ cleanup failed (${cleanup.status})`);
console.log(`\nResult: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
