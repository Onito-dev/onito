import { Body, Controller, Get, Param, Patch, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { WalletService } from "./wallet.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

@Controller("v1/wallet")
@UseGuards(AuthGuard, PermissionsGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get("me")
  async mine(@CurrentUser() user: AuthUser) { return { success: true, data: await this.wallet.mine(user) }; }

  @Patch("customers/:customerId")
  @Permissions("wallet.adjust")
  async adjust(@Param("customerId") customerId: string, @Body() body: { amountToman: number; type?: "deposit" | "withdraw" | "cashback"; titleFa?: string }, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest) {
    return { success: true, data: await this.wallet.adjust(customerId, body, user, req.ip) };
  }
}
