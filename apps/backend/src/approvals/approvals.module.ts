import { Module } from "@nestjs/common";
import { ApprovalsController } from "./approvals.controller";
import { ApprovalsService } from "./approvals.service";
import { ProductsModule } from "../products/products.module";
import { CampaignsModule } from "../campaigns/campaigns.module";
import { PublishersModule } from "../publishers/publishers.module";

/**
 * Approvals domain — an approved `approval_requests` row is APPLIED by calling
 * the owning service (products/campaigns/publishers), so this module imports
 * those three and reuses their validation, isolation and audit instead of
 * re-implementing a second write path.
 */
@Module({
  imports: [ProductsModule, CampaignsModule, PublishersModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
})
export class ApprovalsModule {}
