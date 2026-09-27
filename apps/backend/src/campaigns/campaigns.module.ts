import { Module } from "@nestjs/common";
import { CampaignsController } from "./campaigns.controller";
import { CampaignsService } from "./campaigns.service";

/**
 * Campaigns / Kickstarter domain — Phase 5.
 * Campaigns (selling products, not donations): tiers, stretch goals, updates,
 * capacity/quota tracking, early-bird pricing, status workflow.
 */
@Module({
  controllers: [CampaignsController],
  providers: [CampaignsService],
  // Exported so publisher change-approvals can apply an approved campaign edit.
  exports: [CampaignsService],
})
export class CampaignsModule {}
