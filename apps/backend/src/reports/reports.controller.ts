import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ReportsService } from "./reports.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

@Controller("v1/reports")
@UseGuards(AuthGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("dashboard")
  @Permissions("dashboard.read")
  async dashboard(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.reports.dashboard(user) };
  }

  /**
   * مجموع خرید به تفکیک محصول — total purchased units per product across paid
   * orders, with addon breakdown. Publisher callers are scoped to their own
   * products server-side; admins may filter with ?publisherId=.
   */
  @Get("product-sales")
  @Permissions("reports.read")
  async productSales(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.reports.productSales(user, query),
    };
  }

  /**
   * گزارش اقساط یک محصول — buyer-by-buyer installment ledger for one product:
   * price, discount, final total, paid-vs-pending installment chips.
   * Publisher callers are scoped to their own products server-side.
   */
  @Get("product-installments")
  @Permissions("reports.read")
  async productInstallments(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.reports.productInstallments(user, query),
    };
  }

  /**
   * گزارش کش‌بک — cashback granted, taken back and still standing, per order.
   * Publisher callers are scoped server-side to their own products.
   */
  @Get("cashback")
  @Permissions("reports.read")
  async cashback(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.reports.cashback(user, query) };
  }
}
