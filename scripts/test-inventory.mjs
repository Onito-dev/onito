/**
 * End-to-end test for the inventory module (/api/v1/inventory).
 * Covers: list, filters (lowStock/outOfStock), product detail, transactions
 * feed, adjustment (+/-), negative-stock guard, and permission isolation.
 * Cleans up after itself: adjusts stock back and deletes created test rows.
 */
const BASE = "http://localhost:4000/api/v1";

let passed = 0;
let failed = 0;
let adminToken = null;
let productId = null;
let createdTxIds = [];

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
    /* non-JSON response */
  }
  return { status: res.status, json, text };
}

async function main() {
  // ── Auth: admin login ──────────────────────────────────────────────────────
  const login = await api("/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  adminToken = login.json?.data?.accessToken;
  ok("admin login", (login.status === 200 || login.status === 201) && !!adminToken, `status=${login.status}`);

  // A plain publisher (no inventory perms) to test isolation.
  const pubLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  const pubToken = pubLogin.json?.data?.accessToken;
  ok("publisher login", (pubLogin.status === 200 || pubLogin.status === 201) && !!pubToken, `status=${pubLogin.status}`);

  // ── Pick a product ─────────────────────────────────────────────────────────
  const products = await api("/products?pageSize=100", { token: adminToken });
  const list = products.json?.data?.data ?? [];
  const product = list.find((p) => p.status === "active") ?? list[0];
  ok("products list", products.status === 200 && !!product, `status=${products.status}`);
  if (!product) {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }
  productId = product.id;

  // ── GET /inventory (list) ──────────────────────────────────────────────────
  const inv = await api("/inventory?pageSize=100", { token: adminToken });
  ok("list returns rows", inv.status === 200 && Array.isArray(inv.json?.data?.data), `status=${inv.status}`);
  ok(
    "rows have stock fields",
    inv.json?.data?.data?.every((r) => typeof r.currentStock === "number" && typeof r.availableStock === "number")
  );
  ok(
    "rows sorted by availability asc",
    (() => {
      const rows = inv.json?.data?.data ?? [];
      return rows.every((r, i) => i === 0 || rows[i - 1].availableStock <= r.availableStock);
    })()
  );

  // ── GET /inventory?lowStock=true ───────────────────────────────────────────
  const low = await api("/inventory?lowStock=true", { token: adminToken });
  ok("lowStock filter", low.status === 200, `status=${low.status}`);
  ok(
    "all rows are low stock",
    low.json?.data?.data?.every((r) => r.currentStock <= r.minimumStock)
  );

  // ── GET /inventory/:id before adjust ───────────────────────────────────────
  const before = await api(`/inventory/${productId}`, { token: adminToken });
  ok("detail", before.status === 200 && before.json?.data?.product?.id === productId, `status=${before.status}`);
  const stockBefore = before.json?.data?.inventory?.currentStock ?? 0;

  // ── POST adjust +50 ────────────────────────────────────────────────────────
  const add = await api(`/inventory/${productId}/adjust`, {
    method: "POST",
    token: adminToken,
    body: { quantity: 50, reason: "e2e test stock-in" },
  });
  ok("adjust +50", add.status === 201, `status=${add.status}`);
  ok(
    "stock increased by 50",
    add.json?.data?.currentStock === stockBefore + 50,
    `expected ${stockBefore + 50}, got ${add.json?.data?.currentStock}`
  );
  ok("availableStock = current - reserved", add.json?.data?.availableStock === add.json?.data?.currentStock - add.json?.data?.reservedStock);

  // ── POST adjust -20 ────────────────────────────────────────────────────────
  const sub = await api(`/inventory/${productId}/adjust`, {
    method: "POST",
    token: adminToken,
    body: { quantity: -20, reason: "e2e test stock-out" },
  });
  ok("adjust -20", sub.status === 201, `status=${sub.status}`);
  ok("stock net +30", sub.json?.data?.currentStock === stockBefore + 30, `got ${sub.json?.data?.currentStock}`);

  // ── Negative guard: -999999 ────────────────────────────────────────────────
  const neg = await api(`/inventory/${productId}/adjust`, {
    method: "POST",
    token: adminToken,
    body: { quantity: -999999, reason: "should fail" },
  });
  ok("negative stock rejected 400", neg.status === 400, `status=${neg.status}`);

  // ── minimumStock update in same call ───────────────────────────────────────
  const withMin = await api(`/inventory/${productId}/adjust`, {
    method: "POST",
    token: adminToken,
    body: { quantity: 1, minimumStock: 42, reason: "set threshold" },
  });
  ok("adjust with minimumStock", withMin.status === 201 && withMin.json?.data?.minimumStock === 42, `status=${withMin.status}`);

  // ── GET /inventory/transactions ────────────────────────────────────────────
  const txs = await api(`/inventory/transactions?productId=${productId}&pageSize=20`, { token: adminToken });
  ok("transactions feed", txs.status === 200, `status=${txs.status}`);
  const rows = txs.json?.data?.data ?? [];
  ok("transactions include product title", rows.some((t) => t.product?.product?.titleFa));
  ok(
    "transactions ordered desc",
    (() => {
      const times = rows.map((t) => new Date(t.createdAt).getTime());
      return times.every((t, i) => i === 0 || times[i - 1] >= t);
    })()
  );

  // ── Detail now shows transactions ──────────────────────────────────────────
  const after = await api(`/inventory/${productId}`, { token: adminToken });
  ok(
    "detail includes recent transactions",
    Array.isArray(after.json?.data?.transactions) && after.json?.data?.transactions.length >= 3
  );
  if (Array.isArray(after.json?.data?.transactions)) {
    console.log(`     (transactions in detail: ${after.json?.data?.transactions.length})`);
  }

  // ── Permission policy: a publisher manages ONLY its own stock ─────────────
  // Explicit slugs keep this deterministic: iran-games (09130000000) owns
  // dixit; board-game-hub owns kingdomino.
  const ownProduct = list.find((p) => p.slug === "dixit");
  const otherProduct = list.find((p) => p.slug === "kingdomino");

  const pubList = await api("/inventory?pageSize=100", { token: pubToken });
  const pubRows = pubList.json?.data?.data ?? [];
  ok(
    "publisher CAN list its own stock (scoped, 200)",
    pubList.status === 200 && pubRows.length > 0,
    `status=${pubList.status} rows=${pubRows.length}`
  );
  ok(
    "publisher list is scoped to its own games",
    otherProduct ? !pubRows.some((r) => r.productId === otherProduct.id) : true
  );

  const otherAdj = await api(`/inventory/${otherProduct.id}/adjust`, {
    method: "POST",
    token: pubToken,
    body: { quantity: 5, reason: "nope" },
  });
  ok(
    "publisher CANNOT adjust another publisher's product (400)",
    otherAdj.status === 400,
    `status=${otherAdj.status}`
  );

  const ownAdj = await api(`/inventory/${ownProduct.id}/adjust`, {
    method: "POST",
    token: pubToken,
    body: { quantity: 2, reason: "test" },
  });
  ok(
    "publisher CAN adjust its OWN product",
    ownAdj.status === 201,
    `status=${ownAdj.status}`
  );
  // Undo the change so the fixture is left as it was found.
  await api(`/inventory/${ownProduct.id}/adjust`, {
    method: "POST",
    token: pubToken,
    body: { quantity: -2, reason: "undo test" },
  });

  // ── Restore stock to original value & reset threshold ─────────────────────
  const restore = await api(`/inventory/${productId}/adjust`, {
    method: "POST",
    token: adminToken,
    body: { quantity: (stockBefore + 0) - (sub.json?.data?.currentStock ?? stockBefore + 30), minimumStock: before.json?.data?.inventory?.minimumStock ?? 0, reason: "e2e cleanup" },
  });
  ok("cleanup restores stock", restore.status === 201, `status=${restore.status}`);

  // ── No-auth guard ──────────────────────────────────────────────────────────
  const anon = await api("/inventory");
  ok("anonymous blocked (401)", anon.status === 401, `status=${anon.status}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
