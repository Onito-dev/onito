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
import type { CreateApprovalBody, ReviewApprovalBody } from "@onito/shared-types";
import { createApprovalBodySchema, reviewApprovalBodySchema } from "@onito/shared-types";
import { ApprovalsService } from "./approvals.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * `/v1/approvals` — publisher changes awaiting review.
 *
 * Reading needs `approvals.read` (a publisher only ever sees its own rows, which
 * the service enforces); deciding needs `approvals.review`; withdrawing is the
 * requester's own action and needs no staff permission.
 */
@Controller("v1/approvals")
@UseGuards(AuthGuard, PermissionsGuard)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  @Permissions("approvals.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.approvals.list(query, user) };
  }

  /** Publishers submit here; the service scopes the target to their own entities. */
  @Post()
  @UseGuards(AuthGuard)
  async create(
    @Body(new ZodValidationPipe(createApprovalBodySchema)) body: CreateApprovalBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.approvals.create(body, user, req.ip) };
  }

  @Get(":id")
  @Permissions("approvals.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.approvals.get(id, user) };
  }

  /** Approve applies the stored changes through the owning service; reject does not. */
  @Patch(":id/review")
  @Permissions("approvals.review")
  async review(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(reviewApprovalBodySchema)) body: ReviewApprovalBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.approvals.review(id, body, user, req.ip) };
  }

  @Patch(":id/withdraw")
  @UseGuards(AuthGuard)
  async withdraw(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.approvals.withdraw(id, user, req.ip) };
  }
}
