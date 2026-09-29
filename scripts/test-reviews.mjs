/**
 * End-to-end smoke test for product reviews (نظرات محصول).
 *
 * The rules this suite locks in:
 *  1. reading reviews is PUBLIC; writing needs a session
 *  2. one review per customer per product (409 on a second one)
 *  3. a publisher CANNOT review its own product
 *  4. pros/cons round-trip as arrays and are de-duplicated/trimmed
 *  5. only APPROVED reviews move the product's rating/reviewsCount
 *  6. an edit re-opens moderation when the policy turns auto-approval off
 *  7. the `reviews` content setting switches auto-approval and
 *     verified-purchase-only, and the default policy is "publish immediately"
 *  8. "was this helpful" toggles for one user and cannot double count
 *  9. replies nest (reply → reply to that reply) and the depth cap is enforced
 * 10. hiding/deleting a reply or a review is author-or-moderator
 * 11. the author is notified when their review is decided
 * 12. the authors' phone numbers are never exposed (masked when unnamed)
 *
 * Requires the backend on :4000 with a seeded DB. Everything it creates is
 * deleted and every product aggregate/setting it touches is restored.
 *
 *   node scripts/test-reviews.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api";
const ADMIN_PHONE = "09120000000";
const CUSTOMER_PHONE = "09121111111";
const PUBLISHER_PHONE = "09130000000";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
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
  return undefined;
}
const DATABASE_URL = readDatabaseUrl();
const isLocalDb = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL ?? "");
const PG = {
  connectionString: DATABASE_URL,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
};

async function req(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

const db = new pg.Client(PG);
await db.connect();

const login = async (phone, password) =>
  (
    await req("/v1/auth/login", { method: "POST", body: { phone, password } })
  ).json?.data?.accessToken;

/** The product under test + its original aggregates, restored in `finally`. */
let product = null;
let productSnapshot = null;
/** A product the customer PAID for — proves the verified flag can be true. */
let boughtProduct = null;
let boughtSnapshot = null;
let settingSnapshot = null;
const createdReviewIds = [];
const createdCommentIds = [];

try {
  const adminToken = await login(ADMIN_PHONE, "Onito-Admin-1234");
  const customerToken = await login(CUSTOMER_PHONE, "Demo-1234");
  const publisherToken = await login(PUBLISHER_PHONE, "Demo-1234");
  check("three sessions acquired", Boolean(adminToken && customerToken && publisherToken));

  /**
   * "The demo customer has actually PAID for this product" — the only honest
   * source of the verified-purchase flag. The phone placeholder is passed in so
   * each query keeps its own parameter numbering ($1/$2).
   */
  const paidForCustomer = (param) => `
    EXISTS (
      SELECT 1 FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN customers c ON c.id = o.customer_id
       WHERE oi.product_id = p.id
         AND c.user_id = (SELECT id FROM users WHERE phone = ${param})
         AND o.payment_status = 'paid'
    )`;

  // A product the publisher OWNS (so the self-review guard is exercisable) and
  // that the customer has NOT bought (so "verified purchase" must be false).
  // Both constraints matter: the demo data does contain paid orders, and picking
  // a product the customer already bought silently turns the verified checks
  // into their opposite.
  const owned = await db.query(
    `SELECT p.id, p.title_fa, p.rating, p.reviews_count, pub.id AS publisher_id
       FROM products p
       JOIN publishers pub ON pub.id = p.publisher_id
       JOIN publisher_members pm ON pm.publisher_id = pub.id
       JOIN users u ON u.id = pm.user_id
      WHERE u.phone = $1 AND p.status <> 'archived' AND NOT ${paidForCustomer("$2")}
      ORDER BY p.slug
      LIMIT 1`,
    [PUBLISHER_PHONE, CUSTOMER_PHONE]
  );

  // And one the customer HAS paid for, to prove the flag can be true too — and
  // that they have not ALREADY reviewed (one review per product is the rule).
  const bought = await db.query(
    `SELECT p.id, p.title_fa, p.rating, p.reviews_count
       FROM products p
      WHERE p.status <> 'archived' AND ${paidForCustomer("$1")}
        AND NOT EXISTS (
          SELECT 1 FROM product_reviews r
           JOIN users u2 ON u2.id = r.user_id
           WHERE r.product_id = p.id AND u2.phone = $1
        )
      ORDER BY p.slug
      LIMIT 1`,
    [CUSTOMER_PHONE]
  );
  const row = owned.rows[0];
  if (!row) throw new Error("no publisher-owned product found — run the seeds first");
  product = row;
  boughtProduct = bought.rows[0] ?? null;
  productSnapshot = {
    rating: String(row.rating),
    reviewsCount: Number(row.reviews_count),
  };
  boughtSnapshot = boughtProduct
    ? { rating: String(boughtProduct.rating), reviewsCount: Number(boughtProduct.reviews_count) }
    : null;

  const settingRow = await db.query("SELECT value FROM settings WHERE key = 'reviews'");
  settingSnapshot = settingRow.rows[0]?.value ?? null;

  const summaryOf = async () =>
    (await req(`/v1/reviews/summary?productId=${product.id}`)).json?.data;

  // The product may already carry demo reviews, so every score assertion is a
  // DELTA against this baseline instead of an absolute number.
  const baselineRows = await db.query(
    "SELECT rating FROM product_reviews WHERE product_id = $1 AND status = 'approved'",
    [product.id]
  );
  const baseCount = baselineRows.rows.length;
  const baseSum = baselineRows.rows.reduce((sum, r) => sum + Number(r.rating), 0);
  const baseBreakdown = [0, 0, 0, 0, 0];
  for (const r of baselineRows.rows) baseBreakdown[Number(r.rating) - 1] += 1;
  const avgWith = (count, sum) =>
    count ? Math.round((sum / count) * 10) / 10 : 0;
  /** The average once ONE more review with `rating` exists. */
  const avgWithExtra = (rating) => avgWith(baseCount + 1, baseSum + rating);

  // ── 1. Public reads ────────────────────────────────────────────────
  const anonList = await req(`/v1/reviews?productId=${product.id}`);
  check("anyone can read a product's reviews", anonList.status === 200, `status=${anonList.status}`);
  const anonSummary = await summaryOf();
  check(
    "anyone can read the rating summary",
    anonSummary?.productId === product.id && Array.isArray(anonSummary?.breakdown),
    `count=${anonSummary?.reviewsCount}`
  );
  check("summary breakdown has five buckets", anonSummary?.breakdown?.length === 5);

  // ── 2. Writing needs a session ─────────────────────────────────────
  const anonCreate = await req("/v1/reviews", {
    method: "POST",
    body: { productId: product.id, rating: 5, body: "نظر بدون ورود به حساب کاربری" },
  });
  check("writing a review needs a session", anonCreate.status === 401, `status=${anonCreate.status}`);

  // ── 3. Publisher cannot review its own product ─────────────────────
  const selfReview = await req("/v1/reviews", {
    method: "POST",
    token: publisherToken,
    body: { productId: product.id, rating: 5, body: "ناشر برای محصول خودش نظر می‌نویسد" },
  });
  check(
    "a publisher cannot review its own product",
    selfReview.status === 403,
    `status=${selfReview.status}`
  );

  // ── 4. Validation ──────────────────────────────────────────────────
  const badRating = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: { productId: product.id, rating: 9, body: "امتیاز خارج از محدوده مجاز است" },
  });
  check("a rating outside 1–5 is rejected", badRating.status === 400, `status=${badRating.status}`);
  const tooShort = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: { productId: product.id, rating: 4, body: "کوتاه" },
  });
  check("a too-short body is rejected", tooShort.status === 400, `status=${tooShort.status}`);

  // ── 5. The happy path, with pros and cons ──────────────────────────
  const created = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: {
      productId: product.id,
      rating: 5,
      titleFa: "بازی فوق‌العاده",
      body: "کیفیت قطعات و روایت داستانی این بازی واقعاً بالاست و برای جمع‌های دوستانه عالی است.",
      // Duplicates and blanks must be cleaned up by the server.
      pros: ["کیفیت قطعات", "  کیفیت قطعات  ", "", "روایت داستانی"],
      cons: ["قیمت نسبتاً بالا"],
    },
  });
  const review = created.json?.data;
  check("a signed-in customer can review", created.status === 201, `status=${created.status}`);
  if (!review?.id) throw new Error(`review was not created: ${JSON.stringify(created.json)}`);
  createdReviewIds.push(review.id);

  check("default policy publishes immediately", review.status === "approved", review.status);
  check(
    "pros are trimmed and de-duplicated",
    JSON.stringify(review.pros) === JSON.stringify(["کیفیت قطعات", "روایت داستانی"]),
    JSON.stringify(review.pros)
  );
  check("cons round-trip", JSON.stringify(review.cons) === JSON.stringify(["قیمت نسبتاً بالا"]));
  check("the author is flagged as the owner", review.isMine === true);
  // Regression: a candidate id set that was not resolved against the real
  // permission badged ordinary customers as «تیم اونیتو».
  check(
    "an ordinary customer is NOT badged as staff",
    review.author?.isStaff === false,
    String(review.author?.isStaff)
  );
  check("a non-buyer is not a verified purchase", review.isVerifiedPurchase === false);
  check(
    "the author's phone number is never exposed",
    typeof review.author?.name === "string" && !review.author.name.includes(CUSTOMER_PHONE),
    review.author?.name
  );

  // ── 6. One review per customer per product ─────────────────────────
  const duplicate = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: { productId: product.id, rating: 3, body: "تلاش برای ثبت نظر دوم روی همان محصول" },
  });
  check("a second review for the same product is refused", duplicate.status === 409, `status=${duplicate.status}`);

  // ── 7. Aggregates ──────────────────────────────────────────────────
  const afterCreate = await summaryOf();
  check(
    "the summary counts the new review",
    afterCreate?.reviewsCount === baseCount + 1,
    `count=${afterCreate?.reviewsCount} (baseline ${baseCount})`
  );
  check(
    "the average follows the rating",
    afterCreate?.averageRating === avgWithExtra(5),
    `avg=${afterCreate?.averageRating} expected=${avgWithExtra(5)}`
  );
  check(
    "the breakdown bucket is right",
    afterCreate?.breakdown?.[4] === baseBreakdown[4] + 1,
    JSON.stringify(afterCreate?.breakdown)
  );

  const productDetail = await req(`/v1/products/${product.id}`, { token: adminToken });
  check(
    "the product aggregate was recomputed",
    Number(productDetail.json?.data?.rating) === avgWithExtra(5) &&
      Number(productDetail.json?.data?.reviewsCount) === baseCount + 1,
    `rating=${productDetail.json?.data?.rating} count=${productDetail.json?.data?.reviewsCount}`
  );

  // ── 8. Editing ─────────────────────────────────────────────────────
  const foreignEdit = await req(`/v1/reviews/${review.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { rating: 1 },
  });
  check(
    "a moderator cannot rewrite someone's review",
    foreignEdit.status === 403,
    `status=${foreignEdit.status}`
  );

  const edited = await req(`/v1/reviews/${review.id}`, {
    method: "PATCH",
    token: customerToken,
    body: { rating: 4, cons: ["قیمت بالا", "حجم جعبه"] },
  });
  check("the author can edit their review", edited.status === 200, `status=${edited.status}`);
  const afterEdit = await summaryOf();
  check(
    "the average follows the edit",
    afterEdit?.averageRating === avgWith(baseCount + 1, baseSum + 4),
    `avg=${afterEdit?.averageRating}`
  );
  check(
    "cons were replaced",
    JSON.stringify(edited.json?.data?.cons) === JSON.stringify(["قیمت بالا", "حجم جعبه"])
  );

  // ── 9. Helpful votes ───────────────────────────────────────────────
  const vote1 = await req(`/v1/reviews/${review.id}/helpful`, { method: "POST", token: adminToken });
  check("a vote marks the review helpful", vote1.json?.data?.helpfulCount === 1, `count=${vote1.json?.data?.helpfulCount}`);
  check("the voter's state flips on", vote1.json?.data?.hasVotedHelpful === true);
  const vote2 = await req(`/v1/reviews/${review.id}/helpful`, { method: "POST", token: adminToken });
  check("voting again takes the vote back", vote2.json?.data?.helpfulCount === 0, `count=${vote2.json?.data?.helpfulCount}`);
  const seenByVoter = await req(`/v1/reviews?productId=${product.id}`, { token: customerToken });
  check(
    "the list reports the caller's own vote state",
    seenByVoter.json?.data?.data?.find((r) => r.id === review.id)?.hasVotedHelpful === false
  );

  // ── 10. Threaded replies ───────────────────────────────────────────
  const anonReply = await req(`/v1/reviews/${review.id}/comments`, {
    method: "POST",
    body: { body: "پاسخ بدون ورود به حساب" },
  });
  check("replying needs a session", anonReply.status === 401, `status=${anonReply.status}`);

  // Admin replies — staff replies must be badged.
  const staffReply = await req(`/v1/reviews/${review.id}/comments`, {
    method: "POST",
    token: adminToken,
    body: { body: "ممنون از نظر شما؛ نسخهٔ جدید با کیفیت بهتری در راه است." },
  });
  const reply1 = staffReply.json?.data;
  check("a staff member can reply", staffReply.status === 201, `status=${staffReply.status}`);
  check("a staff reply is badged as staff", reply1?.author?.isStaff === true);
  if (reply1?.id) createdCommentIds.push(reply1.id);

  // Customer answers the staff reply — reply-to-reply.
  const nested = await req(`/v1/reviews/${review.id}/comments`, {
    method: "POST",
    token: customerToken,
    body: { body: "ممنون، حتماً نسخهٔ جدید را هم امتحان می‌کنم.", parentId: reply1?.id },
  });
  const reply2 = nested.json?.data;
  check("a reply to a reply is accepted", nested.status === 201, `status=${nested.status}`);
  check("the nested reply points at its parent", reply2?.parentId === reply1?.id);
  if (reply2?.id) createdCommentIds.push(reply2.id);

  const thread = await req(`/v1/reviews/${review.id}`, { token: customerToken });
  check("replies nest in the review payload", thread.json?.data?.comments?.[0]?.replies?.length === 1);
  check("the review counts its whole thread", thread.json?.data?.commentsCount === 2, `count=${thread.json?.data?.commentsCount}`);

  // Depth cap: 3 levels is the default, so a 4th must be refused.
  const reply3 = await req(`/v1/reviews/${review.id}/comments`, {
    method: "POST",
    token: customerToken,
    body: { body: "سطح سوم پاسخ در همین بحث", parentId: reply2?.id },
  });
  check("a third level is still allowed", reply3.status === 201, `status=${reply3.status}`);
  if (reply3.json?.data?.id) createdCommentIds.push(reply3.json.data.id);
  const reply4 = await req(`/v1/reviews/${review.id}/comments`, {
    method: "POST",
    token: adminToken,
    body: { body: "سطح چهارم که نباید مجاز باشد", parentId: reply3.json?.data?.id },
  });
  check("the reply depth cap is enforced", reply4.status === 400, `status=${reply4.status}`);

  // ── 11. Reply ownership ────────────────────────────────────────────
  const foreignDelete = await req(`/v1/reviews/comments/${reply1?.id}`, {
    method: "DELETE",
    token: customerToken,
  });
  check(
    "only the author or a moderator may delete a reply",
    foreignDelete.status === 403,
    `status=${foreignDelete.status}`
  );
  const hidden = await req(`/v1/reviews/comments/${reply2?.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "hidden" },
  });
  check("a moderator can hide a reply", hidden.status === 200 && hidden.json?.data?.status === "hidden");
  const visible = await req(`/v1/reviews/${review.id}`);
  check(
    "a hidden reply is gone from the public thread",
    !JSON.stringify(visible.json?.data?.comments ?? []).includes(reply2?.id ?? "__none__")
  );
  const ownedDelete = await req(`/v1/reviews/comments/${reply1?.id}`, {
    method: "DELETE",
    token: adminToken,
  });
  check("a moderator can delete a reply", ownedDelete.status === 200, `status=${ownedDelete.status}`);

  // ── 12. Moderation + author notification ───────────────────────────
  const rejected = await req(`/v1/reviews/${review.id}/moderate`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "rejected", reason: "متن نظر نیاز به اصلاح دارد." },
  });
  check("a moderator can reject a review", rejected.status === 200, `status=${rejected.status}`);
  check("the reason is stored", rejected.json?.data?.rejectionReason?.length > 0);

  const afterReject = await summaryOf();
  check(
    "a rejected review leaves the public score",
    afterReject?.reviewsCount === baseCount,
    `count=${afterReject?.reviewsCount} (baseline ${baseCount})`
  );
  const productAfterReject = await req(`/v1/products/${product.id}`, { token: adminToken });
  check(
    "the product aggregate drops back to the baseline",
    Number(productAfterReject.json?.data?.reviewsCount) === baseCount &&
      Number(productAfterReject.json?.data?.rating) === avgWith(baseCount, baseSum),
    `rating=${productAfterReject.json?.data?.rating} expected=${avgWith(baseCount, baseSum)}`
  );

  const anonHidden = await req(`/v1/reviews/${review.id}`);
  check("a held review is hidden from the public", anonHidden.status === 404, `status=${anonHidden.status}`);
  const authorSeesIt = await req(`/v1/reviews/${review.id}`, { token: customerToken });
  check("its author can still read it", authorSeesIt.status === 200, `status=${authorSeesIt.status}`);

  const mine = await req("/v1/reviews/mine", { token: customerToken });
  check(
    "the author's own list shows the held review",
    (mine.json?.data?.data ?? []).some((r) => r.id === review.id && r.status === "rejected")
  );

  const inbox = await req("/v1/notifications?pageSize=50", { token: customerToken });
  check(
    "the author is notified about the decision",
    (inbox.json?.data?.data ?? []).some((n) => n.type === "review_moderated"),
    `notifications=${(inbox.json?.data?.data ?? []).length}`
  );

  const replyNotify = await req("/v1/notifications?pageSize=50", { token: customerToken });
  check(
    "the author is notified about replies",
    (replyNotify.json?.data?.data ?? []).some((n) => n.type === "review_reply")
  );

  const approved = await req(`/v1/reviews/${review.id}/moderate`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "approved" },
  });
  check("a rejected review can be approved later", approved.json?.data?.status === "approved");
  check("approving restores the score", (await summaryOf())?.reviewsCount === baseCount + 1);

  // ── 12b. A real purchase flips the verified flag ───────────────────
  if (boughtProduct && boughtSnapshot) {
    const verified = await req("/v1/reviews", {
      method: "POST",
      token: customerToken,
      body: {
        productId: boughtProduct.id,
        rating: 5,
        body: "این محصول را خریدم و بررسی می‌کنم که برچسب خرید تأییدشده درست ثبت شود.",
      },
    });
    check(
      "buying a product marks the review as a verified purchase",
      verified.json?.data?.isVerifiedPurchase === true,
      `verified=${verified.json?.data?.isVerifiedPurchase} product=${boughtProduct.title_fa}`
    );
    if (verified.json?.data?.id) {
      createdReviewIds.push(verified.json.data.id);
      const removedVerified = await req(`/v1/reviews/${verified.json.data.id}`, {
        method: "DELETE",
        token: customerToken,
      });
      check("that review can be deleted again", removedVerified.status === 200);
    }
  } else {
    check("a paid product exists for the verified-purchase check", false, "none found in demo data");
  }

  // ── 13. Policy setting ─────────────────────────────────────────────
  const policyOff = await req("/v1/content/settings/reviews", {
    method: "PUT",
    token: adminToken,
    body: { value: { autoApprove: false, requireVerifiedPurchase: false, maxReplyDepth: 3 } },
  });
  check("an admin can change the review policy", policyOff.status === 200, `status=${policyOff.status}`);

  const held = await req(`/v1/reviews/${review.id}`, {
    method: "PATCH",
    token: customerToken,
    body: { body: "ویرایش متن نظر در حالتی که تأیید خودکار خاموش است." },
  });
  check(
    "with auto-approval off an edit goes back to moderation",
    held.json?.data?.status === "pending",
    held.json?.data?.status
  );
  check("a pending edit leaves the public score", (await summaryOf())?.reviewsCount === baseCount);

  const verifiedOnly = await req("/v1/content/settings/reviews", {
    method: "PUT",
    token: adminToken,
    body: { value: { autoApprove: true, requireVerifiedPurchase: true, maxReplyDepth: 3 } },
  });
  check("verified-purchase-only can be enabled", verifiedOnly.status === 200);

  // The customer has no PAID order for this product, so a fresh review must fail.
  await db.query("DELETE FROM product_reviews WHERE product_id = $1 AND user_id = (SELECT id FROM users WHERE phone = $2)", [
    product.id,
    CUSTOMER_PHONE,
  ]);
  const blocked = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: { productId: product.id, rating: 5, body: "نظری که باید به‌خاطر نبود خرید رد شود." },
  });
  check(
    "verified-purchase-only rejects a non-buyer",
    blocked.status === 403,
    `status=${blocked.status}`
  );

  // ── 14. Delete ─────────────────────────────────────────────────────
  await req("/v1/content/settings/reviews", {
    method: "PUT",
    token: adminToken,
    body: { value: { autoApprove: true, requireVerifiedPurchase: false, maxReplyDepth: 3 } },
  });
  const second = await req("/v1/reviews", {
    method: "POST",
    token: customerToken,
    body: { productId: product.id, rating: 3, body: "نظر دوم برای بررسی حذف و بازمحاسبهٔ امتیاز." },
  });
  check("a re-added review works after the policy allows it", second.status === 201, `status=${second.status}`);
  const secondId = second.json?.data?.id;
  if (secondId) createdReviewIds.push(secondId);

  const removed = await req(`/v1/reviews/${secondId}`, { method: "DELETE", token: customerToken });
  check("the author can delete their review", removed.status === 200, `status=${removed.status}`);
  check("deleting recomputes the score", (await summaryOf())?.reviewsCount === baseCount);
} catch (err) {
  check(`suite ran without an unexpected error`, false, String(err?.message ?? err));
} finally {
  // Remove anything the suite created (cascades take the replies with them).
  for (const id of createdReviewIds) {
    await db.query("DELETE FROM product_reviews WHERE id = $1", [id]).catch(() => {});
  }
  for (const id of createdCommentIds) {
    await db.query("DELETE FROM review_comments WHERE id = $1", [id]).catch(() => {});
  }
  await db
    .query("DELETE FROM product_reviews WHERE product_id = $1 AND user_id = (SELECT id FROM users WHERE phone = $2)", [
      product?.id,
      CUSTOMER_PHONE,
    ])
    .catch(() => {});

  if (product && productSnapshot) {
    await db.query("UPDATE products SET rating = $1::numeric, reviews_count = $2 WHERE id = $3", [
      productSnapshot.rating,
      productSnapshot.reviewsCount,
      product.id,
    ]);
    const restored = await db.query("SELECT rating, reviews_count FROM products WHERE id = $1", [product.id]);
    console.log(
      `🧹 product aggregates restored: rating=${restored.rows[0]?.rating} reviews=${restored.rows[0]?.reviews_count}`
    );
  }
  if (boughtProduct && boughtSnapshot) {
    await db.query("UPDATE products SET rating = $1::numeric, reviews_count = $2 WHERE id = $3", [
      boughtSnapshot.rating,
      boughtSnapshot.reviewsCount,
      boughtProduct.id,
    ]);
  }

  if (settingSnapshot === null) {
    await db.query("DELETE FROM settings WHERE key = 'reviews'");
    console.log("🧹 reviews setting removed (was absent)");
  } else {
    await db.query("UPDATE settings SET value = $1 WHERE key = 'reviews'", [
      JSON.stringify(settingSnapshot),
    ]);
    console.log("🧹 reviews setting restored");
  }

  await db.end();
}

console.log(failures ? `\n❌ ${failures} check(s) failed` : "\n✅ all review checks passed");
process.exit(failures ? 1 : 0);
