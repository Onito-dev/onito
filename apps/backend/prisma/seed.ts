import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/crypto.util";

const prisma = new PrismaClient();

const ALL_PERMISSIONS = [
  "dashboard.read",
  "products.read", "products.create", "products.update", "products.delete",
  "orders.read", "orders.update", "orders.cancel", "orders.refund",
  "customers.read", "customers.update",
  "publishers.read", "publishers.create", "publishers.update",
  "settlements.read", "settlements.create", "settlements.approve",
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
  ],
  support_agent: [
    "dashboard.read",
    "products.read",
    "orders.read", "orders.update",
    "customers.read", "customers.update",
    "payments.read",
    "campaigns.read",
  ],
  warehouse_manager: [
    "dashboard.read",
    "products.read", "products.update",
    "orders.read", "orders.update",
    "inventory.read", "inventory.adjust",
    "shipping.read", "shipping.update",
  ],
  sales_manager: [
    "dashboard.read",
    "products.read", "products.update",
    "orders.read", "orders.update", "orders.cancel",
    "customers.read", "customers.update",
    "publishers.read", "publishers.create", "publishers.update",
    "campaigns.read", "campaigns.create", "campaigns.update",
    "payments.read",
    "shipping.read",
    "coupons.read", "coupons.create", "coupons.update",
  ],
  finance_manager: [
    "dashboard.read",
    "orders.read", "orders.refund",
    "publishers.read",
    "settlements.read", "settlements.create", "settlements.approve",
    "payments.read", "payments.verify",
    "audit.read",
    "reports.read",
  ],
  publisher: [
    "dashboard.read",
    "products.read", "products.create", "products.update", "products.delete",
    // products.* are service-scoped to the publisher's own products.
    "orders.read", "orders.update", // scoped to orders containing their own products
    // campaigns.*: the publisher panel creates/edits/publishes/cancels its own
    // campaigns; service-level isolation restricts every action to publisherId.
    "campaigns.read", "campaigns.create", "campaigns.update", "campaigns.publish",
    "payments.read",
    "payments.verify", // scoped to orders containing their own products
    "shipping.read", // scoped to shipments of orders containing their own products
    "settlements.read",
    "reports.read",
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

  console.log("✅ Seed complete.");
  console.log(`   Admin login: phone=${phone} password=${password}`);
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());