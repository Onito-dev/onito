import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { ShippingController } from "./shipping.controller";
import { ShippingService } from "./shipping.service";

/**
 * Shipping domain — Phase 4.
 * Shipping methods/zones/costs, free-shipping rules, shipment records with
 * tracking numbers and status progression.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [ShippingController],
  providers: [ShippingService],
  exports: [ShippingService],
})
export class ShippingModule {}
