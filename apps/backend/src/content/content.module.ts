import { Module } from "@nestjs/common";
import { ContentController } from "./content.controller";
import { ContentService } from "./content.service";
import { StorefrontMaintenanceController } from "./storefront-maintenance.controller";

/**
 * Content domain — the CMS half of the admin panel: blog posts, standalone
 * pages, FAQ entries, banners and JSON settings, all behind `content.*`.
 */
@Module({
  controllers: [ContentController, StorefrontMaintenanceController],
  providers: [ContentService],
  exports: [ContentService],
})
export class ContentModule {}
