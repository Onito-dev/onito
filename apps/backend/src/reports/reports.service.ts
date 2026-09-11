import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

const PAID_ORDER_STATUSES = ["paid", "verified_paid", "partially_paid"];

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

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
   * Sales aggregated per product across PAID orders — "how many Catan boxes
   * were bought in total, and how many of those orders had an addon".
   * Publisher-scoped: a publisher only ever sees their own products.
   */
  async productSales(user: AuthUser, query: Record<string, unknown>) {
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

    const paidOrders: Prisma.OrderWhereInput = {
      paymentStatus: { in: PAID_ORDER_STATUSES },
      orderStatus: { notIn: ["cancelled", "refunded"] },
    };
    if (targetProductId) {
      paidOrders.items = {
        some: {
          productId: targetProductId,
          ...(publisherId ? { product: { publisherId } } : {}),
        },
      };
    } else if (publisherId) {
      paidOrders.items = { some: { product: { publisherId } } };
    }

    // 1) Per-product unit + revenue sums over the paid order items.
    const groups = await this.prisma.orderItem.groupBy({
      by: ["productId"],
      where: { order: paidOrders },
      _sum: { quantity: true, lineTotalToman: true },
    });

    // 2) Distinct (product, order) pairs → real orders-count per product.
    const pairs = await this.prisma.orderItem.findMany({
      where: { order: paidOrders },
      select: { productId: true, orderId: true },
      distinct: ["productId", "orderId"],
    });
    const addonPairs = await this.prisma.orderItem.findMany({
      where: { order: paidOrders, hasAddons: true },
      select: { productId: true, orderId: true },
      distinct: ["productId", "orderId"],
    });

    // 3) Addon units + revenue per product (from purchased addon lines).
    const paidItemsWithOrders = await this.prisma.orderItem.findMany({
      where: { order: paidOrders },
      select: {
        productId: true,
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
            customer: {
              select: {
                user: { select: { displayName: true, phone: true } },
              },
            },
            address: {
              select: { province: true, city: true, postalCode: true, fullAddress: true },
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
    const customerOrdersByProduct = new Map<string, any[]>();

    for (const item of paidItemsWithOrders) {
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
      const ordersList = customerOrdersByProduct.get(item.productId) ?? [];
      const custName =
        item.order.customer?.user?.displayName ||
        item.order.recipientName ||
        "مشتری";
      const custPhone =
        item.order.customer?.user?.phone ||
        item.order.recipientPhone ||
        undefined;

      ordersList.push({
        orderId: item.order.id,
        orderNumber: item.order.orderNumber,
        customerName: custName,
        customerPhone: custPhone,
        province: item.order.address?.province || null,
        city: item.order.address?.city || null,
        postalCode: item.order.address?.postalCode || null,
        fullAddress: item.order.address?.fullAddress || null,
        customerNotes: item.order.customerNotes || null,
        createdAt: item.order.createdAt,
        quantity: item.quantity,
        lineTotalToman: Number(item.lineTotalToman),
        orderStatus: item.order.orderStatus,
        paymentStatus: item.order.paymentStatus,
        addons: item.addonLines.map((l) => ({
          titleFa: l.titleFa,
          quantity: l.quantity,
          priceToman: Number(l.priceToman),
        })),
      });
      customerOrdersByProduct.set(item.productId, ordersList);
    }

    const ordersCountByProduct = new Map<string, number>();
    for (const p of pairs) {
      ordersCountByProduct.set(p.productId, (ordersCountByProduct.get(p.productId) ?? 0) + 1);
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
            ...(publisherId ? { publisherId } : {}),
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

    const rows = productIds
      .map((productId) => {
        const product = productById.get(productId);
        if (!product) return null;
        const g = groups.find((x) => x.productId === productId);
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
          ordersCount: ordersCountByProduct.get(productId) ?? 0,
          ordersWithAddons: addonOrdersCountByProduct.get(productId) ?? 0,
          addonsQuantity: addon?.quantity ?? 0,
          salesToman: Number(g?._sum.lineTotalToman ?? 0n),
          addonsSalesToman: Number(addon?.total ?? 0n),
          addonsBreakdown,
          customerOrders: customerOrdersByProduct.get(productId) ?? [],
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.totalQuantity - a.totalQuantity);

    const totals = rows.reduce(
      (acc, r) => ({
        totalQuantity: acc.totalQuantity + r.totalQuantity,
        ordersCount: acc.ordersCount + r.ordersCount,
        salesToman: acc.salesToman + r.salesToman,
        addonsQuantity: acc.addonsQuantity + r.addonsQuantity,
        addonsSalesToman: acc.addonsSalesToman + r.addonsSalesToman,
      }),
      { totalQuantity: 0, ordersCount: 0, salesToman: 0, addonsQuantity: 0, addonsSalesToman: 0 }
    );

    return { rows, totals };
  }

  private async publisherDashboard(publisherId: string) {
    const ownProducts: Prisma.OrderWhereInput = {
      items: { some: { product: { publisherId } } },
    };

    const [
      activeProducts,
      ordersCount,
      sales,
      pendingReceipts,
      unsettled,
      activeCampaigns,
      outOfStock,
    ] = await Promise.all([
      this.prisma.product.count({ where: { publisherId, status: "active" } }),
      this.prisma.order.count({ where: ownProducts }),
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { ...ownProducts, paymentStatus: { in: PAID_ORDER_STATUSES } },
      }),
      this.prisma.payment.count({
        where: {
          status: { in: ["pending", "under_review"] },
          order: { items: { some: { product: { publisherId } } } },
        },
      }),
      this.prisma.settlement.aggregate({
        _sum: { publisherShareToman: true },
        where: { publisherId, status: { notIn: ["paid", "cancelled"] } },
      }),
      this.prisma.campaign.count({ where: { publisherId, status: "active" } }),
      this.prisma.inventory.count({
        where: { product: { publisherId }, currentStock: { lte: 0 } },
      }),
    ]);

    return {
      activeProducts,
      ordersCount,
      salesTotalToman: Number(sales._sum.finalPayableToman ?? 0),
      pendingReceipts,
      unsettledAmountToman: Number(unsettled._sum.publisherShareToman ?? 0),
      activeCampaigns,
      outOfStockProducts: outOfStock,
    };
  }

  private async globalDashboard() {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalSales,
      todaySales,
      monthSales,
      ordersCount,
      newOrdersCount,
      paymentsSucceeded,
      paymentsFailed,
      customersCount,
      activeProducts,
      outOfStockProducts,
      lowStockProducts,
      activeCampaigns,
      kickstarterSales,
      publishersCount,
      unsettled,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { paymentStatus: { in: PAID_ORDER_STATUSES } },
      }),
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { paymentStatus: { in: PAID_ORDER_STATUSES }, createdAt: { gte: startOfDay } },
      }),
      this.prisma.order.aggregate({
        _sum: { finalPayableToman: true },
        where: { paymentStatus: { in: PAID_ORDER_STATUSES }, createdAt: { gte: startOfMonth } },
      }),
      this.prisma.order.count(),
      this.prisma.order.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.payment.count({ where: { status: "succeeded" } }),
      this.prisma.payment.count({ where: { status: { in: ["failed", "rejected"] } } }),
      this.prisma.customer.count(),
      this.prisma.product.count({ where: { status: "active" } }),
      this.prisma.inventory.count({ where: { currentStock: { lte: 0 } } }),
      this.prisma.inventory.count({
        where: {
          AND: [
            { currentStock: { gt: 0 } },
            { currentStock: { lte: this.prisma.inventory.fields.minimumStock } },
          ],
        },
      }),
      this.prisma.campaign.count({ where: { status: "active" } }),
      this.prisma.campaign.aggregate({ _sum: { raisedToman: true } }),
      this.prisma.publisher.count(),
      this.prisma.settlement.aggregate({
        _sum: { publisherShareToman: true },
        where: { status: { notIn: ["paid", "cancelled"] } },
      }),
    ]);

    return {
      salesTodayToman: Number(todaySales._sum.finalPayableToman ?? 0),
      salesMonthToman: Number(monthSales._sum.finalPayableToman ?? 0),
      salesTotalToman: Number(totalSales._sum.finalPayableToman ?? 0),
      ordersCount,
      newOrdersCount,
      paymentsSucceeded,
      paymentsFailed,
      customersCount,
      activeProducts,
      outOfStockProducts,
      lowStockProducts,
      activeCampaigns,
      kickstarterSalesToman: Number(kickstarterSales._sum.raisedToman ?? 0),
      publishersCount,
      unsettledAmountToman: Number(unsettled._sum.publisherShareToman ?? 0),
    };
  }
}
