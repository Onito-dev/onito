/**
 * End-to-end smoke test for the campaign ↔ product unification:
 *
 *  1. A product whose campaign is LIVE is not sold as a ready product: it is
 *     absent from the public catalog list but still reachable by slug, flagged
 *     with `preorderCampaign`.
 *  2. The public campaign payload carries the LINKED PRODUCT as `game`, with the
 *     product's id in `gameId`/`productId` and the product's price as
 *     `basePriceToman` — the same number the order transaction charges.
 *  3. A campaign can only be created for a product of the SAME publisher, and
 *     its base price is always taken from that product (a posted value is
 *     ignored), so the pre-order page can never advertise another price.
 *  4. A product price change moves its campaigns' base price with it (panel view)
 *     and the public payload follows immediately (it is derived, not copied).
 *  5. A legacy cart line that carries the CAMPAIGN id where the product id
 *     belongs still checks out — resolved to the real product — instead of dying
 *     with «محصول نامعتبر».
 *
 * Requires the backend on :4000 with a seeded DB (npm run db:seed:demo).
 * Everything it creates is removed/restored at the end.
 *
 *   node scripts/test-campaign-product-sync.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { releaseOrderStock } from "./lib/inventory-cleanup.mjs";

const BASE = "http://localhost:4000/api";
// Lowercase: campaign slugs are validated as kebab-case, so an uppercase suffix
// would fail validation and make every ownership assertion pass for the wrong
// reason.
const SUFFIX = `-${Date.now().toString(36)}`;

function readDatabaseUrl() {
  for (const p of ["apps/backend/.env", "../apps/backend/.env"]) {
    try {
      const line = readFileSync(p, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("DATABASE_URL="));
      if (line) {
        const v = line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
        return v.replace("sslmode=require", "");
      }
    } catch {
      /* try next path */
    }
  }
  return process.env.DATABASE_URL;
}
const DATABASE_URL = readDatabaseUrl();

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

const createdCampaignIds = [];
const createdOrderIds = [];
let shipMethodId = null;
let priceRestore = null;

try {
  const aLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  const adminToken = aLogin.json?.data?.accessToken;
  check("admin login", Boolean(adminToken));

  const cLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09121111111", password: "Demo-1234" },
  });
  const customerToken = cLogin.json?.data?.accessToken;
  check("customer login", Boolean(customerToken));

  const methods = await req("/v1/shipping/methods?pageSize=100", { token: adminToken });
  shipMethodId = methods.json?.data?.data?.find((m) => m.isActive)?.id;
  check("shipping method available", Boolean(shipMethodId));

  // ── Fixtures: the live campaign + its product ─────────────────────
  const publicProducts = await req("/v1/catalog/products");
  const publicRows = publicProducts.json?.data ?? [];
  check("public catalog reachable", publicProducts.status === 200 && publicRows.length > 0);

  const publicCampaigns = await req("/v1/catalog/campaigns");
  const liveCampaign = (publicCampaigns.json?.data ?? []).find((c) => c.status === "active");
  check("a live campaign exists in the public catalog", Boolean(liveCampaign), liveCampaign?.slug);

  if (!liveCampaign) throw new Error("no active campaign to test against");

  const adminProducts = await req("/v1/products?pageSize=100", { token: adminToken });
  const adminRows = adminProducts.json?.data?.data ?? [];
  const linkedProductId = liveCampaign.productId ?? liveCampaign.gameId;
  const linkedProduct = adminRows.find((p) => p.id === linkedProductId);
  check("campaign links to a real product", Boolean(linkedProduct), `product=${linkedProduct?.slug}`);

  if (!linkedProduct) throw new Error("campaign's product not found");

  // ── 1. Not ready-to-ship while the campaign is live ───────────────
  check(
    "product with a live campaign is NOT in the ready-product catalog",
    !publicRows.some((p) => p.id === linkedProduct.id),
    `catalog has ${publicRows.length} products`,
  );
  check(
    "a product WITHOUT a live campaign stays in the catalog",
    publicRows.some((p) => p.id !== linkedProduct.id),
  );

  const detail = await req(`/v1/catalog/products/${linkedProduct.slug}`);
  const detailData = detail.json?.data;
  check("pre-order product still reachable by slug", detail.status === 200 && Boolean(detailData));
  check(
    "product detail flags the live campaign (preorderCampaign + campaignId + isKickstarter)",
    detailData?.preorderCampaign?.id === liveCampaign.id &&
      detailData?.campaignId === liveCampaign.id &&
      detailData?.isKickstarter === true,
    `preorderCampaign=${detailData?.preorderCampaign?.slug}`,
  );

  // ── 2. The campaign payload IS the product ────────────────────────
  check(
    "campaign gameId/productId point at the product",
    liveCampaign.gameId === linkedProduct.id && liveCampaign.productId === linkedProduct.id,
  );
  check(
    "campaign embeds the product as `game`",
    liveCampaign.game?.id === linkedProduct.id,
    `game=${liveCampaign.game?.slug}`,
  );
  check(
    "campaign base price == product price (the number the order charges)",
    Number(liveCampaign.basePriceToman) === Number(linkedProduct.priceToman) &&
      Number(liveCampaign.game?.priceToman) === Number(linkedProduct.priceToman),
    `base=${liveCampaign.basePriceToman} product=${linkedProduct.priceToman}`,
  );
  check(
    "campaign images fall back to the product's own art",
    typeof liveCampaign.heroBanner === "string" &&
      liveCampaign.heroBanner.length > 0 &&
      (!linkedProduct.coverUrl || liveCampaign.heroBanner === linkedProduct.coverUrl),
    `hero=${liveCampaign.heroBanner}`,
  );

  // ── 3. Ownership + derived base price on write ────────────────────
  const pLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { phone: "09130000000", password: "Demo-1234" },
  });
  const publisherToken = pLogin.json?.data?.accessToken;
  check("publisher login", Boolean(publisherToken));

  const pubProducts = await req("/v1/products?pageSize=100", { token: publisherToken });
  const ownProduct = pubProducts.json?.data?.data?.[0];
  check("publisher has own products", Boolean(ownProduct), ownProduct?.slug);
  const otherProduct = adminRows.find((p) => p.publisherId !== ownProduct?.publisherId);

  const campaignBody = (productId, publisherId) => ({
    slug: `sync-test${SUFFIX}`,
    titleFa: "کمپین تست همگام‌سازی",
    publisherId,
    productId,
    goalToman: 1000000,
    basePriceToman: 900000,
    status: "draft",
    tiers: [{ titleFa: "نسخه تست", priceToman: 900000, sortOrder: 1 }],
  });

  if (ownProduct && otherProduct) {
    const foreign = await req("/v1/campaigns", {
      method: "POST",
      token: adminToken,
      body: campaignBody(otherProduct.id, ownProduct.publisherId),
    });
    // The MESSAGE matters: a generic 400 (say a slug or field validation) would
    // otherwise look like the ownership rule firing.
    check(
      "campaign for another publisher's product → 400 (ownership message)",
      foreign.status === 400 && /تعلق ندارد/.test(foreign.json?.error?.message ?? ""),
      `status=${foreign.status} message=${foreign.json?.error?.message}`,
    );
  }

  const created = await req("/v1/campaigns", {
    method: "POST",
    token: publisherToken,
    body: campaignBody(ownProduct?.id, ownProduct?.publisherId),
  });
  const createdCampaign = created.json?.data;
  createdCampaignIds.push(createdCampaign?.id);
  check("publisher creates a campaign for their own product", created.status === 201, `status=${created.status}`);
  check(
    "posted base price is replaced by the product's price",
    Number(createdCampaign?.basePriceToman) === Number(ownProduct?.priceToman),
    `posted=900000 stored=${createdCampaign?.basePriceToman} product=${ownProduct?.priceToman}`,
  );

  // ── 4. A product price change reaches the campaign ─────────────────
  if (linkedProduct) {
    const newPrice = Number(linkedProduct.priceToman) + 1000;
    priceRestore = { id: linkedProduct.id, priceToman: Number(linkedProduct.priceToman) };
    const patch = await req(`/v1/products/${linkedProduct.id}`, {
      method: "PATCH",
      token: adminToken,
      body: { priceToman: newPrice },
    });
    check("product price updated", patch.status === 200, `status=${patch.status}`);

    const panelCampaign = await req(`/v1/campaigns/${liveCampaign.id}`, { token: adminToken });
    check(
      "campaign's stored base price follows the product (panel view)",
      Number(panelCampaign.json?.data?.basePriceToman) === newPrice,
      `base=${panelCampaign.json?.data?.basePriceToman} expected=${newPrice}`,
    );

    const afterPrice = await req(`/v1/catalog/campaigns/${liveCampaign.slug}`);
    check(
      "public campaign payload follows the product immediately (derived, not copied)",
      Number(afterPrice.json?.data?.basePriceToman) === newPrice,
      `base=${afterPrice.json?.data?.basePriceToman}`,
    );

    const restore = await req(`/v1/products/${linkedProduct.id}`, {
      method: "PATCH",
      token: adminToken,
      body: { priceToman: priceRestore.priceToman },
    });
    check("product price restored", restore.status === 200);
  }

  // ── 5. A legacy line (campaign id as productId) still checks out ───
  const legacyOrder = await req("/v1/orders", {
    method: "POST",
    token: customerToken,
    body: {
      items: [{ productId: liveCampaign.id, quantity: 1, campaignId: liveCampaign.id }],
      shippingMethodId: shipMethodId,
      recipientName: "تست همگام‌سازی",
      recipientPhone: "09121111111",
    },
  });
  const legacyOrderId = legacyOrder.json?.data?.id;
  if (legacyOrderId) createdOrderIds.push(legacyOrderId);
  // The CREATE response is the bare order row (no items), so the stored line is
  // read back — that is what proves the campaign id was resolved to the product.
  const legacyRead = legacyOrderId
    ? await req(`/v1/orders/${legacyOrderId}`, { token: customerToken })
    : { json: null };
  const legacyItem = legacyRead.json?.data?.items?.[0];
  check(
    "legacy campaign-id line is resolved to the real product (201)",
    legacyOrder.status === 201 && legacyItem?.productId === linkedProduct.id,
    `status=${legacyOrder.status} productId=${legacyItem?.productId}`,
  );
  check(
    "campaign line keeps the campaign reference",
    legacyItem?.campaignId === liveCampaign.id,
    `campaignId=${legacyItem?.campaignId}`,
  );

  if (createdCampaign?.id) {
    const cancel = await req(`/v1/campaigns/${createdCampaign.id}`, {
      method: "DELETE",
      token: publisherToken,
    });
    check("created campaign cancelled", cancel.status === 200, `status=${cancel.status}`);
  }
} catch (err) {
  check("test ran without exception", false, err.message);
} finally {
  const isLocalDb = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL ?? "");
  const client = new pg.Client({
    connectionString: DATABASE_URL,
    ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
  });
  await client.connect();

  if (priceRestore) {
    await client.query("UPDATE products SET price_toman = $1 WHERE id = $2", [
      priceRestore.priceToman,
      priceRestore.id,
    ]);
    await client.query("UPDATE campaigns SET base_price_toman = $1 WHERE product_id = $2", [
      priceRestore.priceToman,
      priceRestore.id,
    ]);
  }
  for (const orderId of createdOrderIds) {
    await releaseOrderStock(client, orderId);
    await client.query("DELETE FROM payment_installments WHERE order_id = $1", [orderId]);
    await client.query("DELETE FROM payments WHERE order_id = $1", [orderId]);
    await client.query("DELETE FROM order_events WHERE order_id = $1", [orderId]);
    await client.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
    await client.query("DELETE FROM orders WHERE id = $1", [orderId]);
  }
  await client.query("DELETE FROM campaign_tiers WHERE campaign_id IN (SELECT id FROM campaigns WHERE slug LIKE 'sync-test%')");
  await client.query("DELETE FROM campaigns WHERE slug LIKE 'sync-test%'");
  await client.end();
  console.log("🧹 test campaigns removed, product price restored");
}

console.log(failures === 0 ? "\n🎉 ALL CAMPAIGN↔PRODUCT CHECKS PASSED" : `\n💥 ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
