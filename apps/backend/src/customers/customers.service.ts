import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreateCustomerAddressBody, UpdateCustomerAddressBody, UpdateCustomerBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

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

  async listMyAddresses(user: AuthUser) {
    const customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("پروفایل مشتری یافت نشد.");
    return this.prisma.customerAddress.findMany({ where: { customerId: customer.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });
  }

  async createMyAddress(body: CreateCustomerAddressBody, user: AuthUser, ip?: string) {
    const customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("پروفایل مشتری یافت نشد.");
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