import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { CreateCustomerAddressBody, UpdateCustomerAddressBody, UpdateCustomerBody } from "@onito/shared-types";
import { createCustomerAddressBodySchema, updateCustomerAddressBodySchema, updateCustomerBodySchema } from "@onito/shared-types";
import { CustomersService } from "./customers.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

@Controller("v1/customers")
@UseGuards(AuthGuard, PermissionsGuard)
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get("me/addresses")
  @UseGuards(AuthGuard)
  async listMyAddresses(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.customers.listMyAddresses(user) };
  }

  @Post("me/addresses")
  @UseGuards(AuthGuard)
  async createMyAddress(
    @Body(new ZodValidationPipe(createCustomerAddressBodySchema)) body: CreateCustomerAddressBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.customers.createMyAddress(body, user, req.ip) };
  }

  @Patch("me/addresses/:addressId")
  @UseGuards(AuthGuard)
  async updateMyAddress(
    @Param("addressId") id: string,
    @Body(new ZodValidationPipe(updateCustomerAddressBodySchema)) body: UpdateCustomerAddressBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.customers.updateMyAddress(id, body, user, req.ip) };
  }

  @Delete("me/addresses/:addressId")
  @UseGuards(AuthGuard)
  async deleteMyAddress(@Param("addressId") id: string, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest) {
    return { success: true, data: await this.customers.deleteMyAddress(id, user, req.ip) };
  }

  @Get()
  @Permissions("customers.read", "orders.read")
  async list(@Query() query: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.customers.list(query, user) };
  }

  @Get(":id")
  @Permissions("customers.read", "orders.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.customers.get(id, user) };
  }

  @Post(":id/addresses")
  @Permissions("customers.update", "orders.update")
  async createAddress(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createCustomerAddressBodySchema)) body: CreateCustomerAddressBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.customers.createAddress(id, body, user, req.ip) };
  }

  @Patch(":id/addresses/:addressId")
  @Permissions("customers.update", "orders.update")
  async updateAddress(
    @Param("id") id: string,
    @Param("addressId") addressId: string,
    @Body(new ZodValidationPipe(updateCustomerAddressBodySchema)) body: UpdateCustomerAddressBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.customers.updateAddress(id, addressId, body, user, req.ip) };
  }

  @Patch(":id")
  @Permissions("customers.update", "orders.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateCustomerBodySchema)) body: UpdateCustomerBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.customers.update(id, body, user, req.ip) };
  }
}