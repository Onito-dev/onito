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
  CreatePublisherBody,
  UpdatePublisherBody,
  UpdatePublisherCredentialsBody,
} from "@onito/shared-types";
import {
  createPublisherBodySchema,
  updatePublisherBodySchema,
  updatePublisherCredentialsSchema,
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

  @Get(":id/credentials")
  @Permissions("publishers.read")
  async getCredentials(@Param("id") id: string) {
    return { success: true, data: await this.publishers.getCredentials(id) };
  }

  @Patch(":id/credentials")
  @Permissions("publishers.update")
  async updateCredentials(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updatePublisherCredentialsSchema))
    body: UpdatePublisherCredentialsBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.publishers.updateCredentials(id, body, user, req.ip),
    };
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

  @Delete(":id")
  @Permissions("publishers.update")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.publishers.remove(id, user, req.ip) };
  }
}