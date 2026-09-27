import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { AuditService } from "./audit.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";

/**
 * Audit trail — read-only.
 *
 * Every sensitive mutation already writes here through `AuditService.write`
 * (orders, payments, installments, wallets, inventory, coupons, campaigns…).
 * This controller exposes the trail so finance/admin can actually READ it; the
 * write path stays internal and there is deliberately no update/delete route —
 * an audit log that can be edited is not an audit log.
 */
@Controller("v1/audit-logs")
@UseGuards(AuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** Paginated trail. Filters: action, entityKind, entityId, userId, from, to, search. */
  @Get()
  @Permissions("audit.read")
  async list(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.audit.list(query) };
  }

  @Get(":id")
  @Permissions("audit.read")
  async get(@Param("id") id: string) {
    return { success: true, data: await this.audit.get(id) };
  }
}
