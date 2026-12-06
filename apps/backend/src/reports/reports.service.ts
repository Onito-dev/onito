import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ProductSalesRow } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { CashbackService } from "../cashback/cashback.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

/** Orders that are FULLY settled. */
const SETTLED_PAYMENT_STATUSES = ["paid", "verified_paid"];
/**
 * …plus orders where only PART of the money has arrived. Sales/grouping reports
 * use this list, but the order TOTAL in this group must never be reported as
 * «وصول‌شده»: an installment order with one approved advance is not collected,
 * so money metrics are read from the ledger (`receivedTotals`).
 */
const PAID_ORDER_STATUSES = [...SETTLED_PAYMENT_STATUSES, "partially_paid"];

/** The product report and dashboards count sales by the ORDER status
 *  (وضعیت سفارش) — not by payment status. A cancelled or refunded order is
 *  not a sale no matter what its payment column says; everything else is.
 *  Payment status is only used to split «پرداخت‌شده» vs «در انتظار پرداخت». */
const DEAD_ORDER_STATUSES = ["cancelled", "refunded"];

/** Installment statuses that mean "still owed by the customer". */
const OUTSTANDING_INSTALLMENT_STATUSES = ["pending", "overdue"];
type BuyerOrder = Omit<NonNullable<ProductSalesRow["customerOrders"]>[number], "createdAt"> & { createdAt: Date };

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cashbackService: CashbackService
  ) {}

  /**
   * Dashboard stats. A publisher-role caller gets stats scoped to their own
   * products/orders — global numbers never leak to publishers.
   */
  async dashboard(user: AuthUser) {
    if (user.publisherId && user.roles.includes("publisher")) {
      return this.publisherDashboard(user.publisherId);
    }
    return this.globalDashboard();
  }

  /**
   * Sales aggregated per product across REAL orders — "how many Catan boxes
   * were bought in total, and how many of those orders had an addon".
   * Real = not cancelled/refunded: installment orders awaiting payment are
   * real sales and are broken out as pending. Publisher-scoped.
   */
  async productSales(user: AuthUser, query: Record<string, unknown>) {
    if (user.roles.includes("publisher") && !user.publisherId &&
      !user.roles.some(role => role === "admin" || role === "super_admin")) {
      throw new ForbiddenException("حساب کاربری به ناشر متصل نیست.");
    }
    const publisherId =
      user.publisherId && user.roles.includes("publisher")
        ? user.publisherId
        : typeof query.publisherId === "string" && query.publisherId
          ? query.publisherId
          : null;

    const targetProductId =
      typeof query.productId === "string" && query.productId
        ? query.productId
        : null;

    // Scope the items themselves: a mixed order must not bring archived or
    // another publisher's products into the report through its other lines.
    const productScope: Prisma.ProductWhereInput = {
      status: { not: "archived" },
      ...(publisherId ? { publisherId } : {}),
    };
    const itemScope: Prisma.OrderItemWhereInput = {
      product: productScope,
      ...(targetProductId ? { productId: targetProductId } : {}),
    };
    const purchaseItemScope = { ...itemScope, lineKind: "product" };
    const saleOrders: Prisma.OrderWhereInput = {
      parentOrderId: null,
      orderStatus: { notIn: DEAD_ORDER_STATUSES },
    };
    const paidOnlyOrders: Prisma.OrderWhereInput = {
      parentOrderId: null,
      paymentStatus: { in: PAID_ORDER_STATUSES },
      orderStatus: { notIn: ["cancelled", "refunded"] },
    };

    // 1) Per-product unit + revenue sums over the SALE order items (real orders).
    const groups = await this.prisma.orderItem.groupBy({
      by: ["productId"],
      where: { ...purchaseItemScope, order: saleOrders },
      _sum: { quantity: true, lineTotalToman: true },
    });

    // 1b) Same sums restricted to orders whose payment was received —
    //     the gap vs the totals above = orders still awaiting payment.
    const paidGroups = await this.prisma.orderItem.groupBy({
      by: ["productId"],
      where: { ...purchaseItemScope, order: paidOnlyOrders },
      _sum: { quantity: true, lineTotalToman: true },
    });
    const paidByProduct = new Map(
      paidGroups.map((g) => [
        g.productId,
        {
          quantity: Number(g._sum.quantity ?? 0n),
          total: Number(g._sum.lineTotalToman ?? 0n),
        },
      ])
    );

    // 1b) Per-product units that ended in cancelled/refunded orders —
    //     reported separately so dead orders never inflate sales numbers.
    const deadGroups = await this.prisma.orderItem.groupBy({
      by: ["productId"],
      where: {
        ...purchaseItemScope,
        order: {
          parentOrderId: null,
          orderStatus: { in: DEAD_ORDER_STATUSES },
        },
      },
      _sum: { quantity: true },
      _count: { _all: true },
    });
    const deadByProduct = new Map(
      deadGroups.map((g) => [
        g.productId,
        {
          quantity: Number(g._sum.quantity ?? 0n),
          // Distinct orders ≈ item rows grouped per (product, order); approximating
          // with row count is fine because a dead order rarely repeats a product.
          orders: g._count._all ?? 0,
        },
      ])
    );

    // 2) Distinct (product, order) pairs → real orders-count per product.
    const pairs = await this.prisma.orderItem.findMany({
      where: { ...purchaseItemScope, order: saleOrders },
      select: { productId: true, orderId: true },
      distinct: ["productId", "orderId"],
    });
    const paidPairs = await this.prisma.orderItem.findMany({
      where: { ...purchaseItemScope, order: paidOnlyOrders },
      select: { productId: true, orderId: true },
      distinct: ["productId", "orderId"],
    });
    const addonPairs = await this.prisma.orderItem.findMany({
      where: { ...purchaseItemScope, order: paidOnlyOrders, hasAddons: true },
      select: { productId: true, orderId: true },
      distinct: ["productId", "orderId"],
    });

    // 3) Addon units + revenue per product. The buyer list (customerOrders)
    //    must include EVERY real order — including installment orders whose
    //    money has not fully landed yet — so the PDF/Excel export matches the
    //    sales counts. Payment status travels with each row for filtering.
    const saleItemsWithOrders = await this.prisma.orderItem.findMany({
      where: { ...itemScope, order: saleOrders },
      select: {
        id: true,
        productId: true,
        lineKind: true,
        quantity: true,
        lineTotalToman: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderStatus: true,
            paymentStatus: true,
            createdAt: true,
            recipientName: true,
            recipientPhone: true,
            customerNotes: true,
            items: {
              where: { lineKind: "product", ...(publisherId ? { product: { publisherId } } : {}) },
              select: {
                titleFa: true, quantity: true,
                addonLines: { select: { titleFa: true, quantity: true } },
              },
            },
            customer: {
              select: {
                user: { select: { displayName: true, phone: true } },
              },
            },
            address: {
              select: { province: true, city: true, postalCode: true, fullAddress: true, recipientName: true, phone: true },
            },
          },
        },
        addonLines: {
          select: { titleFa: true, quantity: true, priceToman: true },
        },
      },
      orderBy: { order: { createdAt: "desc" } },
    });

    const addonByProduct = new Map<string, { quantity: number; total: bigint }>();
    const addonsBreakdownByProduct = new Map<string, Map<string, { quantity: number; total: bigint }>>();
    const customerOrdersByProduct = new Map<string, Map<string, BuyerOrder>>();
    const feesByProduct = new Map<string, { total: bigint; paid: bigint }>();

    for (const item of saleItemsWithOrders) {
      const isFee = item.lineKind === "fee";
      if (isFee) {
        const fees = feesByProduct.get(item.productId) ?? { total: 0n, paid: 0n };
        fees.total += item.lineTotalToman;
        if (PAID_ORDER_STATUSES.includes(item.order.paymentStatus)) fees.paid += item.lineTotalToman;
        feesByProduct.set(item.productId, fees);
      }
      // Aggregate total addons
      const entry = addonByProduct.get(item.productId) ?? { quantity: 0, total: 0n };
      const breakdownMap = addonsBreakdownByProduct.get(item.productId) ?? new Map<string, { quantity: number; total: bigint }>();

      for (const line of item.addonLines) {
        entry.quantity += line.quantity;
        entry.total += line.priceToman * BigInt(line.quantity);

        const bEntry = breakdownMap.get(line.titleFa) ?? { quantity: 0, total: 0n };
        bEntry.quantity += line.quantity;
        bEntry.total += line.priceToman * BigInt(line.quantity);
        breakdownMap.set(line.titleFa, bEntry);
      }
      addonByProduct.set(item.productId, entry);
      addonsBreakdownByProduct.set(item.productId, breakdownMap);

      // Customer order entry
      const ordersList = customerOrdersByProduct.get(item.productId) ?? new Map<string, BuyerOrder>();
      const custName =
        item.order.customer?.user?.displayName ||
        item.order.recipientName ||
        "مشتری";
      const custPhone =
        item.order.customer?.user?.phone ||
        item.order.recipientPhone ||
        undefined;

      const previous = ordersList.get(item.order.id);
      ordersList.set(item.order.id, {
        orderId: item.order.id,
        orderNumber: item.order.orderNumber,
        customerName: custName,
        customerPhone: custPhone,
        recipientName: item.order.recipientName || item.order.address?.recipientName || null,
        recipientPhone: item.order.recipientPhone || item.order.address?.phone || null,
        province: item.order.address?.province || null,
        city: item.order.address?.city || null,
        postalCode: item.order.address?.postalCode || null,
        fullAddress: item.order.address?.fullAddress || null,
        customerNotes: item.order.customerNotes || null,
        orderContents: item.order.items.map(line => ({
          titleFa: line.titleFa, quantity: line.quantity, addons: line.addonLines,
        })),
        createdAt: item.order.createdAt,
        quantity: (previous?.quantity ?? 0) + (isFee ? 0 : item.quantity),
        lineTotalToman: (previous?.lineTotalToman ?? 0) + Number(item.lineTotalToman),
        orderStatus: item.order.orderStatus,
        paymentStatus: item.order.paymentStatus,
        addons: [...(previous?.addons ?? []), ...item.addonLines.map((l) => ({
          titleFa: l.titleFa,
          quantity: l.quantity,
          priceToman: Number(l.priceToman),
        }))],
      });
      customerOrdersByProduct.set(item.productId, ordersList);
    }

    const ordersCountByProduct = new Map<string, number>();
    for (const p of pairs) {
      ordersCountByProduct.set(p.productId, (ordersCountByProduct.get(p.productId) ?? 0) + 1);
    }
    const paidOrdersCountByProduct = new Map<string, number>();
    for (const p of paidPairs) {
      paidOrdersCountByProduct.set(p.productId, (paidOrdersCountByProduct.get(p.productId) ?? 0) + 1);
    }
    const addonOrdersCountByProduct = new Map<string, number>();
    for (const p of addonPairs) {
      addonOrdersCountByProduct.set(
        p.productId,
        (addonOrdersCountByProduct.get(p.productId) ?? 0) + 1
      );
    }

    // 4) Product metadata, scoped to the publisher when applicable.
    const productIds = groups.map((g) => g.productId);
    const products = productIds.length
      ? await this.prisma.product.findMany({
          where: {
            id: { in: productIds },
            ...productScope,
          },
          select: {
            id: true,
            titleFa: true,
            titleEn: true,
            coverUrl: true,
            publisherId: true,
            publisher: { select: { nameFa: true } },
          },
        })
      : [];
    const productById = new Map(products.map((p) => [p.id, p]));

    const rows = await Promise.all(
      productIds.map(async (productId) => {
        const product = productById.get(productId);
        if (!product) return null;
        const g = groups.find((x) => x.productId === productId);
        const fees = feesByProduct.get(productId);
        const addon = addonByProduct.get(productId);
        const bMap = addonsBreakdownByProduct.get(productId);
        const addonsBreakdown = bMap
          ? Array.from(bMap.entries()).map(([titleFa, val]) => ({
              titleFa,
              quantity: val.quantity,
              totalSalesToman: Number(val.total),
            })).sort((a, b) => b.quantity - a.quantity)
          : [];

        return {
          productId,
          titleFa: product.titleFa,
          titleEn: product.titleEn ?? undefined,
          coverUrl: product.coverUrl ?? undefined,
          publisherId: product.publisherId,
          publisherName: product.publisher?.nameFa,
          totalQuantity: Number(g?._sum.quantity ?? 0n),
          paidQuantity: paidByProduct.get(productId)?.quantity ?? 0,
          pendingQuantity:
            Number(g?._sum.quantity ?? 0n) - (paidByProduct.get(productId)?.quantity ?? 0),
          ordersCount: ordersCountByProduct.get(productId) ?? 0,
          paidOrdersCount: paidOrdersCountByProduct.get(productId) ?? 0,
          pendingOrdersCount:
            (ordersCountByProduct.get(productId) ?? 0) -
            (paidOrdersCountByProduct.get(productId) ?? 0),
          ordersWithAddons: addonOrdersCountByProduct.get(productId) ?? 0,
          addonsQuantity: addon?.quantity ?? 0,
          salesToman: Number((g?._sum.lineTotalToman ?? 0n) + (fees?.total ?? 0n)),
          pendingToman:
            Number((g?._sum.lineTotalToman ?? 0n) + (fees?.total ?? 0n) - (fees?.paid ?? 0n)) - (paidByProduct.get(productId)?.total ?? 0),
          addonsSalesToman: Number(addon?.total ?? 0n),
          installments: await this.installmentStatsForProduct(
            productId,
            saleItemsWithOrders.map((it) => ({
              productId: it.productId,
              id: it.id,
              orderId: it.order.id,
            }))
          ),
          addonsBreakdown,
          cancelledQuantity: deadByProduct.get(productId)?.quantity ?? 0,
          cancelledOrdersCount: deadByProduct.get(productId)?.orders ?? 0,
          customerOrders: [...(customerOrdersByProduct.get(productId)?.values() ?? [])].filter(order => order.quantity > 0),
        };
      })
    );
    const filteredRows = rows.filter(
      (r): r is NonNullable<typeof r> => r !== null
    );
    const sortedRows = filteredRows.sort((a, b) => b.totalQuantity - a.totalQuantity);

    const totals = sortedRows.reduce(
      (acc, r) => ({
        totalQuantity: acc.totalQuantity + r.totalQuantity,
        paidQuantity: acc.paidQuantity + r.paidQuantity,
        pendingQuantity: acc.pendingQuantity + r.pendingQuantity,
        ordersCount: acc.ordersCount + r.ordersCount,
        paidOrdersCount: acc.paidOrdersCount + r.paidOrdersCount,
        pendingOrdersCount: acc.pendingOrdersCount + r.pendingOrdersCount,
        salesToman: acc.salesToman + r.salesToman,
        pendingToman: acc.pendingToman + r.pendingToman,
        addonsQuantity: acc.addonsQuantity + r.addonsQuantity,
        addonsSalesToman: acc.addonsSalesToman + r.addonsSalesToman,
        installments: {
          scheduledToman:
            acc.installments.scheduledToman + r.installments.scheduledToman,
          paidToman: acc.installments.paidToman + r.installments.paidToman,
          outstandingToman:
            acc.installments.outstandingToman + r.installments.outstandingToman,
          overdueToman:
            acc.installments.overdueToman + r.installments.overdueToman,
          paidCount: acc.installments.paidCount + r.installments.paidCount,
          pendingCount: acc.installments.pendingCount + r.installments.pendingCount,
          overdueCount: acc.installments.overdueCount + r.installments.overdueCount,
          collectionRatePercent: 0,
        },
        cancelledQuantity:
          acc.cancelledQuantity + (r.cancelledQuantity ?? 0),
        cancelledOrdersCount:
          acc.cancelledOrdersCount + (r.cancelledOrdersCount ?? 0),
      }),
      {
        totalQuantity: 0,
        paidQuantity: 0,
        pendingQuantity: 0,
        ordersCount: 0,
        paidOrdersCount: 0,
        pendingOrdersCount: 0,
        salesToman: 0,
        pendingToman: 0,
        addonsQuantity: 0,
        addonsSalesToman: 0,
        cancelledQuantity: 0,
        cancelledOrdersCount: 0,
        installments: {
          scheduledToman: 0,
          paidToman: 0,
          outstandingToman: 0,
          overdueToman: 0,
          paidCount: 0,
          pendingCount: 0,
          overdueCount: 0,
          collectionRatePercent: 0,
        },
      }
    );
    // A purchase with several products is still one order in the grand total.
    const visibleProductIds = new Set(sortedRows.map(row => row.productId));
    totals.ordersCount = new Set(pairs.filter(pair => visibleProductIds.has(pair.productId)).map(pair => pair.orderId)).size;
    totals.paidOrdersCount = new Set(paidPairs.filter(pair => visibleProductIds.has(pair.productId)).map(pair => pair.orderId)).size;
    totals.pendingOrdersCount = totals.ordersCount - totals.paidOrdersCount;
    totals.installments.collectionRatePercent =
      totals.installments.scheduledToman > 0
        ? Math.min(
            100,
            Math.round(
              (totals.installments.paidToman / totals.installments.scheduledToman) * 100
            )
          )
        : 0;

    return { rows: sortedRows, totals };
  }

  /**
   * Installment collection stats scoped to ONE product's order items.
   * Reuses the fetched order-item IDs so it stays a single indexed query.
   * Legacy schedules linked to the ORDER only (orderItemId NULL — the
   * WooCommerce import) are matched through those items' order IDs.
   */
  private async installmentStatsForProduct(
    productId: string,
    saleItems: Array<{ productId: string; id: string; orderId: string }>
  ) {
    const productItems = saleItems.filter((it) => it.productId === productId);
    const itemIds = productItems.map((it) => it.id);
    const orderIds = [...new Set(productItems.map((it) => it.orderId))];
    if (itemIds.length === 0) {
      return {
        scheduledToman: 0,
        paidToman: 0,
        outstandingToman: 0,
        overdueToman: 0,
        paidCount: 0,
        pendingCount: 0,
        overdueCount: 0,
        collectionRatePercent: 0,
      };
    }

    const [scheduled, paid, overdue] = await Promise.all([
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: {
          OR: [
            { orderItemId: { in: itemIds } },
            { orderItemId: null, orderId: { in: orderIds } },
          ],
        },
      }),
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: {
          status: "paid",
          OR: [
            { orderItemId: { in: itemIds } },
            { orderItemId: null, orderId: { in: orderIds } },
          ],
        },
      }),
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: {
          status: { in: OUTSTANDING_INSTALLMENT_STATUSES },
          dueAt: { lt: new Date() },
          OR: [
            { orderItemId: { in: itemIds } },
            { orderItemId: null, orderId: { in: orderIds } },
          ],
        },
      }),
    ]);

    const scheduledToman = scheduled._sum.amountToman ?? 0n;
    const paidToman = paid._sum.amountToman ?? 0n;
    const overdueToman = overdue._sum.amountToman ?? 0n;
    const outstandingToman =
      scheduledToman > paidToman ? scheduledToman - paidToman : 0n;

    return {
      scheduledToman: Number(scheduledToman),
      paidToman: Number(paidToman),
      outstandingToman: Number(outstandingToman),
      overdueToman: Number(overdueToman),
      paidCount: paid._count,
      pendingCount: (scheduled._count ?? 0) - (paid._count ?? 0),
      overdueCount: overdue._count,
      collectionRatePercent:
        scheduledToman > 0n
          ? Math.min(100, Math.round((Number(paidToman) / Number(scheduledToman)) * 100))
          : 0,
    };
  }

  /**
   * Installment collection stats: how much was scheduled, how much has been
   * paid and how much is still outstanding (incl. overdue). When
   * `publisherId` is provided, only installments belonging to orders that
   * contain that publisher's products are counted.
   */
  /** Cancelled & refunded orders, optionally scoped to one publisher.
   *  These are counted SEPARATELY from sales everywhere so nothing that did
   *  not turn into real revenue can inflate a “sales” figure. */
  private async cancelledStats(publisherId?: string | null) {
    const scope: Prisma.OrderWhereInput = {
      parentOrderId: null,
      orderStatus: { in: DEAD_ORDER_STATUSES },
      ...(publisherId ? { items: { some: { product: { publisherId } } } } : {}),
    };
    const [cancelled, refunded] = await Promise.all([
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        _count: true,
        where: { ...scope, orderStatus: "cancelled" },
      }),
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        _count: true,
        where: { ...scope, orderStatus: "refunded" },
      }),
    ]);
    return {
      count: (cancelled._count ?? 0) + (refunded._count ?? 0),
      valueToman: Number((cancelled._sum.finalPayableToman ?? 0n) + (refunded._sum.finalPayableToman ?? 0n)),
      cancelledCount: cancelled._count ?? 0,
      refundedCount: refunded._count ?? 0,
    };
  }

  /**
   * Money actually RECEIVED, read from the LEDGER — not from order totals.
   *
   * An order's `finalPayableToman` is the whole invoice (and it excludes the
   * plan's interest and per-installment fees), so summing order totals for every
   * order with any payment counted an installment order's FULL amount the moment
   * one advance was approved. Real receipts are:
   *   Σ succeeded payments (order-level receipts + approved installments + wallet
   *     settlements) + Σ installments settled WITHOUT a payment row (finance
   *     marked them paid, or a coupon covered them).
   * Both sides are scoped to non-cancelled, non-refunded orders.
   */
  private async receivedTotals(publisherId?: string | null) {
    const orderScope: Prisma.OrderWhereInput = {
      parentOrderId: null,
      orderStatus: { notIn: DEAD_ORDER_STATUSES },
      ...(publisherId ? { items: { some: { product: { publisherId } } } } : {}),
    };
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfDay.getFullYear(), startOfDay.getMonth(), 1);

    const paymentWhere = (
      receivedAt?: Date,
    ): Prisma.PaymentWhereInput => ({
      status: "succeeded",
      order: orderScope,
      // An approved receipt is money in on its review date; a wallet settlement
      // has no review and counts from its creation.
      ...(receivedAt
        ? { OR: [{ reviewedAt: { gte: receivedAt } }, { reviewedAt: null, createdAt: { gte: receivedAt } }] }
        : {}),
    });
    const manualInstallmentWhere = (
      paidAt?: Date,
    ): Prisma.PaymentInstallmentWhereInput => ({
      status: "paid",
      paymentId: null,
      order: orderScope,
      ...(paidAt ? { paidAt: { gte: paidAt } } : {}),
    });

    const [paymentsAll, paymentsToday, paymentsMonth, manualAll, manualToday, manualMonth] =
      await Promise.all([
        this.prisma.payment.aggregate({ _sum: { amountToman: true }, where: paymentWhere() }),
        this.prisma.payment.aggregate({ _sum: { amountToman: true }, where: paymentWhere(startOfDay) }),
        this.prisma.payment.aggregate({ _sum: { amountToman: true }, where: paymentWhere(startOfMonth) }),
        this.prisma.paymentInstallment.aggregate({
          _sum: { amountToman: true },
          where: manualInstallmentWhere(),
        }),
        this.prisma.paymentInstallment.aggregate({
          _sum: { amountToman: true },
          where: manualInstallmentWhere(startOfDay),
        }),
        this.prisma.paymentInstallment.aggregate({
          _sum: { amountToman: true },
          where: manualInstallmentWhere(startOfMonth),
        }),
      ]);

    const sum = (value: bigint | null | undefined) => value ?? 0n;
    return {
      totalToman: Number(sum(paymentsAll._sum.amountToman) + sum(manualAll._sum.amountToman)),
      todayToman: Number(sum(paymentsToday._sum.amountToman) + sum(manualToday._sum.amountToman)),
      monthToman: Number(sum(paymentsMonth._sum.amountToman) + sum(manualMonth._sum.amountToman)),
    };
  }

  private async installmentStats(publisherId?: string | null) {
    const orderScope: Prisma.PaymentInstallmentWhereInput = {
      order: {
        parentOrderId: null,
        ...(publisherId ? { items: { some: { product: { publisherId } } } } : {}),
      },
    };

    const [scheduled, paid, overdue] = await Promise.all([
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: orderScope,
      }),
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: { ...orderScope, status: "paid" },
      }),
      this.prisma.paymentInstallment.aggregate({
        _sum: { amountToman: true },
        _count: true,
        where: {
          ...orderScope,
          status: { in: OUTSTANDING_INSTALLMENT_STATUSES },
          dueAt: { lt: new Date() },
        },
      }),
    ]);

    const scheduledToman = scheduled._sum.amountToman ?? 0n;
    const paidToman = paid._sum.amountToman ?? 0n;
    const outstandingToman = scheduledToman > paidToman ? scheduledToman - paidToman : 0n;
    const overdueToman = overdue._sum.amountToman ?? 0n;

    return {
      scheduledToman: Number(scheduledToman),
      paidToman: Number(paidToman),
      outstandingToman: Number(outstandingToman),
      overdueToman: Number(overdueToman),
      paidCount: paid._count,
      pendingCount: (scheduled._count ?? 0) - (paid._count ?? 0),
      overdueCount: overdue._count,
      collectionRatePercent:
        scheduledToman > 0n
          ? Math.min(100, Math.round((Number(paidToman) / Number(scheduledToman)) * 100))
          : 0,
    };
  }

  /** Sales trend for the last `months` months (oldest → newest). */
  private async salesTrend(publisherId?: string | null, months = 6) {
    const now = new Date();

    // Prisma groupBy cannot bucket by month directly; run one cheap aggregate
    // per month bucket instead (only 6 buckets).
    const points: { month: string; salesToman: number; ordersCount: number }[] = [];
    for (let i = 0; i < months; i += 1) {
      const start = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
      const end = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i) + 1, 1);
      const agg = await this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        _count: true,
        where: {
          paymentStatus: { in: PAID_ORDER_STATUSES },
          parentOrderId: null,
          orderStatus: { notIn: ["cancelled", "refunded"] },
          createdAt: { gte: start, lt: end },
          ...(publisherId ? { items: { some: { product: { publisherId } } } } : {}),
        },
      });
      const y = start.getFullYear();
      const m = String(start.getMonth() + 1).padStart(2, "0");
      points.push({
        month: `${y}-${m}`,
        salesToman: Number(agg._sum.finalPayableToman ?? 0),
        ordersCount: agg._count,
      });
    }
    return points;
  }

  private async publisherDashboard(publisherId: string) {
    const ownProducts: Prisma.OrderWhereInput = {
      parentOrderId: null,
      items: { some: { product: { publisherId } } },
    };

    // «وصول‌شده» comes from the ledger, not from order totals (see receivedTotals).
    const received = await this.receivedTotals(publisherId);

    const [
      activeProducts,
      ordersCount,
      grossOrderTotal,
      paidOrdersCount,
      pendingPaymentOrdersCount,
      installmentOrdersCount,
      pendingReceipts,
      activeCampaigns,
      outOfStock,
      installments,
      monthlySales,
      cancelled,
    ] = await Promise.all([
      this.prisma.product.count({ where: { publisherId, status: "active" } }),
      this.prisma.order.count({
        where: { ...ownProducts, orderStatus: { notIn: DEAD_ORDER_STATUSES } },
      }),
      // Total real sales value: every non-cancelled order (incl. unpaid
      // installment orders) — matches the «فروش کل (واقعی)» label.
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { ...ownProducts, orderStatus: { notIn: DEAD_ORDER_STATUSES } },
      }),
      // Settled orders only — the «سفارش‌های پرداخت‌شده» count.
      this.prisma.order.count({
        where: {
          ...ownProducts,
          paymentStatus: { in: SETTLED_PAYMENT_STATUSES },
          orderStatus: { notIn: DEAD_ORDER_STATUSES },
        },
      }),
      this.prisma.order.count({
        where: {
          ...ownProducts,
          paymentStatus: "pending",
          orderStatus: { notIn: DEAD_ORDER_STATUSES },
        },
      }),
      this.prisma.order.count({
        where: { ...ownProducts, paymentStatus: "partially_paid" },
      }),
      this.prisma.payment.count({
        where: {
          status: { in: ["pending", "under_review"] },
          order: { parentOrderId: null, items: { some: { product: { publisherId } } } },
        },
      }),
      this.prisma.campaign.count({ where: { publisherId, status: "active" } }),
      this.prisma.inventory.count({
        where: { product: { publisherId, status: { not: "archived" } }, currentStock: { lte: 0 } },
      }),
      this.installmentStats(publisherId),
      this.salesTrend(publisherId),
      this.cancelledStats(publisherId),
    ]);

    return {
      activeProducts,
      ordersCount,
      salesTotalToman: received.totalToman,
      grossOrderTotalToman: Number(grossOrderTotal._sum.finalPayableToman ?? 0),
      paidOrdersCount,
      pendingPaymentOrdersCount,
      installmentOrdersCount,
      salesTodayToman: received.todayToman,
      salesMonthToman: received.monthToman,
      pendingReceipts,
      activeCampaigns,
      outOfStockProducts: outOfStock,
      installments,
      cancelled,
      monthlySales,
    };
  }

  private async globalDashboard() {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // «وصول‌شده» comes from the ledger, not from order totals (see receivedTotals).
    const received = await this.receivedTotals();

    const [
      grossOrderTotal,
      ordersCount,
      newOrdersCount,
      paidOrdersCount,
      pendingPaymentOrdersCount,
      installmentOrdersCount,
      paymentsSucceeded,
      paymentsFailed,
      customersCount,
      activeProducts,
      outOfStockProducts,
      lowStockProducts,
      activeCampaigns,
      kickstarterSales,
      publishersCount,
      installments,
      monthlySales,
      cancelled,
    ] = await Promise.all([
      // Total real sales value: every non-cancelled order (incl. unpaid
      // installment orders) — matches the «فروش کل (واقعی)» label.
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { parentOrderId: null, orderStatus: { notIn: DEAD_ORDER_STATUSES } },
      }),
      this.prisma.order.count({ where: { parentOrderId: null, orderStatus: { notIn: DEAD_ORDER_STATUSES } } }),
      this.prisma.order.count({ where: { parentOrderId: null, createdAt: { gte: startOfDay } } }),
      // «سفارش‌های پرداخت‌شده» — settled orders only. This used to be a second
      // count of ALL non-cancelled orders, so the card showed every real order.
      this.prisma.order.count({
        where: {
          paymentStatus: { in: SETTLED_PAYMENT_STATUSES },
          parentOrderId: null,
          orderStatus: { notIn: DEAD_ORDER_STATUSES },
        },
      }),
      this.prisma.order.count({
        where: {
          paymentStatus: "pending",
          parentOrderId: null,
          orderStatus: { notIn: DEAD_ORDER_STATUSES },
        },
      }),
      this.prisma.order.count({ where: { parentOrderId: null, paymentStatus: "partially_paid" } }),
      this.prisma.payment.count({ where: { status: "succeeded" } }),
      this.prisma.payment.count({ where: { status: { in: ["failed", "rejected"] } } }),
      this.prisma.customer.count(),
      this.prisma.product.count({ where: { status: "active" } }),
      this.prisma.inventory.count({ where: { product: { status: { not: "archived" } }, currentStock: { lte: 0 } } }),
      this.prisma.inventory.count({
        where: {
          product: { status: { not: "archived" } },
          AND: [
            { currentStock: { gt: 0 } },
            { currentStock: { lte: this.prisma.inventory.fields.minimumStock } },
          ],
        },
      }),
      this.prisma.campaign.count({ where: { status: "active" } }),
      this.prisma.campaign.aggregate({ _sum: { raisedToman: true } }),
      this.prisma.publisher.count(),
      this.installmentStats(null),
      this.salesTrend(null),
      this.cancelledStats(null),
    ]);

    return {
      salesTodayToman: received.todayToman,
      salesMonthToman: received.monthToman,
      salesTotalToman: received.totalToman,
      grossOrderTotalToman: Number(grossOrderTotal._sum.finalPayableToman ?? 0),
      ordersCount,
      newOrdersCount,
      paidOrdersCount,
      pendingPaymentOrdersCount,
      installmentOrdersCount,
      paymentsSucceeded,
      paymentsFailed,
      customersCount,
      activeProducts,
      outOfStockProducts,
      lowStockProducts,
      activeCampaigns,
      kickstarterSalesToman: Number(kickstarterSales._sum.raisedToman ?? 0),
      publishersCount,
      installments,
      cancelled,
      monthlySales,
    };
  }

  /**
   * گزارش اقساط یک محصول — buyer-by-buyer ledger for ONE product.
   * Every non-cancelled order line shows up with its price, discount, final
   * total and per-stage paid/pending chips so the whole ledger fits one
   * spreadsheet-style screen. CASH lines (bought in full with no schedule) are
   * part of that list: they carry `paymentMode: "cash"` and their «پرداختی» is
   * read from the payment ledger instead of a schedule, which would otherwise
   * print «۰ تومان پرداختی» for a fully paid purchase.
   * Publisher callers are scoped to their own products server-side.
   */
  async productInstallments(user: AuthUser, query: Record<string, unknown>) {
    const productId =
      typeof query.productId === "string" && query.productId
        ? query.productId
        : null;
    if (!productId) {
      throw new BadRequestException("productId الزامی است.");
    }

    const publisherId =
      user.publisherId && user.roles.includes("publisher")
        ? user.publisherId
        : null;

    const product = await this.prisma.product.findFirst({
      where: { id: productId, status: { not: "archived" }, ...(publisherId ? { publisherId } : {}) },
      select: {
        id: true,
        titleFa: true,
        titleEn: true,
        coverUrl: true,
        priceToman: true,
        publisherId: true,
        publisher: { select: { nameFa: true } },
      },
    });
    if (!product) {
      throw new NotFoundException("محصول یافت نشد.");
    }

    // Real (non-cancelled) order lines of this product. Legacy (WooCommerce
    // import) installment schedules are linked to the ORDER only —
    // `payment_installments.order_item_id` is NULL and the item's
    // `installment_plan_id` is NULL too — so we do NOT filter on plan
    // presence here; order-level schedules are attached below instead.
    const items = await this.prisma.orderItem.findMany({
      where: {
        productId,
        lineKind: "product",
        order: { parentOrderId: null, orderStatus: { notIn: DEAD_ORDER_STATUSES } },
      },
      select: {
        id: true,
        orderId: true,
        quantity: true,
        unitPriceToman: true,
        lineTotalToman: true,
        addonsTotalToman: true,
        installmentPlanId: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            paymentStatus: true,
            orderStatus: true,
            discountToman: true,
            finalPayableToman: true,
            createdAt: true,
            recipientName: true,
            recipientPhone: true,
            customer: { select: { user: { select: { displayName: true, phone: true } } } },
            address: { select: { province: true, city: true, fullAddress: true, postalCode: true } },
            customerNotes: true,
          },
        },
        installmentPlan: { select: { id: true, nameFa: true, installmentCount: true } },
        installments: {
          select: {
            id: true,
            installmentNumber: true,
            amountToman: true,
            status: true,
            dueAt: true,
            paidAt: true,
            payment: { select: { receiptImageUrl: true } },
          },
          orderBy: { installmentNumber: "asc" as const },
        },
        addonLines: { select: { titleFa: true, quantity: true, priceToman: true } },
      },
      orderBy: { order: { createdAt: "desc" as const } },
    });

    // Charges keep their monetary value, while the buyer ledger contains only
    // purchased lines. Allocate charges across repeated lines of this product.
    const feeGroups = await this.prisma.orderItem.groupBy({
      by: ["orderId"],
      where: { productId, lineKind: "fee", orderId: { in: [...new Set(items.map(item => item.orderId))] } },
      _sum: { lineTotalToman: true },
    });
    for (const fees of feeGroups) {
      const purchaseLines = items.filter(item => item.orderId === fees.orderId);
      const purchaseTotal = purchaseLines.reduce((sum, item) => sum + item.lineTotalToman, 0n);
      let remaining = fees._sum.lineTotalToman ?? 0n;
      const totalFees = remaining;
      purchaseLines.forEach((item, index) => {
        const share = index === purchaseLines.length - 1 ? remaining
          : purchaseTotal > 0n ? totalFees * item.lineTotalToman / purchaseTotal : 0n;
        item.lineTotalToman += share;
        remaining -= share;
      });
    }

    // Legacy WP schedules: installments of these orders that are linked to
    // the order only (orderItemId = NULL). They belong to whichever product
    // line of the order is installment-based — usually the only line. When an
    // order has several plan-carrying lines, split them in plan order across
    // those lines (deterministic: earlier created line takes earlier stages).
    const withLine = new Map(items.map((it) => [it.id, it]));
    const orderIdsWithPlanLines = new Set(items.map((it) => it.orderId));
    const orphanInstallments = await this.prisma.paymentInstallment.findMany({
      where: {
        orderId: { in: [...orderIdsWithPlanLines] },
        OR: [
          { orderItemId: null },
          { orderItem: { lineKind: "fee", productId } },
        ],
      },
      select: {
        id: true,
        orderId: true,
        installmentNumber: true,
        amountToman: true,
        status: true,
        dueAt: true,
        paidAt: true,
        paymentPlanId: true,
        payment: { select: { receiptImageUrl: true } },
      },
      orderBy: [{ orderId: "asc" as const }, { installmentNumber: "asc" as const }],
    });
    if (orphanInstallments.length > 0) {
      // Deterministic order: oldest line first (the first line carrying a
      // plan, or — when no line has a plan — the largest line).
      const planLinesByOrder = new Map<string, typeof items>();
      for (const it of items) {
        const list = planLinesByOrder.get(it.orderId) ?? [];
        list.push(it);
        planLinesByOrder.set(it.orderId, list);
      }
      for (const [, list] of planLinesByOrder) {
        list.sort((a, b) => {
          if (a.installmentPlanId && !b.installmentPlanId) return -1;
          if (!a.installmentPlanId && b.installmentPlanId) return 1;
          return a.lineTotalToman > b.lineTotalToman ? -1 : 1;
        });
      }
      for (const inst of orphanInstallments) {
        const lines = planLinesByOrder.get(inst.orderId);
        if (!lines || lines.length === 0) continue;
        const line = lines[0];
        const target = withLine.get(line.id);
        if (!target) continue;
        target.installments.push({
          id: inst.id,
          installmentNumber: inst.installmentNumber,
          amountToman: inst.amountToman,
          status: inst.status,
          dueAt: inst.dueAt,
          paidAt: inst.paidAt,
          payment: inst.payment,
        });
        // Attach the plan title for the legacy label (پیش‌پرداخت/قسط N).
        if (!target.installmentPlanId && inst.paymentPlanId) {
          target.installmentPlanId = inst.paymentPlanId;
        }
      }
      // Keep stages sorted after the merge.
      for (const it of items) {
        it.installments.sort((a, b) => a.installmentNumber - b.installmentNumber);
      }

      // Resolve plan titles for legacy lines whose plan id came from the
      // schedule itself (installmentPlan relation was not loaded).
      const legacyPlanIds = [
        ...new Set(
          items
            .filter((it) => it.installmentPlanId && !it.installmentPlan)
            .map((it) => it.installmentPlanId as string)
        ),
      ];
      if (legacyPlanIds.length > 0) {
        const plans = await this.prisma.paymentPlan.findMany({
          where: { id: { in: legacyPlanIds } },
          select: { id: true, nameFa: true, installmentCount: true },
        });
        const planById = new Map(plans.map((p) => [p.id, p]));
        for (const it of items) {
          if (it.installmentPlanId && !it.installmentPlan) {
            const plan = planById.get(it.installmentPlanId);
            if (plan) {
              it.installmentPlan = plan;
            }
          }
        }
      }
    }

    // Order-level discount allocated per line, proportional to line share of
    // the order (addon-inclusive) — so «تخفیف» reflects what this buyer paid.
    const orderIds = [...new Set(items.map((it) => it.orderId))];
    const orderAgg = orderIds.length
      ? await this.prisma.orderItem.groupBy({
          by: ["orderId"],
          where: { orderId: { in: orderIds } },
          _sum: { lineTotalToman: true },
        })
      : [];
    const orderLineSum = new Map(
      orderAgg.map((g) => [g.orderId, Number(g._sum.lineTotalToman ?? 0n)])
    );

    // Money RECEIVED per order, read from the ledger — the same source the
    // dashboard uses. A cash purchase has no installment stage to sum, so this
    // is the only place its paid amount can come from.
    const payAgg = orderIds.length
      ? await this.prisma.payment.groupBy({
          by: ["orderId"],
          where: { orderId: { in: orderIds }, status: "succeeded" },
          _sum: { amountToman: true },
        })
      : [];
    const receivedByOrder = new Map(
      payAgg.map((g) => [g.orderId, Number(g._sum.amountToman ?? 0n)])
    );

    const rows = items.map((it) => {
      const lineSum = orderLineSum.get(it.orderId) ?? Number(it.lineTotalToman);
      const orderDiscount = Number(it.order.discountToman ?? 0n);
      const lineDiscount =
        lineSum > 0
          ? Math.round(orderDiscount * (Number(it.lineTotalToman) / lineSum))
          : 0;
      const grossLine = Number(it.lineTotalToman);
      const finalLine = Math.max(0, grossLine - lineDiscount);

      const paidStages = it.installments.filter((i) => i.status === "paid");
      const planPaidToman = paidStages.reduce(
        (s, i) => s + Number(i.amountToman),
        0
      );
      // A line WITH a schedule reports the plan's own ledger (its stages).
      // A line WITHOUT one has no stage to sum — summing them prints «۰ تومان
      // پرداختی» for a fully paid purchase — so it reports the order's succeeded
      // payments instead, split across the order's lines by line share when the
      // order holds more than one product. A settled order with no ledger row at
      // all (legacy import / finance-marked) still counts as fully paid.
      const hasSchedule = it.installments.length > 0;
      // A line carrying an item-level plan whose schedule rows are missing is
      // still an installment purchase — it must not be labelled «نقدی».
      const isCash = !hasSchedule && !it.installmentPlanId;
      const lineShare = lineSum > 0 ? Number(it.lineTotalToman) / lineSum : 1;
      const orderPaidToman = receivedByOrder.get(it.orderId) ?? 0;
      const ledgerPaidToman = Math.round(orderPaidToman * lineShare);
      const settled = SETTLED_PAYMENT_STATUSES.includes(it.order.paymentStatus);
      const paidToman = hasSchedule
        ? planPaidToman
        : Math.min(
            finalLine,
            ledgerPaidToman > 0 ? ledgerPaidToman : settled ? finalLine : 0
          );

      return {
        orderItemId: it.id,
        orderId: it.orderId,
        orderNumber: it.order.orderNumber,
        paymentStatus: it.order.paymentStatus,
        orderStatus: it.order.orderStatus,
        createdAt: it.order.createdAt,
        customerName:
          it.order.customer?.user?.displayName ||
          it.order.recipientName ||
          "مشتری",
        customerPhone: it.order.customer?.user?.phone ||
          it.order.recipientPhone ||
          undefined,
        province: it.order.address?.province ?? null,
        city: it.order.address?.city ?? null,
        fullAddress: it.order.address?.fullAddress ?? null,
        postalCode: it.order.address?.postalCode ?? null,
        customerNotes: it.order.customerNotes ?? null,
        quantity: it.quantity,
        unitPriceToman: Number(it.unitPriceToman),
        grossToman: grossLine,
        discountToman: lineDiscount,
        finalToman: finalLine,
        paidToman,
        remainingToman: Math.max(0, finalLine - paidToman),
        installmentCount: it.installmentPlan?.installmentCount ?? it.installments.length,
        installmentPlanTitle: it.installmentPlan?.nameFa ?? undefined,
        paidInstallmentCount: paidStages.length,
        /** «اقساطی» = has a schedule; «نقدی» = paid in full, no schedule. */
        paymentMode: isCash ? ("cash" as const) : ("installment" as const),
        stages: it.installments.map((i) => ({
          id: i.id,
          installmentNumber: i.installmentNumber,
          amountToman: Number(i.amountToman),
          status: i.status,
          dueAt: i.dueAt,
          paidAt: i.paidAt,
          receiptImageUrl: i.payment?.receiptImageUrl ?? null,
        })),
        addons:
          it.addonLines.length > 0
            ? it.addonLines.map((a) => ({
                titleFa: a.titleFa,
                quantity: a.quantity,
                priceToman: Number(a.priceToman),
              }))
            : undefined,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        buyers: acc.buyers + 1,
        grossToman: acc.grossToman + r.grossToman,
        discountToman: acc.discountToman + r.discountToman,
        finalToman: acc.finalToman + r.finalToman,
        paidToman: acc.paidToman + r.paidToman,
        remainingToman: acc.remainingToman + r.remainingToman,
        stagesTotal: acc.stagesTotal + r.stages.length,
        stagesPaid: acc.stagesPaid + r.paidInstallmentCount,
        cashBuyers: acc.cashBuyers + (r.paymentMode === "cash" ? 1 : 0),
        cashPaidToman:
          acc.cashPaidToman + (r.paymentMode === "cash" ? r.paidToman : 0),
      }),
      {
        buyers: 0,
        grossToman: 0,
        discountToman: 0,
        finalToman: 0,
        paidToman: 0,
        remainingToman: 0,
        stagesTotal: 0,
        stagesPaid: 0,
        cashBuyers: 0,
        cashPaidToman: 0,
      }
    );

    return {
      product: {
        id: product.id,
        titleFa: product.titleFa,
        titleEn: product.titleEn ?? undefined,
        coverUrl: product.coverUrl ?? undefined,
        priceToman: Number(product.priceToman),
        publisherName: product.publisher?.nameFa,
      },
      rows,
      totals,
    };
  }

  /**
   * گزارش کش‌بک — the cashback ledger rolled up per order.
   *
   * Cashback is granted per approved money event and can be taken back when a
   * payment is refunded or an installment is un-settled. Both sides live in
   * `wallet_transactions` as type `cashback`: a `succeeded` row is money handed
   * out, a `rejected` row is a grant that was revoked (the matching `#reversal`
   * withdraw row carries the actual movement, clamped at the balance). Summing
   * both per order shows what cashback has cost and how much of it stuck.
   *
   * The wallet totals are cross-checked against the ledger on purpose:
   * `creditedToman` (Σ wallets.cashback_toman) must equal `netToman`; a gap means
   * the wallet totals and the ledger have drifted apart. Wallets are per
   * customer rather than per publisher, so those two figures are reported only
   * on an unscoped (admin) report.
   *
   * Publisher callers are scoped server-side to orders containing their own
   * products; admins see everything and may narrow with ?publisherId=.
   */
  async cashback(user: AuthUser, query: Record<string, unknown>) {
    const publisherId =
      user.publisherId && user.roles.includes("publisher")
        ? user.publisherId
        : typeof query.publisherId === "string" && query.publisherId
          ? query.publisherId
          : null;

    const where: Prisma.WalletTransactionWhereInput = {
      type: "cashback",
      ...(publisherId
        ? { relatedOrder: { items: { some: { product: { publisherId } } } } }
        : {}),
    };

    const [grantedGroups, reversedGroups, policy] = await Promise.all([
      this.prisma.walletTransaction.groupBy({
        by: ["relatedOrderId"],
        where: { ...where, status: "succeeded" },
        _sum: { amountToman: true },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.prisma.walletTransaction.groupBy({
        by: ["relatedOrderId"],
        where: { ...where, status: "rejected" },
        _sum: { amountToman: true },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.cashbackService.policy(),
    ]);

    // Roll both sides up per order. A `relatedOrderId` is always set on a
    // cashback row (the grant is written against the order that earned it).
    // A reversed grant is the SAME row flipped to `rejected`, not a new row.
    // Summing only the `succeeded` rows would therefore make a fully-refunded
    // order look like it never earned anything (and a negative net). Keeping
    // both sums lets every figure be derived from one place:
    //   ever granted = succeeded + rejected
    //   reversed     = rejected
    //   net          = succeeded
    type Rollup = {
      succeeded: bigint;
      rejected: bigint;
      grantsCount: number;
      rejectedCount: number;
      lastAt: Date;
    };
    const byOrder = new Map<string, Rollup>();
    const entryFor = (orderId: string): Rollup => {
      const existing = byOrder.get(orderId);
      if (existing) return existing;
      const fresh: Rollup = {
        succeeded: 0n,
        rejected: 0n,
        grantsCount: 0,
        rejectedCount: 0,
        lastAt: new Date(0),
      };
      byOrder.set(orderId, fresh);
      return fresh;
    };
    for (const g of grantedGroups) {
      if (!g.relatedOrderId) continue;
      const entry = entryFor(g.relatedOrderId);
      entry.succeeded += g._sum.amountToman ?? 0n;
      entry.grantsCount += g._count._all;
      const at = g._max.createdAt;
      if (at && at > entry.lastAt) entry.lastAt = at;
    }
    for (const g of reversedGroups) {
      if (!g.relatedOrderId) continue;
      const entry = entryFor(g.relatedOrderId);
      entry.rejected += g._sum.amountToman ?? 0n;
      entry.grantsCount += g._count._all;
      entry.rejectedCount += g._count._all;
      const at = g._max.createdAt;
      // A reversal flips an existing row rather than inserting one, so this is
      // the original grant time — it can never move `lastAt` backwards, but it
      // does not advance it to the moment of the reversal either.
      if (at && at > entry.lastAt) entry.lastAt = at;
    }

    const orderIds = [...byOrder.keys()];
    const orders = orderIds.length
      ? await this.prisma.order.findMany({
          where: { id: { in: orderIds } },
          select: {
            id: true,
            orderNumber: true,
            recipientName: true,
            recipientPhone: true,
            customer: {
              select: { user: { select: { displayName: true, phone: true } } },
            },
          },
        })
      : [];
    const orderById = new Map(orders.map((o) => [o.id, o]));

    const rows = orderIds
      .map((orderId) => {
        const entry = byOrder.get(orderId)!;
        const order = orderById.get(orderId);
        const grantedToman = Number(entry.succeeded + entry.rejected);
        const reversedToman = Number(entry.rejected);
        const netToman = Number(entry.succeeded);
        return {
          orderId,
          orderNumber: order?.orderNumber ?? "—",
          customerName:
            order?.customer?.user?.displayName || order?.recipientName || "مشتری",
          customerPhone:
            order?.customer?.user?.phone || order?.recipientPhone || undefined,
          grantedToman,
          reversedToman,
          netToman,
          grantsCount: entry.grantsCount,
          lastAt: entry.lastAt,
          status:
            entry.rejected === 0n
              ? ("active" as const)
              : entry.succeeded === 0n
                ? ("fully_reversed" as const)
                : ("partially_reversed" as const),
        };
      })
      .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());

    const grantedToman = rows.reduce((s, r) => s + r.grantedToman, 0);
    const reversedToman = rows.reduce((s, r) => s + r.reversedToman, 0);
    const grantedCount = rows.reduce((s, r) => s + r.grantsCount, 0);
    const reversedCount = [...byOrder.values()].reduce(
      (s, e) => s + e.rejectedCount,
      0
    );

    // Only an unscoped report may read the platform-wide wallet totals.
    let creditedToman: number | undefined;
    let walletBalanceToman: number | undefined;
    if (!publisherId) {
      const [cashbackSum, balanceSum] = await Promise.all([
        this.prisma.wallet.aggregate({ _sum: { cashbackToman: true } }),
        this.prisma.wallet.aggregate({ _sum: { balanceToman: true } }),
      ]);
      creditedToman = Number(cashbackSum._sum.cashbackToman ?? 0n);
      walletBalanceToman = Number(balanceSum._sum.balanceToman ?? 0n);
    }

    return {
      policy,
      totals: {
        grantedToman,
        grantedCount,
        reversedToman,
        reversedCount,
        netToman: grantedToman - reversedToman,
        ordersCount: rows.length,
        creditedToman,
        walletBalanceToman,
      },
      rows,
    };
  }
}
