import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { SettlementsService } from "./settlements.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

/**
 * `/v1/settlements` — READ-ONLY.
 *
 * There is no publisher payout in this business: the customer transfers
 * card-to-card straight to the PUBLISHER's own card and the publisher confirms
 * the receipt (see `OrdersService.verifyReceipt`, which scopes an approving
 * publisher to orders containing their own products). The platform never holds
 * the publisher's money, so "create a settlement / approve it / mark it paid"
 * would be inventing a process nobody performs.
 *
 * The old `POST /settlements` + `PATCH /settlements/:id/status` routes were
 * removed for exactly that reason. The table and these read routes stay so
 * historical rows remain queryable by finance; nothing writes here anymore.
 */
@Controller("v1/settlements")
@UseGuards(AuthGuard, PermissionsGuard)
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get()
  @Permissions("settlements.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.settlements.list(query, user) };
  }

  @Get(":id")
  @Permissions("settlements.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.settlements.get(id, user) };
  }
}
