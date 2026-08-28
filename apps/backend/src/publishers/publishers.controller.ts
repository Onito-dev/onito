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
import type { CreatePublisherBody, UpdatePublisherBody } from "@onito/shared-types";
import {
  createPublisherBodySchema,
  updatePublisherBodySchema,
} from "@onito/shared-types";
import { PublishersService } from "./publishers.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

@Controller("v1/publishers")
@UseGuards(AuthGuard, PermissionsGuard)
export class PublishersController {
  constructor(private readonly publishers: PublishersService) {}

  @Get()
  @Permissions("publishers.read")
  async list(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.publishers.list(query) };
  }

  @Get(":id")
  @Permissions("publishers.read")
  async get(@Param("id") id: string) {
    return { success: true, data: await this.publishers.get(id) };
  }

  @Post()
  @Permissions("publishers.create")
  async create(
    @Body(new ZodValidationPipe(createPublisherBodySchema)) body: CreatePublisherBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.publishers.create(body, user, req.ip) };
  }

  @Patch(":id")
  @Permissions("publishers.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updatePublisherBodySchema)) body: UpdatePublisherBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.publishers.update(id, body, user, req.ip) };
  }
}