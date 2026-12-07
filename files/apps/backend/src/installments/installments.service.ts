import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { VerifyReceiptBody } from "@onito/shared-types";
import { ownUploadUrl } from "../uploads/uploads.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CashbackService,
  cashbackInstallmentSourceKey,
} from "../cashback/cashback.service";
import { InventoryService } from "../inventory/inventory.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { assertOrderAcceptsPayment } from "../common/utils/order-payment";
import {
  addJalaliMonths,
  maxInstant,
  startOfTehranDay,
} from "../common/utils/jalali";

const INSTALLMENT_LIST_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderStatus: true,
      paymentStatus: true,
      customer: { select: { id: true, user: { select: { displayName: true, phone: true } } } },
    },
  },
  orderItem: {
    select: {
      id: true,
      titleFa: true,
      product: { select: { id: true, titleFa: true, publisherId: true } },
    },
  },
  paymentPlan: { select: { id: true, nameFa: true, installmentCount: true } },
  payment: {
    select: {
      id: true,
      status: true,
      method: true,
      receiptImageUrl: true,
      trackingCode: true,
      senderCardLast4: true,
      reviewedAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.PaymentInstallmentInclude;

const INSTALLMENT_DETAIL_INCLUDE = {
  ...INSTALLMENT_LIST_INCLUDE,
  payment: {
    select: {
      id: true,
      status: true,
      method: true,
      receiptImageUrl: true,
      trackingCode: true,
      reviewedAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.PaymentInstallmentInclude;

/** Order item info needed to generate installments at order creation. */
export interface InstallmentSourceItem {
  id: string;
  lineTotalToman: bigint;
  installmentPlanId?: string | null;
  /** The product the line belongs to — its per-product schedule applies. */
  productId?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

function isStaff(user: AuthUser): boolean {
  return user.roles.some((r) => ["admin", "super_admin", "finance_manager"].includes(r));
}

@Injectable()
export class InstallmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly cashback: CashbackService,
    private readonly inventory: InventoryService
  ) {}

  /**
   * Split a total into `count` near-equal bigint parts; the last part absorbs
   * the remainder.
   */
  private splitAmount(total: bigint, count: number): bigint[] {
    const n = Math.max(1, count);
    const base = total / BigInt(n);
    const remainder = total % BigInt(n);
    return Array.from({ length: n }, (_, i) =>
      i === n - 1 ? base + remainder : base
    );
  }

  /**
   * Generate `payment_installments` for every order item that carries an
   * installment plan. Called from the orders domain inside the order
   * transaction. Per-line plans only — never a cart-wide plan.
   */
  async generateForOrderItems(
    orderId: string,
    items: InstallmentSourceItem[],
    tx?: Prisma.TransactionClient,
    numberOffset = 0
  ): Promise<void> {
    const db = tx ?? this.prisma;

    for (const item of items) {
      if (!item.installmentPlanId) continue;

      const plan = await db.paymentPlan.findUnique({
        where: { id: item.installmentPlanId },
      });
      if (!plan || !plan.isActive) continue;

      const count = Math.max(1, plan.installmentCount);
      // Simple interest over the whole term: principal × monthly rate × months.
      // An optional flat fee is charged on EVERY installment and added on top.
      const monthlyRate = Number(plan.interestRatePercent) / 100;
      const fixedFee = plan.fixedFeeToman ?? 0n;
      const totalInterest =
        BigInt(Math.round(Number(item.lineTotalToman) * monthlyRate)) * BigInt(count);
      const totalWithFees =
        item.lineTotalToman + totalInterest + fixedFee * BigInt(count);

      const advance = numberOffset === 0 && plan.advancePercent != null
        ? totalWithFees * BigInt(plan.advancePercent) / 100n
        : null;
      const amounts = advance === null
        ? this.splitAmount(totalWithFees, count)
        : [advance, ...this.splitAmount(totalWithFees - advance, count - 1)];
      if (plan.isOrderSpecific && amounts.some((amount) => amount <= 0n)) {
        throw new BadRequestException("مبلغ سفارش برای تعداد اقساط یا درصد پیش‌پرداخت انتخاب‌شده کافی نیست.");
      }
      const now = new Date();
      // The advance (installment 1) is always today; every later installment
      // follows the product's schedule when one is configured (see
      // buildDueDates), otherwise the historical 30-day step.
      const interval = plan.intervalMonths;
      const dueDates = interval == null
        ? await this.buildDueDates(db, item, count, now)
        : amounts.map((_, i) => i === 0 ? now : addJalaliMonths(startOfTehranDay(now), i * interval));

      await db.paymentInstallment.createMany({
        data: amounts.map((amount, i) => ({
          orderId,
          orderItemId: item.id,
          paymentPlanId: plan.id,
          // Continue numbering after any already-settled installments of this
          // line (plan swaps keep paid rows — see orders.updateItem).
          installmentNumber: numberOffset + i + 1,
          amountToman: amount,
          dueAt: dueDates[i],
          dueLabelFa: numberOffset + i === 0 ? "پیش‌پرداخت" : `قسط ${numberOffset + i + 1}`,
          status: "pending",
        })),
      });
    }
  }

  /**
   * Due dates for one plan line's installments.
   *
   * The advance («پیش‌پرداخت», index 0) is always `orderedAt`. Every later
   * installment follows the product's schedule when one is set:
   *   first = max(installmentStartAt, orderedAt + 1 Jalaali month)
   *   then  = first + (n - 1) × installmentIntervalMonths
   * so an order placed before the start date is anchored to it while one placed
   * after keeps its own day of month. Without a schedule the historical 30-day
   * step is kept.
   */
  private async buildDueDates(
    db: Prisma.TransactionClient | PrismaService,
    item: InstallmentSourceItem,
    count: number,
    orderedAt: Date
  ): Promise<Date[]> {
    const legacy = (i: number) => new Date(orderedAt.getTime() + i * 30 * DAY_MS);

    const product = item.productId
      ? await db.product.findUnique({
          where: { id: item.productId },
          select: { installmentStartAt: true, installmentIntervalMonths: true },
        })
      : null;
    if (!product?.installmentStartAt) {
      return Array.from({ length: count }, (_, i) => legacy(i));
    }

    const interval = Math.max(1, product.installmentIntervalMonths);
    const base = maxInstant(
      startOfTehranDay(product.installmentStartAt),
      addJalaliMonths(startOfTehranDay(orderedAt), 1)
    );
    return Array.from({ length: count }, (_, i) =>
      i === 0 ? legacy(0) : addJalaliMonths(base, (i - 1) * interval)
    );
  }

  /**
   * Apply an order-level discount (coupon) to the schedule that was just
   * generated for it.
   *
   * Installments are derived from each line's PRE-discount total, so without
   * this step the schedule sums to more than the order's `finalPayableToman`:
   * the coupon reduced what the order says is owed while the customer kept
   * paying the full price in installments. The discount is taken off the
   * EARLIEST installments first — the same thing the checkout screen shows
   * (the coupon lowers "پرداخت امروز") — so the schedule always reconciles:
   *   Σ(installments) + shippingFee == finalPayable + interest + fees
   */
  async applyDiscountToSchedule(
    orderId: string,
    discountToman: bigint,
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const db = tx ?? this.prisma;
    if (discountToman <= 0n) return;

    const pending = await db.paymentInstallment.findMany({
      where: { orderId, status: "pending" },
      orderBy: [{ dueAt: "asc" }, { installmentNumber: "asc" }],
      select: { id: true, amountToman: true },
    });

    let remaining = discountToman;
    for (const installment of pending) {
      if (remaining <= 0n) break;
      const cut = remaining < installment.amountToman ? remaining : installment.amountToman;
      const nextAmount = installment.amountToman - cut;
      await db.paymentInstallment.update({
        where: { id: installment.id },
        data: {
          amountToman: nextAmount,
          // Fully covered by the coupon → nothing left to collect. Leaving it
          // "pending" with amount 0 kept the order from ever reaching
          // paymentStatus "paid", because the all-paid rule counts rows.
          ...(nextAmount === 0n ? { status: "paid", paidAt: new Date() } : {}),
        },
      });
      remaining -= cut;
    }
  }

  /**
   * Recompute an order's payment/order status from its installments, move its
   * stock to match, and write the audit trail's order event.
   *
   * Shared by `verify()` (an approved/rejected receipt) and
   * `settleAdvanceFromWallet()` (the wallet paying the first installment at
   * checkout) so a wallet-paid advance leaves the order in exactly the state an
   * approved receipt would have — instead of two slightly different rules.
   *
   * `promote` moves a not-yet-processed order to `processing`: money really
   * arrived. `untouchedPaymentStatus` is what the order keeps when NOTHING is
   * approved yet (its order-level receipt state) rather than pretending money
   * arrived.
   */
  private async recomputeOrderState(
    tx: Prisma.TransactionClient,
    orderId: string,
    opts: {
      promote: boolean;
      untouchedPaymentStatus: string;
      actorId: string;
      event: { fromStatus: string | null; toStatus: string; note: string };
    }
  ): Promise<{ paymentStatus: string; orderStatus: string }> {
    const [order, all] = await Promise.all([
      tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { orderStatus: true },
      }),
      tx.paymentInstallment.findMany({
        where: { orderId },
        select: { status: true },
      }),
    ]);

    const paidCount = all.filter((i) => i.status === "paid").length;
    const allPaid = all.length > 0 && paidCount === all.length;
    const paymentStatus = allPaid
      ? "paid"
      : paidCount > 0
        ? "partially_paid"
        : opts.untouchedPaymentStatus;
    const orderStatus =
      opts.promote &&
      (order.orderStatus === "pending_payment" || order.orderStatus === "in_review")
        ? "processing"
        : order.orderStatus;

    await tx.order.update({
      where: { id: orderId },
      data: { paymentStatus, orderStatus },
    });

    // Native stock follows the schedule: only a FULLY settled order sells its
    // units. InventoryService excludes orders imported from WooCommerce.
    await this.inventory.syncOrderStock(
      tx,
      orderId,
      paymentStatus === "paid" ? "sold" : "held",
      opts.actorId
    );

    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: opts.actorId,
        fromStatus: opts.event.fromStatus,
        toStatus: opts.event.toStatus,
        note: opts.event.note,
      },
    });

    return { paymentStatus, orderStatus };
  }

  /**
   * Settle the FIRST installment («پیش‌پرداخت») of every plan line from the
   * customer's wallet — the ONE part of an installment order the wallet may pay.
   *
   * Runs inside the order-creation transaction, right after the schedule exists
   * and the coupon has been spread over it, so the amount charged is exactly the
   * advance the checkout displayed. Each settled installment gets a real
   * `payments` row with method "wallet" and its cashback grant, so finance, the
   * refunds path and the storefront all see money that actually moved (a wallet
   * that quietly reduced a schedule would leave an installment nobody could ever
   * collect).
   *
   * Returns the total debited; 0n when there is nothing to settle (for example a
   * coupon that already covered the advance).
   */
  async settleAdvanceFromWallet(
    orderId: string,
    customerId: string,
    actorId: string,
    tx: Prisma.TransactionClient
  ): Promise<bigint> {
    const firsts = await tx.paymentInstallment.findMany({
      where: {
        orderId,
        installmentNumber: 1,
        status: { in: ["pending", "overdue"] },
        amountToman: { gt: 0n },
      },
      orderBy: { dueAt: "asc" },
      select: { id: true, amountToman: true },
    });
    if (!firsts.length) return 0n;

    const total = firsts.reduce((sum, i) => sum + i.amountToman, 0n);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { orderNumber: true },
    });
    const wallet = await tx.wallet.findUnique({ where: { customerId } });
    if (!wallet || wallet.balanceToman < total) {
      throw new BadRequestException(
        "موجودی کیف پول برای پرداخت قسط اول این سفارش کافی نیست."
      );
    }

    // Conditional decrement (see OrdersService): concurrent checkouts must not
    // both spend the same balance.
    const debited = await tx.wallet.updateMany({
      where: { customerId, balanceToman: { gte: total } },
      data: { balanceToman: { decrement: total } },
    });
    if (debited.count !== 1) {
      throw new BadRequestException(
        "موجودی کیف پول برای پرداخت قسط اول این سفارش کافی نیست."
      );
    }
    await tx.walletTransaction.create({
      data: {
        customerId,
        type: "order_pay",
        amountToman: total,
        status: "succeeded",
        titleFa: `پیش‌پرداخت سفارش ${order.orderNumber} از کیف پول`,
        relatedOrderId: orderId,
      },
    });

    for (const installment of firsts) {
      const payment = await tx.payment.create({
        data: {
          orderId,
          customerId,
          amountToman: installment.amountToman,
          method: "wallet",
          status: "succeeded",
        },
      });
      await tx.paymentInstallment.update({
        where: { id: installment.id },
        data: { status: "paid", paidAt: new Date(), paymentId: payment.id },
      });
      // The money is in the instant the wallet is debited, so this installment
      // earns its cashback here — keyed by the installment id, hence idempotent.
      await this.cashback.grant(
        {
          sourceKey: cashbackInstallmentSourceKey(installment.id),
          orderId,
          receivedToman: installment.amountToman,
        },
        tx
      );
    }

    const lines = firsts.length;
    await this.recomputeOrderState(tx, orderId, {
      promote: true,
      untouchedPaymentStatus: "pending",
      actorId,
      event: {
        fromStatus: "pending_payment",
        toStatus: "partially_paid",
        note:
          lines === 1
            ? "قسط اول سفارش از کیف پول پرداخت شد"
            : `قسط اول ${lines} خط این سفارش از کیف پول پرداخت شد`,
      },
    });

    return total;
  }

  /** Batch-mark pending installments whose due date has passed as overdue. */
  async markOverdue(tx?: Prisma.TransactionClient): Promise<number> {
    const db = tx ?? this.prisma;
    const res = await db.paymentInstallment.updateMany({
      where: {
        status: "pending", dueAt: { lt: new Date() },
        order: { orderStatus: { notIn: ["cancelled", "refunded"] } },
      },
      data: { status: "overdue" },
    });
    return res.count;
  }

  /**
   * Distribute an ADDED line's payable amount (with pro-rated interest and
   * fees over the remaining term) across the PENDING/overdue installments of
   * the same plan on this order. So a 4-installment order with 2 already paid
   * gets the added amount spread over the remaining 2 — no fresh schedule.
   * Returns the number of installments topped up; 0 means the plan has no
   * pending schedule on this order and a fresh one should be generated.
   */
  async mergeIntoPending(
    orderId: string,
    item: { installmentPlanId?: string; lineTotalToman: bigint },
    tx?: Prisma.TransactionClient
  ): Promise<number> {
    const db = tx ?? this.prisma;
    let pending: { id: string; amountToman: bigint }[] = [];
    let totalWithFees = item.lineTotalToman;

    if (item.installmentPlanId) {
      const plan = await db.paymentPlan.findUnique({ where: { id: item.installmentPlanId } });
      if (plan && plan.isActive) {
        pending = await db.paymentInstallment.findMany({
          where: { orderId, paymentPlanId: plan.id, status: { in: ["pending", "overdue"] } },
          orderBy: { installmentNumber: "asc" },
          select: { id: true, amountToman: true },
        });
        if (pending.length > 0) {
          const monthlyRate = Number(plan.interestRatePercent) / 100;
          const fixedFee = plan.fixedFeeToman ?? 0n;
          const totalInterest =
            BigInt(Math.round(Number(item.lineTotalToman) * monthlyRate)) * BigInt(pending.length);
          totalWithFees = item.lineTotalToman + totalInterest + fixedFee * BigInt(pending.length);
        }
      }
    }

    if (pending.length === 0) {
      pending = await db.paymentInstallment.findMany({
        where: { orderId, status: { in: ["pending", "overdue"] } },
        orderBy: { installmentNumber: "asc" },
        select: { id: true, amountToman: true },
      });
      totalWithFees = item.lineTotalToman;
    }

    if (pending.length === 0) return 0;

    const shares = this.splitAmount(totalWithFees, pending.length);
    for (let i = 0; i < pending.length; i++) {
      await db.paymentInstallment.update({
        where: { id: pending[i].id },
        data: { amountToman: pending[i].amountToman + shares[i] },
      });
    }
    return pending.length;
  }

  /**
   * Mirror of mergeIntoPending: subtract a REMOVED line's share from the
   * pending installments of the same plan (clamped at zero per installment).
   */
  async prorateRemoval(
    orderId: string,
    item: { installmentPlanId?: string | null; lineTotalToman: bigint },
    tx?: Prisma.TransactionClient
  ): Promise<number> {
    const db = tx ?? this.prisma;
    let pending: { id: string; amountToman: bigint }[] = [];
    let totalWithFees = item.lineTotalToman;

    if (item.installmentPlanId) {
      const plan = await db.paymentPlan.findUnique({ where: { id: item.installmentPlanId } });
      if (plan) {
        pending = await db.paymentInstallment.findMany({
          where: { orderId, paymentPlanId: plan.id, status: { in: ["pending", "overdue"] } },
          orderBy: { installmentNumber: "asc" },
          select: { id: true, amountToman: true },
        });
        if (pending.length > 0) {
          const monthlyRate = Number(plan.interestRatePercent) / 100;
          const fixedFee = plan.fixedFeeToman ?? 0n;
          const totalInterest =
            BigInt(Math.round(Number(item.lineTotalToman) * monthlyRate)) * BigInt(pending.length);
          totalWithFees = item.lineTotalToman + totalInterest + fixedFee * BigInt(pending.length);
        }
      }
    }

    if (pending.length === 0) {
      pending = await db.paymentInstallment.findMany({
        where: { orderId, status: { in: ["pending", "overdue"] } },
        orderBy: { installmentNumber: "asc" },
        select: { id: true, amountToman: true },
      });
      totalWithFees = item.lineTotalToman;
    }

    if (pending.length === 0) return 0;

    const shares = this.splitAmount(totalWithFees, pending.length);
    for (let i = 0; i < pending.length; i++) {
      const next = pending[i].amountToman - shares[i];
      await db.paymentInstallment.update({
        where: { id: pending[i].id },
        data: { amountToman: next > 0n ? next : 0n },
      });
    }
    return pending.length;
  }

  /**
   * Finance / publisher edit of a single installment: adjust the amount or
   * due date, or settle it manually (mark paid without a receipt), or unmark
   * a previously settled installment back to unpaid. The order's
   * paymentStatus is recomputed afterwards, mirroring verify().
   */
  async update(
    id: string,
    body: { amountToman?: number; dueAt?: string; markPaid?: boolean },
    user: AuthUser,
    ip?: string
  ) {
    const installment = await this.prisma.paymentInstallment.findUnique({
      where: { id },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderStatus: true,
            paymentStatus: true,
            items: { select: { product: { select: { publisherId: true } } } },
          },
        },
      },
    });
    if (!installment) throw new NotFoundException("قسط یافت نشد.");

    if (isPublisher(user)) {
      const hasOwnProduct = installment.order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException(
          "دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست."
        );
      }
    }

    const wantsAmount = body.amountToman !== undefined;
    const wantsDueAt = body.dueAt !== undefined;
    const wantsMarkPaid = body.markPaid === true;
    const wantsUnmarkPaid = body.markPaid === false;
    if (wantsMarkPaid) assertOrderAcceptsPayment(installment.order);
    if (!wantsAmount && !wantsDueAt && !wantsMarkPaid && !wantsUnmarkPaid) {
      throw new BadRequestException("تغییری برای اعمال ارسال نشده است.");
    }
    // Only unpaid installments can be edited or manually settled; unmarking requires being paid.
    if (!wantsUnmarkPaid && installment.status === "paid") {
      throw new BadRequestException(
        "این قسط پرداخت شده است و قابل ویرایش نیست؛ ابتدا آن را به حالت پرداخت‌نشده تغییر دهید."
      );
    }
    if (wantsUnmarkPaid && installment.status !== "paid") {
      throw new BadRequestException("این قسط در حال حاضر پرداخت‌نشده است.");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.paymentInstallment.update({
        where: { id },
        data: {
          ...(wantsAmount ? { amountToman: BigInt(body.amountToman!) } : {}),
          ...(wantsDueAt ? { dueAt: new Date(body.dueAt!) } : {}),
          ...(wantsMarkPaid
            ? { status: "paid", paidAt: new Date() }
            : wantsUnmarkPaid
              ? { status: "pending", paidAt: null, paymentId: null }
              : {}),
        },
      });

      // A manually settled installment is money in (finance marked it paid), so
      // it earns cashback exactly like an approved receipt; undoing that
      // settlement takes the cashback back.
      if (wantsMarkPaid) {
        await this.cashback.grant(
          {
            sourceKey: cashbackInstallmentSourceKey(id),
            orderId: installment.orderId,
            receivedToman: updated.amountToman,
          },
          tx
        );
      } else if (wantsUnmarkPaid) {
        if (installment.paymentId) {
          await tx.payment
            .update({
              where: { id: installment.paymentId },
              data: { status: "cancelled" },
            })
            .catch(() => null);
        }
        await this.cashback.reverse(
          {
            sourceKey: cashbackInstallmentSourceKey(id),
            reasonFa: "لغو تسویهٔ قسط",
          },
          tx
        );
      }

      // Recompute the parent order's payment status (same rule as verify()).
      const all = await tx.paymentInstallment.findMany({
        where: { orderId: installment.orderId },
        select: { status: true },
      });
      const allPaid = all.length > 0 && all.every((i) => i.status === "paid");
      const anyPaid = all.some((i) => i.status === "paid");
      const order = await tx.order.update({
        where: { id: installment.orderId },
        data: {
          paymentStatus: allPaid
            ? "paid"
            : anyPaid
              ? "partially_paid"
              : "pending",
        },
        select: { paymentStatus: true },
      });

      // The schedule decides the order's stock state: every stage settled means
      // the units are sold, anything less means they stay held.
      await this.inventory.syncOrderStock(
        tx,
        installment.orderId,
        allPaid ? "sold" : "held",
        user.id
      );

      const notes: string[] = [];
      if (wantsAmount) notes.push(`مبلغ قسط به ${Number(updated.amountToman).toLocaleString("fa-IR")} تومان تغییر کرد`);
      if (wantsDueAt) notes.push("سررسید قسط به‌روزرسانی شد");
      if (wantsMarkPaid) notes.push("قسط به‌صورت دستی تسویه شد");
      if (wantsUnmarkPaid) notes.push("تسویهٔ قسط لغو شد (تغییر به پرداخت‌نشده)");
      await tx.orderEvent.create({
        data: {
          orderId: installment.orderId,
          actorId: user.id,
          fromStatus: installment.status,
          toStatus: updated.status,
          note: notes.join(" — "),
        },
      });

      return { updated, order };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_INSTALLMENT",
      entityKind: "PaymentInstallment",
      entityId: id,
      previousValue: {
        amountToman: Number(installment.amountToman),
        status: installment.status,
      },
      newValue: {
        amountToman: Number(result.updated.amountToman),
        status: result.updated.status,
        orderPaymentStatus: result.order.paymentStatus,
      },
    });

    return result.updated;
  }

  /**
   * Where-clause for the UNPAID installments of one product — the only rows a
   * reschedule may move. Installment 1 («پیش‌پرداخت») is excluded: it is the
   * advance paid at checkout and is never re-dated. Legacy orders (whose
   * installments carry no `orderItemId`) are matched through their order.
   */
  private unpaidProductInstallments(
    productId: string
  ): Prisma.PaymentInstallmentWhereInput {
    return {
      status: { not: "paid" },
      installmentNumber: { gte: 2 },
      OR: [
        { orderItem: { productId } },
        { orderItemId: null, order: { items: { some: { productId } } } },
      ],
    };
  }

  /** Throw unless the caller may manage this product's schedule. */
  private async assertProductOwned(productId: string, user: AuthUser) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        publisherId: true,
        installmentStartAt: true,
        installmentIntervalMonths: true,
      },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");
    if (isStaff(user)) return product;
    if (isPublisher(user) && product.publisherId === user.publisherId) {
      return product;
    }
    throw new ForbiddenException("دسترسی غیرمجاز — این محصول متعلق به شما نیست.");
  }

  /**
   * Set a product's installment start date (and spacing) and re-anchor the
   * UNPAID installments of its existing orders. The advance is untouched; every
   * later installment `n` becomes:
   *   max(startAt, order.createdAt + 1 Jalaali month) + (n - 2) × interval
   * New orders pick the same rule up at creation (see buildDueDates). Passing a
   * NULL start date clears the setting without moving anything already issued.
   */
  async applyProductSchedule(
    productId: string,
    body: { startAt: string | null; intervalMonths?: number },
    user: AuthUser,
    ip?: string
  ) {
    const product = await this.assertProductOwned(productId, user);
    const intervalMonths = Math.min(
      12,
      Math.max(1, body.intervalMonths ?? product.installmentIntervalMonths ?? 1)
    );
    const startAt = body.startAt ? new Date(body.startAt) : null;
    if (startAt && Number.isNaN(startAt.getTime())) {
      throw new BadRequestException("تاریخ شروع نامعتبر است.");
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: productId },
        data: {
          installmentStartAt: startAt,
          installmentIntervalMonths: intervalMonths,
        },
      });

      // Clearing the setting moves nothing: it only stops applying to new
      // orders. Existing schedules are left exactly as the publisher last set.
      if (!startAt) {
        return { updatedInstallments: 0, affectedOrders: 0 };
      }

      const installments = await tx.paymentInstallment.findMany({
        where: this.unpaidProductInstallments(productId),
        select: {
          id: true,
          installmentNumber: true,
          dueAt: true,
          orderId: true,
          order: { select: { createdAt: true } },
        },
      });

      // Group by order so the (order-independent) anchor is computed once.
      const byOrder = new Map<
        string,
        { createdAt: Date; rows: typeof installments }
      >();
      for (const inst of installments) {
        const group = byOrder.get(inst.orderId);
        if (group) group.rows.push(inst);
        else byOrder.set(inst.orderId, { createdAt: inst.order.createdAt, rows: [inst] });
      }

      let updatedInstallments = 0;
      const anchorDay = startOfTehranDay(startAt);
      for (const [orderId, group] of byOrder) {
        const base = maxInstant(
          anchorDay,
          addJalaliMonths(startOfTehranDay(group.createdAt), 1)
        );
        for (const inst of group.rows) {
          const dueAt = addJalaliMonths(
            base,
            (inst.installmentNumber - 2) * intervalMonths
          );
          if (inst.dueAt && inst.dueAt.getTime() === dueAt.getTime()) continue;
          await tx.paymentInstallment.update({
            where: { id: inst.id },
            data: { dueAt },
          });
          updatedInstallments += 1;
        }
        await tx.orderEvent.create({
          data: {
            orderId,
            actorId: user.id,
            fromStatus: null,
            toStatus: null,
            note: `زمان‌بندی اقساط بر اساس تاریخ شروع اعلامی ناشر بازچینی شد`,
          },
        });
      }

      return { updatedInstallments, affectedOrders: byOrder.size };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "SET_PRODUCT_INSTALLMENT_SCHEDULE",
      entityKind: "Product",
      entityId: productId,
      previousValue: {
        startAt: product.installmentStartAt,
        intervalMonths: product.installmentIntervalMonths,
      },
      newValue: {
        startAt,
        intervalMonths,
        updatedInstallments: result.updatedInstallments,
        affectedOrders: result.affectedOrders,
      },
    });

    return {
      productId,
      startAt: startAt ? startAt.toISOString() : null,
      intervalMonths,
      updatedInstallments: result.updatedInstallments,
      affectedOrders: result.affectedOrders,
    };
  }

  /**
   * Shift every UNPAID installment (2..N) of a product by `days`, keeping the
   * spacing between them. The advance is untouched. A negative `days` pulls the
   * schedule earlier.
   */
  async shiftProductInstallments(
    productId: string,
    days: number,
    user: AuthUser,
    ip?: string
  ) {
    await this.assertProductOwned(productId, user);
    if (!Number.isInteger(days) || days === 0 || Math.abs(days) > 3650) {
      throw new BadRequestException("تعداد روز جابجایی نامعتبر است.");
    }
    const deltaMs = days * DAY_MS;

    const result = await this.prisma.$transaction(async (tx) => {
      const installments = await tx.paymentInstallment.findMany({
        where: { ...this.unpaidProductInstallments(productId), dueAt: { not: null } },
        select: { id: true, dueAt: true, orderId: true },
      });

      let updatedInstallments = 0;
      const orderIds = new Set<string>();
      for (const inst of installments) {
        if (!inst.dueAt) continue;
        await tx.paymentInstallment.update({
          where: { id: inst.id },
          data: { dueAt: new Date(inst.dueAt.getTime() + deltaMs) },
        });
        updatedInstallments += 1;
        orderIds.add(inst.orderId);
      }

      for (const orderId of orderIds) {
        await tx.orderEvent.create({
          data: {
            orderId,
            actorId: user.id,
            fromStatus: null,
            toStatus: null,
            note:
              days > 0
                ? `سررسید اقساط ${days} روز عقب افتاد`
                : `سررسید اقساط ${-days} روز جلو افتاد`,
          },
        });
      }

      return { updatedInstallments, affectedOrders: orderIds.size };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "SHIFT_PRODUCT_INSTALLMENTS",
      entityKind: "Product",
      entityId: productId,
      newValue: { days, ...result },
    });

    return { productId, days, ...result };
  }

  /** Where-clause scoping installments to the caller's own data. */
  private scope(user: AuthUser): Prisma.PaymentInstallmentWhereInput {
    if (isPublisher(user)) {
      return {
        order: {
          items: { some: { product: { publisherId: user.publisherId } } },
        },
      };
    }
    if (!isStaff(user)) {
      // Customer: only their own orders.
      return {
        order: { customer: { userId: user.id }, orderStatus: { not: "cancelled" } },
      };
    }
    return {};
  }

  /** Throw unless the caller may read this installment (own customer / own publisher / staff). */
  private async assertReadable(installmentId: string, user: AuthUser): Promise<void> {
    if (isStaff(user)) return;

    const installment = await this.prisma.paymentInstallment.findUnique({
      where: { id: installmentId },
      select: {
        order: {
          select: { id: true, orderStatus: true, customer: { select: { userId: true } } },
        },
      },
    });
    if (!installment) throw new NotFoundException("قسط یافت نشد.");

    // A publisher can also be the buyer, including purchases from other publishers.
    if (installment.order.customer.userId === user.id) {
      if (installment.order.orderStatus === "cancelled") {
        throw new NotFoundException("قسط یافت نشد.");
      }
      return;
    }

    if (isPublisher(user)) {
      const owned = await this.prisma.orderItem.findFirst({
        where: {
          orderId: installment.order.id,
          product: { publisherId: user.publisherId },
        },
        select: { id: true },
      });
      if (!owned) throw new ForbiddenException("دسترسی غیرمجاز.");
      return;
    }

    if (installment.order.customer.userId !== user.id) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }
    if (installment.order.orderStatus === "cancelled") {
      throw new NotFoundException("قسط یافت نشد.");
    }
  }

  async list(query: Record<string, unknown>, user: AuthUser) {
    await this.markOverdue();
    const params = parsePagination(query);

    const where: Prisma.PaymentInstallmentWhereInput = {};
    if (params.search) {
      where.order = { orderNumber: contains(params.search) };
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (typeof query.orderId === "string" && query.orderId) where.orderId = query.orderId;
    if (query.overdue === "true") where.status = "overdue";

    const scope = this.scope(user);
    where.AND = [scope].filter((s) => Object.keys(s).length > 0);

    const [data, total] = await Promise.all([
      this.prisma.paymentInstallment.findMany({
        where,
        orderBy: [
          { dueAt: "asc" },
          { installmentNumber: "asc" },
        ] as Prisma.PaymentInstallmentOrderByWithRelationInput[],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: INSTALLMENT_LIST_INCLUDE,
      }),
      this.prisma.paymentInstallment.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async overdue(query: Record<string, unknown>, user: AuthUser) {
    await this.markOverdue();
    const params = parsePagination(query);

    const where: Prisma.PaymentInstallmentWhereInput = { status: "overdue" };
    if (typeof query.orderId === "string" && query.orderId) where.orderId = query.orderId;
    const scope = this.scope(user);
    where.AND = [scope].filter((s) => Object.keys(s).length > 0);

    const [data, total] = await Promise.all([
      this.prisma.paymentInstallment.findMany({
        where,
        orderBy: { dueAt: "asc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: INSTALLMENT_LIST_INCLUDE,
      }),
      this.prisma.paymentInstallment.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    await this.assertReadable(id, user);

    const installment = await this.prisma.paymentInstallment.findUnique({
      where: { id },
      include: INSTALLMENT_DETAIL_INCLUDE,
    });
    if (!installment) throw new NotFoundException("قسط یافت نشد.");
    return installment;
  }

  /**
   * Customer pays an installment via card-to-card: uploads a receipt image,
   * which moves the installment into under_review until finance/publisher
   * verifies it.
   */
  async pay(
    id: string,
    body: { receiptImageUrl: string; paymentMethod?: "card_to_card" | "wallet" },
    user: AuthUser,
    ip?: string
  ) {
    const installment = await this.prisma.paymentInstallment.findUnique({
      where: { id },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            customerId: true,
            orderStatus: true,
            paymentStatus: true,
            customer: { select: { userId: true } },
          },
        },
      },
    });
    if (!installment) throw new NotFoundException("قسط یافت نشد.");

    // Only the order owner can pay its installments.
    if (installment.order.customer.userId !== user.id) {
      throw new ForbiddenException("فقط مالک سفارش می‌تواند قسط را پرداخت کند.");
    }
    assertOrderAcceptsPayment(installment.order);
    // A rejected receipt MUST be re-uploadable: finance rejected it precisely
    // because the customer has to send a corrected one, and no other endpoint
    // lets them. An under_review row is refused — a receipt is already waiting
    // for review (the storefront hides its button for that state).
    if (!["pending", "overdue", "rejected"].includes(installment.status)) {
      throw new BadRequestException(
        "فقط قسط‌های در انتظار، معوق یا ردشده قابل پرداخت هستند."
      );
    }
    // The wallet only ever pays the FIRST installment, and only while the order
    // is being placed (see OrdersService.create + settleAdvanceFromWallet). Every
    // later installment is card-to-card: there is no wallet path on this route.
    body.receiptImageUrl = await ownUploadUrl(body.receiptImageUrl);
    if (body.paymentMethod === "wallet") {
      throw new BadRequestException(
        "پرداخت قسط با کیف پول ممکن نیست؛ فقط قسط اول (پیش‌پرداخت) هنگام ثبت سفارش می‌تواند از کیف پول پرداخت شود. برای این قسط رسید کارت‌به‌کارت ارسال کنید."
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          orderId: installment.orderId,
          customerId: installment.order.customerId,
          amountToman: installment.amountToman,
          method: "card_to_card",
          status: "pending",
          receiptImageUrl: body.receiptImageUrl,
        },
      });

      const updated = await tx.paymentInstallment.update({
        where: { id },
        data: { status: "under_review", paymentId: payment.id },
      });

      // Uploading a receipt pays NOTHING — the installment is under review.
      // The order status must not claim a partial payment here; it follows the
      // approved installments and is recomputed in verify().

      await tx.orderEvent.create({
        data: {
          orderId: installment.orderId,
          actorId: user.id,
          fromStatus: installment.status,
          toStatus: "under_review",
          note: `رسید پرداخت قسط ${installment.installmentNumber} بارگذاری شد`,
        },
      });

      return { updated, paymentId: payment.id };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "PAY_INSTALLMENT",
      entityKind: "PaymentInstallment",
      entityId: id,
      previousValue: { status: installment.status },
      newValue: { status: result.updated.status, paymentId: result.paymentId },
    });

    // Notify the order's publishers that an installment receipt awaits review.
    await this.notifications.notifyForOrder(installment.orderId, {
      toPublishers: true,
      type: "installment_receipt_uploaded",
      titleFa: "قسط در انتظار بررسی",
      bodyFa: `قسط ${installment.installmentNumber} سفارش ${installment.order.orderNumber} با رسید پرداخت شد`,
      entityKind: "PaymentInstallment",
      entityId: id,
    });

    return result.updated;
  }

  /**
   * Finance / publisher verifies an installment receipt. On approval the
   * installment and its payment become paid/succeeded and the order's
   * paymentStatus is recomputed (paid only when every installment is paid).
   */
  async verify(
    id: string,
    dto: VerifyReceiptBody,
    user: AuthUser,
    ip?: string
  ) {
    const installment = await this.prisma.paymentInstallment.findUnique({
      where: { id },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderStatus: true,
            paymentStatus: true,
            items: { select: { product: { select: { publisherId: true } } } },
          },
        },
      },
    });
    if (!installment) throw new NotFoundException("قسط یافت نشد.");

    // Publisher isolation: only orders containing the publisher's products.
    if (isPublisher(user)) {
      const hasOwnProduct = installment.order.items.some(
        (i) => i.product.publisherId === user.publisherId
      );
      if (!hasOwnProduct) {
        throw new ForbiddenException(
          "دسترسی غیرمجاز — این سفارش شامل محصولات شما نیست."
        );
      }
    }
    if (installment.status !== "under_review" && installment.status !== "pending") {
      throw new BadRequestException("این قسط در وضعیت قابل بررسی نیست.");
    }

    const approve = dto.action === "approve";
    if (approve) assertOrderAcceptsPayment(installment.order);
    const orderId = installment.orderId;

    const result = await this.prisma.$transaction(async (tx) => {
      // Approve/reject the attached payment (if any).
      if (installment.paymentId) {
        await tx.payment.update({
          where: { id: installment.paymentId },
          data: {
            status: approve ? "succeeded" : "rejected",
            reviewedBy: user.id,
            reviewedAt: new Date(),
          },
        });
      }

      const updated = await tx.paymentInstallment.update({
        where: { id },
        data: {
          status: approve ? "paid" : "rejected",
          paidAt: approve ? new Date() : null,
        },
      });

      // An approved installment is money in, so it earns that payment's share of
      // the order's cashback — keyed by the installment id, hence idempotent.
      if (approve) {
        await this.cashback.grant(
          {
            sourceKey: cashbackInstallmentSourceKey(id),
            orderId,
            receivedToman: updated.amountToman,
          },
          tx
        );
      }

      // Recompute the order's payment status from all of its installments. A
      // rejected receipt used to leave the order "partially_paid" with zero paid
      // installments; with nothing approved yet the order keeps its order-level
      // receipt state (a card-to-card receipt may still be under review) instead
      // of pretending money arrived.
      const order = await this.recomputeOrderState(tx, orderId, {
        promote: approve,
        untouchedPaymentStatus:
          installment.order.paymentStatus === "receipt_uploaded"
            ? "receipt_uploaded"
            : "pending",
        actorId: user.id,
        event: {
          fromStatus: installment.status,
          toStatus: updated.status,
          note: approve
            ? `قسط ${installment.installmentNumber} تأیید شد`
            : dto.reason || `قسط ${installment.installmentNumber} رد شد`,
        },
      });

      return { updated, order };
    });

    await this.audit.write({
      actor: user,
      ip,
      action: approve ? "VERIFY_INSTALLMENT" : "REJECT_INSTALLMENT",
      entityKind: "PaymentInstallment",
      entityId: id,
      previousValue: { status: installment.status },
      newValue: {
        status: result.updated.status,
        orderPaymentStatus: result.order.paymentStatus,
      },
    });

    // Notify the customer of the installment decision.
    await this.notifications.notifyForOrder(orderId, {
      toCustomer: true,
      type: approve ? "installment_approved" : "installment_rejected",
      titleFa: approve ? "قسط تأیید شد" : "قسط رد شد",
      bodyFa: approve
        ? `قسط ${installment.installmentNumber} سفارش ${installment.order.orderNumber} تأیید شد`
        : dto.reason || `قسط ${installment.installmentNumber} سفارش ${installment.order.orderNumber} رد شد`,
      entityKind: "PaymentInstallment",
      entityId: id,
    });

    return result.updated;
  }
}
