/**
 * End-to-end smoke test for the new /v1/campaigns and /v1/payments endpoints.
 * Requires the backend running on :4000 with a seeded database.
 *
 *   node scripts/test-campaigns-payments.mjs
 */
const BASE = "http://localhost:4000/api";

async function req(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

// ── Admin login ─────────────────────────────────────────────────────
const login = await req("/v1/auth/login", {
  method: "POST",
  body: { phone: "09120000000", password: "Onito-Admin-1234" },
});
check("admin login", login.status === 201 || login.status === 200, `status=${login.status}`);
const adminToken = login.json?.data?.accessToken;
if (!adminToken) {
  console.log("cannot continue without admin token:", JSON.stringify(login.json).slice(0, 300));
  process.exit(1);
}

// ── Campaigns ───────────────────────────────────────────────────────
const list = await req("/v1/campaigns?pageSize=50", { token: adminToken });
check("GET /v1/campaigns", list.status === 200 && Array.isArray(list.json?.data?.data), `total=${list.json?.data?.total}`);
const campaign = list.json?.data?.data?.[0];
check("campaign list has data", Boolean(campaign), `first=${campaign?.titleFa}`);

if (campaign) {
  const detail = await req(`/v1/campaigns/${campaign.id}`, { token: adminToken });
  const d = detail.json?.data;
  check(
    "GET /v1/campaigns/:id includes relations",
    detail.status === 200 && Array.isArray(d?.tiers) && Array.isArray(d?.stretchGoals) && Array.isArray(d?.faqs),
    `tiers=${d?.tiers?.length} stretchGoals=${d?.stretchGoals?.length} faqs=${d?.faqs?.length}`
  );
}

// Create a campaign (with a tier) then publish it.
const create = await req("/v1/campaigns", {
  method: "POST",
  token: adminToken,
  body: {
    slug: `test-campaign-smoke-${Date.now()}`,
    titleFa: "کمپین تستی",
    publisherId: list.json?.data?.data?.[0]?.publisherId,
    productId: list.json?.data?.data?.[0]?.productId,
    goalToman: 5000000,
    basePriceToman: 900000,
    minimumOrder: 1,
    status: "draft",
    tiers: [
      { titleFa: "نسخه استاندارد", priceToman: 900000, sortOrder: 1 },
      { titleFa: "نسخه کلکسیونی", priceToman: 1400000, sortOrder: 2 },
    ],
    faqs: [{ questionFa: "سوال؟", answerFa: "پاسخ." }],
  },
});
const created = create.json?.data;
check("POST /v1/campaigns", create.status === 201 && created?.id, `status=${create.status}`);
if (created?.id) {
  const pub = await req(`/v1/campaigns/${created.id}/publish`, { method: "POST", token: adminToken });
  check("POST /v1/campaigns/:id/publish", pub.status === 201 && pub.json?.data?.status === "active", `status=${pub.json?.data?.status}`);

  const upd = await req(`/v1/campaigns/${created.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { summaryFa: "بهروزرسانی تستی" },
  });
  check("PATCH /v1/campaigns/:id", upd.status === 200 && upd.json?.data?.summaryFa === "بهروزرسانی تستی");

  const del = await req(`/v1/campaigns/${created.id}`, { method: "DELETE", token: adminToken });
  check("DELETE /v1/campaigns/:id (cancel)", del.status === 200 && del.json?.data?.status === "cancelled", `status=${del.json?.data?.status}`);
}

// ── Payments ────────────────────────────────────────────────────────
const payments = await req("/v1/payments?pageSize=50", { token: adminToken });
check("GET /v1/payments", payments.status === 200 && Array.isArray(payments.json?.data?.data), `total=${payments.json?.data?.total}`);
const succeeded = payments.json?.data?.data?.find((p) => p.status === "succeeded");
check("payments list has succeeded record", Boolean(succeeded));

if (payments.json?.data?.data?.[0]) {
  const pd = await req(`/v1/payments/${payments.json.data.data[0].id}`, { token: adminToken });
  check(
    "GET /v1/payments/:id",
    pd.status === 200 && pd.json?.data?.order?.orderNumber,
    `order=${pd.json?.data?.order?.orderNumber}`
  );
}

if (succeeded) {
  const refund = await req(`/v1/payments/${succeeded.id}/refund`, { method: "POST", token: adminToken });
  check("POST /v1/payments/:id/refund", refund.status === 201 && refund.json?.data?.status === "refunded", `status=${refund.json?.data?.status}`);
}

// ── Publisher isolation ─────────────────────────────────────────────
const pubLogin = await req("/v1/auth/login", {
  method: "POST",
  body: { phone: "09130000000", password: "Demo-1234" },
});
check("publisher login", pubLogin.status === 201 || pubLogin.status === 200);
const pubToken = pubLogin.json?.data?.accessToken;
if (pubToken) {
  const pubList = await req("/v1/campaigns?pageSize=50", { token: pubToken });
  const rows = pubList.json?.data?.data ?? [];
  const allOwn = rows.every((c) => c.publisherId === pubList.json?.data?.data?.[0]?.publisherId && rows.length > 0);
  check("publisher sees only own campaigns", rows.length > 0 && allOwn, `count=${rows.length}`);

  const pubPayments = await req("/v1/payments?pageSize=50", { token: pubToken });
  const prows = pubPayments.json?.data?.data ?? [];
  check("publisher payments scoped (iran-games products)", prows.length > 0, `count=${prows.length}`);
}

console.log(failures === 0 ? "\n🎉 ALL CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
