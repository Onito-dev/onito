import { Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { NotificationsService } from "./notifications.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

/**
 * Notifications domain — Phase 7.
 * In-app notifications per user (customers, publisher members, staff).
 * Every authenticated user only ever sees their own notifications — no extra
 * permission slug needed. Notifications are created by the order/payment/
 * installment/shipping flows via NotificationsService.notifyForOrder.
 */
@Controller("v1/notifications")
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@Query() query: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.notifications.list(query, user) };
  }

  @Get("unread-count")
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.notifications.unreadCount(user) };
  }

  @Post("read-all")
  async markAllRead(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.notifications.markAllRead(user) };
  }

  @Post(":id/read")
  async markRead(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.notifications.markRead(id, user) };
  }
}
