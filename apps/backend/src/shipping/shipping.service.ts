import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateShippingMethodBody,
  UpdateShipmentBody,
  UpdateShippingMethodBody,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  // ── Shipping methods (admin CRUD + public checkout list) ──────────────

  async listMethods(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.ShippingMethodWhereInput = {};
    if (typeof query.isActive === "string" && query.isActive) {
      where.isActive = query.isActive === "true";
    }
    if (params.search) {
      where.OR = [
        { nameFa: contains(params.search) },
        { carrier: contains(params.search) },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.shippingMethod.findMany({
        where,
        orderBy: [{ isActive: "desc" }, { nameFa: "asc" }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.shippingMethod.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /** Public metadata endpoint retained for compatibility; every method is free. */
  async publicMethods() {
    return this.prisma.shippingMethod.findMany({
      where: { isActive: true },
      orderBy: { nameFa: "asc" },
    });
  }

  async getMethod(id: string) {
    const method = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!method) throw new NotFoundException("روش ارسال یافت نشد.");
    return method;
  }

  async createMethod(body: CreateShippingMethodBody, actor: AuthUser, ip?: string) {
    const method = await this.prisma.shippingMethod.create({
      data: {
        nameFa: body.nameFa,
        carrier: body.carrier ?? null,
        // Kept for backwards-compatible admin data, but checkout never charges it.
        baseCostToman: 0n,
        isActive: body.isActive ?? true,
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "CREATE_SHIPPING_METHOD",
      entityKind: "ShippingMethod",
      entityId: method.id,
      newValue: { nameFa: method.nameFa, baseCostToman: Number(method.baseCostToman) },
    });

    return method;
  }

  async updateMethod(id: string, body: UpdateShippingMethodBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("روش ارسال یافت نشد.");

    const method = await this.prisma.shippingMethod.update({
      where: { id },
      data: {
        ...(body.nameFa !== undefined ? { nameFa: body.nameFa } : {}),
        ...(body.carrier !== undefined ? { carrier: body.carrier } : {}),
        // Shipping is always free; ignore any legacy fee sent by clients/admin forms.
        baseCostToman: 0n,
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_SHIPPING_METHOD",
      entityKind: "ShippingMethod",
      entityId: id,
      previousValue: { nameFa: existing.nameFa, baseCostToman: Number(existing.baseCostToman) },
      newValue: { nameFa: method.nameFa, baseCostToman: Number(method.baseCostToman) },
    });

    return method;
  }

  /** Soft-delete: deactivate so it leaves checkout but keeps shipment history. */
  async removeMethod(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("روش ارسال یافت نشد.");

    const method = await this.prisma.shippingMethod.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.write({
      actor,
      ip,
      action: "DELETE_SHIPPING_METHOD",
      entityKind: "ShippingMethod",
      entityId: id,
      previousValue: { isActive: true },
      newValue: { isActive: false },
    });

    return method;
  }

  // ── Shipments ─────────────────────────────────────────────────────────

  async listShipments(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.ShipmentWhereInput = {};
    if (typeof query.status === "string" && query.status) {
      where.status = query.status;
    }
    if (params.search) {
      where.order = { orderNumber: contains(params.search) };
    }

    // Publisher isolation — only shipments of orders containing their products.
    if (isPublisher(user)) {
      where.order = {
        ...(where.order as Prisma.OrderWhereInput),
        items: { some: { product: { publisherId: user.publisherId } } },
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.shipment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              recipientName: true,
              recipientPhone: true,
              orderStatus: true,
              paymentStatus: true,
              customer: {
                select: { user: { select: { displayName: true, phone: true } } },
              },
            },
          },
          method: { select: { id: true, nameFa: true, carrier: true } },
        },
      }),
      this.prisma.shipment.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async getShipment(id: string, user: AuthUser) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      include: {
        order: {
          include: {
            customer: { include: { user: { select: { displayName: true, phone: true } } } },
            address: true,
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    titleFa: true,
                    publisherId: true,
                    publisher: { select: { nameFa: true } },
                  },
                },
              },
            },
          },
        },
        method: { select: { id: true, nameFa: true, carrier: true, baseCostToman: true } },
      },
    });
    if (!shipment) throw new NotFoundException("محموله یافت نشد.");

    if (isPublisher(user)) {
      const hasOwnProduct = shipment.order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این محموله شامل محصولات شما نیست.");
      }
    }

    return shipment;
  }

  /**
   * Update a shipment: set a tracking number and/or move it through the
   * status pipeline (pending → shipped → in_transit → delivered / returned).
   * `shippedAt` / `deliveredAt` are stamped automatically; the parent order's
   * `orderStatus` is synced so the storefront reflects the same state.
   */
  async updateShipment(id: string, body: UpdateShipmentBody, user: AuthUser, ip?: string) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      include: {
        order: {
          select: {
            id: true,
            orderStatus: true,
            items: { select: { product: { select: { publisherId: true } } } },
          },
        },
      },
    });
    if (!shipment) throw new NotFoundException("محموله یافت نشد.");
    if (isPublisher(user) && !shipment.order.items.some((item) => item.product.publisherId === user.publisherId)) {
      throw new ForbiddenException("دسترسی غیرمجاز — این محموله شامل محصولات شما نیست.");
    }

    const status = body.status;
    if (status && status === shipment.status) {
      throw new BadRequestException("وضعیت محموله تغییر نکرده است.");
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.shipment.update({
        where: { id },
        data: {
          ...(body.trackingNumber !== undefined ? { trackingNumber: body.trackingNumber } : {}),
          ...(status
            ? {
                status,
                ...(status === "shipped" || status === "in_transit"
                  ? { shippedAt: shipment.shippedAt ?? now }
                  : {}),
                ...(status === "delivered" ? { deliveredAt: now } : {}),
              }
            : {}),
        },
      });

      // Sync the parent order's orderStatus along the shipping pipeline.
      if (status && shipment.order.orderStatus !== "cancelled") {
        const target: Record<string, string> = {
          shipped: "shipped",
          in_transit: "shipped",
          delivered: "delivered",
          returned: "refunded",
        };
        const nextOrderStatus = target[status];
        if (nextOrderStatus) {
          await tx.order.update({
            where: { id: shipment.orderId },
            data: { orderStatus: nextOrderStatus },
          });
          await tx.orderEvent.create({
            data: {
              orderId: shipment.orderId,
              actorId: user.id,
              fromStatus: shipment.order.orderStatus,
              toStatus: nextOrderStatus,
              note: status === "delivered" ? "سفارش تحویل شد" : "وضعیت ارسال به‌روزرسانی شد",
            },
          });

          // Notify the customer of the shipment status change.
          const tracking = body.trackingNumber ?? shipment.trackingNumber;
          await this.notifications.notifyForOrder(
            shipment.orderId,
            {
              toCustomer: true,
              type: status === "delivered" ? "order_delivered" : "order_shipped",
              titleFa:
                status === "delivered" ? "سفارش تحویل شد" : "سفارش ارسال شد",
              bodyFa:
                status === "delivered"
                  ? "سفارش شما با موفقیت تحویل شد"
                  : tracking
                    ? `سفارش شما ارسال شد — کد پیگیری: ${tracking}`
                    : "سفارش شما ارسال شد",
              entityKind: "Shipment",
              entityId: id,
            },
            tx
          );
        }
      }

      return updated;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_SHIPMENT",
      entityKind: "Shipment",
      entityId: id,
      previousValue: {
        status: shipment.status,
        trackingNumber: shipment.trackingNumber,
      },
      newValue: {
        status: result.status,
        trackingNumber: result.trackingNumber,
      },
    });

    return result;
  }

  // ── Order-time integration ────────────────────────────────────────────

  /**
   * Legacy method-fee resolver. Checkout no longer calls this: all orders are
   * free-shipping and publishers handle fulfillment after checkout.
   */
  async feeForMethod(methodId: string, tx: Prisma.TransactionClient): Promise<bigint> {
    const method = await tx.shippingMethod.findUnique({ where: { id: methodId } });
    if (!method || !method.isActive) {
      throw new BadRequestException("روش ارسال نامعتبر یا غیرفعال است.");
    }
    return method.baseCostToman;
  }

  /**
   * Create the shipment record inside the order transaction (called by
   * OrdersService after the order row exists).
   */
  async createForOrder(
    orderId: string,
    methodId: string | undefined,
    tx: Prisma.TransactionClient
  ): Promise<Prisma.ShipmentGetPayload<{}>> {
    return tx.shipment.create({
      data: { orderId, methodId: methodId ?? null, status: "pending" },
    });
  }
}
