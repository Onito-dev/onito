import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { PaymentsService } from "./payments.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

/**
 * Payments domain — Phase 4.
 * Payment records per order (gateway / wallet / card-to-card), verification by
 * finance, refunds. Card-to-card always requires an uploaded receipt image.
 *
 * Publisher isolation is enforced in the service: publishers only see payments
 * for orders that contain their own products.
 */
@Controller("v1/payments")
@UseGuards(AuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @Permissions("payments.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.payments.list(query, user) };
  }

  @Get(":id")
  @Permissions("payments.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.payments.get(id, user) };
  }

  @Post(":id/refund")
  @Permissions("orders.refund")
  async refund(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.payments.refund(id, user, req.ip) };
  }
}
