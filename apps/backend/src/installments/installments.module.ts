import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { InstallmentsController } from "./installments.controller";
import { InstallmentsService } from "./installments.service";

/**
 * Installments domain — Phase 5.
 * Per-order-item payment plans (full / 2 / 3 / custom), payment_installments
 * creation from the plan (used by the orders domain), due-date tracking,
 * overdue detection, pay + verify. InstallmentsService is exported so
 * OrdersService can generate installments inside the order transaction.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [InstallmentsController],
  providers: [InstallmentsService],
  exports: [InstallmentsService],
})
export class InstallmentsModule {}
