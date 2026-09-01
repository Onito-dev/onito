import { Module } from "@nestjs/common";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";
import { InstallmentsModule } from "../installments/installments.module";
import { CouponsModule } from "../coupons/coupons.module";
import { ShippingModule } from "../shipping/shipping.module";
import { NotificationsModule } from "../notifications/notifications.module";

/**
 * Orders domain — read paths live here now (admin/publisher lists with
 * publisher isolation). The write lifecycle (create from cart, receipts,
 * refunds, timeline) lands in Phase 4. InstallmentsModule and CouponsModule
 * are imported so order creation can generate per-line installments and
 * validate/apply a coupon server-side; ShippingModule provides the
 * order-time shipment creation + server-side shipping fee.
 */
@Module({
  imports: [InstallmentsModule, CouponsModule, ShippingModule, NotificationsModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}