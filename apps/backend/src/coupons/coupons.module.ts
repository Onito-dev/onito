import { Module } from "@nestjs/common";
import { CouponsController } from "./coupons.controller";
import { CouponsService } from "./coupons.service";

/**
 * Coupons domain — Phase 4.
 * Percentage / fixed-amount coupons with start/end dates, min purchase,
 * usage limits, and product/category/customer/campaign restrictions.
 * CouponsService is exported so OrdersService can apply a code server-side
 * inside the order transaction.
 */
@Module({
  controllers: [CouponsController],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}
