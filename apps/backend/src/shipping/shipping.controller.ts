import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import type {
  CreateShippingMethodBody,
  CreateShipmentBody,
  UpdateShipmentBody,
  UpdateShippingMethodBody,
} from "@onito/shared-types";
import {
  createShippingMethodBodySchema,
  createShipmentBodySchema,
  updateShipmentBodySchema,
  updateShippingMethodBodySchema,
} from "@onito/shared-types";
import { ShippingService } from "./shipping.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Shipping domain — Phase 4.
 * Shipping methods (name/carrier/cost), shipments with tracking numbers and
 * status progression (pending → shipped → in_transit → delivered), synced
 * onto the parent order. Shipments are created automatically at order time.
 */
@Controller("v1/shipping")
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  // ── Methods (admin CRUD) ────────────────────────────────────────────

  @Get("methods")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.read")
  async listMethods(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.shipping.listMethods(query) };
  }

  /** Public checkout list — no auth. Declared before `methods/:id` so the route resolves. */
  @Get("methods/public")
  async publicMethods(
    @Query(new ZodValidationPipe(z.object({ productId: z.string().uuid().optional() }))) query: { productId?: string },
  ) {
    return { success: true, data: await this.shipping.publicMethods(query.productId) };
  }

  @Get("methods/:id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.read")
  async getMethod(@Param("id") id: string) {
    return { success: true, data: await this.shipping.getMethod(id) };
  }

  @Post("methods")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.create")
  async createMethod(
    @Body(new ZodValidationPipe(createShippingMethodBodySchema)) body: CreateShippingMethodBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.shipping.createMethod(body, user, req.ip) };
  }

  @Patch("methods/:id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.update")
  async updateMethod(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateShippingMethodBodySchema)) body: UpdateShippingMethodBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.shipping.updateMethod(id, body, user, req.ip) };
  }

  @Delete("methods/:id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.delete")
  async removeMethod(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.shipping.removeMethod(id, user, req.ip) };
  }

  // ── Shipments ───────────────────────────────────────────────────────

  @Post("shipments")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.update", "orders.update")
  async createShipment(
    @Body(new ZodValidationPipe(createShipmentBodySchema)) body: CreateShipmentBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.shipping.createShipment(body, user, req.ip) };
  }

  @Get("shipments")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.read")
  async listShipments(@Query() query: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.shipping.listShipments(query, user) };
  }

  @Get("shipments/:id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.read")
  async getShipment(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.shipping.getShipment(id, user) };
  }

  @Patch("shipments/:id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("shipping.update", "orders.update")
  async updateShipment(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateShipmentBodySchema)) body: UpdateShipmentBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.shipping.updateShipment(id, body, user, req.ip) };
  }
}
