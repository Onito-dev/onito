import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { VerifyReceiptBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { InstallmentsService } from "../installments/installments.service";
import { CouponsService } from "../coupons/coupons.service";
import { ShippingService } from "../shipping/shipping.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly installments: InstallmentsService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingService,
    private readonly notifications: NotificationsService
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.OrderWhereInput = {};

    if (params.search) {
      where.OR = [
        { orderNumber: contains(params.search) },
        { recipientName: contains(params.search) },
        { recipientPhone: contains(params.search) },
      ];
    }
    if (typeof query.orderStatus === "string" && query.orderStatus) {
      where.orderStatus = query.orderStatus;
    }
    if (typeof query.paymentStatus === "string" && query.paymentStatus) {
      where.paymentStatus = query.paymentStatus;
    }

    // Publisher isolation — enforced server-side, not in the UI.
    if (user.publisherId && user.roles.includes("publisher")) {
      where.items = { some: { product: { publisherId: user.publisherId } } };
    }

    const [data, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: params.orderBy as Prisma.OrderOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          orderNumber: true,
          finalPayableToman: true,
          paymentStatus: true,
          orderStatus: true,
          createdAt: true,
          recipientName: true,
          recipientPhone: true,
          customer: {
            select: { id: true, user: { select: { displayName: true, phone: true } } },
          },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /**
   * Queue of orders whose card-to-card receipts are waiting for review
   * (paymentStatus receipt_uploaded / under_review). Publisher isolation
   * applies as in `list`. Includes the pending payments so the UI can render
   * tracking code / card / receipt image without a second round-trip.
   */
  async pendingReceipts(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.OrderWhereInput = {
      paymentStatus: { in: ["receipt_uploaded", "under_review"] },
      orderStatus: { notIn: ["cancelled", "refunded"] },
    };

    if (params.search) {
      where.OR = [
        { orderNumber: contains(params.search) },
        { recipientName: contains(params.search) },
        { recipientPhone: contains(params.search) },
      ];
    }
    if (user.publisherId && user.roles.includes("publisher")) {
      where.items = { some: { product: { publisherId: user.publisherId } } };
    }

    const [data, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          orderNumber: true,
          finalPayableToman: true,
          paymentStatus: true,
          orderStatus: true,
          createdAt: true,
          recipientName: true,
          recipientPhone: true,
          customer: {
            select: { id: true, user: { select: { displayName: true, phone: true } } },
          },
          payments: {
            where: { status: { in: ["pending", "under_review"] } },
            select: {
              id: true,
              amountToman: true,
              method: true,
              status: true,
              receiptImageUrl: true,
              trackingCode: true,
              senderCardLast4: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /**
   * Archive of already-reviewed card-to-card receipts (succeeded / rejected /
   * refunded, with a reviewer stamped). Publisher isolation applies as in
   * `pendingReceipts`. Each row carries the reviewer's display name so past
   * decisions stay auditable from the panel.
   */
  async reviewedReceipts(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.PaymentWhereInput = {
      status: { in: ["succeeded", "rejected", "refunded"] },
      reviewedAt: { not: null },
    };
    if (params.search) {
      where.order = { orderNumber: contains(params.search) };
    }
    if (user.publisherId && user.roles.includes("publisher")) {
      where.order = {
        ...(where.order as Prisma.OrderWhereInput),
        items: { some: { product: { publisherId: user.publisherId } } },
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: { reviewedAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          orderId: true,
          amountToman: true,
          method: true,
          status: true,
          receiptImageUrl: true,
          trackingCode: true,
          senderCardLast4: true,
          reviewedAt: true,
          reviewedBy: true,
          createdAt: true,
          order: {
            select: {
              id: true,
              orderNumber: true,
              finalPayableToman: true,
              paymentStatus: true,
              orderStatus: true,
              createdAt: true,
              customer: {
                select: { id: true, user: { select: { displayName: true, phone: true } } },
              },
            },
          },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    // Attach reviewer display names (reviewedBy is a bare uuid — no relation).
    const reviewerIds = [
      ...new Set(data.map((d) => d.reviewedBy).filter((id): id is string => Boolean(id))),
    ];
    const reviewers = reviewerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: reviewerIds } },
          select: { id: true, displayName: true },
        })
      : [];
    const nameById = new Map(reviewers.map((r) => [r.id, r.displayName]));

    return buildPaginated(
      data.map((d) => ({
        ...d,
        reviewerName: d.reviewedBy ? nameById.get(d.reviewedBy) ?? null : null,
      })),
      total,
      params
    );
  }

  /** Full order detail — publisher role only sees orders with their products; customers only their own. */
  async get(id: string, user: AuthUser) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: {
          include: { user: { select: { displayName: true, phone: true } } },
        },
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
            variant: true,
            campaign: { select: { id: true, titleFa: true } },
          },
        },
        payments: { orderBy: { createdAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
        installments: { orderBy: { installmentNumber: "asc" } },
        shipments: true,
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    // Attach reviewer display names to payments so the order detail keeps a
    // readable audit trail of every receipt decision.
    const reviewerIds = [
      ...new Set(order.payments.map((p) => p.reviewedBy).filter((id): id is string => Boolean(id))),
    ];
    if (reviewerIds.length) {
      const reviewers = await this.prisma.user.findMany({
        where: { id: { in: reviewerIds } },
        select: { id: true, displayName: true },
      });
      const nameById = new Map(reviewers.map((r) => [r.id, r.displayName]));
      order.payments = order.payments.map((p) => ({
        ...p,
        reviewerName: p.reviewedBy ? nameById.get(p.reviewedBy) ?? null : null,
      }));
    }

    // Customer isolation: customers can only see their own orders.
    if (user.roles.includes("customer") && !user.roles.includes("admin") && !user.roles.includes("super_admin")) {
      const customer = await this.prisma.customer.findUnique({ where: { userId: user.id } });
      if (!customer || order.customerId !== customer.id) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }

    if (isPublisher(user)) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }

    return order;
  }

  /**
   * Approve / reject a card-to-card receipt.
   *
   * Publishers may verify receipts ONLY for orders containing their own
   * products (enforced here, server-side). The action is written to the
   * order event timeline and the audit log.
   */
  async verifyReceipt(
    id: string,
    dto: VerifyReceiptBody,
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { select: { product: { select: { publisherId: true } } } },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    if (isPublisher(user)) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }

    const approve = dto.action === "approve";

    const result = await this.prisma.$transaction(async (tx) => {
      const pendingPayments = await tx.payment.findMany({
        where: { orderId: id, status: { in: ["pending", "under_review"] } },
      });

      for (const p of pendingPayments) {
        await tx.payment.update({
          where: { id: p.id },
          data: {
            status: approve ? "succeeded" : "rejected",
            reviewedBy: user.id,
            reviewedAt: new Date(),
          },
        });
      }

      const nextPaymentStatus = approve ? "verified_paid" : "rejected";
      const nextOrderStatus =
        approve &&
        (order.orderStatus === "pending_payment" || order.orderStatus === "in_review")
          ? "processing"
          : order.orderStatus;

      const updated = await tx.order.update({
        where: { id },
        data: {
          paymentStatus: nextPaymentStatus,
          orderStatus: nextOrderStatus,
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.paymentStatus,
          toStatus: nextPaymentStatus,
          note: approve
            ? "رسید پرداخت تأیید شد"
            : dto.reason || "رسید پرداخت رد شد",
        },
      });

      return { updated, verifiedPayments: pendingPayments.length };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: approve ? "VERIFY_RECEIPT" : "REJECT_RECEIPT",
      entityKind: "Order",
      entityId: id,
      previousValue: { paymentStatus: order.paymentStatus },
      newValue: {
        paymentStatus: result.updated.paymentStatus,
        orderStatus: result.updated.orderStatus,
      },
    });

    // Notify the customer of the receipt decision.
    await this.notifications.notifyForOrder(id, {
      toCustomer: true,
      type: approve ? "payment_approved" : "payment_rejected",
      titleFa: approve ? "پرداخت تأیید شد" : "پرداخت رد شد",
      bodyFa: approve
        ? `پرداخت سفارش ${order.orderNumber} تأیید شد`
        : dto.reason || `پرداخت سفارش ${order.orderNumber} رد شد`,
      entityKind: "Order",
      entityId: id,
    });

    return { ...result.updated, verifiedPayments: result.verifiedPayments };
  }

  // ── Customer orders ─────────────────────────────────────────────────

  /** Customer: list only their own orders. */
  async myOrders(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const customer = await this.prisma.customer.findUnique({
      where: { userId: user.id },
    });
    if (!customer) {
      return buildPaginated([], 0, params);
    }

    const where: Prisma.OrderWhereInput = { customerId: customer.id };
    if (params.search) {
      where.OR = [{ orderNumber: contains(params.search) }];
    }
    if (typeof query.orderStatus === "string" && query.orderStatus) {
      where.orderStatus = query.orderStatus;
    }
    if (typeof query.paymentStatus === "string" && query.paymentStatus) {
      where.paymentStatus = query.paymentStatus;
    }

    const [data, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: params.orderBy as Prisma.OrderOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          orderNumber: true,
          totalItemsToman: true,
          sleevesTotalToman: true,
          discountToman: true,
          shippingFeeToman: true,
          finalPayableToman: true,
          paymentStatus: true,
          orderStatus: true,
          couponCode: true,
          wpOrderId: true,
          createdAt: true,
          recipientName: true,
          recipientPhone: true,
          customerNotes: true,
          address: {
            select: {
              id: true,
              title: true,
              recipientName: true,
              phone: true,
              province: true,
              city: true,
              postalCode: true,
              fullAddress: true,
            },
          },
          items: {
            select: {
              id: true,
              productId: true,
              titleFa: true,
              unitPriceToman: true,
              quantity: true,
              addonsTotalToman: true,
              lineTotalToman: true,
              campaignId: true,
              campaignTierId: true,
              installmentPlanId: true,
              addonsJson: true,
              product: {
                select: {
                  titleEn: true,
                  coverUrl: true,
                  publisherId: true,
                  publisher: { select: { nameFa: true } },
                },
              },
              campaign: {
                select: { titleFa: true, heroBannerUrl: true },
              },
              installmentPlan: {
                select: { nameFa: true, installmentCount: true },
              },
            },
          },
          installments: {
            orderBy: { installmentNumber: "asc" },
            select: {
              id: true,
              orderItemId: true,
              installmentNumber: true,
              amountToman: true,
              dueAt: true,
              dueLabelFa: true,
              status: true,
              paidAt: true,
              paymentId: true,
              payment: {
                select: { receiptImageUrl: true },
              },
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              method: true,
              status: true,
              receiptImageUrl: true,
              trackingCode: true,
              senderCardLast4: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  // ── Customer order creation ─────────────────────────────────────────

  /**
   * Customer creates a new order from the store cart.
   * Requires a valid JWT (customer role). **Prices are resolved entirely
   * server-side** — the client only sends product ids and quantities; unit
   * prices and titles come from the product (or the campaign tier, when one
   * is chosen) and discounts come only from a coupon code. Items may carry
   * an `installmentPlanId` — a payment plan whose stages are generated as
   * payment_installments right inside the order transaction.
   */
  async create(
    body: {
      items: { productId: string; quantity: number; campaignId?: string; campaignTierId?: string; installmentPlanId?: string }[];
      shippingFeeToman?: number;
      shippingMethodId?: string;
      paymentMethod?: "card_to_card" | "wallet";
      couponCode?: string;
      recipientName?: string;
      recipientPhone?: string;
      addressId?: string;
      customerNotes?: string;
    },
    user: AuthUser,
    ip?: string
  ) {
    // Resolve the customer record for this user.
    const customer = await this.prisma.customer.findUnique({
      where: { userId: user.id },
    });
    if (!customer) {
      throw new ForbiddenException("پروفایل مشتری یافت نشد.");
    }
    if (body.addressId) {
      const address = await this.prisma.customerAddress.findFirst({ where: { id: body.addressId, customerId: customer.id }, select: { id: true } });
      if (!address) throw new BadRequestException("آدرس انتخاب‌شده متعلق به این مشتری نیست.");
    }

    // Validate product ids exist and read the authoritative price/title.
    const productIds = [...new Set(body.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, status: "active" },
      select: { id: true, titleFa: true, priceToman: true },
    });
    if (products.length !== productIds.length) {
      throw new BadRequestException("یک یا چند محصول نامعتبر یا غیرفعال است.");
    }
    const productById = new Map(products.map((p) => [p.id, p]));

    // Validate requested campaign tiers (if any) — must exist, belong to the
    // stated campaign, and price comes from the tier, not the client.
    const tierIds = [...new Set(
      body.items.map((i) => i.campaignTierId).filter((id): id is string => Boolean(id))
    )];
    const tierById = new Map<string, { campaignId: string; priceToman: bigint }>();
    if (tierIds.length) {
      const tiers = await this.prisma.campaignTier.findMany({
        where: { id: { in: tierIds } },
        select: { id: true, campaignId: true, priceToman: true },
      });
      if (tiers.length !== tierIds.length) {
        throw new BadRequestException("تیِر کمپین نامعتبر است.");
      }
      for (const t of tiers) tierById.set(t.id, t);
    }

    // Validate requested campaigns (campaign without a tier must still exist,
    // be active, and belong to the product it is attached to).
    const campaignIds = [...new Set(
      body.items.map((i) => i.campaignId).filter((id): id is string => Boolean(id))
    )];
    const campaignById = new Map<string, { productId: string }>();
    if (campaignIds.length) {
      const campaigns = await this.prisma.campaign.findMany({
        where: { id: { in: campaignIds }, status: "active" },
        select: { id: true, productId: true },
      });
      if (campaigns.length !== campaignIds.length) {
        throw new BadRequestException("کمپین نامعتبر یا غیرفعال است.");
      }
      for (const c of campaigns) campaignById.set(c.id, c);
    }

    // Validate any requested installment plans up-front.
    const planIds = body.items
      .map((i) => i.installmentPlanId)
      .filter((id): id is string => Boolean(id));
    if (planIds.length) {
      const plans = await this.prisma.paymentPlan.findMany({
        where: { id: { in: planIds }, isActive: true },
        select: { id: true },
      });
      if (plans.length !== new Set(planIds).size) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
    }

    // Resolve each line's server-side price and title; tie tier↔campaign↔product.
    const resolvedItems = body.items.map((i) => {
      const product = productById.get(i.productId);
      if (!product) {
        throw new BadRequestException("محصول نامعتبر است.");
      }
      let unitPriceToman = product.priceToman;
      if (i.campaignId) {
        const campaign = campaignById.get(i.campaignId);
        if (!campaign || campaign.productId !== product.id) {
          throw new BadRequestException("کمپین به این محصول تعلق ندارد.");
        }
      }
      if (i.campaignTierId) {
        const tier = tierById.get(i.campaignTierId);
        if (!tier) {
          throw new BadRequestException("تیِر کمپین نامعتبر است.");
        }
        if (i.campaignId && tier.campaignId !== i.campaignId) {
          throw new BadRequestException("تیِر به این کمپین تعلق ندارد.");
        }
        unitPriceToman = tier.priceToman;
      }
      return {
        ...i,
        titleFa: product.titleFa,
        unitPriceToman,
        lineTotalToman: unitPriceToman * BigInt(i.quantity),
      };
    });

    const totalItemsToman = resolvedItems.reduce(
      (sum, i) => sum + i.lineTotalToman,
      0n,
    );

    // Validate the shipping method up-front (active method required).
    if (body.shippingMethodId) {
      await this.shipping.feeForMethod(body.shippingMethodId, this.prisma);
    }

    // The server decides the shipping fee: the cost always comes from the
    // chosen method (client-sent fee is never honored). A method is required —
    // the storefront checkout always loads /api/shipping/methods/public and
    // sends shippingMethodId.
    if (!body.shippingMethodId) {
      throw new BadRequestException(
        "shippingMethodId is required: pick a shipping method at checkout",
      );
    }
    const shippingFee = undefined;

    const orderNumber = `ON-${Date.now().toString(36).toUpperCase()}`;

    const order = await this.prisma.$transaction(async (tx) => {
      // Server-side coupon application: without a coupon code the discount is
      // ALWAYS zero — a client-sent discount is never honored.
      const discount = body.couponCode
        ? await this.coupons.applyToOrder(
            body.couponCode,
            customer.id,
            body.items.map((i) => ({ productId: i.productId, campaignId: i.campaignId })),
            totalItemsToman,
            tx
          )
        : 0n;

      // Resolve the shipping fee inside the transaction (method lookup + cost).
      const shipFee =
        shippingFee ??
        (body.shippingMethodId
          ? await this.shipping.feeForMethod(body.shippingMethodId, tx)
          : 0n);
      const finalPayable = totalItemsToman + shipFee - discount;
      const paymentMethod = body.paymentMethod ?? "card_to_card";
      if (paymentMethod === "wallet") {
        const wallet = await tx.wallet.findUnique({ where: { customerId: customer.id } });
        if (!wallet || wallet.balanceToman < finalPayable) {
          throw new BadRequestException("موجودی کیف پول برای این سفارش کافی نیست.");
        }
      }

      const o = await tx.order.create({
        data: {
          orderNumber,
          customerId: customer.id,
          totalItemsToman,
          shippingFeeToman: shipFee,
          discountToman: discount,
          finalPayableToman: finalPayable,
          paymentStatus: paymentMethod === "wallet" ? "paid" : "pending",
          orderStatus: paymentMethod === "wallet" ? "processing" : "pending_payment",
          recipientName: body.recipientName,
          recipientPhone: body.recipientPhone,
          addressId: body.addressId,
          customerNotes: body.customerNotes,
          couponCode: body.couponCode,
          items: {
            create: resolvedItems.map((i) => ({
              productId: i.productId,
              titleFa: i.titleFa,
              unitPriceToman: i.unitPriceToman,
              quantity: i.quantity,
              lineTotalToman: i.lineTotalToman,
              campaignId: i.campaignId,
              campaignTierId: i.campaignTierId,
              installmentPlanId: i.installmentPlanId,
            })),
          },
        },
      });

      if (paymentMethod === "wallet") {
        await tx.wallet.update({
          where: { customerId: customer.id },
          data: { balanceToman: { decrement: finalPayable } },
        });
        await tx.walletTransaction.create({
          data: {
            customerId: customer.id,
            type: "order_pay",
            amountToman: finalPayable,
            status: "succeeded",
            titleFa: `پرداخت سفارش ${orderNumber} از کیف پول`,
            relatedOrderId: o.id,
          },
        });
      }

      // Generate per-line payment installments from the chosen plans.
      const createdItems = await tx.orderItem.findMany({
        where: { orderId: o.id },
        select: { id: true, lineTotalToman: true, installmentPlanId: true },
      });
      await this.installments.generateForOrderItems(o.id, createdItems, tx);

      // Create the shipment record when a shipping method was chosen.
      let shipment: { id: string } | null = null;
      if (body.shippingMethodId) {
        shipment = await this.shipping.createForOrder(o.id, body.shippingMethodId, tx);
      }

      await tx.orderEvent.create({
        data: {
          orderId: o.id,
          actorId: user.id,
          fromStatus: null,
          toStatus: "pending_payment",
          note: "سفارش ثبت شد",
        },
      });

      // Notify the order's publishers of the new order (inside the transaction).
      await this.notifications.notifyForOrder(
        o.id,
        {
          toPublishers: true,
          type: "new_order",
          titleFa: "سفارش جدید",
          bodyFa: `سفارش ${orderNumber} ثبت شد`,
          entityKind: "Order",
          entityId: o.id,
        },
        tx
      );

      return { order: o, shipment };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_ORDER",
      entityKind: "Order",
      entityId: order.order.id,
      newValue: {
        orderNumber,
        finalPayableToman: Number(order.order.finalPayableToman),
        shippingFeeToman: Number(order.order.shippingFeeToman),
        couponCode: body.couponCode ?? null,
        shipmentId: order.shipment?.id ?? null,
      },
    });

    return { ...order.order, shipment: order.shipment };
  }

  // ── Customer receipt upload ──────────────────────────────────────────

  /**
   * Customer uploads a card-to-card receipt image for their own order.
   * Only allowed while paymentStatus is pending.
   */
  async uploadReceipt(
    id: string,
    body: { receiptImageUrl?: string; depositTime?: string; depositDate?: string },
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { select: { product: { select: { publisherId: true, titleFa: true, priceToman: true, publisher: { select: { nameFa: true } } } } } },
        customer: true,
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    // Only the owner can upload a receipt.
    if (order.customer.userId !== user.id) {
      throw new ForbiddenException("فقط مالک سفارش می‌تواند رسید بارگذاری کند.");
    }
    if (order.paymentStatus !== "pending") {
      throw new BadRequestException("رسید فقط برای سفارش‌های در انتظار پرداخت قابل بارگذاری است.");
    }

    // Determine the vendor (first item's publisher).
    const firstItem = order.items[0];
    const publisher = firstItem?.product.publisher;

    // Create a pending payment record with the receipt image.
    const payment = await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          orderId: id,
          customerId: order.customerId,
          amountToman: order.finalPayableToman,
          method: "card_to_card",
          status: "pending",
          receiptImageUrl: body.receiptImageUrl,
        },
      });

      const updated = await tx.order.update({
        where: { id },
        data: { paymentStatus: "receipt_uploaded", orderStatus: "in_review" },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.paymentStatus,
          toStatus: "receipt_uploaded",
          note: "رسید پرداخت بارگذاری شد",
        },
      });

      // Notify the order's publishers that a receipt awaits review.
      await this.notifications.notifyForOrder(
        id,
        {
          toPublishers: true,
          type: "receipt_uploaded",
          titleFa: "رسید پرداخت بارگذاری شد",
          bodyFa: `مشتری رسید سفارش ${order.orderNumber} را بارگذاری کرد`,
          entityKind: "Order",
          entityId: id,
        },
        tx
      );

      return p;
    });

    // Return the POST-update order — the pre-transaction copy above still has
    // the old paymentStatus and would make the storefront show a stale state.
    const fresh = await this.prisma.order.findUnique({ where: { id } });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPLOAD_RECEIPT",
      entityKind: "Order",
      entityId: id,
      newValue: { paymentId: payment.id, method: "card_to_card" },
    });

    return { order: fresh ?? order, payment };
  }

  // ── Order editing (admin / publisher) ───────────────────────────────

  /**
   * Add a line to an existing order. Only allowed while the order is still
   * awaiting payment (pending) — after the receipt is approved the payable
   * amount is frozen. Price/tier/campaign are resolved server-side exactly
   * like create(); totals and installments are recalculated in a transaction.
   */
  async addItem(
    id: string,
    body: {
      productId: string;
      quantity: number;
      campaignId?: string;
      campaignTierId?: string;
      installmentPlanId?: string;
    },
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { select: { id: true, product: { select: { publisherId: true } } } },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    // Publisher isolation: must already own a line in this order, and the
    // added product must belong to them.
    if (isPublisher(user)) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }
    if (!["pending", "partially_paid"].includes(order.paymentStatus)) {
      throw new BadRequestException(
        "ویرایش سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }

    const product = await this.prisma.product.findUnique({
      where: { id: body.productId },
      select: { id: true, publisherId: true, titleFa: true, priceToman: true, status: true },
    });
    if (!product || product.status !== "active") {
      throw new BadRequestException("محصول نامعتبر یا غیرفعال است.");
    }
    if (isPublisher(user) && product.publisherId !== user.publisherId) {
      throw new ForbiddenException("فقط می‌توانید محصول خودتان را اضافه کنید.");
    }

    let unitPriceToman = product.priceToman;
    if (body.campaignTierId) {
      const tier = await this.prisma.campaignTier.findUnique({
        where: { id: body.campaignTierId },
        select: { id: true, campaignId: true, priceToman: true },
      });
      if (!tier) throw new BadRequestException("تیِر کمپین نامعتبر است.");
      if (body.campaignId && tier.campaignId !== body.campaignId) {
        throw new BadRequestException("تیِر به این کمپین تعلق ندارد.");
      }
      unitPriceToman = tier.priceToman;
    }
    if (body.campaignId) {
      const campaign = await this.prisma.campaign.findFirst({
        where: { id: body.campaignId, productId: product.id },
        select: { id: true },
      });
      if (!campaign) throw new BadRequestException("کمپین به این محصول تعلق ندارد.");
    }
    if (body.installmentPlanId) {
      const plan = await this.prisma.paymentPlan.findUnique({
        where: { id: body.installmentPlanId },
        select: { id: true, isActive: true },
      });
      if (!plan || !plan.isActive) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
    }

    const lineTotalToman = unitPriceToman * BigInt(body.quantity);

    const updated = await this.prisma.$transaction(async (tx) => {
      const item = await tx.orderItem.create({
        data: {
          orderId: id,
          productId: product.id,
          titleFa: product.titleFa,
          unitPriceToman,
          quantity: body.quantity,
          lineTotalToman,
          campaignId: body.campaignId,
          campaignTierId: body.campaignTierId,
          installmentPlanId: body.installmentPlanId,
        },
      });

      const totalItemsToman = order.totalItemsToman + lineTotalToman;
      // Coupon discount stays as granted at creation but never exceeds the
      // (possibly smaller) items subtotal after removals.
      const discount = order.discountToman > totalItemsToman
        ? totalItemsToman
        : order.discountToman;
      const finalPayableToman = totalItemsToman + order.shippingFeeToman - discount;

      const o = await tx.order.update({
        where: { id },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      });

      // Installment handling: when the added line uses a plan that already
      // has a pending schedule on this order, spread the added amount over
      // the REMAINING installments instead of creating a fresh schedule.
      const merged = body.installmentPlanId
        ? await this.installments.mergeIntoPending(
            id,
            { installmentPlanId: body.installmentPlanId, lineTotalToman },
            tx
          )
        : 0;
      if (!merged) {
        await this.installments.generateForOrderItems(
          id,
          [{ id: item.id, lineTotalToman, installmentPlanId: body.installmentPlanId ?? null }],
          tx
        );
      }

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: `آیتم «${product.titleFa}» به سفارش افزوده شد`,
        },
      });

      await this.notifications.notifyForOrder(
        id,
        {
          toCustomer: true,
          type: "order_updated",
          titleFa: "سفارش شما ویرایش شد",
          bodyFa: `آیتم «${product.titleFa}» به سفارش ${order.orderNumber} اضافه شد؛ مبلغ قابل پرداخت به‌روزرسانی شد.`,
          entityKind: "Order",
          entityId: id,
        },
        tx
      );

      return o;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "ADD_ORDER_ITEM",
      entityKind: "Order",
      entityId: id,
      newValue: {
        productId: product.id,
        quantity: body.quantity,
        lineTotalToman: Number(lineTotalToman),
        finalPayableToman: Number(updated.finalPayableToman),
      },
    });

    return updated;
  }

  /**
   * Remove a line from an order (before payment). Totals are recalculated;
   * pending installments of the removed line are deleted.
   */
  async removeItem(
    id: string,
    itemId: string,
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { select: { id: true, titleFa: true, lineTotalToman: true, installmentPlanId: true, product: { select: { publisherId: true } } } },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    const item = order.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException("آیتم موردنظر در این سفارش نیست.");

    if (isPublisher(user)) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }
    if (!["pending", "partially_paid"].includes(order.paymentStatus)) {
      throw new BadRequestException(
        "ویرایش سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }
    if (order.items.length <= 1) {
      throw new BadRequestException("حداقل یک آیتم باید در سفارش بماند — سفارش را لغو کنید.");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // If the removed line's amount was merged into a shared same-plan
      // schedule, prorate it back out; otherwise delete its own schedule.
      const removedPlanId = item.installmentPlanId;
      const samePlanPending = removedPlanId
        ? await tx.paymentInstallment.findMany({
            where: {
              orderId: id,
              paymentPlanId: removedPlanId,
              status: { in: ["pending", "overdue"] },
              orderItemId: { not: itemId },
            },
            select: { id: true },
          })
        : [];
      if (samePlanPending.length > 0 && removedPlanId) {
        await this.installments.prorateRemoval(
          id,
          { installmentPlanId: removedPlanId, lineTotalToman: item.lineTotalToman },
          tx
        );
      } else {
        await tx.paymentInstallment.deleteMany({
          where: { orderItemId: itemId, status: { in: ["pending", "overdue"] } },
        });
      }
      await tx.orderItem.delete({ where: { id: itemId } });

      const totalItemsToman = order.totalItemsToman - item.lineTotalToman;
      if (totalItemsToman < 0n) throw new BadRequestException("محاسبهٔ مبلغ سفارش نامعتبر است.");
      const discount = order.discountToman > totalItemsToman
        ? totalItemsToman
        : order.discountToman;
      const finalPayableToman = totalItemsToman + order.shippingFeeToman - discount;

      const o = await tx.order.update({
        where: { id },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: `آیتم «${item.titleFa}» از سفارش حذف شد`,
        },
      });

      await this.notifications.notifyForOrder(
        id,
        {
          toCustomer: true,
          type: "order_updated",
          titleFa: "سفارش شما ویرایش شد",
          bodyFa: `آیتم «${item.titleFa}» از سفارش ${order.orderNumber} حذف شد؛ مبلغ قابل پرداخت به‌روزرسانی شد.`,
          entityKind: "Order",
          entityId: id,
        },
        tx
      );

      return o;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "REMOVE_ORDER_ITEM",
      entityKind: "Order",
      entityId: id,
      newValue: { orderItemId: itemId, finalPayableToman: Number(updated.finalPayableToman) },
    });

    return updated;
  }
}