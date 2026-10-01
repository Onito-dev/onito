import { Module } from "@nestjs/common";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { CashbackModule } from "../cashback/cashback.module";

/** Public storefront catalog (products / publishers / campaigns). */
@Module({
  imports: [CashbackModule],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
