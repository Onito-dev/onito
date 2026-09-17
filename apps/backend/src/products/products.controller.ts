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
  CreateProductBody,
  UpdateProductBody,
} from "@onito/shared-types";
import {
  createProductBodySchema,
  updateProductBodySchema,
} from "@onito/shared-types";
import { ProductsService } from "./products.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

@Controller("v1/products")
@UseGuards(AuthGuard, PermissionsGuard)
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Permissions("products.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.products.list(query, user) };
  }

  @Get(":id")
  @Permissions("products.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.products.get(id, user) };
  }

  @Post()
  @Permissions("products.create")
  async create(
    @Body(new ZodValidationPipe(createProductBodySchema)) body: CreateProductBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.products.create(body, user, req.ip) };
  }

  @Patch(":id")
  @Permissions("products.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateProductBodySchema)) body: UpdateProductBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.products.update(id, body, user, req.ip) };
  }

  @Delete(":id")
  @Permissions("products.delete")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.products.remove(id, user, req.ip) };
  }
}