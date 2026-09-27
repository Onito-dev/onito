import { Module } from "@nestjs/common";
import { ContentController } from "./content.controller";
import { ContentService } from "./content.service";

/**
 * Content domain — the CMS half of the admin panel: blog posts, standalone
 * pages, FAQ entries, banners and JSON settings, all behind `content.*`.
 */
@Module({
  controllers: [ContentController],
  providers: [ContentService],
  exports: [ContentService],
})
export class ContentModule {}
