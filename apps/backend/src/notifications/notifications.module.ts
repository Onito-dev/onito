import { Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";

/**
 * Notifications domain — Phase 7.
 * In-app notifications for admin (new order, failed payment, low stock) and
 * publisher (new sale, approval, settlement). In-app only — no email/SMS
 * delivery is planned (the Notification rows are consumed in the panels).
 */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
