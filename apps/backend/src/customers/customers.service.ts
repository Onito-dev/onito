import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreateCustomerAddressBody, UpdateCustomerAddressBody, UpdateCustomerBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

/**
 * A delivery address is "the same place" regardless of how it was typed:
 * Persian/Arabic digits, `ي`/`ك` variants, punctuation and extra spaces all
 * differ between the imported WooCommerce rows and a hand-typed copy. This key
 * normalizes all of that so duplicates can be merged.
 */
function normalizeAddressKey(address: {
  postalCode?: string | null;
  fullAddress?: string | null;
  city?: string | null;
  province?: string | null;
}): string {
  const clean = (value?: string | null) =>
    String(value ?? "")
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[أإآ]/g, "ا")
      .replace(/[\s,،.\-_/\\|]+/g, "")
      .toLowerCase();
  const fullAddress = clean(address.fullAddress);
  // The street address identifies the place; a blank one falls back to the
  // postal code + city so two empty-address rows still collapse together.
  return fullAddress || `${clean(address.postalCode)}|${clean(address.city)}`;
}

const CUSTOMER_INCLUDE = {
  // `fullName` (نام واقعی) travels next to `displayName` (نام نمایشی) so the
  // panels can show the customer's real name where identity matters — the name
  // on an invoice/parcel is read from the order/address, never from here.
  user: {
    select: { id: true, phone: true, email: true, displayName: true, fullName: true, createdAt: true },
  },
  tagLinks: { include: { tag: { select: { slug: true, nameFa: true } } } },
} satisfies Prisma.CustomerInclude;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where: Prisma.CustomerWhereInput = {};
    if (params.search) {
      where.user = {
        OR: [
          { displayName: contains(params.search) },
          { fullName: contains(params.search) },
          { phone: contains(params.search) },
          { email: contains(params.search) },
        ],
      };
    }
    if (typeof query.tag === "string" && query.tag) {
      where.tagLinks = { some: { tag: { slug: query.tag } } };
    }

    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: params.orderBy as Prisma.CustomerOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: CUSTOMER_INCLUDE,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        ...CUSTOMER_INCLUDE,
        addresses: true,
        orders: {
          select: {
            id: true, orderNumber: true, finalPayableToman: true,
            paymentStatus: true, orderStatus: true, createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });
    if (!customer) throw new NotFoundException("مشتری یافت نشد.");
    return customer;
  }

  /**
   * The customer's delivery addresses, MERGED by place.
   *
   * Imported/legacy rows can repeat the same address several times over (one
   * per historical order) with different titles, and the checkout rendered every
   * single one — a heavy account saw a wall of near-identical addresses. Only
   * the first row per normalized place is returned (default first, then newest),
   * so the list is stable and the customer's default stays on top. The extra DB
   * rows are left untouched rather than deleted: orders still reference them.
   */
  async listMyAddresses(user: AuthUser) {
    const customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("پروفایل مشتری یافت نشد.");
    const addresses = await this.prisma.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    const seen = new Set<string>();
    return addresses.filter((address) => {
      const key = normalizeAddressKey(address);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async createMyAddress(body: CreateCustomerAddressBody, user: AuthUser, ip?: string) {
    const customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("پروفایل مشتری یافت نشد.");

    // Idempotent create: re-submitting an address the customer already has (the
    // same place, whatever the title) returns the existing row instead of adding
    // yet another duplicate. The ordering matches `listMyAddresses`, so the row
    // returned is the one the merged list keeps.
    const existing = await this.prisma.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    const key = normalizeAddressKey(body);
    const duplicate = existing.find((address) => normalizeAddressKey(address) === key);
    if (duplicate) return duplicate;

    const address = await this.prisma.$transaction(async (tx) => {
      if (body.isDefault || !(await tx.customerAddress.count({ where: { customerId: customer.id } }))) {
        await tx.customerAddress.updateMany({ where: { customerId: customer.id }, data: { isDefault: false } });
      }
      return tx.customerAddress.create({ data: { ...body, customerId: customer.id, isDefault: body.isDefault ?? false } });
    });
    await this.audit.write({ actor: user, ip, action: "CREATE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: address.id, newValue: body });
    return address;
  }

  async updateMyAddress(id: string, body: UpdateCustomerAddressBody, user: AuthUser, ip?: string) {
    const existing = await this.prisma.customerAddress.findFirst({ where: { id, customer: { userId: user.id } } });
    if (!existing) throw new NotFoundException("آدرس یافت نشد.");
    const address = await this.prisma.$transaction(async (tx) => {
      if (body.isDefault) await tx.customerAddress.updateMany({ where: { customerId: existing.customerId }, data: { isDefault: false } });
      return tx.customerAddress.update({ where: { id }, data: body });
    });
    await this.audit.write({ actor: user, ip, action: "UPDATE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: id, newValue: body });
    return address;
  }

  async deleteMyAddress(id: string, user: AuthUser, ip?: string) {
    const existing = await this.prisma.customerAddress.findFirst({ where: { id, customer: { userId: user.id } } });
    if (!existing) throw new NotFoundException("آدرس یافت نشد.");
    await this.prisma.customerAddress.delete({ where: { id } });
    if (existing.isDefault) {
      const replacement = await this.prisma.customerAddress.findFirst({ where: { customerId: existing.customerId }, orderBy: { createdAt: "desc" } });
      if (replacement) await this.prisma.customerAddress.update({ where: { id: replacement.id }, data: { isDefault: true } });
    }
    await this.audit.write({ actor: user, ip, action: "DELETE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: id });
    return { id };
  }

  async update(id: string, body: UpdateCustomerBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("مشتری یافت نشد.");

    const data: Prisma.CustomerUpdateInput = {};
    if (body.internalNotes !== undefined) data.internalNotes = body.internalNotes;
    if (body.tags !== undefined) {
      data.tagLinks = {
        deleteMany: {},
        create: body.tags.map((slug) => ({ tag: { connect: { slug } } })),
      };
    }

    const customer = await this.prisma.customer.update({ where: { id }, data });
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_CUSTOMER",
      entityKind: "Customer",
      entityId: id,
      newValue: { internalNotes: body.internalNotes, tags: body.tags },
    });
    return customer;
  }
}