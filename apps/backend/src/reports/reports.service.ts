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