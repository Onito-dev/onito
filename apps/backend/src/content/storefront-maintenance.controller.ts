import { Controller, Get, Header, UseGuards } from "@nestjs/common";
import { RouteConfig } from "@nestjs/platform-fastify";
import { AuthUser, CurrentUser } from "../common/decorators/current-user.decorator";
import { OptionalAuthGuard } from "../common/guards/optional-auth.guard";
import { ContentService } from "./content.service";

@Controller("v1/storefront-maintenance")
export class StorefrontMaintenanceController {
  constructor(private readonly content: ContentService) {}

  @Get("access")
  @Header("Cache-Control", "private, no-store")
  // Keep storefront access checks in their own rate-limit bucket.
  @RouteConfig({ rateLimit: {} })
  @UseGuards(OptionalAuthGuard)
  async access(@CurrentUser() user?: AuthUser) {
    return { success: true, data: await this.content.storefrontMaintenanceAccess(user) };
  }
}
