import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { WalletCreditBody, WalletDebitBody } from "@onito/shared-types";
import { walletCreditBodySchema, walletDebitBodySchema } from "@onito/shared-types";
import { WalletService } from "./wallet.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Customer wallets.
 *
 * - `GET /v1/wallet/me` — the caller's own balance + ledger (authenticated
 *   customer). This is what the storefront renders; there is NO customer-facing
 *   deposit endpoint by design.
 * - `POST /v1/wallet/credit` — admin/finance adds money to a customer's wallet
 *   (`payments.verify`; publisher accounts are rejected inside the service).
 * - `POST /v1/wallet/debit` — admin/finance removes money from a customer's
 *   wallet (`payments.verify`; refuses to overdraw the balance).
 */
@Controller("v1/wallet")
@UseGuards(AuthGuard, PermissionsGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get("me")
  async mine(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.wallet.mine(user) };
  }

  /** Panel: one customer's wallet (finance/admin only; publishers rejected). */
  @Get(":customerId")
  @Permissions("payments.read")
  async byCustomer(
    @Param("customerId") customerId: string,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.wallet.byCustomer(customerId, user) };
  }

  @Post("credit")
  @Permissions("payments.verify")
  async credit(
    @Body(new ZodValidationPipe(walletCreditBodySchema)) body: WalletCreditBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.wallet.credit(body, user, req.ip) };
  }

  @Post("debit")
  @Permissions("payments.verify")
  async debit(
    @Body(new ZodValidationPipe(walletDebitBodySchema)) body: WalletDebitBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.wallet.debit(body, user, req.ip) };
  }
}
