import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { PaymentsController } from "./payments.controller";
import { PaymentsService } from "./payments.service";

/**
 * Payments domain — Phase 4.
 * Payment records per order (gateway / wallet / card-to-card), verification by
 * finance, refunds. Card-to-card always requires an uploaded receipt image.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}
