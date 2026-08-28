import { Controller, Get, Post, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FastifyRequest } from "fastify";
import { ImportExportService } from "./import-export.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

@Controller("v1/import-export")
@UseGuards(AuthGuard, PermissionsGuard)
export class ImportExportController {
  constructor(private readonly service: ImportExportService) {}

  @Get("products.csv")
  @Permissions("products.read")
  async exportProducts(@Req() req: FastifyRequest) {
    const csv = await this.service.exportProducts();
    (req.raw as any).res?.setHeader?.("Content-Type", "text/csv; charset=utf-8");
    return { success: true, data: csv };
  }

  @Post("products.csv")
  @Permissions("products.create")
  async importProducts(@Req() req: FastifyRequest, @CurrentUser() user: AuthUser) {
    const body = req.body as { csv?: string };
    return { success: true, data: await this.service.importProducts(body?.csv ?? "", user, req.ip) };
  }
}
