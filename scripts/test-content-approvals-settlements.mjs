/**
 * End-to-end test for the four modules added on 2026-09-27:
 *   /api/v1/content        (blog posts, faqs, banners, settings)
 *   /api/v1/approvals      (publisher propose → review → APPLY / reject / withdraw)
 *   /api/v1/settlements    (create + status workflow)
 *   /api/v1/audit-logs     (read-only trail)
 *
 * Requires the backend on :4000 with the seeded demo data (`npm run db:seed:demo`)
 * and the permissions from the current `prisma/seed.ts` (approvals.read /
 * approvals.review) — with an OLD database the review calls answer 403 until the
 * seed is re-run.
 *
 * Settlements are covered as READ-ONLY: the publisher payout flow does not exist
 * in this business (card-to-card straight to the publisher's own card, confirmed
 * by the publisher), so the suite asserts the write routes are GONE (404).
 *
 * Cleans up after itself (posts/faqs/settings are deleted, a product title is
 * restored). Exceptions that CANNOT be cleaned up by design: a settlement is a
 * payout record and has no delete route, so the script cancels everything it can
 * and leaves at most one row in `paid` (the lifecycle under test).
 */
const BASE = "http://localhost:4000/api/v1";

let passed = 0;
let failed = 0;
let adminToken = null;
let publisherToken = null;
let customerToken = null;
let publisherId = null;

const stamp = Date.now();
const slug = `e2e-content-${stamp}`;
const settingKey = `e2e-setting-${stamp}`;

let postId = null;
let faqId = null;
let productId = null;
let originalTitle = null;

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
  const adminLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  adminToken = adminLogin.json?.data?.accessToken;
  ok("admin login", (adminLogin.status === 200 || adminLogin.status === 201) && !!adminToken, `status=${adminLogin.status}`);

  const pubLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  publisherToken = pubLogin.json?.data?.accessToken;
  const pubMe = await api("/me", { token: publisherToken });
  publisherId = pubMe.json?.data?.publisherId ?? null;
  ok("publisher login carries publisherId", !!publisherToken && !!publisherId, `publisherId=${publisherId}`);

  const custLogin = await api("/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  customerToken = custLogin.json?.data?.accessToken;
  ok("customer login", !!customerToken, `status=${custLogin.status}`);

  // ── Content: blog post lifecycle ────────────────────────────────────────
  const createPost = await api("/content/posts", {
    method: "POST",
    token: adminToken,
    body: { slug, titleFa: "پست آزمایشی", bodyFa: "متن", status: "draft" },
  });
  postId = createPost.json?.data?.id ?? null;
  ok("POST /content/posts creates a draft", createPost.status === 201 || createPost.status === 200, `status=${createPost.status} ${createPost.text.slice(0, 120)}`);
  ok("draft post has no publishedAt", createPost.json?.data?.publishedAt === null || createPost.json?.data?.publishedAt === undefined);

  const dupSlug = await api("/content/posts", {
    method: "POST",
    token: adminToken,
    body: { slug, titleFa: "تکراری", status: "draft" },
  });
  ok("duplicate slug → 409", dupSlug.status === 409, `status=${dupSlug.status}`);

  const publish = await api(`/content/posts/${postId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "published" },
  });
  ok("publishing stamps publishedAt", !!publish.json?.data?.publishedAt, JSON.stringify(publish.json?.data ?? {}));

  const unpublish = await api(`/content/posts/${postId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "draft" },
  });
  ok("back to draft clears publishedAt", unpublish.json?.data?.publishedAt === null, JSON.stringify(unpublish.json?.data?.publishedAt));

  const badSlug = await api(`/content/posts/${postId}`, {
    method: "PATCH",
    token: adminToken,
    body: { slug: "Not Kebab Case" },
  });
  ok("invalid slug rejected with 400", badSlug.status === 400, `status=${badSlug.status}`);

  const postList = await api(`/content/posts?search=e2e-content-${stamp}`, { token: adminToken });
  ok("post is searchable by slug", (postList.json?.data?.data ?? []).some((row) => row.id === postId), `total=${postList.json?.data?.total}`);

  // ── Content: faq + settings, then authorization on the module ───────────
  const createFaq = await api("/content/faqs", {
    method: "POST",
    token: adminToken,
    body: { questionFa: "پرسش آزمایشی؟", answerFa: "پاسخ آزمایشی", sortOrder: 99, isPublished: true },
  });
  faqId = createFaq.json?.data?.id ?? null;
  ok("POST /content/faqs creates a faq", !!faqId, `status=${createFaq.status}`);

  const setSetting = await api(`/content/settings/${settingKey}`, {
    method: "PUT",
    token: adminToken,
    body: { value: { enabled: true, threshold: 1234 } },
  });
  ok("PUT /content/settings/:key stores JSON", setSetting.json?.data?.value?.threshold === 1234, JSON.stringify(setSetting.json?.data ?? {}));

  const readSetting = await api(`/content/settings/${settingKey}`, { token: adminToken });
  ok("GET /content/settings/:key reads it back", readSetting.json?.data?.value?.enabled === true, `status=${readSetting.status}`);

  const customerContent = await api("/content/posts", { token: customerToken });
  ok("customer cannot read content (403)", customerContent.status === 403, `status=${customerContent.status}`);

  // ── Approvals: propose → reject / approve / withdraw ────────────────────
  const products = await api("/products?pageSize=1", { token: publisherToken });
  const product = products.json?.data?.data?.[0] ?? null;
  productId = product?.id ?? null;
  originalTitle = product?.titleFa ?? null;
  ok("publisher sees its own product to edit", !!productId && !!originalTitle, `status=${products.status}`);

  if (productId) {
    const proposedTitle = `عنوان پیشنهادی ${stamp}`;

    const submit = await api("/approvals", {
      method: "POST",
      token: publisherToken,
      body: { entityKind: "Product", entityId: productId, proposedChanges: { titleFa: proposedTitle } },
    });
    const approvalA = submit.json?.data?.id ?? null;
    ok("publisher submits a product change", !!approvalA && submit.json?.data?.status === "pending", `status=${submit.status} ${submit.text.slice(0, 140)}`);

    const duplicate = await api("/approvals", {
      method: "POST",
      token: publisherToken,
      body: { entityKind: "Product", entityId: productId, proposedChanges: { titleFa: "دیگر" } },
    });
    ok("second pending request for the same entity → 409", duplicate.status === 409, `status=${duplicate.status}`);

    const emptyChanges = await api("/approvals", {
      method: "POST",
      token: publisherToken,
      body: { entityKind: "Product", entityId: "00000000-0000-0000-0000-000000000000", proposedChanges: { titleFa: "x" } },
    });
    ok("unknown entity → 404", emptyChanges.status === 404, `status=${emptyChanges.status}`);

    const publisherReviews = await api(`/approvals/${approvalA}/review`, {
      method: "PATCH",
      token: publisherToken,
      body: { status: "approved" },
    });
    ok("publisher cannot review (403)", publisherReviews.status === 403, `status=${publisherReviews.status}`);

    const reject = await api(`/approvals/${approvalA}/review`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "rejected", reviewNote: "آزمایشی" },
    });
    ok("admin rejects the request", reject.json?.data?.status === "rejected", `status=${reject.status}`);

    const afterReject = await api(`/products/${productId}`, { token: adminToken });
    ok("rejection applies NOTHING to the product", afterReject.json?.data?.titleFa === originalTitle, `title=${afterReject.json?.data?.titleFa}`);

    const reviewedAgain = await api(`/approvals/${approvalA}/review`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "approved" },
    });
    ok("a decided request cannot be decided twice (409)", reviewedAgain.status === 409, `status=${reviewedAgain.status}`);

    // ── withdraw path ──
    const submitB = await api("/approvals", {
      method: "POST",
      token: publisherToken,
      body: { entityKind: "Product", entityId: productId, proposedChanges: { titleFa: "پیشنهاد دوم" } },
    });
    const approvalB = submitB.json?.data?.id ?? null;
    const withdraw = await api(`/approvals/${approvalB}/withdraw`, { method: "PATCH", token: publisherToken });
    ok("requester can withdraw a pending request", withdraw.json?.data?.status === "withdrawn", `status=${withdraw.status}`);

    const reviewWithdrawn = await api(`/approvals/${approvalB}/review`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "approved" },
    });
    ok("withdrawn request cannot be approved (409)", reviewWithdrawn.status === 409, `status=${reviewWithdrawn.status}`);

    // ── approve path APPLIES the change ──
    const submitC = await api("/approvals", {
      method: "POST",
      token: publisherToken,
      body: { entityKind: "Product", entityId: productId, proposedChanges: { titleFa: proposedTitle } },
    });
    const approvalC = submitC.json?.data?.id ?? null;
    const approve = await api(`/approvals/${approvalC}/review`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "approved" },
    });
    ok("admin approves the request", approve.json?.data?.status === "approved", `status=${approve.status} ${approve.text.slice(0, 140)}`);

    const afterApprove = await api(`/products/${productId}`, { token: adminToken });
    ok("approval APPLIED the proposed title", afterApprove.json?.data?.titleFa === proposedTitle, `title=${afterApprove.json?.data?.titleFa}`);

    // cleanup: put the original title back through the normal update route.
    const restore = await api(`/products/${productId}`, {
      method: "PATCH",
      token: adminToken,
      body: { titleFa: originalTitle },
    });
    ok("product title restored", restore.json?.data?.titleFa === originalTitle, `status=${restore.status}`);
  }

  // ── Settlements: READ-ONLY (the payout flow must stay gone) ──────────────
  //
  // Onito pays no publisher out: the customer transfers card-to-card straight
  // into the publisher's OWN card and the publisher confirms the receipt
  // (money never passes through the platform). The create/approve/pay engine
  // was removed for that reason — these checks fail loudly if one of those
  // routes is ever reintroduced, because a payout mutation here would compute
  // a payment the customer already made.
  const historical = await api("/settlements?pageSize=5", { token: adminToken });
  ok(
    "GET /settlements still lists historical rows (read-only)",
    historical.status === 200 && Array.isArray(historical.json?.data?.data),
    `status=${historical.status}`
  );

  const payoutCreate = await api("/settlements", {
    method: "POST",
    token: adminToken,
    body: {
      publisherId,
      periodStart: new Date(Date.now() - 3 * 365 * 24 * 60 * 60 * 1000).toISOString(),
      periodEnd: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  ok("POST /settlements is gone (404)", payoutCreate.status === 404, `status=${payoutCreate.status}`);

  const payoutStatus = await api(
    "/settlements/00000000-0000-0000-0000-000000000000/status",
    { method: "PATCH", token: adminToken, body: { status: "paid", transactionId: "x" } }
  );
  ok("PATCH /settlements/:id/status is gone (404)", payoutStatus.status === 404, `status=${payoutStatus.status}`);

  const publisherSettlements = await api("/settlements", { token: publisherToken });
  ok(
    "publishers have no settlements surface (403)",
    publisherSettlements.status === 403,
    `status=${publisherSettlements.status}`
  );

  // ── Duplicate values are 409, never 500 ─────────────────────────────────
  // Every one of these columns is UNIQUE; before the shared
  // `withUniqueConflict` helper the Prisma constraint error escaped as a 500.
  const productsForDup = await api("/products?pageSize=2", { token: adminToken });
  const [productA, productB] = productsForDup.json?.data?.data ?? [];
  if (productA && productB) {
    const dupProduct = await api(`/products/${productA.id}`, {
      method: "PATCH",
      token: adminToken,
      body: { slug: productB.slug },
    });
    ok("duplicate product slug → 409 (not 500)", dupProduct.status === 409, `status=${dupProduct.status}`);

    const unchanged = await api(`/products/${productA.id}`, { token: adminToken });
    ok("the rejected update changed nothing", unchanged.json?.data?.slug === productA.slug);
  }

  const publishers = await api("/publishers?pageSize=2", { token: adminToken });
  const existingPublisher = (publishers.json?.data?.data ?? [])[0];
  if (existingPublisher) {
    const dupPublisher = await api("/publishers", {
      method: "POST",
      token: adminToken,
      body: { slug: existingPublisher.slug, nameFa: "ناشر تکراری" },
    });
    ok("duplicate publisher slug → 409 (not 500)", dupPublisher.status === 409, `status=${dupPublisher.status}`);
  }

  const plansForDup = await api("/payment-plans", { token: adminToken });
  const existingPlan = (plansForDup.json?.data ?? [])[0];
  if (existingPlan) {
    const dupPlan = await api("/payment-plans", {
      method: "POST",
      token: adminToken,
      body: {
        slug: existingPlan.slug,
        nameFa: "طرح تکراری",
        installmentCount: 2,
        interestRatePercent: 0,
        isActive: true,
      },
    });
    ok("duplicate payment-plan slug → 409 (not 500)", dupPlan.status === 409, `status=${dupPlan.status}`);
  }

  const campForDup = await api("/campaigns?pageSize=2", { token: adminToken });
  const [campA, campB] = campForDup.json?.data?.data ?? [];
  if (campA && campB) {
    const dupCampaign = await api(`/campaigns/${campA.id}`, {
      method: "PATCH",
      token: adminToken,
      body: { slug: campB.slug },
    });
    ok("duplicate campaign slug → 409 (not 500)", dupCampaign.status === 409, `status=${dupCampaign.status}`);
  }

  // ── Audit trail ─────────────────────────────────────────────────────────
  const auditToday = await api(
    `/audit-logs?from=${encodeURIComponent(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())}&pageSize=100`,
    { token: adminToken }
  );
  const actions = (auditToday.json?.data?.data ?? []).map((row) => row.action);
  ok("audit trail is readable", auditToday.status === 200 && Array.isArray(actions), `status=${auditToday.status}`);
  ok("audit recorded the setting change", actions.includes("UPDATE_SETTING"), `actions=${[...new Set(actions)].slice(0, 12).join(",")}`);
  ok("audit recorded the approval decisions", actions.includes("APPROVE_APPROVAL_REQUEST") && actions.includes("REJECT_APPROVAL_REQUEST"));
  const firstAudit = (auditToday.json?.data?.data ?? [])[0] ?? {};
  ok("audit rows carry the actor", !!firstAudit.user?.displayName || !!firstAudit.userId, `keys=${Object.keys(firstAudit).join(",")}`);

  const auditByKind = await api("/audit-logs?entityKind=ApprovalRequest&pageSize=50", { token: adminToken });
  ok("audit filters by entityKind", (auditByKind.json?.data?.data ?? []).some((row) => row.entityKind === "ApprovalRequest"), `total=${auditByKind.json?.data?.total}`);

  const customerAudit = await api("/audit-logs", { token: customerToken });
  ok("customer cannot read the audit trail (403)", customerAudit.status === 403, `status=${customerAudit.status}`);

  // ── Cleanup ─────────────────────────────────────────────────────────────
  if (postId) await api(`/content/posts/${postId}`, { method: "DELETE", token: adminToken });
  if (faqId) await api(`/content/faqs/${faqId}`, { method: "DELETE", token: adminToken });
  await api(`/content/settings/${settingKey}`, { method: "DELETE", token: adminToken });
  const gone = await api(`/content/posts/${postId}`, { token: adminToken });
  ok("cleanup: deleted post is gone (404)", gone.status === 404, `status=${gone.status}`);

  console.log(`\n${failed === 0 ? "✅" : "❌"} ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("test crashed:", err);
  process.exit(1);
});
