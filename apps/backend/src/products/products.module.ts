import { Module } from "@nestjs/common";
import { ProductsController } from "./products.controller";
import { ProductAddonsController } from "./product-addons.controller";
import { ProductsService } from "./products.service";
import { ProductAiController, ProductAiAdminGuard } from "./product-ai.controller";
import { ProductAiService } from "./product-ai.service";
import { ProductAiRemoteService } from "./product-ai-remote.service";
import { UploadsModule } from "../uploads/uploads.module";

@Module({
  imports: [UploadsModule],
  controllers: [ProductsController, ProductAddonsController, ProductAiController],
  providers: [ProductsService, ProductAiService, ProductAiRemoteService, ProductAiAdminGuard],
  exports: [ProductsService, ProductAiService],
})
export class ProductsModule {}
