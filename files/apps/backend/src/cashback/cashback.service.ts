import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CashbackPolicy } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";

/** Where the policy lives: the `cashback` key of content settings. */
export const CASHBACK_SETTING_KEY = "cashback";

/**
 * An absent setting means the DEFAULT is off — enabling it is an explicit act
 * (PUT /v1/content/settings/cashback) so a deploy can never start paying
 * customers by accident. `isActive` gates the default rate only: a product
 * with its own `cashbackPercent` (an equally explicit act) is paid at that
 * rate regardless, and the storefront advertises exactly what will be paid.
 */
export const DEFAULT_CASHBACK_POLICY: CashbackPolicy = {
  ratePercent: 0,
  isActive: false,
};

type CashbackDb = Prisma.TransactionClient | PrismaService;

/** A cashback grant is keyed by the money event it pays for. */
export function cashbackPaymentSourceKey(paymentId: string): string {
  return `cashback:payment:${paymentId}`;
}
export function cashbackInstallmentSourceKey(installmentId: string): string {
  return `cashback:installment:${installmentId}`;
}

/** `ratePercent` of a toman amount, rounded to the nearest toman. */
function percentOf(amountToman: bigint, ratePercent: number): bigint {
  // Two decimal places of a percent: 3.25% → 325 / 10000.
  const basis = BigInt(Math.round(ratePercent * 100));
  return (amountToman * basis + 5000n) / 10000n;
}

/** A rate is an integer 0–100; anything else (`null`, junk) is "not set". */
export function normalizeCashbackPercent(
  value: number | null | undefined
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.min(Math.max(Math.round(value), 0), 100);
}

/**
 * The rate a line actually earns: an explicit per-product rate wins, otherwise
 * the global policy applies — and only while its master switch is on. The same
 * function decides what the storefront may advertise, so the promise on the
 * product page is exactly what a later payment approval credits.
 *
 * `0` (or `null` under an inactive policy) means this line earns nothing.
 */
export function effectiveCashbackPercent(
  productCashbackPercent: number | null | undefined,
  policy: CashbackPolicy
): number {
  const own = normalizeCashbackPercent(productCashbackPercent);
  if (own != null) return own;
  return policy.isActive ? policy.ratePercent : 0;
}

/**
 * The goods share of each line after an order-level coupon, distributed in
 * proportion to line totals. The last line absorbs the rounding remainder, so
 * the parts always add up to `eligibleToman` and the rates are applied to the
 * same money the invoice charges.
 */
function splitEligibleByLine(
  lineTotals: bigint[],
  eligibleToman: bigint,
  totalItemsToman: bigint
): bigint[] {
  if (totalItemsToman <= 0n || lineTotals.length === 0) return [];
  const shares: bigint[] = [];
  let assigned = 0n;
  for (let i = 0; i < lineTotals.length; i++) {
    const isLast = i === lineTotals.length - 1;
    const part = isLast
      ? eligibleToman - assigned
      : (lineTotals[i] * eligibleToman + totalItemsToman / 2n) / totalItemsToman;
    const clamped = part > 0n ? part : 0n;
    shares.push(clamped);
    assigned += clamped;
  }
  return shares;
}

function clampZero(value: bigint): bigint {
  return value > 0n ? value : 0n;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}

/** `3` / `2.5` — no trailing zeros in the wording of ledger titles. */
function formatRate(ratePercent: number): string {
  return String(Math.round(ratePercent * 100) / 100);
}

export function normalizeCashbackPolicy(value: unknown): CashbackPolicy {
  if (!value || typeof value !== "object") return { ...DEFAULT_CASHBACK_POLICY };
  const raw = value as { ratePercent?: unknown; isActive?: unknown };
  const rate = Number(raw.ratePercent);
  return {
    ratePercent: Number.isFinite(rate)
      ? Math.min(Math.max(rate, 0), 100)
      : DEFAULT_CASHBACK_POLICY.ratePercent,
    isActive: raw.isActive === true,
  };
}

/**
 * System cashback (کش‌بک).
 *
 * Money is credited to the customer's wallet as their payments are APPROVED.
 * The RATE is per line: each product may carry its own `cashbackPercent`
 * (کشبک اختصاصی هر محصول), snapshotted onto the order item at checkout so a
 * later edit cannot change what the order promised; without one the global
 * `cashback` policy rate applies. A campaign inherits its linked product's
 * rate, exactly like its price.
 *
 * The base is deliberately narrow:
 *
 *   eligible base = Σ line totals − order discount        (goods, AFTER coupon)
 *   payable total = finalPayableToman + (Σ installments − eligible)
 *                                                         (goods + shipping + interest + fees)
 *   grant(event)  = round(received × eligible / payable × rate%)
 *
 * so the shipping fee, an installment plan's interest and its per-installment
 * fees are never part of the cashback, a coupon lowers it exactly as it lowers
 * the invoice, and a partially-paid or installment order earns in proportion to
 * what has actually been approved. The per-order cap `round(eligible × rate%)`
 * keeps rounding and mid-order edits (a line added or removed, a coupon
 * absorbed into the schedule) from ever over-granting.
 *
 * Every grant is keyed by the money event it pays for — `cashback:payment:<id>`
 * for an approved receipt or a wallet settlement, `cashback:installment:<id>`
 * for a settled installment — and stored in `wallet_transactions.source_key`,
 * which is UNIQUE. A retried request, a double-fired verification or two
 * parallel approvals therefore hit the index instead of crediting twice; the
 * ledger row itself is the audit trail (event key, order link, rate, status).
 * Reversing (a refunded payment, an un-settled installment) flips that row to
 * `rejected`: the money leaves the balance (clamped at what is still there,
 * because already-spent cashback cannot be pulled back) and the grant stops
 * counting toward the order's cap.
 *
 * Cashback is spendable ONLY on a new order settled in FULL from the wallet.
 * It can never pay an installment — `InstallmentsService.pay` refuses the wallet
 * method, and `OrdersService.create` refuses a wallet settlement for an order
 * that carries an installment plan — so cashback earned on an order can never be
 * routed back into that same order's schedule.
 */
@Injectable()
export class CashbackService {
  private readonly logger = new Logger(CashbackService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The configured policy; every read tolerates a missing/garbled setting. */
  async policy(db: CashbackDb = this.prisma): Promise<CashbackPolicy> {
    const row = await db.setting.findUnique({
      where: { key: CASHBACK_SETTING_KEY },
    });
    return normalizeCashbackPolicy(row?.value);
  }

  /**
   * Credit what an approved payment or a settled installment earns. Runs inside
   * the caller's transaction and returns the credited amount (0 when cashback is
   * off, the order earns nothing, the cap is reached, or this event was already
   * paid out).
   */
  async grant(
    input: { sourceKey: string; orderId: string; receivedToman: bigint },
    tx: Prisma.TransactionClient
  ): Promise<bigint> {
    if (input.receivedToman <= 0n) return 0n;

    // No blanket `isActive` gate: an explicit per-product rate is its own
    // enablement (the storefront advertises it and the customer bought at it),
    // while the global policy — switch and rate — governs only the lines whose
    // product has no rate of its own. With no per-product rates anywhere the
    // behaviour is exactly the old one: off ⇒ nothing credits.
    const policy = await this.policy(tx);

    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        totalItemsToman: true,
        discountToman: true,
        finalPayableToman: true,
        customer: { select: { userId: true } },
      },
    });
    if (!order) return 0n;

    // Goods after the coupon — no shipping, no interest, no per-installment fee.
    const eligibleToman = clampZero(order.totalItemsToman - order.discountToman);
    if (eligibleToman <= 0n) return 0n;

    // Everything the customer actually owes for this order. `finalPayableToman`
    // is the cash price (goods + shipping − coupon) and does NOT include the
    // plan's interest or its per-installment fees, so those have to be added.
    // Installments are generated from the goods total and the coupon is applied
    // to the schedule, so Σ(installments) = eligible + interest + fees: the
    // goods share must be subtracted again here or it is counted twice (which is
    // exactly the bug a naive `finalPayable + Σ(installments)` produces).
    const schedule = await tx.paymentInstallment.aggregate({
      where: { orderId: input.orderId },
      _sum: { amountToman: true },
    });
    const interestAndFeesToman = clampZero(
      (schedule._sum.amountToman ?? 0n) - eligibleToman
    );
    const payableToman = order.finalPayableToman + interestAndFeesToman;
    if (payableToman <= 0n) return 0n;

    // The goods share of this payment, then the rate(s), then the per-order cap.
    //
    // Per-product cashback: every line carries the effective rate it was sold
    // with (`order_items.cashback_percent`, snapshotted at checkout from the
    // product's override — or the policy rate when the product has none). A
    // single-rate order keeps the exact, long-standing formula; a MIXED order
    // weights each line's own rate on its own goods share (coupon spread
    // proportionally), so a 0% line never earns and a 10% line earns more than
    // a 3% one from the same invoice.
    const items = await tx.orderItem.findMany({
      where: { orderId: input.orderId },
      select: { lineTotalToman: true, cashbackPercent: true, cashbackEnabled: true },
    });
    const rates = items.map((item) =>
      item.cashbackEnabled === false ? 0 : effectiveCashbackPercent(item.cashbackPercent, policy)
    );
    const uniformRate =
      rates.length === 0 || rates.every((r) => r === rates[0]);

    const shareToman =
      (input.receivedToman * eligibleToman + payableToman / 2n) / payableToman;

    let earnedToman: bigint;
    let orderCapToman: bigint;
    let rateLabel: number | null;
    if (uniformRate) {
      const rate = rates[0] ?? effectiveCashbackPercent(null, policy);
      if (rate <= 0) return 0n;
      earnedToman = percentOf(shareToman, rate);
      orderCapToman = percentOf(eligibleToman, rate);
      rateLabel = rate;
    } else {
      const lineEligibles = splitEligibleByLine(
        items.map((i) => i.lineTotalToman),
        eligibleToman,
        order.totalItemsToman
      );
      if (lineEligibles.length !== rates.length) return 0n;
      let potential = 0n;
      for (let i = 0; i < rates.length; i++) {
        if (rates[i] > 0) potential += percentOf(lineEligibles[i], rates[i]);
      }
      if (potential <= 0n) return 0n;
      earnedToman = (shareToman * potential + eligibleToman / 2n) / eligibleToman;
      orderCapToman = potential;
      rateLabel = null;
    }
    if (earnedToman <= 0n) return 0n;

    const granted = await tx.walletTransaction.aggregate({
      where: {
        relatedOrderId: input.orderId,
        type: "cashback",
        status: "succeeded",
      },
      _sum: { amountToman: true },
    });
    const remainingCapToman = clampZero(
      orderCapToman - (granted._sum.amountToman ?? 0n)
    );
    const amountToman =
      earnedToman < remainingCapToman ? earnedToman : remainingCapToman;
    if (amountToman <= 0n) return 0n;

    try {
      await tx.walletTransaction.create({
        data: {
          customerId: order.customerId,
          type: "cashback",
          amountToman,
          status: "succeeded",
          // A mixed-rate order has no single percentage to name — the ledger row
          // still links the order, and its amount is the exact credit.
          titleFa:
            rateLabel != null
              ? `کش‌بک ${formatRate(rateLabel)}٪ سفارش ${order.orderNumber}`
              : `کش‌بک سفارش ${order.orderNumber}`,
          relatedOrderId: input.orderId,
          sourceKey: input.sourceKey,
        },
      });
    } catch (err) {
      // This money event was already credited (retry, double verify). The unique
      // source_key is the guard: only the first call wins.
      if (isUniqueViolation(err)) {
        this.logger.debug(`cashback already granted for ${input.sourceKey}`);
        return 0n;
      }
      throw err;
    }

    await tx.wallet.upsert({
      where: { customerId: order.customerId },
      update: {
        balanceToman: { increment: amountToman },
        cashbackToman: { increment: amountToman },
      },
      create: {
        customerId: order.customerId,
        balanceToman: amountToman,
        cashbackToman: amountToman,
      },
    });

    await tx.notification.create({
      data: {
        userId: order.customer.userId,
        type: "cashback_credited",
        titleFa: "کش‌بک به کیف پول شما اضافه شد",
        bodyFa: `${Number(amountToman).toLocaleString("fa-IR")} تومان کش‌بک سفارش ${order.orderNumber} به کیف پول شما اضافه شد.`,
        entityKind: "Wallet",
        entityId: order.customerId,
      },
    });

    return amountToman;
  }

  /**
   * Take back the grant of a money event (a refunded payment, an installment
   * whose manual settlement was undone). Returns how much was actually pulled
   * back — clamped at the current balance, since cashback that was already spent
   * cannot be recovered here.
   */
  async reverse(
    input: { sourceKey: string; reasonFa: string },
    tx: Prisma.TransactionClient
  ): Promise<bigint> {
    const row = await tx.walletTransaction.findUnique({
      where: { sourceKey: input.sourceKey },
    });
    if (!row || row.type !== "cashback" || row.status !== "succeeded") return 0n;

    // Lock the wallet row first: the clamp below reads the balance, and a
    // purchase landing between that read and the write would otherwise drive
    // it below zero (which the wallets CHECK constraint now refuses).
    await tx.$queryRaw`SELECT customer_id FROM "wallets" WHERE customer_id = ${row.customerId}::uuid FOR UPDATE`;
    const wallet = await tx.wallet.findUnique({
      where: { customerId: row.customerId },
    });
    const balanceToman = wallet?.balanceToman ?? 0n;
    const takeBackToman = row.amountToman < balanceToman ? row.amountToman : balanceToman;
    const lifetimeToman = wallet?.cashbackToman ?? 0n;

    await tx.wallet.update({
      where: { customerId: row.customerId },
      data: {
        balanceToman: { decrement: takeBackToman },
        // The lifetime total is net of reversals, never negative.
        cashbackToman: clampZero(lifetimeToman - row.amountToman),
      },
    });

    // The grant stops counting toward the order's cap, but stays visible in the
    // ledger as a rejected row rather than vanishing.
    await tx.walletTransaction.update({
      where: { sourceKey: input.sourceKey },
      data: { status: "rejected" },
    });

    await tx.walletTransaction.create({
      data: {
        customerId: row.customerId,
        type: "withdraw",
        amountToman: takeBackToman,
        status: "succeeded",
        titleFa: `لغو کش‌بک — ${input.reasonFa}`,
        relatedOrderId: row.relatedOrderId ?? undefined,
        sourceKey: `${input.sourceKey}#reversal`,
      },
    });

    const customer = await tx.customer.findUnique({
      where: { id: row.customerId },
      select: { userId: true },
    });
    if (customer) {
      await tx.notification.create({
        data: {
          userId: customer.userId,
          type: "cashback_reverted",
          titleFa: "کش‌بک یک پرداخت لغو شد",
          bodyFa: `${input.reasonFa} — ${Number(takeBackToman).toLocaleString("fa-IR")} تومان از موجودی کیف پول کسر شد.`,
          entityKind: "Wallet",
          entityId: row.customerId,
        },
      });
    }

    return takeBackToman;
  }
}
