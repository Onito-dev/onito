import {
  Body,
  Controller,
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
  PayInstallmentBody,
  VerifyReceiptBody,
  UpdateInstallmentBody,
} from "@onito/shared-types";
import {
  payInstallmentBodySchema,
  verifyReceiptBodySchema,
  updateInstallmentBodySchema,
} from "@onito/shared-types";
import { InstallmentsService } from "./installments.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Installments domain — Phase 5.
 * Per-order-item payment plans: payment_installments are created from the plan
 * at order time, customers pay each stage with a card-to-card receipt, finance
 * (or the publisher of the order's products) verifies, overdue is detected
 * lazily. Isolation is enforced in the service: customers see only their own,
 * publishers only orders with their products.
 */
@Controller("v1/installments")
@UseGuards(AuthGuard, PermissionsGuard)
export class InstallmentsController {
  constructor(private readonly installments: InstallmentsService) {}

  @Get()
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.installments.list(query, user) };
  }

  /** Overdue queue — declared before :id so the route resolves statically. */
  @Get("overdue")
  async overdue(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.installments.overdue(query, user) };
  }

  @Get(":id")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.installments.get(id, user) };
  }

  /** Customer: pay an installment by uploading a card-to-card receipt. */
  @Post(":id/pay")
  async pay(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(payInstallmentBodySchema)) body: PayInstallmentBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.installments.pay(id, body, user, req.ip) };
  }

  /** Finance / publisher: approve or reject an installment receipt. */
  @Post(":id/verify")
  @Permissions("payments.verify")
  async verify(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(verifyReceiptBodySchema)) body: VerifyReceiptBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.installments.verify(id, body, user, req.ip) };
  }

  /** Finance / publisher: edit amount or due date, or mark an installment paid manually. */
  @Patch(":id")
  @Permissions("payments.verify")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateInstallmentBodySchema)) body: UpdateInstallmentBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.installments.update(id, body, user, req.ip) };
  }
}
