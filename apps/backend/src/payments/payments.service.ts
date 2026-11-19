import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CashbackService,
  cashbackPaymentSourceKey,
} from "../cashback/cashback.service";
import { InventoryService } from "../inventory/inventory.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { DigipayService } from '../digipay/digipay.service';
import { TorobPayService } from '../torob-pay/torob-pay.service';

const PAYMENT_LIST_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderStatus: true,
      paymentStatus: true,
      finalPayableToman: true,
    },
  },
  customer: {
    select: { id: true, user: { select: { displayName: true, phone: true } } },
  },
} satisfies Prisma.PaymentInclude;

const PAYMENT_DETAIL_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderStatus: true,
      paymentStatus: true,
      finalPayableToman: true,
    },
  },
  customer: {
    select: { id: true, user: { select: { displayName: true, phone: true } } },
  },
  installments: { orderBy: { installmentNumber: "asc" as const } },
} satisfies Prisma.PaymentInclude;

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

/**
 * Publisher isolation where-clause: only payments attached to orders that
 * contain the publisher's own products.
 */
function publisherIsolation(publisherId: string): Prisma.PaymentWhereInput {
  return {
    order: {
      items: { some: { product: { publisherId } } },
    },
  };
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly cashback: CashbackService,
    private readonly inventory: InventoryService,
    private readonly torobPay: TorobPayService,
    private readonly digipay: DigipayService,
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.PaymentWhereInput = {};
    if (params.search) {
      where.order = { orderNumber: contains(params.search) };
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (typeof query.method === "string" && query.method) where.method = query.method;
    if (typeof query.orderId === "string" && query.orderId) where.orderId = query.orderId;

    // Publisher isolation — enforced server-side, not in the UI.
    if (isPublisher(user)) {
      const existing = where.AND ? [where.AND].flat() : [];
      where.AND = [...existing, publisherIsolation(user.publisherId!)];
    }

    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: params.orderBy as Prisma.PaymentOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: PAYMENT_LIST_INCLUDE,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: PAYMENT_DETAIL_INCLUDE,
    });
    if (!payment) throw new NotFoundException("پرداخت یافت نشد.");

    // Publisher isolation: publishers may only read payments of their own orders.
    if (isPublisher(user)) {
      const owned = await this.prisma.orderItem.findFirst({
        where: {
          orderId: payment.orderId,
          product: { publisherId: user.publisherId },
        },
        select: { id: true },
      });
      if (!owned) throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    return payment;
  }

  /**
   * Refund a succeeded payment (finance role). The order's paymentStatus moves
   * to refunded only when no other non-refunded payment remains.
   */
  async refund(id: string, actor: AuthUser, ip?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: { order: { select: { id: true, paymentStatus: true } } },
    });
    if (!payment) throw new NotFoundException("پرداخت یافت نشد.");
    if (payment.method === 'digipay') {
      const result = await this.digipay.requestRefund(id, actor);
      await this.audit.write({ actor, ip, action: 'REQUEST_DIGIPAY_REFUND', entityKind: 'Payment', entityId: id, newValue: { status: result.status } });
      return result;
    }
    if (payment.status !== "succeeded") {
      throw new BadRequestException("فقط پرداخت‌های موفق قابل استرداد هستند.");
    }

    const completeRefund = async (tx: Prisma.TransactionClient) => {
      if (payment.method === 'torob_pay') {
        const fresh = await tx.payment.findUniqueOrThrow({ where: { id } });
        if (fresh.status !== 'succeeded') throw new BadRequestException('این پرداخت قبلاً مسترد شده است.');
      }
      const updated = await tx.payment.update({
        where: { id },
        data: { status: "refunded", reviewedBy: actor.id, reviewedAt: new Date() },
      });

      // Wallet money must travel BACK to the wallet. Refunding a wallet
      // settlement used to flip the payment status while the balance stayed
      // debited — the customer lost the money to a status change. Card-to-card
      // refunds remain a manual bank transfer (there is no gateway), so only the
      // wallet path can move money inside the system.
      let walletBalanceToman: bigint | null = null;
      if (payment.method === "wallet") {
        const wallet = await tx.wallet.upsert({
          where: { customerId: payment.customerId },
          update: { balanceToman: { increment: payment.amountToman } },
          create: {
            customerId: payment.customerId,
            balanceToman: payment.amountToman,
          },
        });
        walletBalanceToman = wallet.balanceToman;
        await tx.walletTransaction.create({
          data: {
            customerId: payment.customerId,
            type: "refund",
            amountToman: payment.amountToman,
            status: "succeeded",
            titleFa: "بازگشت وجه سفارش به کیف پول",
            relatedOrderId: payment.orderId,
          },
        });
      }

      // Money travelled back to the customer, so the cashback this payment
      // earned goes with it. A no-op when cashback is off, when this payment
      // never granted any, or when it was already reversed.
      await this.cashback.reverse(
        {
          sourceKey: cashbackPaymentSourceKey(payment.id),
          reasonFa: "استرداد پرداخت سفارش",
        },
        tx
      );

      const remaining = await tx.payment.count({
        where: { orderId: payment.orderId, status: { notIn: ["refunded", "rejected", "failed"] } },
      });

      let orderStatus = payment.order.paymentStatus;
      if (remaining === 0) {
        const order = await tx.order.update({
          where: { id: payment.orderId },
          data: { paymentStatus: "refunded", ...(payment.method === 'torob_pay' ? { orderStatus: 'refunded' } : {}) },
          select: { paymentStatus: true },
        });
        orderStatus = order.paymentStatus;
        // Money went back, so the units go back on the shelf.
        await this.inventory.syncOrderStock(tx, payment.orderId, "none", actor.id);
      }

      await tx.orderEvent.create({
        data: {
          orderId: payment.orderId,
          actorId: actor.id,
          fromStatus: payment.order.paymentStatus,
          toStatus: orderStatus,
          note: "پرداخت استرداد شد",
        },
      });

      return { updated, orderPaymentStatus: orderStatus, walletBalanceToman };
    };
    const result = payment.method === 'torob_pay'
      ? await this.torobPay.refund(payment.orderId, completeRefund)
      : await this.prisma.$transaction(completeRefund);

    await this.audit.write({
      actor,
      ip,
      action: "REFUND_PAYMENT",
      entityKind: "Payment",
      entityId: id,
      previousValue: { status: payment.status },
      newValue: {
        status: result.updated.status,
        orderPaymentStatus: result.orderPaymentStatus,
        // BigInt → Number for the JSON audit payload (same wire rule as the API).
        walletBalanceToman:
          result.walletBalanceToman === null ? null : Number(result.walletBalanceToman),
      },
    });

    // Notify the customer that the payment was refunded (a wallet refund says
    // so explicitly: the money is back in the balance and spendable again).
    await this.notifications.notifyForOrder(payment.orderId, {
      toCustomer: true,
      type: "payment_refunded",
      titleFa: "استرداد پرداخت",
      bodyFa:
        result.walletBalanceToman === null
          ? `پرداخت سفارش به مبلغ ${Number(payment.amountToman).toLocaleString("fa-IR")} تومان استرداد شد`
          : `پرداخت سفارش به مبلغ ${Number(payment.amountToman).toLocaleString("fa-IR")} تومان به کیف پول شما بازگشت`,
      entityKind: "Payment",
      entityId: id,
    });

    return result.updated;
  }
}
