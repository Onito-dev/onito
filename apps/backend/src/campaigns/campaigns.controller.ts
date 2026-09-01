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
  CreateCampaignBody,
  UpdateCampaignBody,
} from "@onito/shared-types";
import {
  createCampaignBodySchema,
  updateCampaignBodySchema,
} from "@onito/shared-types";
import { CampaignsService } from "./campaigns.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Campaigns / Kickstarter domain — Phase 5.
 * Campaigns (selling products, not donations): tiers, stretch goals, updates,
 * capacity/quota tracking, early-bird pricing, status workflow.
 *
 * Publisher isolation is enforced in the service: publishers only ever see,
 * edit or cancel their own campaigns.
 */
@Controller("v1/campaigns")
@UseGuards(AuthGuard, PermissionsGuard)
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @Permissions("campaigns.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.campaigns.list(query, user) };
  }

  @Get(":id")
  @Permissions("campaigns.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.campaigns.get(id, user) };
  }

  @Post()
  @Permissions("campaigns.create")
  async create(
    @Body(new ZodValidationPipe(createCampaignBodySchema)) body: CreateCampaignBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.campaigns.create(body, user, req.ip) };
  }

  @Patch(":id")
  @Permissions("campaigns.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateCampaignBodySchema)) body: UpdateCampaignBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.campaigns.update(id, body, user, req.ip) };
  }

  @Post(":id/publish")
  @Permissions("campaigns.publish")
  async publish(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.campaigns.publish(id, user, req.ip) };
  }

  @Delete(":id")
  @Permissions("campaigns.update")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.campaigns.remove(id, user, req.ip) };
  }
}
