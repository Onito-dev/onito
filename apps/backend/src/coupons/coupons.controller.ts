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
import type {
  CreateCouponBody,
  UpdateCouponBody,
  ValidateCouponBody,
} from "@onito/shared-types";
import {
  createCouponBodySchema,
  updateCouponBodySchema,
  validateCouponBodySchema,
} from "@onito/shared-types";
import { CouponsService } from "./coupons.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Coupons domain — Phase 4.
 * Percentage / fixed-amount coupons with start/end dates, min purchase,
 * usage limits, and product/category/customer/campaign restrictions.
 * Application happens server-side at order time (see CouponsService.applyToOrder).
 */
@Controller("v1/coupons")
@UseGuards(AuthGuard, PermissionsGuard)
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @Permissions("coupons.read")
  async list(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.coupons.list(query) };
  }

  /**
   * Customer-facing pre-check: validates a code against the customer's cart
   * and returns the server-computed discount without consuming usage.
   * Declared before :id so the literal path wins.
   */
  @Post("validate")
  @UseGuards(AuthGuard)
  async validate(
    @Body(new ZodValidationPipe(validateCouponBodySchema)) body: ValidateCouponBody,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.coupons.validateForCustomer(body, user),
    };
  }

  @Get(":id")
  @Permissions("coupons.read")
  async get(@Param("id") id: string) {
    return { success: true, data: await this.coupons.get(id) };
  }

  @Post()
  @Permissions("coupons.create")
  async create(
    @Body(new ZodValidationPipe(createCouponBodySchema)) body: CreateCouponBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.coupons.create(body, user, req.ip) };
  }

  @Patch(":id")
  @Permissions("coupons.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateCouponBodySchema)) body: UpdateCouponBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.coupons.update(id, body, user, req.ip) };
  }

  @Delete(":id")
  @Permissions("coupons.delete")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.coupons.remove(id, user, req.ip) };
  }
}
