import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateShippingMethodBody,
  CreateShipmentBody,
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
    const where: Prisma.ShippingMethodWhereInput = { productId: null };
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
        orderBy: [{ isActive: "desc" }, { baseCostToman: "asc" }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.shippingMethod.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /** Public, unauthenticated: only active methods, for the checkout UI. */
  async publicMethods(productId?: string) {
    let methodProductId: string | null = null;
    if (productId) {
      // Older saved pre-order carts can identify the linked product by campaign id.
      const product = await this.prisma.product.findUnique({ where: { id: productId } }) ??
        (await this.prisma.campaign.findUnique({ where: { id: productId }, include: { product: true } }))?.product;
      if (!product || product.status !== "active") throw new NotFoundException("محصول یافت نشد.");
      if (product.useCustomShipping) methodProductId = product.id;
    }
    return this.prisma.shippingMethod.findMany({
      where: { isActive: true, productId: methodProductId },
      orderBy: { baseCostToman: "asc" },
    });
  }

  async getMethod(id: string) {
    const method = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!method || method.productId) throw new NotFoundException("روش ارسال عمومی یافت نشد.");
    return method;
  }

  async createMethod(body: CreateShippingMethodBody, actor: AuthUser, ip?: string) {
    const method = await this.prisma.shippingMethod.create({
      data: {
        nameFa: body.nameFa,
        carrier: body.carrier ?? null,
        pricingMode: body.pricingMode ?? "fixed",
        baseCostToman: BigInt(body.pricingMode === "free" || body.pricingMode === "recipient_pays" ? 0 : body.baseCostToman ?? 0),
        isActive: body.isActive ?? true,
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "CREATE_SHIPPING_METHOD",
      entityKind: "ShippingMethod",
      entityId: method.id,
      newValue: { nameFa: method.nameFa, pricingMode: method.pricingMode, baseCostToman: Number(method.baseCostToman) },
    });

    return method;
  }

  async updateMethod(id: string, body: UpdateShippingMethodBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!existing || existing.productId) throw new NotFoundException("روش ارسال عمومی یافت نشد.");

    const method = await this.prisma.shippingMethod.update({
      where: { id },
      data: {
        ...(body.nameFa !== undefined ? { nameFa: body.nameFa } : {}),
        ...(body.carrier !== undefined ? { carrier: body.carrier } : {}),
        ...(body.pricingMode !== undefined ? { pricingMode: body.pricingMode } : {}),
        ...(body.baseCostToman !== undefined || body.pricingMode !== undefined
          ? { baseCostToman: BigInt((body.pricingMode ?? existing.pricingMode) === "fixed" ? body.baseCostToman ?? existing.baseCostToman : 0) }
          : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_SHIPPING_METHOD",
      entityKind: "ShippingMethod",
      entityId: id,
      previousValue: { nameFa: existing.nameFa, pricingMode: existing.pricingMode, baseCostToman: Number(existing.baseCostToman) },
      newValue: { nameFa: method.nameFa, pricingMode: method.pricingMode, baseCostToman: Number(method.baseCostToman) },
    });

    return method;
  }

  /** Soft-delete: deactivate so it leaves checkout but keeps shipment history. */
  async removeMethod(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.shippingMethod.findUnique({ where: { id } });
    if (!existing || existing.productId) throw new NotFoundException("روش ارسال عمومی یافت نشد.");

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

  private assertShipmentAccess(
    order: { items: { product: { publisherId: string | null } }[] },
    user: AuthUser
  ) {
    if (
      user.roles.includes("publisher") &&
      (!user.publisherId || !order.items.some((item) => item.product.publisherId === user.publisherId))
    ) {
      throw new ForbiddenException("دسترسی غیرمجاز — این محموله شامل محصولات شما نیست.");
    }
  }

  async createShipment(body: CreateShipmentBody, user: AuthUser, ip?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: body.orderId },
      select: {
        id: true,
        orderStatus: true,
        items: { select: { product: { select: { publisherId: true } } } },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");
    this.assertShipmentAccess(order, user);
    if (["cancelled", "refunded"].includes(order.orderStatus)) {
      throw new BadRequestException("برای سفارش لغو یا مسترد شده نمی‌توان مرسوله ثبت کرد.");
    }
    const shipment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.shipment.create({
        data: {
          orderId: body.orderId,
          carrier: body.carrier,
          trackingNumber: body.trackingNumber,
          trackingUrl: body.trackingUrl || null,
          status: "pending",
        },
      });
      await this.notifications.notifyForOrder(body.orderId, {
        toCustomer: true,
        type: "shipment",
        titleFa: "کد رهگیری سفارش ثبت شد",
        bodyFa: `کد رهگیری مرسوله شما: ${body.trackingNumber}`,
        entityKind: "Shipment",
        entityId: created.id,
      }, tx);
      return created;
    });
    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_SHIPMENT",
      entityKind: "Shipment",
      entityId: shipment.id,
      newValue: {
        orderId: body.orderId,
        carrier: body.carrier,
        trackingNumber: body.trackingNumber,
        trackingUrl: body.trackingUrl || null,
      },
    });
    return shipment;
  }

  async listShipments(query: Record<string, unknown>, user: AuthUser) {
    if (user.roles.includes("publisher") && !user.publisherId) {
      throw new ForbiddenException("حساب ناشر به ناشری متصل نیست.");
    }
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
          method: { select: { id: true, nameFa: true, carrier: true, pricingMode: true, baseCostToman: true } },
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
                // The method chosen for this game, so the shipment operator
                // can match each line to its own delivery choice.
                shippingMethod: { select: { nameFa: true, carrier: true } },
              },
            },
          },
        },
        method: { select: { id: true, nameFa: true, carrier: true, pricingMode: true, baseCostToman: true } },
      },
    });
    if (!shipment) throw new NotFoundException("محموله یافت نشد.");

    this.assertShipmentAccess(shipment.order, user);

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
            paymentStatus: true,
            paymentMethod: true,
            items: { select: { product: { select: { publisherId: true } } } },
          },
        },
      },
    });
    if (!shipment) throw new NotFoundException("محموله یافت نشد.");
    this.assertShipmentAccess(shipment.order, user);
    if (["cancelled", "refunded"].includes(shipment.order.orderStatus)) {
      throw new BadRequestException("مرسوله سفارش لغو یا مسترد شده قابل تغییر نیست.");
    }

    if (shipment.order.paymentMethod === 'digipay' && shipment.order.paymentStatus !== 'paid') throw new BadRequestException('ارسال سفارش دیجی‌پی نیازمند پرداخت تأییدشده و بدون استرداد در انتظار است.');

    // A panel may submit the current status while correcting its tracking code.
    const status = body.status !== shipment.status ? body.status : undefined;
    const trackingChanged = body.trackingNumber !== undefined && body.trackingNumber !== (shipment.trackingNumber ?? "");
    const carrierChanged = body.carrier !== undefined && body.carrier !== shipment.carrier;
    const urlChanged = body.trackingUrl !== undefined && (body.trackingUrl || null) !== shipment.trackingUrl;
    if (body.status === shipment.status && !trackingChanged && !carrierChanged && !urlChanged) {
      throw new BadRequestException("وضعیت محموله تغییر نکرده است.");
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      if (shipment.order.paymentMethod === 'digipay') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`digipay:${shipment.orderId}`}, 0))`;
        const current = await tx.order.findUniqueOrThrow({ where: { id: shipment.orderId }, select: { paymentStatus: true, orderStatus: true } });
        if (current.paymentStatus !== 'paid' || ['cancelled', 'refunded'].includes(current.orderStatus)) throw new BadRequestException('پرداخت یا استرداد سفارش دیجی‌پی هنوز تعیین تکلیف نشده است.');
      }
      const updated = await tx.shipment.update({
        where: { id },
        data: {
          ...(body.trackingNumber !== undefined ? { trackingNumber: body.trackingNumber } : {}),
          ...(body.carrier !== undefined ? { carrier: body.carrier } : {}),
          ...(body.trackingUrl !== undefined ? { trackingUrl: body.trackingUrl || null } : {}),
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
        // Per-game shipping can create several shipments for one order. A
        // single delivered parcel must not mark the whole order delivered —
        // wait until every shipment is delivered. Single-shipment orders (the
        // legacy path) still sync on the first delivery.
        const remainingUndelivered =
          nextOrderStatus === "delivered"
            ? await tx.shipment.count({
                where: {
                  orderId: shipment.orderId,
                  status: { not: "delivered" },
                },
              })
            : 0;
        if (nextOrderStatus && remainingUndelivered === 0) {
          await tx.order.update({
            where: { id: shipment.orderId },
            data: { orderStatus: nextOrderStatus, ...(shipment.order.paymentMethod === 'digipay' && nextOrderStatus === 'delivered' ? { digipay: { update: { deliveryDate: now } } } : {}) },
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

      if (!status && body.trackingNumber && body.trackingNumber !== shipment.trackingNumber) {
        await this.notifications.notifyForOrder(shipment.orderId, {
          toCustomer: true,
          type: "shipment",
          titleFa: "کد رهگیری سفارش به‌روزرسانی شد",
          bodyFa: `کد رهگیری مرسوله شما: ${body.trackingNumber}`,
          entityKind: "Shipment",
          entityId: id,
        }, tx);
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
        carrier: shipment.carrier,
        trackingUrl: shipment.trackingUrl,
      },
      newValue: {
        status: result.status,
        trackingNumber: result.trackingNumber,
        carrier: result.carrier,
        trackingUrl: result.trackingUrl,
      },
    });

    return result;
  }

  // ── Order-time integration ────────────────────────────────────────────

  /**
   * Resolve the shipping fee for a chosen method, called inside the order
   * transaction. Returns BigInt tomans. The client never decides the cost —
   * the server reads it from the active method.
   */
  async feeForMethod(methodId: string, tx: Prisma.TransactionClient, productId?: string): Promise<bigint> {
    const method = await tx.shippingMethod.findUnique({ where: { id: methodId } });
    if (!method || !method.isActive) {
      throw new BadRequestException("روش ارسال نامعتبر یا غیرفعال است.");
    }
    if (productId) {
      const product = await tx.product.findUnique({ where: { id: productId }, select: { useCustomShipping: true } });
      if (!product || (product.useCustomShipping ? method.productId !== productId : method.productId !== null)) {
        throw new BadRequestException("روش ارسال انتخاب‌شده برای این محصول مجاز نیست.");
      }
    } else if (method.productId) {
      throw new BadRequestException("روش ارسال اختصاصی نیاز به انتخاب محصول دارد.");
    }
    if (method.pricingMode === "free" || method.pricingMode === "recipient_pays") return 0n;
    return method.baseCostToman;
  }

  /**
   * Create the shipment record inside the order transaction (called by
   * OrdersService after the order row exists).
   */
  async createForOrder(
    orderId: string,
    methodId: string,
    tx: Prisma.TransactionClient
  ): Promise<Prisma.ShipmentGetPayload<{}>> {
    return tx.shipment.create({
      data: { orderId, methodId, status: "pending" },
    });
  }
}
