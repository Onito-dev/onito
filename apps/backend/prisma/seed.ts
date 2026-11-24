import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/crypto.util";

const prisma = new PrismaClient();

const ALL_PERMISSIONS = [
  "community.bgg.manage",
  "community.games.read", "community.games.write", "community.games.publish", "community.articles.read", "community.articles.write", "community.articles.publish", "community.sessions.read", "community.sessions.support", "community.scoring.write", "community.shelf.read", "community.audit.read",
  "rewards.read", "rewards.manage",
  "dashboard.read",
  "products.read", "products.create", "products.update", "products.delete",
  "orders.read", "orders.create", "orders.update", "orders.cancel", "orders.refund",
  "customers.read", "customers.update",
  "publishers.read", "publishers.create", "publishers.update",
  // Historical settlement rows only: Onito has no publisher payout flow (the
  // customer pays card-to-card into the publisher's own card and the publisher
  // confirms the receipt), so there is nothing to create or approve.
  "settlements.read",
  "campaigns.read", "campaigns.create", "campaigns.update", "campaigns.publish",
  "payments.read", "payments.verify",
  "inventory.read", "inventory.adjust",
  "shipping.read", "shipping.create", "shipping.update", "shipping.delete",
  "coupons.read", "coupons.create", "coupons.update", "coupons.delete",
  "content.read", "content.create", "content.update", "content.delete",
  "users_roles.read", "users_roles.manage",
  "audit.read",
  "reports.read",
  "payment_plans.manage",
  // Publisher change approvals: `read` the queue, `review` decisions (an
  // approved request is APPLIED to the entity by the owning service).
  "approvals.read", "approvals.review",
  // Product reviews: anyone signed in may WRITE one (that is not a permission),
  // so only the moderation powers live here — approving/rejecting a review,
  // deleting someone else's, and hiding a reply in a thread.
  "reviews.moderate",
  "music.moderate",
] as const;

/** Role → permissions per the RBAC matrix in docs/architecture.md. */
const ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: [...ALL_PERMISSIONS],
  admin: ALL_PERMISSIONS.filter((p) => p !== "users_roles.manage"),
  content_manager: [
    "dashboard.read",
    "products.read", "products.update",
    "campaigns.read", "campaigns.create", "campaigns.update", "campaigns.publish",
    "content.read", "content.create", "content.update", "content.delete",
    "approvals.read", "approvals.review",
    // Review moderation is a content job — same team, same page as the rest of
    // the published storefront copy.
    "reviews.moderate",
  ],
  support_agent: [
    "dashboard.read",
    "products.read",
    "orders.read", "orders.create", "orders.update",
    "customers.read", "customers.update",
    "payments.read",
    "campaigns.read",
  ],
  warehouse_manager: [
    "dashboard.read",
    "products.read", "products.update",
    "orders.read", "orders.create", "orders.update",
    "inventory.read", "inventory.adjust",
    "shipping.read", "shipping.update",
  ],
  sales_manager: [
    "dashboard.read",
    "products.read", "products.update",
    "orders.read", "orders.create", "orders.update", "orders.cancel",
    "customers.read", "customers.update",
    "publishers.read", "publishers.create", "publishers.update",
    "campaigns.read", "campaigns.create", "campaigns.update",
    "payments.read",
    "shipping.read",
    "coupons.read", "coupons.create", "coupons.update",
    "approvals.read", "approvals.review",
  ],
  finance_manager: [
    "dashboard.read",
    "orders.read", "orders.refund",
    "publishers.read",
    "settlements.read",
    "payments.read", "payments.verify",
    "audit.read",
    "reports.read",
    "approvals.read",
  ],
  publisher: [
    "dashboard.read",
    "products.read", "products.create", "products.update", "products.delete",
    // products.* are service-scoped to the publisher's own products.
    "orders.read", "orders.create", "orders.update", // scoped to orders containing their own products
    // campaigns.*: the publisher panel creates/edits its own campaigns.
    // Final approval / publish is reserved for staff/admin.
    "campaigns.read", "campaigns.create", "campaigns.update",
    "payments.read",
    "payments.verify", // scoped to orders containing their own products
    "shipping.read", // scoped to shipments of orders containing their own products
    // No settlements.*: the publisher is PAID directly (card-to-card) and
    // confirms the receipt themselves — there is no statement to show them.
    "reports.read",
    // Discount codes for the publisher's OWN catalog: the coupon service pins
    // every code they create to their publisherId, and a coupon with no owning
    // publisher (a public code) can only be made by an admin.
    "coupons.read", "coupons.create", "coupons.update", "coupons.delete",
    // Stock of the publisher's OWN games (service-scoped by publisherId), so a
    // publisher can say how many copies they have instead of asking an admin.
    "inventory.read", "inventory.adjust",
    "rewards.read", "rewards.manage",
    "approvals.read", // own requests only — the service scopes by publisherId
  ],
  customer: [],
};

async function main() {
  // ── Permissions ────────────────────────────────────────────────
  const permissionIds = new Map<string, string>();
  for (const slug of ALL_PERMISSIONS) {
    const perm = await prisma.permission.upsert({
      where: { slug },
      update: {},
      create: { slug, description: slug },
    });
    permissionIds.set(slug, perm.id);
  }

  // Prune slugs the matrix no longer defines (e.g. the removed
  // `settlements.create/approve`). Only UNGRANTED rows are deleted: a
  // permission some role still holds is a real policy someone set, not drift.
  const stale = await prisma.permission.findMany({
    where: { slug: { notIn: [...ALL_PERMISSIONS] } },
    select: { id: true, slug: true, _count: { select: { roles: true } } },
  });
  const prunable = stale.filter((p) => p._count.roles === 0);
  if (prunable.length) {
    await prisma.permission.deleteMany({
      where: { id: { in: prunable.map((p) => p.id) } },
    });
    console.log(
      `   Pruned ${prunable.length} stale permission(s): ${prunable
        .map((p) => p.slug)
        .join(", ")}`
    );
  }

  // ── Roles + role_permissions ───────────────────────────────────
  for (const [slug, perms] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { slug },
      update: { nameFa: slug },
      create: { slug, nameFa: slug, isSystem: true },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: perms.map((p) => ({ roleId: role.id, permissionId: permissionIds.get(p)! })),
    });
  }

  // ── Super admin user ───────────────────────────────────────────
  const phone = process.env.SEED_ADMIN_PHONE || "09120000000";
  const password = process.env.SEED_ADMIN_PASSWORD || "Onito-Admin-1234";

  const admin = await prisma.user.upsert({
    where: { phone },
    update: { status: "active" },
    create: {
      phone,
      passwordHash: hashPassword(password),
      displayName: "مدیر کل",
      username: "super_admin",
      status: "active",
    },
  });

  const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { slug: "super_admin" } });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: superAdminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: superAdminRole.id },
  });

  // ── Cashback policy ───────────────────────────────────────────────────
  // Seeded INACTIVE: a fresh deployment never starts paying customers until an
  // admin turns it on (پنل ادمین → تنظیمات → کشبک, or
  // PUT /v1/content/settings/cashback { value: { ratePercent, isActive } }).
  // The key is still created so its shape is discoverable.
  await prisma.setting.upsert({
    where: { key: "cashback" },
    update: {},
    create: { key: "cashback", value: { ratePercent: 3, isActive: false } },
  });

  console.log("✅ Seed complete.");
  console.log(`   Admin login: phone=${phone} password=${password}`);
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
