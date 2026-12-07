import { randomUUID } from "node:crypto";
import { resolveProductEdition } from '@onito/shared-types';
import { readAttribution } from '../torob/torob-security';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  AddOrderItemBody,
  CreateOrderBody,
  CreateOrderCustomerBody,
  CreateOrderOnBehalfBody,
  CustomInstallmentTerms,
  UpdateOrderBody,
  VerifyReceiptBody,
} from "@onito/shared-types";
import { ownUploadUrl } from "../uploads/uploads.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { InstallmentsService } from "../installments/installments.service";
import { CouponsService } from "../coupons/coupons.service";
import { ShippingService } from "../shipping/shipping.service";
import { InventoryService } from "../inventory/inventory.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CashbackService,
  cashbackPaymentSourceKey,
  effectiveCashbackPercent,
} from "../cashback/cashback.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { assertOrderAcceptsPayment } from "../common/utils/order-payment";
import { DigipayService } from '../digipay/digipay.service';
import { TorobPayService } from '../torob-pay/torob-pay.service';
import { PaymentsService } from '../payments/payments.service';
import { productGatewayFees } from '../payments/product-gateway-pricing';

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

/**
 * The pre-discount unit price to SNAPSHOT on an order line.
 *
 * Returns the original price only when it is a real discount against the price
 * actually charged — a missing value, or one at/below the sold price (an admin
 * raised the price later, or cleared the original), is not a discount and is
 * stored as NULL so nothing can advertise a saving that never existed. The
 * value comes from the same source as the unit price (the chosen campaign tier
 * when there is one), so the two can never describe different offers.
 */
function discountBaseToman(
  original: bigint | null | undefined,
  soldUnitPrice: bigint,
): bigint | null {
  return original && original > soldUnitPrice ? original : null;
}

/** A resolved purchased-addon line to attach to an order item. */
interface ResolvedAddonLine {
  addonId: string | null;
  titleFa: string;
  priceToman: bigint;
  quantity: number;
}

const EDITABLE_PAYMENT_STATUSES = ["pending", "partially_paid"];

/**
 * The storefront checkout contract plus the extra fields the panels' on-behalf
 * flow adds (the customer to order for and typo-free delivery details).
 */
type PanelOrderBody = Omit<CreateOrderBody, "items"> & Partial<CreateOrderOnBehalfBody> & {
  items: CreateOrderOnBehalfBody["items"];
};

/** How `createOrder` resolves the customer and treats the sale. */
interface CreateOrderContext {
  /** A panel operator (admin/publisher) is ordering FOR a chosen customer. */
  onBehalf?: boolean;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly installments: InstallmentsService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingService,
    private readonly notifications: NotificationsService,
    private readonly cashback: CashbackService,
    private readonly inventory: InventoryService,
    private readonly torobPay: TorobPayService,
    private readonly digipay: DigipayService,
    private readonly payments: PaymentsService,
  ) {}

  private createOrderSpecificPlan(tx: Prisma.TransactionClient, terms: CustomInstallmentTerms) {
    return tx.paymentPlan.create({
      data: {
        slug: `order-${randomUUID()}`,
        nameFa: "اقساط سفارشی",
        isOrderSpecific: true,
        ...terms,
      },
      select: { id: true },
    });
  }

  // ── Addon resolution (server-side pricing) ─────────────────────────

  /**
   * Validate addon selections against the product's active addons and
   * compute their total (server-side — client-sent prices are ignored).
   */
  private async resolveAddonLines(
    productId: string,
    inputs: { addonId: string; quantity: number }[] | undefined,
    db: Prisma.TransactionClient | PrismaService
  ): Promise<{ lines: ResolvedAddonLine[]; total: bigint }> {
    if (!inputs?.length) return { lines: [], total: 0n };
    const ids = [...new Set(inputs.map((a) => a.addonId))];
    const addons = await db.productAddon.findMany({
      where: { id: { in: ids }, productId, isActive: true },
    });
    if (addons.length !== ids.length) {
      throw new BadRequestException("افزونهٔ نامعتبر برای این محصول.");
    }
    const byId = new Map(addons.map((a) => [a.id, a]));
    const lines: ResolvedAddonLine[] = inputs.map((a) => {
      const addon = byId.get(a.addonId)!;
      return {
        addonId: addon.id,
        titleFa: addon.titleFa,
        priceToman: addon.priceToman,
        quantity: Math.max(1, a.quantity),
      };
    });
    const total = lines.reduce(
      (sum, l) => sum + l.priceToman * BigInt(l.quantity),
      0n
    );
    return { lines, total };
  }

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.OrderWhereInput = { parentOrderId: null };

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
          paymentMethod: true,
          gatewayFeeToman: true,
          paymentStatus: true,
          orderStatus: true,
          createdAt: true,
          recipientName: true,
          recipientPhone: true,
          customer: {
            select: { id: true, user: { select: { displayName: true, phone: true } } },
          },
          _count: { select: { items: true } },
          // Receipts for every stage must be actionable even when the order's
          // aggregate payment status remains partially_paid.
          installments: {
            where: {
              status: { in: ["under_review", "pending_review"] },
              ...(isPublisher(user)
                ? { orderItem: { product: { publisherId: user.publisherId! } } }
                : {}),
            },
            orderBy: { installmentNumber: "asc" },
            select: {
              id: true,
              installmentNumber: true,
              amountToman: true,
              dueLabelFa: true,
              status: true,
              orderItem: { select: { titleFa: true } },
              payment: { select: { receiptImageUrl: true } },
            },
          },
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
    const andConditions: Prisma.OrderWhereInput[] = [
      { parentOrderId: null },
      {
        orderStatus: { notIn: ["cancelled", "refunded"] },
      },
      {
        OR: [
          { paymentStatus: { in: ["receipt_uploaded", "under_review"] } },
          { installments: { some: { status: { in: ["under_review", "pending_review"] } } } },
          { payments: { some: { status: { in: ["pending", "under_review"] }, receiptImageUrl: { not: null } } } },
        ],
      },
    ];

    if (params.search) {
      andConditions.push({
        OR: [
          { orderNumber: contains(params.search) },
          { recipientName: contains(params.search) },
          { recipientPhone: contains(params.search) },
        ],
      });
    }
    if (user.publisherId && user.roles.includes("publisher")) {
      andConditions.push({
        items: { some: { product: { publisherId: user.publisherId } } },
      });
    }

    const where: Prisma.OrderWhereInput = { AND: andConditions };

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
          paymentMethod: true,
          gatewayFeeToman: true,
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
              installments: {
                select: {
                  id: true,
                  installmentNumber: true,
                  orderItem: { select: { titleFa: true } },
                },
              },
            },
          },
          installments: {
            where: {
              OR: [
                { status: { in: ["under_review", "pending_review"] } },
                { payment: { status: { in: ["pending", "under_review"] }, receiptImageUrl: { not: null } } },
              ],
              ...(user.publisherId && user.roles.includes("publisher")
                ? { orderItem: { product: { publisherId: user.publisherId } } }
                : {}),
            },
            select: {
              id: true,
              installmentNumber: true,
              amountToman: true,
              status: true,
              dueAt: true,
              dueLabelFa: true,
              orderItem: {
                select: {
                  id: true,
                  titleFa: true,
                  product: { select: { id: true, titleFa: true } },
                },
              },
              payment: {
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
          installments: {
            select: {
              id: true,
              installmentNumber: true,
              dueLabelFa: true,
              orderItem: { select: { titleFa: true } },
            },
          },
          order: {
            select: {
              id: true,
              orderNumber: true,
              finalPayableToman: true,
          paymentMethod: true,
          gatewayFeeToman: true,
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
                // The storefront's order mapper reads the linked product's cover
                // and publisher from here, so the detail page renders the same
                // line as the orders list instead of a bare title.
                titleEn: true,
                coverUrl: true,
                publisherId: true,
                publisher: { select: { nameFa: true } },
              },
            },
            variant: true,
            campaign: { select: { id: true, titleFa: true, heroBannerUrl: true } },
            // The plan a line was sold with, so the detail page can name it.
            installmentPlan: { select: { nameFa: true, installmentCount: true } },
            // Per-game shipping choice (null on legacy lines).
            shippingMethod: { select: { nameFa: true, carrier: true } },
            addonLines: true,
          },
        },
        payments: { orderBy: { createdAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
        // Each installment carries the receipt that was uploaded for it: without
        // the payment the detail page showed no receipt on a row that had one.
        installments: {
          orderBy: { installmentNumber: "asc" },
          include: {
            payment: {
              select: {
                receiptImageUrl: true,
                trackingCode: true,
                senderCardLast4: true,
              },
            },
          },
        },
        shipments: { include: { method: { select: { nameFa: true, carrier: true } } }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");
    if (order.parentOrderId) {
      throw new NotFoundException("این رکورد پرداخت قسط است؛ جزئیات را در سفارش اصلی مشاهده کنید.");
    }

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
    // (A user may hold several roles — e.g. a publisher account also created as
    // a customer — so the customer rule must not fire for staff/publisher
    // roles; those are isolated further below.)
    const isStaffRole = user.roles.includes("admin") || user.roles.includes("super_admin") ||
      user.permissions.includes("orders.read");
    // Phone-created accounts may not have a customer role yet. They still get
    // customer isolation and cannot open cancelled orders through a direct URL.
    if (!isStaffRole && !isPublisher(user)) {
      const customer = await this.prisma.customer.findUnique({ where: { userId: user.id } });
      if (!customer || order.customerId !== customer.id) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
      // A cancelled order is hidden from the customer's account entirely — a
      // bookmarked/shared link to it must behave as if it no longer exists.
      if (order.orderStatus === "cancelled") {
        throw new NotFoundException("سفارش یافت نشد.");
      }
    }

    // Publishers retain customer access to their own purchases from any seller.
    const isOwnPurchase = order.customer.userId === user.id;
    if (isPublisher(user) && isOwnPurchase && order.orderStatus === "cancelled") {
      throw new NotFoundException("سفارش یافت نشد.");
    }
    if (isPublisher(user) && !isOwnPurchase) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }

    if (order.paymentMethod === "torob_pay" && (isStaffRole || isPublisher(user))) {
      const transaction = await this.prisma.torobPayTransaction.findUnique({
        where: { orderId: order.id },
        select: { id: true },
      });
      return { ...order, torobPayTransactionId: transaction?.id ?? null };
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

    if (approve) assertOrderAcceptsPayment(order);
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('پرداخت درگاه با رسید کارت‌به‌کارت قابل ثبت یا تأیید نیست.');

    const result = await this.prisma.$transaction(async (tx) => {
      // Order-level receipts ONLY. A payment referenced by a payment_installment
      // belongs to the installments module (POST /installments/:id/verify):
      // sweeping it here approved/rejected installment receipts while their
      // installments stayed under_review — and one rejected order receipt
      // silently killed receipts that were still waiting for review.
      const pendingPayments = await tx.payment.findMany({
        where: {
          orderId: id,
          status: { in: ["pending", "under_review"] },
          installments: { none: {} },
        },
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

        // Approved money earns cashback, keyed by THIS payment so re-verifying
        // the same receipt can never credit it twice. Rejections earn nothing.
        if (approve) {
          await this.cashback.grant(
            {
              sourceKey: cashbackPaymentSourceKey(p.id),
              orderId: id,
              receivedToman: p.amountToman,
            },
            tx
          );
        }
      }

      // The status must describe the WHOLE order. When a schedule exists,
      // approving the cash/shipping share is only a partial payment: marking it
      // verified_paid showed customers a fully paid order while installments
      // were still owed. A rejection still leaves the order "rejected" so the
      // customer can upload a corrected receipt (and the installments module
      // recomputes this column on every installment decision).
      const installments = await tx.paymentInstallment.findMany({
        where: { orderId: id },
        select: { status: true },
      });
      const allInstallmentsPaid =
        installments.length > 0 && installments.every((i) => i.status === "paid");
      const nextPaymentStatus = !approve
        ? "rejected"
        : installments.length > 0
          ? allInstallmentsPaid
            ? "paid"
            : "partially_paid"
          : "verified_paid";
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

      // Stock follows the money: a fully settled order turns its held units into
      // SALES, while a partial installment payment merely keeps them held.
      const fullySettled =
        nextPaymentStatus === "paid" || nextPaymentStatus === "verified_paid";
      await this.inventory.syncOrderStock(
        tx,
        id,
        fullySettled ? "sold" : "held",
        user.id
      );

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

    const where: Prisma.OrderWhereInput = {
      parentOrderId: null,
      customerId: customer.id,
      // A cancelled order was withdrawn by staff (and a deleted one no longer
      // exists at all) — the customer's account must not show it. ANDed with
      // any explicit `orderStatus` filter below, so asking for `cancelled`
      // yields nothing instead of surfacing them again.
      AND: [{ orderStatus: { not: "cancelled" } }],
    };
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
          paymentMethod: true,
          gatewayFeeToman: true,
          paymentStatus: true,
          orderStatus: true,
          couponCode: true,
          wpOrderId: true,
          createdAt: true,
          recipientName: true,
          recipientPhone: true,
          customerNotes: true,
          shipments: { include: { method: { select: { nameFa: true, carrier: true } } }, orderBy: { createdAt: "asc" } },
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
              // The rate the line was SOLD with; the storefront's order views price
              // their «کشبک این سفارش» promise from it.
              cashbackPercent: true,
              cashbackEnabled: true,
              // The discount the line was SOLD with — never re-read from the
              // product, whose original price stays editable.
              originalUnitPriceToman: true,
              editionId: true,
              editionName: true,
              campaignId: true,
              campaignTierId: true,
              installmentPlanId: true,
              shippingMethodId: true,
              shippingMethod: { select: { nameFa: true, carrier: true } },
              addonsJson: true,
              // The add-ons a line was sold with live in the relational table;
              // `addonsJson` is the legacy snapshot and is empty for orders the
              // current checkout created. Without these rows the customer's
              // «آیتم‌های اضافی» were invisible in the list (and on the order
              // detail page when it painted from the list).
              addonLines: {
                select: {
                  addonId: true,
                  titleFa: true,
                  priceToman: true,
                  quantity: true,
                },
              },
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
                select: {
                  receiptImageUrl: true,
                  trackingCode: true,
                  senderCardLast4: true,
                },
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
   * Customer creates a new order from the store cart. Thin wrapper around
   * `createOrder` that resolves the customer from the signed-in user.
   */
  async create(body: CreateOrderBody, user: AuthUser, ip?: string) {
    return this.createOrder(body, user, ip);
  }

  /**
   * Panel operator (admin / publisher) creates an order FOR a chosen customer.
   * A publisher may only include its own games; `markAsPaid` settles the order
   * immediately (a counter/phone sale) instead of awaiting a receipt.
   */
  async createOnBehalf(body: CreateOrderOnBehalfBody, user: AuthUser, ip?: string) {
    return this.createOrder(body, user, ip, { onBehalf: true });
  }

  /**
   * Create a new order. Requires a valid JWT. **Prices are resolved entirely
   * server-side** — the client only sends product ids and quantities; unit
   * prices and titles come from the product (or the campaign tier, when one
   * is chosen) and discounts come only from a coupon code. Items may carry
   * an `installmentPlanId` — a payment plan whose stages are generated as
   * payment_installments right inside the order transaction.
   *
   * `ctx.onBehalf` switches to the panel flow: the customer comes from
   * `body.customerId`, delivery details may be typed inline, and a publisher
   * caller is restricted to its own products.
   */
  private async createOrder(
    body: PanelOrderBody,
    user: AuthUser,
    ip?: string,
    ctx: CreateOrderContext = {}
  ) {
    const isDigipay = body.paymentMethod === 'digipay';
    const digiPolicy = isDigipay ? await this.digipay.policy() : null;
    if (isDigipay && (!digiPolicy?.enabled || !this.digipay.configured() || ctx.onBehalf || body.walletFirstInstallment || body.markAsPaid || body.receiptImageUrl || body.items.some(i => i.installmentPlanId))) throw new BadRequestException('دیجی‌پی فقط برای پرداخت کامل، بدون اقساط داخلی، کیف پول یا رسید قابل انتخاب است.');
    const isTorobPay = body.paymentMethod === 'torob_pay';
    const torobPolicy = isTorobPay ? await this.torobPay.policy() : null;
    if (isTorobPay && (!torobPolicy?.enabled || !this.torobPay.configured() || ctx.onBehalf || body.walletFirstInstallment || body.markAsPaid || body.receiptImageUrl || body.items.some(i => i.installmentPlanId))) {
      throw new BadRequestException('ترب‌پی فقط برای پرداخت کامل سفارش، بدون طرح اقساط داخلی یا کیف پول قابل انتخاب است.');
    }
    // A receipt must be a file our upload endpoint stored (not any URL).
    if (body.receiptImageUrl) body.receiptImageUrl = await ownUploadUrl(body.receiptImageUrl);

    // Manual override: only a panel operator (on-behalf order) may add products
    // that are normally not sellable (out_of_stock / coming_soon). A storefront
    // cart carries no such flag, so its contract is unchanged.
    const allowUnavailable = Boolean(ctx.onBehalf && body.allowUnavailable);

    // Resolve the customer the order belongs to. A storefront checkout orders
    // for the signed-in user; a panel operator picks the customer explicitly.
    let customer: { id: string };
    if (ctx.onBehalf) {
      if (!body.customerId) throw new BadRequestException("مشتری سفارش را انتخاب کنید.");
      const picked = await this.prisma.customer.findUnique({
        where: { id: body.customerId },
        select: { id: true },
      });
      if (!picked) throw new NotFoundException("مشتری یافت نشد.");
      customer = picked;
    } else {
      const own = await this.prisma.customer.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      customer =
        own ??
        (await this.prisma.customer.create({
          data: { userId: user.id },
          select: { id: true },
        }));
    }

    // Resolve the delivery address. A chosen `addressId` must belong to the
    // customer; an on-behalf order with no saved address saves the typed one.
    let addressId = body.addressId;
    if (addressId) {
      const address = await this.prisma.customerAddress.findFirst({
        where: { id: addressId, customerId: customer.id },
        select: { id: true },
      });
      if (!address) throw new BadRequestException("آدرس انتخابشده متعلق به این مشتری نیست.");
    } else if (ctx.onBehalf) {
      if (
        !body.recipientName ||
        !body.recipientPhone ||
        !body.province ||
        !body.city ||
        !body.fullAddress ||
        !body.postalCode
      ) {
        throw new BadRequestException(
          "برای ثبت سفارش، نام گیرنده، تلفن، استان، شهر، کدپستی و نشانی الزامی است."
        );
      }
      const saved = await this.prisma.customerAddress.create({
        data: {
          customerId: customer.id,
          recipientName: body.recipientName,
          phone: body.recipientPhone,
          province: body.province,
          city: body.city,
          postalCode: body.postalCode,
          fullAddress: body.fullAddress,
        },
        select: { id: true },
      });
      addressId = saved.id;
    }

    // Validate product ids exist and read the authoritative price/title.
    // `publisherId` travels too: the coupon engine decides there whether a
    // publisher-owned code is allowed to discount this line.
    const productIds = [...new Set(body.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, status: "active" },
      select: {
        id: true,
        titleFa: true,
        priceToman: true,
        payload: true,
        productType: true,
        // The pre-discount price is snapshotted onto the line too: the product
        // row stays editable, so an order must keep the offer it was sold with.
        originalPriceToman: true,
        publisherId: true,
        // The per-product cashback rate is snapshotted onto the order item so
        // the rate the customer bought at is the rate the grant uses later.
        cashbackPercent: true,
        useCustomShipping: true,
        installmentSupported: true,
        paymentPlans: { select: { paymentPlanId: true } },
      },
    });
    // Effective rates are resolved ONCE, at checkout: an explicit per-product
    // rate wins, otherwise the global policy applies (and only while active).
    const cashbackPolicy = await this.cashback.policy();
    const productById = new Map(products.map((p) => [p.id, p]));

    // A cart saved by an older storefront build can carry the CAMPAIGN id in
    // `productId` (pre-order lines only started carrying the linked product's id
    // once the catalog began embedding it). Those lines are resolved through the
    // campaign they name instead of being rejected, so a customer whose saved
    // cart predates the fix can still check out — and still reach the campaign's
    // real product, price, stock and coupon scopes.
    const unresolvedIds = productIds.filter((id) => !productById.has(id));
    if (unresolvedIds.length) {
      const campaigns = await this.prisma.campaign.findMany({
        where: { id: { in: unresolvedIds } },
        select: {
          id: true,
          product: {
            select: {
              id: true,
              titleFa: true,
              priceToman: true,
              payload: true,
              productType: true,
              originalPriceToman: true,
              publisherId: true,
              cashbackPercent: true,
              status: true,
              useCustomShipping: true,
              installmentSupported: true,
              paymentPlans: { select: { paymentPlanId: true } },
            },
          },
        },
      });
      for (const c of campaigns) {
        if (c.product?.status !== "active") continue;
        // Keyed by the CAMPAIGN id — that is the id the legacy cart sent.
        productById.set(c.id, {
          id: c.product.id,
          titleFa: c.product.titleFa,
          priceToman: c.product.priceToman,
          payload: c.product.payload,
          productType: c.product.productType,
          originalPriceToman: c.product.originalPriceToman,
          publisherId: c.product.publisherId,
          cashbackPercent: c.product.cashbackPercent,
          useCustomShipping: c.product.useCustomShipping,
          installmentSupported: c.product.installmentSupported,
          paymentPlans: c.product.paymentPlans,
        });
      }
    }
    if (body.items.some((i) => !productById.has(i.productId))) {
      throw new BadRequestException("یک یا چند محصول نامعتبر یا غیرفعال است.");
    }

    // Validate requested campaign tiers (if any) — must exist, belong to the
    // stated campaign, and price comes from the tier, not the client.
    const tierIds = [...new Set(
      body.items.map((i) => i.campaignTierId).filter((id): id is string => Boolean(id))
    )];
    const tierById = new Map<
      string,
      { campaignId: string; priceToman: bigint; originalPriceToman: bigint | null }
    >();
    if (tierIds.length) {
      const tiers = await this.prisma.campaignTier.findMany({
        where: { id: { in: tierIds } },
        select: {
          id: true,
          campaignId: true,
          priceToman: true,
          originalPriceToman: true,
        },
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
    const cashbackDisabledPlanIds = new Set<string>();
    if (planIds.length) {
      const plans = await this.prisma.paymentPlan.findMany({
        where: { id: { in: planIds }, isActive: true, isOrderSpecific: false },
        select: { id: true, cashbackEnabled: true },
      });
      for (const plan of plans) {
        if (plan.cashbackEnabled === false) cashbackDisabledPlanIds.add(plan.id);
      }
      if (plans.length !== new Set(planIds).size) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
    }

    // Resolve each line's server-side price and title; tie tier↔campaign↔product.
    // Addons are resolved per line too (server-side pricing, active only).
    const resolvedItems: Array<{
      productId: string;
      quantity: number;
      campaignId?: string;
      campaignTierId?: string;
      editionId?: string;
      editionName?: string;
      installmentPlanId?: string;
      customInstallmentTerms?: CustomInstallmentTerms;
      /**
       * Method chosen for this line. Every line has one (an item-level choice,
       * or the legacy order-level fallback) so the order detail can always say
       * how each game ships.
       */
      shippingMethodId: string;
      /**
       * Only products explicitly marked for custom shipping pay separately.
       */
      separateShipping: boolean;
      publisherId: string;
      /** The product's availability type, used to exempt manual-override lines. */
      productType: string;
      titleFa: string;
      unitPriceToman: bigint;
      addonsTotalToman: bigint;
      lineTotalToman: bigint;
      /** Pre-discount unit price at sale, or null when there was no discount. */
      originalUnitPriceToman: bigint | null;
      /** Effective cashback rate (%) this line is sold with. */
      cashbackPercent: number;
      cashbackEnabled: boolean;
      addonLines: ResolvedAddonLine[];
    }> = [];
    for (const i of body.items) {
      const product = productById.get(i.productId);
      if (!product) {
        throw new BadRequestException("محصول نامعتبر است.");
      }
      // A manual on-behalf order (`allowUnavailable`) may deliberately carry a
      // product the storefront cannot sell: an out-of-stock game the operator is
      // arranging (restock / in-person sale) or a «به‌زودی» title being reserved
      // early. The flag is only ever honored for the panel flow.
      if (!allowUnavailable && product.productType === "out_of_stock") {
        throw new BadRequestException(`«${product.titleFa}» ناموجود است و قابل سفارش نیست.`);
      }
      // «به‌زودی» products are listed in the store but not released, so they
      // cannot be sold as a normal line. A pre-order through its LIVE campaign
      // (which carries `campaignId`/tier) remains the intended path for a game
      // that is still in production.
      if (
        !allowUnavailable &&
        product.productType === "coming_soon" &&
        !i.campaignId &&
        !i.campaignTierId
      ) {
        throw new BadRequestException(
          `«${product.titleFa}» به‌زودی عرضه می‌شود و فعلاً قابل سفارش نیست.`
        );
      }
      if (i.installmentPlanId) {
        if (!product.installmentSupported) {
          throw new BadRequestException(`محصول «${product.titleFa}» امکان خرید اقساطی ندارد.`);
        }
        const allowed = product.paymentPlans?.map((p) => p.paymentPlanId) ?? [];
        if (allowed.length > 0 && !allowed.includes(i.installmentPlanId)) {
          throw new BadRequestException(`طرح اقساطی انتخاب شده برای محصول «${product.titleFa}» مجاز نیست.`);
        }
      }
      // Shipping is mandatory per line. The storefront sends one method per
      // game; older clients and the panels still send a single order-level
      // `shippingMethodId`, which is used for every line that does not carry
      // its own choice.
      const shippingMethodId = i.shippingMethodId ?? body.shippingMethodId;
      if (!shippingMethodId) {
        throw new BadRequestException(
          `برای «${product.titleFa}» روش ارسال انتخاب کنید.`
        );
      }
      let unitPriceToman = product.priceToman;
      // The discount snapshot comes from whichever price the line is sold at.
      let originalPriceToman = product.originalPriceToman;
      let edition: ReturnType<typeof resolveProductEdition>;
      try { edition = resolveProductEdition(product.payload, i.editionId); }
      catch (error) { throw new BadRequestException((error as Error).message); }
      if (edition) {
        if (i.campaignId || i.campaignTierId) throw new BadRequestException('نسخه و تیِر پیش‌خرید را نمی‌توان همزمان انتخاب کرد.');
        unitPriceToman += BigInt(edition.modifier);
        if (unitPriceToman < 0n) throw new BadRequestException('قیمت نسخه نامعتبر است.');
        if (originalPriceToman !== null) originalPriceToman += BigInt(edition.modifier);
      }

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
        originalPriceToman = tier.originalPriceToman;
      }
      const { lines: addonLines, total: addonsTotalToman } =
        await this.resolveAddonLines(product.id, i.addons, this.prisma);
      resolvedItems.push({
        // Always the RESOLVED product id: a legacy campaign-only line must land
        // on the product row, not on the campaign id the cart happened to send.
        productId: product.id,
        publisherId: product.publisherId,
        productType: product.productType,
        quantity: i.quantity,
        campaignId: i.campaignId,
        campaignTierId: i.campaignTierId,
        installmentPlanId: i.installmentPlanId,
        customInstallmentTerms: ctx.onBehalf ? i.customInstallmentTerms : undefined,
        shippingMethodId,
        separateShipping: product.useCustomShipping,
        titleFa: product.titleFa,
        editionId: edition?.id,
        editionName: edition?.name,
        unitPriceToman,
        addonsTotalToman,
        lineTotalToman:
          unitPriceToman * BigInt(i.quantity) + addonsTotalToman,
        originalUnitPriceToman: discountBaseToman(originalPriceToman, unitPriceToman),
        cashbackEnabled: !i.installmentPlanId || !cashbackDisabledPlanIds.has(i.installmentPlanId),
        cashbackPercent: effectiveCashbackPercent(
          product.cashbackPercent,
          cashbackPolicy
        ),
        addonLines,
      });
    }

    // A publisher selling on behalf of a customer may only include its OWN
    // games — the same isolation the rest of the publisher panel relies on.
    if (ctx.onBehalf && isPublisher(user)) {
      const foreign = resolvedItems.find((i) => i.publisherId !== user.publisherId);
      if (foreign) {
        throw new ForbiddenException(
          "شما فقط می‌توانید محصولات خودتان را در این سفارش ثبت کنید."
        );
      }
    }

    const totalItemsToman = resolvedItems.reduce(
      (sum, i) => sum + i.lineTotalToman,
      0n,
    );

    // Every line has a method (item-level or the request-level fallback), and
    // every distinct method is validated up-front: inactive methods must fail
    // before anything is written. The fee itself is read again inside the
    // transaction (the client-sent cost is never honored).
    const shippingMethodIds = [
      ...new Set(resolvedItems.map((i) => i.shippingMethodId)),
    ];
    for (const item of resolvedItems) {
      await this.shipping.feeForMethod(item.shippingMethodId, this.prisma, item.productId);
    }

    const orderNumber = `ON-${Date.now().toString(36).toUpperCase()}`;

    const order = await this.prisma.$transaction(async (tx) => {
      // Private plans are saved atomically with the order and its schedule.
      for (const item of resolvedItems) {
        if (!item.customInstallmentTerms) continue;
        const plan = await this.createOrderSpecificPlan(tx, item.customInstallmentTerms);
        item.installmentPlanId = plan.id;
      }

      // Server-side coupon application: without a coupon code the discount is
      // ALWAYS zero — a client-sent discount is never honored. Each line carries
      // its own server-computed total, the publisher that owns it, and whether
      // it is a campaign / plan line, so a code scoped to pre-orders, to
      // installments or to one publisher's catalog is discounted on exactly the
      // lines it covers. The coupon row is locked for the rest of this
      // transaction so the usage/per-buyer limits cannot be satisfied twice by
      // two simultaneous orders.
      const preparedCoupon = body.couponCode
        ? await this.coupons.prepareForOrder(
            {
              code: body.couponCode,
              customerId: customer.id,
              lines: resolvedItems.map((i) => ({
                productId: i.productId,
                campaignId: i.campaignId ?? null,
                installmentPlanId: i.installmentPlanId ?? null,
                publisherId: i.publisherId,
                totalToman: i.lineTotalToman,
              })),
            },
            tx
          )
        : null;
      const discount = preparedCoupon?.discount ?? 0n;

      // General products share one fee; custom-shipping products pay once per
      // product, even when different editions/plans create multiple order lines.
      const feeByMethodId = new Map<string, bigint>();
      for (const item of resolvedItems) {
        feeByMethodId.set(
          item.shippingMethodId,
          await this.shipping.feeForMethod(item.shippingMethodId, tx, item.productId)
        );
      }
      let shipFee = 0n;
      const chargedGroups = new Map<string, string>();
      for (const item of resolvedItems) {
        const lineFee = feeByMethodId.get(item.shippingMethodId) ?? 0n;
        const group = item.separateShipping ? item.productId : "shared";
        const chosen = chargedGroups.get(group);
        if (chosen && chosen !== item.shippingMethodId) {
          throw new BadRequestException("برای محصولات با ارسال مشترک باید یک روش ارسال یکسان انتخاب کنید.");
        }
        if (!chosen) {
          chargedGroups.set(group, item.shippingMethodId);
          shipFee += lineFee;
        }
      }
      const gatewayPolicy = isTorobPay ? await this.torobPay.policy(tx) : isDigipay ? await this.digipay.policy(tx) : null;
      const gatewayFees = gatewayPolicy && await productGatewayFees(
        tx, isTorobPay ? 'torob_pay' : 'digipay', gatewayPolicy,
        resolvedItems.map(item => ({ productId: item.productId, baseToman: item.lineTotalToman })),
        discount,
      );
      if (gatewayPolicy && !gatewayFees) {
        throw new BadRequestException('درگاه انتخاب‌شده برای همهٔ محصولات این سبد فعال نیست.');
      }
      const gatewayFeeToman = gatewayFees?.total ?? 0n;
      const finalPayable = totalItemsToman + shipFee - discount + gatewayFeeToman;
      if ((isTorobPay || isDigipay) && (body.expectedPayableToman === undefined || BigInt(body.expectedPayableToman) !== finalPayable)) {
        throw new BadRequestException('قیمت سفارش تغییر کرده است؛ مبلغ جدید را بررسی و دوباره اقدام کنید.');
      }
      if (isDigipay && (finalPayable <= 0n || !addressId)) throw new BadRequestException('مبلغ و نشانی سفارش دیجی‌پی معتبر نیست.');
      if (isTorobPay && (finalPayable < 20000n || finalPayable > 100000000n || !addressId)) {
        throw new BadRequestException('مبلغ یا نشانی سفارش برای ترب‌پی معتبر نیست.');
      }
      const paymentMethod = body.paymentMethod ?? "card_to_card";
      // `markAsPaid` (a panel counter/phone sale) settles the order immediately
      // with a recorded `manual` payment, exactly like a wallet settlement — but
      // it can never coexist with an installment schedule or the wallet.
      const markAsPaid = Boolean(body.markAsPaid) && paymentMethod !== "wallet";
      const settleNow = paymentMethod === "wallet" || markAsPaid;
      if (markAsPaid && resolvedItems.some((i) => i.installmentPlanId)) {
        throw new BadRequestException(
          "ثبت سفارش اقساطی به‌عنوان پرداخت‌شده امکان‌پذیر نیست؛ ابتدا پیش‌پرداخت را دریافت کنید."
        );
      }
      if (ctx.onBehalf && (paymentMethod === "wallet" || body.walletFirstInstallment)) {
        throw new BadRequestException(
          "برای سفارش ثبت‌شده توسط پنل، پرداخت با کیف پول امکان‌پذیر نیست."
        );
      }
      // Wallet settlement pays the order IN FULL; combining it with an
      // installment plan would charge the whole price from the wallet AND leave
      // a schedule that is still owed.
      if (paymentMethod === "wallet" && resolvedItems.some((i) => i.installmentPlanId)) {
        throw new BadRequestException(
          "پرداخت کامل با کیف پول برای سفارش‌های اقساطی امکان‌پذیر نیست؛ قسط اول را با گزینهٔ کیف پول بپردازید و بقیه را کارت‌به‌کارت.",
        );
      }
      // The wallet may pay the FIRST installment of an installment order, but
      // that flag means nothing on a cart with no plan line — there the wallet
      // is the full-settlement path above, and silently ignoring the flag would
      // look like the wallet had paid something.
      const walletFirstInstallment = Boolean(body.walletFirstInstallment);
      if (walletFirstInstallment && !resolvedItems.some((i) => i.installmentPlanId)) {
        throw new BadRequestException(
          "این سفارش قسطی نیست؛ برای پرداخت کامل از کیف پول، گزینهٔ پرداخت با کیف پول را انتخاب کنید.",
        );
      }
      if (paymentMethod === "wallet") {
        const wallet = await tx.wallet.findUnique({ where: { customerId: customer.id } });
        if (!wallet || wallet.balanceToman < finalPayable) {
          throw new BadRequestException("موجودی کیف پول برای این سفارش کافی نیست.");
        }
      }

      // Refuse the sale when a TRACKED product lacks the stock. A product with
      // no inventory row is untracked and never blocks (see InventoryService).
      // On a manual order the lines the flag exempted (out_of_stock / coming_soon)
      // are NOT validated here: `syncOrderStock` skips a line the warehouse cannot
      // cover instead of failing the whole order (see Order.allowUnavailable).
      const stockCheckedLines = allowUnavailable
        ? resolvedItems.filter(
            (i) => i.productType !== "out_of_stock" && i.productType !== "coming_soon"
          )
        : resolvedItems;
      await this.inventory.assertOrderable(
        tx,
        stockCheckedLines.map((i) => ({ productId: i.productId, quantity: i.quantity }))
      );

      const o = await tx.order.create({
        data: {
          torobClid: ctx.onBehalf ? null : readAttribution(body.torobAttribution),
          paymentMethod: body.paymentMethod,
          gatewayFeeToman,
          ...(isDigipay ? { digipay: { create: { amountToman: finalPayable, callbackNonce: this.digipay.newNonce() } } } : {}),
          ...(isTorobPay ? { torobPay: { create: { amountToman: finalPayable } } } : {}),
          orderNumber,
          allowUnavailable,
          customerId: customer.id,
          totalItemsToman,
          shippingFeeToman: shipFee,
          discountToman: discount,
          finalPayableToman: finalPayable,
          paymentStatus: settleNow ? "paid" : "pending",
          orderStatus: settleNow ? "processing" : "pending_payment",
          recipientName: body.recipientName,
          recipientPhone: body.recipientPhone,
          addressId: addressId,
          customerNotes: body.customerNotes,
          couponCode: body.couponCode,
          items: {
            create: resolvedItems.map((i, index) => ({
              productId: i.productId,
              titleFa: i.titleFa,
              editionId: i.editionId,
              editionName: i.editionName,
              unitPriceToman: i.unitPriceToman,
              quantity: i.quantity,
              addonsTotalToman: i.addonsTotalToman,
              lineTotalToman: i.lineTotalToman,
              gatewayFeeToman: gatewayFees?.lines[index],
              originalUnitPriceToman: i.originalUnitPriceToman,
              cashbackPercent: i.cashbackPercent,
              cashbackEnabled: i.cashbackEnabled,
              hasAddons: i.addonLines.length > 0,
              campaignId: i.campaignId,
              campaignTierId: i.campaignTierId,
              installmentPlanId: i.installmentPlanId,
              shippingMethodId: i.shippingMethodId,
              addonLines: {
                create: i.addonLines.map((a) => ({
                  addonId: a.addonId,
                  titleFa: a.titleFa,
                  priceToman: a.priceToman,
                  quantity: a.quantity,
                })),
              },
            })),
          },
        },
      });

      // The order exists, so the coupon application can be recorded against it:
      // one redemption row (the per-buyer counter) plus the global usage count,
      // both under the lock taken in prepareForOrder and inside this same
      // transaction — a rolled-back order never consumes the code.
      if (preparedCoupon) {
        await this.coupons.consume(
          {
            couponId: preparedCoupon.couponId,
            customerId: customer.id,
            orderId: o.id,
          },
          tx
        );
      }

      // The order and its lines now exist, so its stock can be held. A wallet
      // order is settled in full the instant it is created, so its units are
      // SOLD at once; anything else is only RESERVED until money lands.
      await this.inventory.syncOrderStock(
        tx,
        o.id,
        settleNow ? "sold" : "held",
        user.id
      );

      if (paymentMethod === "wallet") {
        // Conditional decrement: the balance read above is only a friendly
        // early answer. Two checkouts at once both pass that read, so the real
        // guard is this single statement, which only changes the row while
        // the balance still covers the order.
        const debited = await tx.wallet.updateMany({
          where: { customerId: customer.id, balanceToman: { gte: finalPayable } },
          data: { balanceToman: { decrement: finalPayable } },
        });
        if (debited.count !== 1) {
          throw new BadRequestException("موجودی کیف پول برای این سفارش کافی نیست.");
        }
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
        // A settlement row too, not just the wallet ledger: without it the
        // finance payments list, refunds and the storefront's payment-method
        // inference (order-mapper) never saw money that a wallet actually paid —
        // the order showed up as card-to-card with an empty card. Already
        // succeeded, so the receipt queues and verifyReceipt never touch it.
        const settlement = await tx.payment.create({
          data: {
            orderId: o.id,
            customerId: customer.id,
            amountToman: finalPayable,
            method: "wallet",
            status: "succeeded",
          },
        });

        // A wallet settlement is money in the moment it is created, so it earns
        // cashback here. An order carrying an installment plan can never reach
        // this branch (the combination is refused above), which is one of the
        // two guards keeping cashback from ever paying an installment — the
        // other is InstallmentsService.pay, which refuses the wallet method.
        await this.cashback.grant(
          {
            sourceKey: cashbackPaymentSourceKey(settlement.id),
            orderId: o.id,
            receivedToman: finalPayable,
          },
          tx
        );
      }

      // A panel counter sale marked paid: record a succeeded `manual` payment
      // and pay its cashback, mirroring the wallet settlement above. The order
      // never carries an installment plan here (refused above).
      if (markAsPaid) {
        const settlement = await tx.payment.create({
          data: {
            orderId: o.id,
            customerId: customer.id,
            amountToman: finalPayable,
            method: "manual",
            status: "succeeded",
          },
        });
        await this.cashback.grant(
          {
            sourceKey: cashbackPaymentSourceKey(settlement.id),
            orderId: o.id,
            receivedToman: finalPayable,
          },
          tx
        );
      }

      // Generate per-line payment installments from the chosen plans.
      const createdItems = await tx.orderItem.findMany({
        where: { orderId: o.id },
        select: {
          id: true,
          lineTotalToman: true,
          installmentPlanId: true,
          productId: true,
        },
      });
      await this.installments.generateForOrderItems(o.id, createdItems, tx);
      // The coupon must reduce the schedule itself, not just the order's
      // headline total — otherwise an installment order never receives it.
      await this.installments.applyDiscountToSchedule(o.id, discount, tx);

      // The wallet closes the advance («پیش‌پرداخت») of every plan line. It runs
      // here, AFTER the schedule exists and carries the coupon, so the amount
      // debited is exactly the first installment the checkout showed — and never
      // a later one, which stays card-to-card.
      if (walletFirstInstallment) {
        await this.installments.settleAdvanceFromWallet(o.id, customer.id, user.id, tx);
      }

      // If customer attached a card-to-card receipt at checkout, record payment atomically.
      if (body.receiptImageUrl && paymentMethod === "card_to_card") {
        const hasInstallments = createdItems.some((i) => Boolean(i.installmentPlanId));
        if (!hasInstallments) {
          await tx.payment.create({
            data: {
              orderId: o.id,
              customerId: customer.id,
              amountToman: o.finalPayableToman,
              method: "card_to_card",
              status: "pending",
              receiptImageUrl: body.receiptImageUrl,
            },
          });
          await tx.order.update({
            where: { id: o.id },
            data: { paymentStatus: "receipt_uploaded", orderStatus: "in_review" },
          });
        } else if (!walletFirstInstallment) {
          const firstInstallments = await tx.paymentInstallment.findMany({
            where: { orderId: o.id, installmentNumber: 1, amountToman: { gt: 0n } },
          });
          for (const inst of firstInstallments) {
            const payment = await tx.payment.create({
              data: {
                orderId: o.id,
                customerId: customer.id,
                amountToman: inst.amountToman,
                method: "card_to_card",
                status: "pending",
                receiptImageUrl: body.receiptImageUrl,
              },
            });
            await tx.paymentInstallment.update({
              where: { id: inst.id },
              data: { status: "under_review", paymentId: payment.id },
            });
          }
          await tx.order.update({
            where: { id: o.id },
            data: { paymentStatus: "receipt_uploaded", orderStatus: "in_review" },
          });
        }
      }

      // One shipment per DISTINCT method, so a cart that sends one game by
      // post and another by express produces two fulfilable shipments. The
      // legacy single-method request still produces exactly one.
      const shipments: Array<{ id: string }> = [];
      for (const methodId of shippingMethodIds) {
        shipments.push(await this.shipping.createForOrder(o.id, methodId, tx));
      }
      const shipment = shipments[0] ?? null;

      await tx.orderEvent.create({
        data: {
          orderId: o.id,
          actorId: user.id,
          fromStatus: null,
          toStatus: body.receiptImageUrl
            ? "receipt_uploaded"
            : settleNow
              ? "processing"
              : "pending_payment",
          note: body.receiptImageUrl
            ? "سفارش با رسید پرداخت ثبت شد"
            : markAsPaid
              ? "سفارش به‌صورت پرداخت‌شده ثبت شد"
              : "سفارش ثبت شد",
        },
      });

      // Notify the order's publishers — and, for a panel-created order, the
      // customer it was created for — inside the transaction.
      await this.notifications.notifyForOrder(
        o.id,
        {
          toPublishers: true,
          ...(ctx.onBehalf ? { toCustomer: true } : {}),
          type: "new_order",
          titleFa: ctx.onBehalf ? "سفارش جدید برای شما ثبت شد" : "سفارش جدید",
          bodyFa: ctx.onBehalf
            ? `سفارش ${orderNumber} برای شما ثبت شد`
            : `سفارش ${orderNumber} ثبت شد`,
          entityKind: "Order",
          entityId: o.id,
        },
        tx
      );

      const fullOrder = await tx.order.findUnique({
        where: { id: o.id },
        include: {
          items: {
            include: {
              addonLines: true,
              product: {
                select: {
                  titleEn: true,
                  coverUrl: true,
                  publisherId: true,
                  publisher: { select: { nameFa: true } },
                },
              },
              campaign: { select: { titleFa: true, heroBannerUrl: true } },
              installmentPlan: { select: { nameFa: true, installmentCount: true } },
              shippingMethod: { select: { nameFa: true, carrier: true } },
            },
          },
          installments: {
            orderBy: { installmentNumber: "asc" },
            include: {
              payment: {
                select: {
                  receiptImageUrl: true,
                  trackingCode: true,
                  senderCardLast4: true,
                },
              },
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
          },
        },
      });

      return { order: fullOrder ?? o, shipment, shipments };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: ctx.onBehalf ? "CREATE_ORDER_ON_BEHALF" : "CREATE_ORDER",
      entityKind: "Order",
      entityId: order.order.id,
      newValue: {
        orderNumber,
        customerId: customer.id,
        finalPayableToman: Number(order.order.finalPayableToman),
        shippingFeeToman: Number(order.order.shippingFeeToman),
        couponCode: body.couponCode ?? null,
        shipmentId: order.shipment?.id ?? null,
        // Per-game shipping can produce several shipments for one order.
        shipmentIds: order.shipments.map((entry) => entry.id),
        ...(ctx.onBehalf
          ? {
              markAsPaid: Boolean(body.markAsPaid),
              allowUnavailable,
              customInstallments: resolvedItems.flatMap((item) => item.customInstallmentTerms
                ? [{ productId: item.productId, installmentPlanId: item.installmentPlanId, ...item.customInstallmentTerms }]
                : []),
            }
          : {}),
      },
    });

    return {
      ...order.order,
      shipment: order.shipment,
      shipments: order.shipments,
    };
  }

  // ── Panel order customers (admin / publisher) ────────────────────────

  /**
   * Search customers to attach an on-behalf order to. Matches the name (both
   * fields) or the phone, case-insensitively, and returns each match with its
   * saved addresses so the panel can offer a one-tap delivery address.
   */
  async searchCustomers(query: Record<string, unknown>) {
    const q = typeof query.q === "string" ? query.q.trim() : "";
    if (q.length < 2) return { data: [] };

    const customers = await this.prisma.customer.findMany({
      where: {
        user: {
          OR: [
            { displayName: contains(q) },
            { fullName: contains(q) },
            { phone: contains(q) },
          ],
        },
      },
      take: 20,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        user: { select: { displayName: true, fullName: true, phone: true } },
        addresses: {
          orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            title: true,
            recipientName: true,
            phone: true,
            province: true,
            city: true,
            postalCode: true,
            fullAddress: true,
            isDefault: true,
          },
        },
      },
    });

    return {
      data: customers.map((c) => ({
        customerId: c.id,
        userId: c.userId,
        displayName: c.user.displayName,
        fullName: c.user.fullName,
        phone: c.user.phone,
        addresses: c.addresses,
      })),
    };
  }

  /**
   * Lazily create the customer an on-behalf order is for. Only the mobile
   * number is required; a customer that already exists for that number is
   * returned as-is (an account merge would be wrong here), which also makes the
   * call idempotent for the panel's "add customer" box.
   */
  async createCustomerForOrder(body: CreateOrderCustomerBody, actor: AuthUser, ip?: string) {
    const phone = body.phone;
    let user = await this.prisma.user.findFirst({ where: { phone } });
    let created = false;

    if (!user) {
      try {
        user = await this.prisma.user.create({
          data: {
            phone,
            displayName:
              body.displayName || body.fullName || `کاربر ${phone.slice(-4)}`,
            fullName: body.fullName ?? "",
          },
        });
        created = true;
      } catch {
        // Unique-race: another request created the same phone first.
        user = await this.prisma.user.findFirst({ where: { phone } });
        if (!user) throw new BadRequestException("ثبت مشتری ناموفق بود.");
      }
    }

    let customer = await this.prisma.customer.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!customer) {
      customer = await this.prisma.customer.create({
        data: { userId: user.id },
        select: { id: true },
      });
    }

    await this.audit.write({
      actor,
      ip,
      action: "CREATE_ORDER_CUSTOMER",
      entityKind: "Customer",
      entityId: customer.id,
      newValue: { phone, created },
    });

    return {
      customerId: customer.id,
      userId: user.id,
      displayName: user.displayName,
      fullName: user.fullName,
      phone: user.phone,
      addresses: [],
    };
  }

  // ── Customer receipt upload ──────────────────────────────────────────

  /**
   * Customer uploads a card-to-card receipt image for their own order.
   * Only allowed while paymentStatus is pending.
   */
  async uploadReceipt(
    id: string,
    body: { receiptImageUrl?: string; amountToman?: number; depositTime?: string; depositDate?: string },
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          select: {
            lineTotalToman: true,
            installmentPlanId: true,
            product: { select: { publisherId: true, titleFa: true, priceToman: true, publisher: { select: { nameFa: true } } } },
          },
        },
        customer: true,
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");

    // Only the owner can upload a receipt.
    if (order.customer.userId !== user.id) {
      throw new ForbiddenException("فقط مالک سفارش می‌تواند رسید بارگذاری کند.");
    }
    if (body.receiptImageUrl) body.receiptImageUrl = await ownUploadUrl(body.receiptImageUrl);
    assertOrderAcceptsPayment(order);
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('پرداخت درگاه با رسید کارت‌به‌کارت قابل ثبت یا تأیید نیست.');
    // Pending = nothing uploaded yet; rejected = the previous receipt was
    // declined and the customer may send a corrected one. Anything else
    // (receipt_uploaded, paid, verified_paid, refunded) must not take a new
    // order-level receipt.
    if (order.paymentStatus !== "pending" && order.paymentStatus !== "rejected") {
      throw new BadRequestException(
        "رسید فقط برای سفارش‌های در انتظار پرداخت یا با رسید ردشده قابل بارگذاری است.",
      );
    }

    // Determine the vendor (first item's publisher).
    const firstItem = order.items[0];
    const publisher = firstItem?.product.publisher;

    // Create a pending payment record with the receipt image.
    // The amount defaults to the order's payable total; a cart that mixes cash
    // and installment lines uploads only its CASH share here (the installment
    // advances are recorded separately by the installments module), so the
    // amount is validated instead of trusted.
    // Bound the receipt by what the order owes OUTSIDE its installment schedule.
    // The coupon is applied once on the server, in two ledgers at the same time:
    // `finalPayableToman` drops by the discount AND
    // InstallmentsService.applyDiscountToSchedule spreads the same amount over
    // the earliest installments. So the cash/shipping receipt may legitimately
    // exceed finalPayableToman by the coupon share the schedule could NOT absorb
    // (bounded by `discount − Σ plan item totals`, because a coupon never exceeds
    // the items total). A plain `≤ finalPayableToman` check rejected exactly the
    // receipts that made the books balance on coupon-heavy mixed carts.
    const planItemsPrincipalToman = order.items.reduce(
      (sum, item) => (item.installmentPlanId ? sum + item.lineTotalToman : sum),
      0n,
    );
    const couponBeyondScheduleToman =
      order.discountToman > planItemsPrincipalToman
        ? order.discountToman - planItemsPrincipalToman
        : 0n;
    const maxReceiptToman = order.finalPayableToman + couponBeyondScheduleToman;
    const receiptAmount =
      body.amountToman != null
        ? BigInt(Math.round(Number(body.amountToman)))
        : order.finalPayableToman;
    if (receiptAmount <= 0n || receiptAmount > maxReceiptToman) {
      throw new BadRequestException("مبلغ رسید با مبلغ سفارش هم‌خوانی ندارد.");
    }
    const payment = await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          orderId: id,
          customerId: order.customerId,
          amountToman: receiptAmount,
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
    body: AddOrderItemBody,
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
    if (body.customInstallmentTerms) assertOrderAcceptsPayment(order);
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('ویرایش مبلغ سفارش درگاه ممکن نیست؛ از استرداد پرداخت استفاده کنید.');
    if (!EDITABLE_PAYMENT_STATUSES.includes(order.paymentStatus)) {
      throw new BadRequestException(
        "ویرایش سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }

    const product = await this.prisma.product.findUnique({
      where: { id: body.productId },
      select: {
        id: true,
        publisherId: true,
        titleFa: true,
        priceToman: true,
        originalPriceToman: true,
        cashbackPercent: true,
        status: true,
        productType: true,
      },
    });
    if (!product || product.status !== "active") {
      throw new BadRequestException("محصول نامعتبر یا غیرفعال است.");
    }
    // A manual order already carries the operator's override, so it may keep
    // growing with lines the storefront cannot sell (see Order.allowUnavailable).
    if (!order.allowUnavailable && product.productType === "out_of_stock") {
      throw new BadRequestException(`«${product.titleFa}» ناموجود است و قابل سفارش نیست.`);
    }
    // A «به‌زودی» product is announced, not released: it must not be added to
    // an order as a regular line. Campaign pre-orders pass `campaignId` and
    // stay allowed.
    if (!order.allowUnavailable && product.productType === "coming_soon" && !body.campaignId && !body.campaignTierId) {
      throw new BadRequestException(
        `«${product.titleFa}» به‌زودی عرضه می‌شود و فعلاً قابل سفارش نیست.`
      );
    }
    // Same snapshot rule as create: the line keeps the rate it is added at.
    const cashbackPolicy = await this.cashback.policy();
    if (isPublisher(user) && product.publisherId !== user.publisherId) {
      throw new ForbiddenException("فقط می‌توانید محصول خودتان را اضافه کنید.");
    }

    let unitPriceToman =
      body.unitPriceToman !== undefined
        ? BigInt(body.unitPriceToman)
        : product.priceToman;
    // Same discount snapshot rule as create: the offer at add time is kept.
    let originalPriceToman = product.originalPriceToman;
    if (body.unitPriceToman === undefined && body.campaignTierId) {
      const tier = await this.prisma.campaignTier.findUnique({
        where: { id: body.campaignTierId },
        select: {
          id: true,
          campaignId: true,
          priceToman: true,
          originalPriceToman: true,
        },
      });
      if (!tier) throw new BadRequestException("تیِر کمپین نامعتبر است.");
      if (body.campaignId && tier.campaignId !== body.campaignId) {
        throw new BadRequestException("تیِر به این کمپین تعلق ندارد.");
      }
      unitPriceToman = tier.priceToman;
      originalPriceToman = tier.originalPriceToman;
    }
    if (body.campaignId) {
      const campaign = await this.prisma.campaign.findFirst({
        where: { id: body.campaignId, productId: product.id },
        select: { id: true },
      });
      if (!campaign) throw new BadRequestException("کمپین به این محصول تعلق ندارد.");
    }
    let planCashbackEnabled = true;
    if (body.installmentPlanId) {
      const plan = await this.prisma.paymentPlan.findUnique({
        where: { id: body.installmentPlanId, isOrderSpecific: false },
        select: { id: true, isActive: true, cashbackEnabled: true },
      });
      if (!plan || !plan.isActive) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
      planCashbackEnabled = plan.cashbackEnabled !== false;
    }

    const { lines: addonLines, total: addonsTotalToman } =
      await this.resolveAddonLines(product.id, body.addons, this.prisma);
    const lineTotalToman =
      unitPriceToman * BigInt(body.quantity) + addonsTotalToman;

    const updated = await this.prisma.$transaction(async (tx) => {
      const { customInstallmentTerms } = body;
      const installmentPlanId = customInstallmentTerms
        ? (await this.createOrderSpecificPlan(tx, customInstallmentTerms)).id
        : body.installmentPlanId;
      const item = await tx.orderItem.create({
        data: {
          orderId: id,
          productId: product.id,
          titleFa: product.titleFa,
          unitPriceToman,
          quantity: body.quantity,
          addonsTotalToman,
          lineTotalToman,
          originalUnitPriceToman: discountBaseToman(originalPriceToman, unitPriceToman),
          cashbackEnabled: planCashbackEnabled,
          cashbackPercent: effectiveCashbackPercent(
            product.cashbackPercent,
            cashbackPolicy
          ),
          hasAddons: addonLines.length > 0,
          campaignId: body.campaignId,
          campaignTierId: body.campaignTierId,
          installmentPlanId,
          addonLines: {
            create: addonLines.map((a) => ({
              addonId: a.addonId,
              titleFa: a.titleFa,
              priceToman: a.priceToman,
              quantity: a.quantity,
            })),
          },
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
        where: {
          id,
          totalItemsToman: order.totalItemsToman,
          discountToman: order.discountToman,
          shippingFeeToman: order.shippingFeeToman,
          orderStatus: order.orderStatus,
          paymentStatus: order.paymentStatus,
        },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      }).catch((error: unknown) => {
        if ((error as { code?: string })?.code === "P2025") {
          throw new ConflictException("سفارش هم‌زمان تغییر کرده است. جزئیات را دوباره بارگذاری کنید.");
        }
        throw error;
      });

      // Custom terms schedule this line independently of existing installments.
      const merged = !customInstallmentTerms && await this.installments.mergeIntoPending(
        id,
        { installmentPlanId, lineTotalToman },
        tx
      );
      if (!merged && installmentPlanId) {
        await this.installments.generateForOrderItems(
          id,
          [
            {
              id: item.id,
              lineTotalToman,
              installmentPlanId,
              productId: product.id,
            },
          ],
          tx
        );
      }

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: addonLines.length
            ? `آیتم «${product.titleFa}» با ${addonLines.length} افزونه به سفارش افزوده شد`
            : `آیتم «${product.titleFa}» به سفارش افزوده شد`,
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
        ...(body.customInstallmentTerms ? { customInstallmentTerms: body.customInstallmentTerms } : {}),
        lineTotalToman: Number(lineTotalToman),
        finalPayableToman: Number(updated.finalPayableToman),
      },
    });

    return updated;
  }

  // ── Addon / manual extra lines on an order item ─────────────────────

  /**
   * Load one order line plus the order totals needed to recalculate after an
   * extra line is added or removed. Publisher isolation is applied by the
   * callers, each of which knows which entity it is touching.
   */
  private async orderLineForExtra(orderId: string, itemId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          where: { id: itemId },
          select: {
            id: true,
            titleFa: true,
            unitPriceToman: true,
            quantity: true,
            addonsTotalToman: true,
            lineTotalToman: true,
            installmentPlanId: true,
            productId: true,
            product: { select: { publisherId: true } },
            addonLines: {
              select: { id: true, titleFa: true, priceToman: true, quantity: true, addonId: true },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException("سفارش یافت نشد.");
    const item = order.items[0];
    if (!item) throw new NotFoundException("آیتم موردنظر در این سفارش نیست.");
    return { order, item };
  }

  /**
   * Admin/publisher: add an extra line to an existing order line — either a
   * catalog addon of that product or a line the operator typed manually.
   * The amount joins the line, the order and (when the line is on a plan) the
   * pending installments, so totals never disagree with the visible lines.
   */
  async addExtra(
    id: string,
    itemId: string,
    body: {
      addonId?: string;
      titleFa?: string;
      priceToman?: number;
      quantity?: number;
    },
    user: AuthUser,
    ip?: string
  ) {
    const { order, item } = await this.orderLineForExtra(id, itemId);

    // A publisher may only extend a line that belongs to their own product.
    if (isPublisher(user) && item.product.publisherId !== user.publisherId) {
      throw new ForbiddenException("فقط می‌توانید به خط محصول خودتان آیتم اضافه کنید.");
    }
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('ویرایش مبلغ سفارش درگاه ممکن نیست؛ از استرداد پرداخت استفاده کنید.');
    if (!EDITABLE_PAYMENT_STATUSES.includes(order.paymentStatus)) {
      throw new BadRequestException(
        "افزودن آیتم به سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }

    let extra: { addonId: string | null; titleFa: string; priceToman: bigint };
    if (body.addonId) {
      const addon = await this.prisma.productAddon.findFirst({
        where: { id: body.addonId, productId: item.productId },
        select: { id: true, titleFa: true, priceToman: true, isActive: true },
      });
      if (!addon) throw new BadRequestException("افزونهٔ نامعتبر برای این محصول.");
      if (!addon.isActive) throw new BadRequestException("این افزونه غیرفعال است.");
      extra = {
        addonId: addon.id,
        titleFa: addon.titleFa,
        // An explicit price lets the operator re-price the addon for this order;
        // otherwise the catalog price is used, never a client-guessed one.
        priceToman:
          body.priceToman !== undefined ? BigInt(body.priceToman) : addon.priceToman,
      };
    } else {
      extra = {
        addonId: null,
        titleFa: (body.titleFa ?? "").trim(),
        priceToman: BigInt(body.priceToman ?? 0),
      };
      if (!extra.titleFa) {
        throw new BadRequestException("عنوان آیتم اضافه الزامی است.");
      }
    }

    const quantity = Math.max(1, body.quantity ?? 1);
    const extraTotal = extra.priceToman * BigInt(quantity);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.orderedItemAddon.create({
        data: {
          orderItemId: itemId,
          addonId: extra.addonId,
          titleFa: extra.titleFa,
          priceToman: extra.priceToman,
          quantity,
        },
      });

      await tx.orderItem.update({
        where: { id: itemId },
        data: {
          addonsTotalToman: item.addonsTotalToman + extraTotal,
          lineTotalToman: item.lineTotalToman + extraTotal,
          hasAddons: true,
        },
      });

      const totalItemsToman = order.totalItemsToman + extraTotal;
      // A coupon discount stays as granted, capped at the items subtotal.
      const discount =
        order.discountToman > totalItemsToman ? totalItemsToman : order.discountToman;
      const finalPayableToman = totalItemsToman + order.shippingFeeToman - discount;

      const o = await tx.order.update({
        where: { id },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      });

      // Same installment rule as addItem: the extra's amount is spread over
      // the order's pending installments when there are any.
      await this.installments.mergeIntoPending(
        id,
        {
          installmentPlanId: item.installmentPlanId ?? undefined,
          lineTotalToman: extraTotal,
        },
        tx
      );

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: `آیتم اضافه «${extra.titleFa}»${
            quantity > 1 ? ` × ${quantity}` : ""
          } به «${item.titleFa}» افزوده شد`,
        },
      });

      await this.notifications.notifyForOrder(
        id,
        {
          toCustomer: true,
          type: "order_updated",
          titleFa: "سفارش شما ویرایش شد",
          bodyFa: `آیتم اضافه «${extra.titleFa}» به سفارش ${order.orderNumber} افزوده شد؛ مبلغ قابل پرداخت به‌روزرسانی شد.`,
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
      action: "ADD_ORDER_EXTRA",
      entityKind: "Order",
      entityId: id,
      newValue: {
        orderItemId: itemId,
        addonId: extra.addonId,
        titleFa: extra.titleFa,
        quantity,
        extraTotalToman: Number(extraTotal),
        finalPayableToman: Number(updated.finalPayableToman),
      },
    });

    return updated;
  }

  /**
   * Admin/publisher: remove an addon/manual extra line from an order line.
   * Totals are recalculated and pending installments shrunk by its share.
   */
  async removeExtra(
    id: string,
    itemId: string,
    extraId: string,
    user: AuthUser,
    ip?: string
  ) {
    const { order, item } = await this.orderLineForExtra(id, itemId);

    if (isPublisher(user) && item.product.publisherId !== user.publisherId) {
      throw new ForbiddenException("فقط می‌توانید از خط محصول خودتان آیتم حذف کنید.");
    }
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('ویرایش مبلغ سفارش درگاه ممکن نیست؛ از استرداد پرداخت استفاده کنید.');
    if (!EDITABLE_PAYMENT_STATUSES.includes(order.paymentStatus)) {
      throw new BadRequestException(
        "حذف آیتم از سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }

    const extra = item.addonLines.find((line) => line.id === extraId);
    if (!extra) throw new NotFoundException("این آیتم اضافه در سفارش نیست.");

    const extraTotal = extra.priceToman * BigInt(extra.quantity);
    const addonsAfterRemoval = item.addonsTotalToman - extraTotal;
    const lineAfterRemoval = item.lineTotalToman - extraTotal;
    const remainingAddons = addonsAfterRemoval > 0n ? addonsAfterRemoval : 0n;
    const remainingLine = lineAfterRemoval > 0n ? lineAfterRemoval : 0n;
    const remainingCount = item.addonLines.length - 1;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.orderedItemAddon.delete({ where: { id: extraId } });

      await tx.orderItem.update({
        where: { id: itemId },
        data: {
          addonsTotalToman: remainingAddons,
          lineTotalToman: remainingLine,
          hasAddons: remainingCount > 0,
        },
      });

      const totalItemsToman =
        order.totalItemsToman > extraTotal
          ? order.totalItemsToman - extraTotal
          : 0n;
      const discount =
        order.discountToman > totalItemsToman ? totalItemsToman : order.discountToman;
      const finalPayableToman = totalItemsToman + order.shippingFeeToman - discount;

      const o = await tx.order.update({
        where: { id },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      });

      await this.installments.prorateRemoval(
        id,
        { installmentPlanId: item.installmentPlanId, lineTotalToman: extraTotal },
        tx
      );

      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: `آیتم اضافه «${extra.titleFa}» از «${item.titleFa}» حذف شد`,
        },
      });

      await this.notifications.notifyForOrder(
        id,
        {
          toCustomer: true,
          type: "order_updated",
          titleFa: "سفارش شما ویرایش شد",
          bodyFa: `آیتم اضافه «${extra.titleFa}» از سفارش ${order.orderNumber} حذف شد؛ مبلغ قابل پرداخت به‌روزرسانی شد.`,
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
      action: "REMOVE_ORDER_EXTRA",
      entityKind: "Order",
      entityId: id,
      newValue: {
        orderItemId: itemId,
        extraId,
        titleFa: extra.titleFa,
        finalPayableToman: Number(updated.finalPayableToman),
      },
    });

    return updated;
  }

  /**
   * Admin/publisher: record a note on the order timeline. Unlike a status
   * change this never moves the order; it documents what the operator did.
   */
  async addNote(id: string, body: { note: string }, user: AuthUser, ip?: string) {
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

    const note = body.note.trim();
    if (!note) throw new BadRequestException("متن یادداشت الزامی است.");

    const event = await this.prisma.orderEvent.create({
      data: {
        orderId: id,
        actorId: user.id,
        fromStatus: order.orderStatus,
        toStatus: order.orderStatus,
        note,
      },
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "ADD_ORDER_NOTE",
      entityKind: "Order",
      entityId: id,
      newValue: { note },
    });

    return { id: event.id };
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
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('ویرایش مبلغ سفارش درگاه ممکن نیست؛ از استرداد پرداخت استفاده کنید.');
    if (!EDITABLE_PAYMENT_STATUSES.includes(order.paymentStatus)) {
      throw new BadRequestException(
        "ویرایش سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }
    if (order.items.length <= 1) {
      throw new BadRequestException("حداقل یک آیتم باید در سفارش بماند — سفارش را لغو کنید.");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const proratedCount = await this.installments.prorateRemoval(
        id,
        { installmentPlanId: item.installmentPlanId, lineTotalToman: item.lineTotalToman },
        tx
      );
      if (!proratedCount) {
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

  // ── Order item editing (admin / publisher) ──────────────────────────

  /**
   * Update a line of a pending order: change quantity, replace the addon
   * selection, or swap its installment plan. Totals and installments are
   * recalculated in a transaction, exactly like add/remove.
   */
  async updateItem(
    id: string,
    itemId: string,
    body: {
      quantity?: number;
      addons?: { addonId: string; quantity: number }[];
      installmentPlanId?: string;
    },
    user: AuthUser,
    ip?: string
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          select: {
            id: true,
            titleFa: true,
            unitPriceToman: true,
            quantity: true,
            addonsTotalToman: true,
            lineTotalToman: true,
            installmentPlanId: true,
            productId: true,
            product: { select: { publisherId: true } },
          },
        },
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
    if (['torob_pay', 'digipay'].includes(order.paymentMethod)) throw new BadRequestException('ویرایش مبلغ سفارش درگاه ممکن نیست؛ از استرداد پرداخت استفاده کنید.');
    if (!EDITABLE_PAYMENT_STATUSES.includes(order.paymentStatus)) {
      throw new BadRequestException(
        "ویرایش سفارش فقط پیش از تسویهٔ کامل امکان‌پذیر است."
      );
    }

    // At least one change must be requested.
    const hasChanges =
      (body.quantity !== undefined && body.quantity !== item.quantity) ||
      body.addons !== undefined ||
      (body.installmentPlanId !== undefined && body.installmentPlanId !== item.installmentPlanId);
    if (!hasChanges) {
      throw new BadRequestException("تغییری برای اعمال ارسال نشده است.");
    }

    // Validate the new installment plan when provided.
    let planCashbackEnabled = true;
    if (body.installmentPlanId) {
      const plan = await this.prisma.paymentPlan.findUnique({
        where: {
          id: body.installmentPlanId,
          ...(body.installmentPlanId !== item.installmentPlanId ? { isOrderSpecific: false } : {}),
        },
        select: { id: true, isActive: true, cashbackEnabled: true },
      });
      if (!plan || !plan.isActive) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
      planCashbackEnabled = plan.cashbackEnabled !== false;
    }

    // Server-side addon pricing — same as create/addItem.
    const { lines: addonLines, total: addonsTotalToman } =
      await this.resolveAddonLines(item.productId, body.addons, this.prisma);

    const quantity = body.quantity ?? item.quantity;
    const baseTotal = item.unitPriceToman * BigInt(quantity);
    const newLineTotal = baseTotal + addonsTotalToman;
    const delta = newLineTotal - item.lineTotalToman;

    if (delta === 0n && body.installmentPlanId === undefined) {
      return order; // nothing to recalculate
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Replace the addon lines with the new selection.
      await tx.orderedItemAddon.deleteMany({ where: { orderItemId: itemId } });
      if (addonLines.length) {
        await tx.orderedItemAddon.createMany({
          data: addonLines.map((a) => ({
            orderItemId: itemId,
            addonId: a.addonId,
            titleFa: a.titleFa,
            priceToman: a.priceToman,
            quantity: a.quantity,
          })),
        });
      }

      // Plan swap: retire this line's pending schedule. If the old schedule
      // was SHARED with other same-plan lines (added via mergeIntoPending),
      // prorate this line's amount back out of them first; a plan with only
      // this line's rows gets its pending rows deleted. Paid/under-review rows
      // are kept untouched and numbering continues after them.
      const planChanged =
        body.installmentPlanId !== undefined &&
        body.installmentPlanId !== item.installmentPlanId;
      let paidCountForLine = 0;
      if (planChanged) {
        if (item.installmentPlanId) {
          const samePlanOthers = await tx.paymentInstallment.count({
            where: {
              orderId: id,
              paymentPlanId: item.installmentPlanId,
              status: { in: ["pending", "overdue"] },
              orderItemId: { not: itemId },
            },
          });
          if (samePlanOthers > 0) {
            await this.installments.prorateRemoval(
              id,
              { installmentPlanId: item.installmentPlanId, lineTotalToman: item.lineTotalToman },
              tx
            );
          }
        }
        await tx.paymentInstallment.deleteMany({
          where: { orderItemId: itemId, status: { in: ["pending", "overdue"] } },
        });
        paidCountForLine = await tx.paymentInstallment.count({
          where: { orderItemId: itemId, status: { in: ["paid", "under_review"] } },
        });
      }

      await tx.orderItem.update({
        where: { id: itemId },
        data: {
          quantity,
          addonsTotalToman: addonsTotalToman,
          lineTotalToman: newLineTotal,
          hasAddons: addonLines.length > 0,
          ...(planChanged ? { cashbackEnabled: planCashbackEnabled } : {}),
          installmentPlanId:
            body.installmentPlanId !== undefined
              ? body.installmentPlanId
              : item.installmentPlanId,
        },
      });

      // Recompute order totals across all items.
      const totalItemsToman = order.items.reduce(
        (sum, i) => sum + (i.id === itemId ? newLineTotal : i.lineTotalToman),
        0n
      );
      const discount =
        order.discountToman > totalItemsToman
          ? totalItemsToman
          : order.discountToman;
      const finalPayableToman =
        totalItemsToman + order.shippingFeeToman - discount;

      const o = await tx.order.update({
        where: { id },
        data: { totalItemsToman, discountToman: discount, finalPayableToman },
      });

      // Regenerate installments: full schedule for a plan swap, otherwise
      // merge the delta into the existing pending schedule of this plan.
      const effectivePlanId =
        body.installmentPlanId !== undefined
          ? body.installmentPlanId
          : item.installmentPlanId;
      if (planChanged) {
        await this.installments.generateForOrderItems(
          id,
          [
            {
              id: itemId,
              lineTotalToman: newLineTotal,
              installmentPlanId: effectivePlanId,
              productId: item.productId,
            },
          ],
          tx,
          paidCountForLine
        );
      } else {
        if (delta > 0n) {
          const merged = await this.installments.mergeIntoPending(
            id,
            { installmentPlanId: effectivePlanId ?? undefined, lineTotalToman: delta },
            tx
          );
          if (!merged && effectivePlanId) {
            await this.installments.generateForOrderItems(
              id,
              [
                {
                  id: itemId,
                  lineTotalToman: newLineTotal,
                  installmentPlanId: effectivePlanId,
                  productId: item.productId,
                },
              ],
              tx
            );
          }
        } else if (delta < 0n) {
          await this.installments.prorateRemoval(
            id,
            { installmentPlanId: effectivePlanId ?? undefined, lineTotalToman: -delta },
            tx
          );
        }
      }

      const parts: string[] = [];
      if (body.quantity !== undefined && body.quantity !== item.quantity) {
        parts.push(`تعداد به ${body.quantity} تغییر کرد`);
      }
      if (body.addons !== undefined) {
        parts.push(
          addonLines.length
            ? `افزونه‌ها به ${addonLines.map((a) => a.titleFa).join("، ")} تغییر کرد`
            : "افزونه‌ها حذف شدند"
        );
      }
      await tx.orderEvent.create({
        data: {
          orderId: id,
          actorId: user.id,
          fromStatus: order.orderStatus,
          toStatus: order.orderStatus,
          note: `آیتم «${item.titleFa}» ویرایش شد — ${parts.join("؛ ")}`,
        },
      });

      await this.notifications.notifyForOrder(
        id,
        {
          toCustomer: true,
          type: "order_updated",
          titleFa: "سفارش شما ویرایش شد",
          bodyFa: `اقلام سفارش ${order.orderNumber} به‌روزرسانی شد؛ مبلغ قابل پرداخت ${Number(o.finalPayableToman).toLocaleString("fa-IR")} تومان است.`,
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
      action: "UPDATE_ORDER_ITEM",
      entityKind: "Order",
      entityId: id,
      previousValue: {
        orderItemId: itemId,
        quantity: item.quantity,
        lineTotalToman: Number(item.lineTotalToman),
      },
      newValue: {
        orderItemId: itemId,
        quantity,
        lineTotalToman: Number(newLineTotal),
        finalPayableToman: Number(updated.finalPayableToman),
      },
    });

    return updated;
  }

  // ── Order status management (admin / publisher) ─────────────────────

  /**
   * Panel status management: advance the order status (processing → shipped →
   * delivered…), adjust the payment status, or append an internal note. Every
   * transition is validated, written to the order timeline, notified and
   * audited. Publishers may only touch orders containing their products.
   */
  async updateStatus(
    id: string,
    body: { orderStatus?: string; paymentStatus?: string; internalNote?: string },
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

    if (isPublisher(user)) {
      const hasOwnProduct = order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }

    if (['torob_pay', 'digipay'].includes(order.paymentMethod) && (body.paymentStatus || ['cancelled', 'refunded'].includes(body.orderStatus ?? '') || (body.orderStatus && order.paymentStatus !== 'paid'))) throw new BadRequestException('وضعیت پرداخت درگاه خودکار تعیین می‌شود؛ برای لغو از استرداد پرداخت استفاده کنید.');
    const nextOrderStatus = body.orderStatus;
    const nextPaymentStatus = body.paymentStatus;
    if (!nextOrderStatus && !nextPaymentStatus && !body.internalNote) {
      throw new BadRequestException("تغییری برای اعمال ارسال نشده است.");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      if (order.paymentMethod === 'digipay') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`digipay:${id}`}, 0))`;
        const current = await tx.order.findUniqueOrThrow({ where: { id }, select: { paymentStatus: true } });
        if (nextOrderStatus && current.paymentStatus !== 'paid') throw new BadRequestException('تا پایان بررسی پرداخت یا استرداد، وضعیت سفارش دیجی‌پی قابل تغییر نیست.');
      }
      const o = await tx.order.update({
        where: { id },
        data: {
          ...(nextOrderStatus ? { orderStatus: nextOrderStatus } : {}),
          ...(order.paymentMethod === 'digipay' && ['delivered', 'completed'].includes(nextOrderStatus ?? '') ? { digipay: { update: { deliveryDate: new Date() } } } : {}),
          ...(nextPaymentStatus ? { paymentStatus: nextPaymentStatus } : {}),
        },
      });

      const notes: string[] = [];
      if (nextOrderStatus && nextOrderStatus !== order.orderStatus) {
        notes.push(`وضعیت سفارش: ${order.orderStatus} → ${nextOrderStatus}`);
      }
      if (nextPaymentStatus && nextPaymentStatus !== order.paymentStatus) {
        notes.push(`وضعیت پرداخت: ${order.paymentStatus} → ${nextPaymentStatus}`);
      }
      if (body.internalNote) notes.push(body.internalNote);
      if (notes.length) {
        await tx.orderEvent.create({
          data: {
            orderId: id,
            actorId: user.id,
            fromStatus: order.orderStatus,
            toStatus: nextOrderStatus ?? order.orderStatus,
            note: notes.join(" — "),
          },
        });
      }
      return o;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_ORDER_STATUS",
      entityKind: "Order",
      entityId: id,
      previousValue: {
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
      },
      newValue: {
        orderStatus: result.orderStatus,
        paymentStatus: result.paymentStatus,
        internalNote: body.internalNote ?? null,
      },
    });

    // Tell the customer when their order state moved forward.
    if (nextOrderStatus && nextOrderStatus !== order.orderStatus) {
      await this.notifications.notifyForOrder(id, {
        toCustomer: true,
        type: "order_status_changed",
        titleFa: "وضعیت سفارش تغییر کرد",
        bodyFa: `وضعیت سفارش ${order.orderNumber} به‌روزرسانی شد.`,
        entityKind: "Order",
        entityId: id,
      });
    }

    return result;
  }

  async update(id: string, body: UpdateOrderBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.order.findUnique({
      where: { id },
      include: {
        address: true,
        items: { select: { id: true, product: { select: { publisherId: true } } } },
      },
    });
    if (!existing) throw new NotFoundException("سفارش یافت نشد.");

    if (isPublisher(actor)) {
      const hasOwnProduct = existing.items.some(
        (i) => i.product?.publisherId === actor.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException("دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست.");
      }
    }

    if (['torob_pay', 'digipay'].includes(existing.paymentMethod)) throw new BadRequestException('ویرایش سفارش درگاه ممکن نیست؛ برای لغو از استرداد پرداخت استفاده کنید.');
    const data: Prisma.OrderUpdateInput = {};
    if (body.recipientName !== undefined) data.recipientName = body.recipientName;
    if (body.recipientPhone !== undefined) data.recipientPhone = body.recipientPhone;
    if (body.customerNotes !== undefined) data.customerNotes = body.customerNotes;
    if (body.internalNotes !== undefined) data.internalNotes = body.internalNotes;
    if (body.orderStatus !== undefined) data.orderStatus = body.orderStatus;
    if (body.paymentStatus !== undefined) data.paymentStatus = body.paymentStatus;
    if (body.shippingFeeToman !== undefined) data.shippingFeeToman = BigInt(body.shippingFeeToman);
    if (body.discountToman !== undefined) data.discountToman = BigInt(body.discountToman);

    if (
      body.fullAddress !== undefined ||
      body.city !== undefined ||
      body.province !== undefined ||
      body.postalCode !== undefined
    ) {
      if (existing.addressId) {
        await this.prisma.customerAddress.update({
          where: { id: existing.addressId },
          data: {
            ...(body.fullAddress ? { fullAddress: body.fullAddress } : {}),
            ...(body.city ? { city: body.city } : {}),
            ...(body.province ? { province: body.province } : {}),
            ...(body.postalCode !== undefined ? { postalCode: body.postalCode } : {}),
            ...(body.recipientName ? { recipientName: body.recipientName } : {}),
            ...(body.recipientPhone ? { phone: body.recipientPhone } : {}),
          },
        });
      } else if (body.fullAddress && body.city && body.province) {
        const newAddr = await this.prisma.customerAddress.create({
          data: {
            customerId: existing.customerId,
            recipientName: body.recipientName || existing.recipientName || "گیرنده",
            phone: body.recipientPhone || existing.recipientPhone || "",
            province: body.province,
            city: body.city,
            fullAddress: body.fullAddress,
            postalCode: body.postalCode || null,
          },
        });
        data.address = { connect: { id: newAddr.id } };
      }
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data,
      include: {
        address: true,
        items: true,
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_ORDER",
      entityKind: "Order",
      entityId: id,
      previousValue: {
        recipientName: existing.recipientName,
        recipientPhone: existing.recipientPhone,
        orderStatus: existing.orderStatus,
        paymentStatus: existing.paymentStatus,
      },
      newValue: {
        recipientName: updated.recipientName,
        recipientPhone: updated.recipientPhone,
        orderStatus: updated.orderStatus,
        paymentStatus: updated.paymentStatus,
      },
    });

    return updated;
  }

  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.order.findUnique({
      where: { id },
      include: {
        payments: true,
        shipments: true,
      },
    });
    if (!existing) throw new NotFoundException("سفارش یافت نشد.");

    if (actor.roles.includes("publisher") && !actor.roles.includes("admin") && !actor.roles.includes("super_admin")) {
      throw new ForbiddenException("فقط مدیران سیستم مجاز به حذف سفارش هستند.");
    }

    if (existing.paymentMethod === 'torob_pay') {
      const payment = existing.payments.find(p => p.method === 'torob_pay' && p.status === 'succeeded');
      if (payment) {
        if (!actor.roles.some(role => role === 'admin' || role === 'super_admin') && !actor.permissions.includes('orders.refund')) {
          throw new ForbiddenException('برای لغو سفارش پرداخت‌شده ترب‌پی، دسترسی استرداد پرداخت لازم است.');
        }
        await this.payments.refund(payment.id, actor, ip);
        return { id, cancelled: true, message: 'سفارش ترب‌پی لغو و پرداخت مسترد شد.' };
      }
    }

    if (['torob_pay', 'digipay'].includes(existing.paymentMethod)) {
      const result = existing.paymentMethod === 'digipay' ? await this.digipay.cancelUnpaid(id, actor.id) : await this.torobPay.cancelUnpaid(id, actor.id);
      await this.audit.write({ actor, ip, action: 'CANCEL_ORDER', entityKind: 'Order', entityId: id, newValue: { orderStatus: 'cancelled', gateway: existing.paymentMethod } });
      return result;
    }
    const hasPaidPayments = existing.payments.some((p) => ["succeeded", "verified", "paid"].includes(p.status));

    if (hasPaidPayments || existing.shipments.length > 0) {
      await this.prisma.order.update({
        where: { id },
        data: {
          orderStatus: "cancelled",
          internalNotes: `${existing.internalNotes ?? ""}\n[سیستم] سفارش توسط مدیر لغو و بایگانی شد.`.trim(),
        },
      });

      await this.prisma.orderEvent.create({
        data: {
          orderId: id,
          actorId: actor.id,
          fromStatus: existing.orderStatus,
          toStatus: "cancelled",
          note: "سفارش توسط مدیر سیستم لغو و بایگانی شد.",
        },
      });

      // A cancelled order holds (or had sold) stock; give it back.
      await this.prisma.$transaction((tx) =>
        this.inventory.syncOrderStock(tx, id, "none", actor.id)
      );

      await this.audit.write({
        actor,
        ip,
        action: "CANCEL_ORDER",
        entityKind: "Order",
        entityId: id,
        previousValue: { orderStatus: existing.orderStatus },
        newValue: { orderStatus: "cancelled" },
      });

      return { id, cancelled: true, message: "سفارش به دلیل داشتن سابقه پرداخت/ارسال، لغو و بایگانی شد." };
    }

    await this.prisma.$transaction(async (tx) => {
      // Release the held stock BEFORE the lines are deleted — syncOrderStock
      // reads them to know what to give back.
      await this.inventory.syncOrderStock(tx, id, "none", actor.id);

      await tx.orderedItemAddon.deleteMany({
        where: { orderItem: { orderId: id } },
      });
      await tx.paymentInstallment.deleteMany({ where: { orderId: id } });
      await tx.payment.deleteMany({ where: { orderId: id } });
      await tx.orderEvent.deleteMany({ where: { orderId: id } });
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.order.delete({ where: { id } });
    });

    await this.audit.write({
      actor,
      ip,
      action: "DELETE_ORDER",
      entityKind: "Order",
      entityId: id,
      previousValue: { orderNumber: existing.orderNumber },
    });

    return { id, deleted: true, message: "سفارش با موفقیت حذف شد." };
  }
}
