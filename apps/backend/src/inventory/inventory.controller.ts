import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AdjustInventoryBody, BulkAdjustInventoryBody } from "@onito/shared-types";
import { adjustInventoryBodySchema, bulkAdjustInventoryBodySchema } from "@onito/shared-types";
import { InventoryService } from "./inventory.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Inventory domain — Phase 3/4.
 * Current/reserved/available stock per product, inventory transactions
 * (added, removed, reserved, released, manual adjustment), low-stock
 * warnings. Adjustments never let stock go negative.
 */
@Controller("v1/inventory")
@UseGuards(AuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Permissions("inventory.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.inventory.list(query, user) };
  }

  /** Transactions feed — declared before :productId so the route resolves statically. */
  @Get("transactions")
  @Permissions("inventory.read")
  async transactions(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.inventory.transactions(query, user) };
  }

  @Get(":productId")
  @Permissions("inventory.read")
  async get(
    @Param("productId") productId: string,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.inventory.get(productId, user) };
  }

  @Post("bulk-adjust")
  @Permissions("inventory.adjust")
  async bulkAdjust(
    @Body(new ZodValidationPipe(bulkAdjustInventoryBodySchema)) body: BulkAdjustInventoryBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.inventory.bulkAdjust(body, user, req.ip) };
  }

  @Post(":productId/adjust")
  @Permissions("inventory.adjust")
  async adjust(
    @Param("productId") productId: string,
    @Body(new ZodValidationPipe(adjustInventoryBodySchema)) body: AdjustInventoryBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.inventory.adjust(productId, body, user, req.ip) };
  }
}
