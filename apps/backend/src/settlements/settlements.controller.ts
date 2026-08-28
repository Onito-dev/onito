import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { SettlementsService } from "./settlements.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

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
