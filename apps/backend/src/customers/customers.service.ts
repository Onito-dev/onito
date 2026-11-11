import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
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
 */function normalizeAddressKey(address: {
  postalCode?: string | null;
  fullAddress?: string | null;
  city?: string | null;
  province?: string | null;
  recipientName?: string | null;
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
  // postal code + city + recipient so distinct addresses without street detail do not collide.
  return fullAddress || `${clean(address.postalCode)}|${clean(address.city)}|${clean(address.recipientName)}`;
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

  private scope(actor: AuthUser, action: "read" | "update" = "read"): Prisma.CustomerWhereInput {
    if (actor.roles.some(role => ["admin", "super_admin"].includes(role))) return {};
    if (!actor.permissions.includes(`customers.${action}`) && !(actor.publisherId && actor.permissions.includes(`orders.${action}`))) throw new ForbiddenException("دسترسی غیرمجاز.");
    if (actor.publisherId) return { orders: { some: { items: { some: { product: { publisherId: actor.publisherId } } } } } };
    if (actor.roles.includes("publisher")) throw new ForbiddenException("دسترسی غیرمجاز.");
    return {};
  }

  private async requireCustomer(id: string, actor: AuthUser, action: "read" | "update" = "read") {
    const customer = await this.prisma.customer.findFirst({ where: { id, ...this.scope(actor, action) } });
    if (!customer) throw new NotFoundException("مشتری یافت نشد.");
    return customer;
  }

  async list(query: Record<string, unknown>, actor: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.CustomerWhereInput = this.scope(actor);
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

  async get(id: string, actor: AuthUser) {
    await this.requireCustomer(id, actor);
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        ...CUSTOMER_INCLUDE,
        addresses: true,
        orders: {
          ...(actor.publisherId && !actor.roles.some(role => ["admin", "super_admin"].includes(role)) ? { where: { items: { some: { product: { publisherId: actor.publisherId } } } } } : {}),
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
    let customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) {
      customer = await this.prisma.customer.create({ data: { userId: user.id }, select: { id: true } });
    }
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
    let customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) {
      customer = await this.prisma.customer.create({ data: { userId: user.id }, select: { id: true } });
    }

    return this.persistAddress(customer.id, body, user, ip);
  }

  async createAddress(customerId: string, body: CreateCustomerAddressBody, user: AuthUser, ip?: string) {
    await this.requireCustomer(customerId, user, "update");
    return this.persistAddress(customerId, body, user, ip);
  }

  private async persistAddress(customerId: string, body: CreateCustomerAddressBody, user: AuthUser, ip?: string) {
    const customer = { id: customerId };
    // Idempotent create / update: if an address for the same place already exists
    // (e.g. from historical imports or re-typing), refresh it with the user's latest
    // inputs (recipient, phone, postal code, title, isDefault) instead of discarding them.
    const existing = await this.prisma.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    const key = normalizeAddressKey(body);
    const duplicate = existing.find((address) => normalizeAddressKey(address) === key);
    if (duplicate) {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (body.isDefault) {
          await tx.customerAddress.updateMany({ where: { customerId: customer.id }, data: { isDefault: false } });
        }
        return tx.customerAddress.update({
          where: { id: duplicate.id },
          data: {
            title: body.title !== undefined ? body.title : duplicate.title,
            recipientName: body.recipientName || duplicate.recipientName,
            phone: body.phone || duplicate.phone,
            province: body.province || duplicate.province,
            city: body.city || duplicate.city,
            postalCode: body.postalCode ?? duplicate.postalCode,
            fullAddress: body.fullAddress || duplicate.fullAddress,
            isDefault: body.isDefault !== undefined ? body.isDefault : duplicate.isDefault,
          },
        });
      });
      await this.audit.write({ actor: user, ip, action: "UPDATE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: duplicate.id, newValue: body });
      return updated;
    }

    const address = await this.prisma.$transaction(async (tx) => {
      const isDefault = body.isDefault ?? !(await tx.customerAddress.count({ where: { customerId: customer.id } }));
      if (isDefault) {
        await tx.customerAddress.updateMany({ where: { customerId: customer.id }, data: { isDefault: false } });
      }
      return tx.customerAddress.create({ data: { ...body, customerId: customer.id, isDefault } });
    });
    await this.audit.write({ actor: user, ip, action: "CREATE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: address.id, newValue: body });
    return address;
  }

  async updateAddress(customerId: string, id: string, body: UpdateCustomerAddressBody, user: AuthUser, ip?: string) {
    await this.requireCustomer(customerId, user, "update");
    return this.saveAddress({ id, customerId }, body, user, ip);
  }

  async updateMyAddress(id: string, body: UpdateCustomerAddressBody, user: AuthUser, ip?: string) {
    return this.saveAddress({ id, customer: { userId: user.id } }, body, user, ip);
  }

  private async saveAddress(where: Prisma.CustomerAddressWhereInput, body: UpdateCustomerAddressBody, user: AuthUser, ip?: string) {
    const existing = await this.prisma.customerAddress.findFirst({ where });
    if (!existing) throw new NotFoundException("آدرس یافت نشد.");
    const address = await this.prisma.$transaction(async (tx) => {
      if (body.isDefault) await tx.customerAddress.updateMany({ where: { customerId: existing.customerId }, data: { isDefault: false } });
      return tx.customerAddress.update({ where: { id: existing.id }, data: body });
    });
    await this.audit.write({ actor: user, ip, action: "UPDATE_CUSTOMER_ADDRESS", entityKind: "CustomerAddress", entityId: existing.id, newValue: body });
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
    await this.requireCustomer(id, actor, "update");

    const data: Prisma.CustomerUpdateInput = {};
    if (body.internalNotes !== undefined) data.internalNotes = body.internalNotes;
    if (body.tags !== undefined) {
      data.tagLinks = {
        deleteMany: {},
        create: body.tags.map((slug) => ({ tag: { connect: { slug } } })),
      };
    }

    const { fullName, displayName, phone, email } = body;
    if ([fullName, displayName, phone, email].some(value => value !== undefined)) {
      data.user = { update: { fullName, displayName, phone, email } };
    }
    let customer;
    try {
      customer = await this.prisma.customer.update({ where: { id }, data });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
        throw new ConflictException("شماره موبایل یا ایمیل قبلاً برای کاربر دیگری ثبت شده است.");
      }
      throw error;
    }
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_CUSTOMER",
      entityKind: "Customer",
      entityId: id,
      newValue: body,
    });
    return customer;
  }
}