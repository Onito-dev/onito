/**
 * End-to-end test: deleting / deactivating a publisher, and the publisher's bank
 * card number as the STOREFRONT sees it.
 *
 * The bug this locks down:
 *   • DELETE /v1/publishers/:id hard-deleted the row whenever the publisher had
 *     no products/campaigns — even when it owned financial settlements, whose
 *     RESTRICT foreign key made Prisma throw P2003 → HTTP 500. The admin panel
 *     showed «Internal server error» and the publisher was neither deleted nor
 *     deactivated.
 *   • The public catalog exposed the bank columns but no `bankCardInfo` object,
 *     which is what the storefront vendor page and the checkout read — so the
 *     card number the admin had just saved never reached the store, and a
 *     legacy payload kept overriding later edits.
 *
 * Scenario (self-contained: creates and removes its own rows):
 *   1. Create a scratch publisher + product through the API.
 *   2. The public catalog must expose its bankCardInfo (card + derived bank).
 *   3. An admin edit must win over the stale legacy payload, and nulling the
 *      card must really clear it.
 *   4. Adding a settlement, then DELETE → 200, deactivated (not 500).
 *   5. A deactivated publisher's product / vendor page must leave the storefront.
 *   6. With the settlement gone, DELETE → really deleted.
 */
import { readFileSync } from "node:fs";

const BASE = "http://localhost:4000/api/v1";
const SLUG = "zz-smoke-publisher";
const PRODUCT_SLUG = "zz-smoke-publisher-product";

let passed = 0;
let failed = 0;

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

/** Prisma Client never loads apps/backend/.env itself. */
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

const publicCatalog = async () => (await api("/catalog/products")).json?.data ?? [];
const publicVendors = async () => (await api("/catalog/publishers")).json?.data ?? [];

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const dbUrl = readDatabaseUrl();
  const prisma = new PrismaClient(dbUrl ? { datasources: { db: { url: dbUrl } } } : {});

  /** Always leave the database exactly as we found it. */
  async function cleanup() {
    const pub = await prisma.publisher.findUnique({ where: { slug: SLUG } });
    if (pub) {
      await prisma.product.deleteMany({ where: { publisherId: pub.id } });
      await prisma.settlement.deleteMany({ where: { publisherId: pub.id } });
      await prisma.publisherMember.deleteMany({ where: { publisherId: pub.id } });
      await prisma.publisher.deleteMany({ where: { id: pub.id } });
    }
  }

  await cleanup();

  const login = await api("/auth/login", {
    method: "POST",
    body: { phone: "09120000000", password: "Onito-Admin-1234" },
  });
  const adminToken = login.json?.data?.accessToken;
  ok("admin login", (login.status === 200 || login.status === 201) && !!adminToken, `status=${login.status}`);

  // ── 1) scratch publisher with a bank card ────────────────────────────────
  const created = await api("/publishers", {
    method: "POST",
    token: adminToken,
    body: {
      slug: SLUG,
      nameFa: "ناشر تست حذف",
      status: "active",
      sharePercent: 20,
      bankCardNumber: "6104330000000009",
      bankAccountHolder: "تست تستی",
    },
  });
  const publisherId = created.json?.data?.id;
  ok("publisher created", created.status === 201 && !!publisherId, `status=${created.status}`);

  let vendors = await publicVendors();
  let vendor = vendors.find((v) => v.slug === SLUG);
  ok("new publisher is public", !!vendor);
  ok(
    "public vendor exposes bankCardInfo.cardNumber",
    vendor?.bankCardInfo?.cardNumber === "6104330000000009",
    `got=${JSON.stringify(vendor?.bankCardInfo)}`
  );
  ok(
    "public vendor derives the bank name from the card BIN",
    vendor?.bankCardInfo?.bankName === "بانک ملت",
    `got=${vendor?.bankCardInfo?.bankName}`
  );
  ok(
    "public vendor exposes the account holder",
    vendor?.bankCardInfo?.accountHolderName === "تست تستی"
  );

  // ── 2) a legacy payload must never override a later admin edit ───────────
  // (store-seeded publishers carry a frozen `bankCardInfo` copy in `payload`)
  const current = await prisma.publisher.findUnique({ where: { id: publisherId } });
  await prisma.publisher.update({
    where: { id: publisherId },
    data: {
      payload: {
        ...(current?.payload ?? {}),
        bankCardInfo: {
          bankName: "بانک قدیمی",
          cardNumber: "9999999999999999",
          shebaNumber: "IR000000000000000000000000",
          accountHolderName: "نام قدیمی",
        },
      },
    },
  });
  vendor = (await publicVendors()).find((v) => v.slug === SLUG);
  ok(
    "edited card number wins over the stale payload copy",
    vendor?.bankCardInfo?.cardNumber === "6104330000000009",
    `got=${vendor?.bankCardInfo?.cardNumber}`
  );
  ok(
    "displayed bank name matches the card's own BIN",
    vendor?.bankCardInfo?.bankName === "بانک ملت",
    `got=${vendor?.bankCardInfo?.bankName}`
  );

  // A BIN we do not know: only then may the payload's bank name be used.
  await prisma.publisher.update({ where: { id: publisherId }, data: { bankCardNumber: "9999990000000000" } });
  vendor = (await publicVendors()).find((v) => v.slug === SLUG);
  ok(
    "unknown BIN falls back to the payload's bank name",
    vendor?.bankCardInfo?.bankName === "بانک قدیمی",
    `got=${vendor?.bankCardInfo?.bankName}`
  );
  await prisma.publisher.update({ where: { id: publisherId }, data: { bankCardNumber: "6104330000000009" } });

  const edited = await api(`/publishers/${publisherId}`, {
    method: "PATCH",
    token: adminToken,
    body: { bankCardNumber: "6219861000000007", bankSheba: "IR120620000000000000000001" },
  });
  ok("admin can edit the card", edited.status === 200, `status=${edited.status}`);
  vendor = (await publicVendors()).find((v) => v.slug === SLUG);
  ok("storefront shows the freshly saved card", vendor?.bankCardInfo?.cardNumber === "6219861000000007", `got=${vendor?.bankCardInfo?.cardNumber}`);
  ok("storefront shows the saved sheba", vendor?.bankCardInfo?.shebaNumber === "IR120620000000000000000001");

  // ── 3) an emptied card input must CLEAR the column ───────────────────────
  const cleared = await api(`/publishers/${publisherId}`, {
    method: "PATCH",
    token: adminToken,
    body: { bankCardNumber: null },
  });
  ok("clearing the card is accepted", cleared.status === 200, `status=${cleared.status}`);
  const afterClear = await prisma.publisher.findUnique({ where: { id: publisherId } });
  ok("clearing the card really nulls the column", afterClear?.bankCardNumber === null, `got=${afterClear?.bankCardNumber}`);
  vendor = (await publicVendors()).find((v) => v.slug === SLUG);
  ok("storefront no longer shows a card", !vendor?.bankCardInfo?.cardNumber);

  // ── 4) a publisher with sales history is deactivated, never 500 ──────────
  await api(`/publishers/${publisherId}`, {
    method: "PATCH",
    token: adminToken,
    body: { bankCardNumber: "6104330000000009" },
  });
  await prisma.product.create({
    data: {
      slug: PRODUCT_SLUG,
      publisherId,
      titleFa: "محصول تست ناشر",
      status: "active",
      priceToman: 500000n,
    },
  });
  await prisma.settlement.create({
    data: {
      publisherId,
      periodStart: new Date("2026-01-01"),
      periodEnd: new Date("2026-01-31"),
      status: "draft",
    },
  });

  ok("scratch product is in the public catalog", (await publicCatalog()).some((p) => p.slug === PRODUCT_SLUG));

  const first = await api(`/publishers/${publisherId}`, { method: "DELETE", token: adminToken });
  ok("DELETE a publisher with settlements is not a 500", first.status === 200, `status=${first.status} body=${first.text.slice(0, 120)}`);
  ok("…it reports a deactivation", first.json?.data?.deactivated === true, JSON.stringify(first.json?.data));
  ok("…and the row survives as «closed»", (await prisma.publisher.findUnique({ where: { id: publisherId } }))?.status === "closed");
  ok("deactivated publisher leaves the public vendor list", !(await publicVendors()).some((v) => v.slug === SLUG));

  const vendorDetail = await api(`/catalog/publishers/${SLUG}`);
  ok("deactivated publisher's vendor page is 404", vendorDetail.status === 404, `status=${vendorDetail.status}`);
  const productDetail = await api(`/catalog/products/${PRODUCT_SLUG}`);
  ok("deactivated publisher's product is 404", productDetail.status === 404, `status=${productDetail.status}`);
  ok("deactivated publisher's products leave the catalog", !(await publicCatalog()).some((p) => p.slug === PRODUCT_SLUG));

  // ── 5) no references left → a real delete ────────────────────────────────
  await prisma.settlement.deleteMany({ where: { publisherId } });
  await prisma.product.deleteMany({ where: { publisherId } });
  const second = await api(`/publishers/${publisherId}`, { method: "DELETE", token: adminToken });
  ok("DELETE with no references really deletes", second.status === 200 && second.json?.data?.deleted === true, `status=${second.status} body=${second.text.slice(0, 120)}`);
  ok("row is gone", (await prisma.publisher.findUnique({ where: { id: publisherId } })) === null);

  await cleanup();
  await prisma.$disconnect();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error("FATAL", e);
  process.exit(1);
});
