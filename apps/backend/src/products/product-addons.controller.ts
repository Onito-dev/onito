import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { SaveProductAddonBody } from "@onito/shared-types";
import { saveProductAddonBodySchema } from "@onito/shared-types";
import { ProductsService } from "./products.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Product addons (افزونه‌ها) — purchasable extras per product such as
 * expansions, playmats or sleeves bundles. Managed by admin and by the
 * owning publisher; selected by customers at checkout and stored on the
 * order item as ordered_item_addons.
 */
@Controller("v1/products/:productId/addons")
@UseGuards(AuthGuard, PermissionsGuard)
export class ProductAddonsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Permissions("products.read")
  async list(
    @Param("productId") productId: string,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.products.listAddons(productId, user),
    };
  }

  @Post()
  @Permissions("products.update")
  async create(
    @Param("productId") productId: string,
    @Body(new ZodValidationPipe(saveProductAddonBodySchema)) body: SaveProductAddonBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.products.createAddon(productId, body, user, req.ip),
    };
  }

  @Put(":addonId")
  @Permissions("products.update")
  async update(
    @Param("productId") productId: string,
    @Param("addonId") addonId: string,
    @Body(new ZodValidationPipe(saveProductAddonBodySchema)) body: SaveProductAddonBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.products.updateAddon(productId, addonId, body, user, req.ip),
    };
  }

  @Delete(":addonId")
  @Permissions("products.update")
  async remove(
    @Param("productId") productId: string,
    @Param("addonId") addonId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.products.removeAddon(productId, addonId, user, req.ip),
    };
  }
}
