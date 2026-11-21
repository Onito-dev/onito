import { Module } from "@nestjs/common";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { CashbackModule } from "../cashback/cashback.module";
import { DigipayModule } from "../digipay/digipay.module";
import { TorobPayModule } from "../torob-pay/torob-pay.module";

/** Public storefront catalog (products / publishers / campaigns). */
@Module({
  imports: [CashbackModule, DigipayModule, TorobPayModule],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
