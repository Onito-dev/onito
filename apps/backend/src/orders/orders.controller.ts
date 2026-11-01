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
  CreateOrderBody,
  CreateOrderCustomerBody,
  CreateOrderOnBehalfBody,
  UploadReceiptBody,
  VerifyReceiptBody,
  AddOrderExtraBody,
  AddOrderItemBody,
  AddOrderNoteBody,
  UpdateOrderBody,
  UpdateOrderItemBody,
  UpdateOrderStatusBody,
} from "@onito/shared-types";
import {
  createOrderBodySchema,
  createOrderCustomerBodySchema,
  createOrderOnBehalfBodySchema,
  uploadReceiptBodySchema,
  verifyReceiptBodySchema,
  addOrderExtraBodySchema,
  addOrderItemBodySchema,
  addOrderNoteBodySchema,
  updateOrderBodySchema,
  updateOrderItemBodySchema,
  updateOrderStatusBodySchema,
} from "@onito/shared-types";
import { OrdersService } from "./orders.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

@Controller("v1/orders")
@UseGuards(AuthGuard, PermissionsGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Permissions("orders.read")
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.orders.list(query, user) };
  }

  /** Customer: create a new order (authenticated). Prices are resolved server-side. */
  @Post()
  @UseGuards(AuthGuard)
  async create(
    @Body(new ZodValidationPipe(createOrderBodySchema)) body: CreateOrderBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.create(body, user, req.ip) };
  }

  /**
   * Admin/publisher: create an order FOR a chosen customer. A publisher is
   * restricted (server-side) to its own products by the service.
   */
  @Post("on-behalf")
  @Permissions("orders.create")
  async createOnBehalf(
    @Body(new ZodValidationPipe(createOrderOnBehalfBodySchema)) body: CreateOrderOnBehalfBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.createOnBehalf(body, user, req.ip) };
  }

  /** Admin/publisher: search customers to attach an on-behalf order to. */
  @Get("customers/search")
  @Permissions("orders.create")
  async searchCustomers(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.orders.searchCustomers(query) };
  }

  /** Admin/publisher: create (or reuse) the customer of an on-behalf order. */
  @Post("customers")
  @Permissions("orders.create")
  async createCustomer(
    @Body(new ZodValidationPipe(createOrderCustomerBodySchema)) body: CreateOrderCustomerBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.createCustomerForOrder(body, user, req.ip) };
  }

  /** Customer: list their own orders (no RBAC permissions required). */
  @Get("my")
  @UseGuards(AuthGuard)
  async myOrders(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.orders.myOrders(query, user) };
  }

  @Get("receipts/pending")
  @Permissions("orders.read")
  async pendingReceipts(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.orders.pendingReceipts(query, user),
    };
  }

  /** Archive of already-reviewed receipts (approve/reject/refund history). */
  @Get("receipts/reviewed")
  @Permissions("orders.read")
  async reviewedReceipts(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return {
      success: true,
      data: await this.orders.reviewedReceipts(query, user),
    };
  }

  @Get(":id")
  @UseGuards(AuthGuard)
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.orders.get(id, user) };
  }

  /** Customer: upload a card-to-card receipt image (authenticated, own order). */
  @Post(":id/receipt")
  @UseGuards(AuthGuard)
  async uploadReceipt(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(uploadReceiptBodySchema)) body: UploadReceiptBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.orders.uploadReceipt(id, body, user, req.ip),
    };
  }

  @Post(":id/receipt/verify")
  @Permissions("payments.verify")
  async verifyReceipt(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(verifyReceiptBodySchema)) body: VerifyReceiptBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.orders.verifyReceipt(id, body, user, req.ip),
    };
  }

  /** Admin/publisher: add a line to a pending order (server-side pricing). */
  @Post(":id/items")
  @Permissions("orders.update")
  async addItem(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(addOrderItemBodySchema)) body: AddOrderItemBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.addItem(id, body, user, req.ip) };
  }

  /** Admin/publisher: update a line's quantity/addons/plan on a pending order. */
  @Patch(":id/items/:itemId")
  @Permissions("orders.update")
  async updateItem(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body(new ZodValidationPipe(updateOrderItemBodySchema)) body: UpdateOrderItemBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.updateItem(id, itemId, body, user, req.ip) };
  }

  /**
   * Admin/publisher: add an addon or a manually-defined extra line to an
   * existing order line (separate from the products themselves).
   */
  @Post(":id/items/:itemId/extras")
  @Permissions("orders.update")
  async addExtra(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body(new ZodValidationPipe(addOrderExtraBodySchema)) body: AddOrderExtraBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.addExtra(id, itemId, body, user, req.ip) };
  }

  /** Admin/publisher: remove an addon/extra line from an order line. */
  @Delete(":id/items/:itemId/extras/:extraId")
  @Permissions("orders.update")
  async removeExtra(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Param("extraId") extraId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.removeExtra(id, itemId, extraId, user, req.ip) };
  }

  /** Admin/publisher: record a note on the order timeline. */
  @Post(":id/notes")
  @Permissions("orders.update")
  async addNote(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(addOrderNoteBodySchema)) body: AddOrderNoteBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.addNote(id, body, user, req.ip) };
  }

  /** Admin/publisher: remove a line from a pending order. */
  @Delete(":id/items/:itemId")
  @Permissions("orders.update")
  async removeItem(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.removeItem(id, itemId, user, req.ip) };
  }

  /** Admin/publisher: order lifecycle management (statuses + internal note). */
  @Patch(":id/status")
  @Permissions("orders.update")
  async updateStatus(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateOrderStatusBodySchema)) body: UpdateOrderStatusBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.updateStatus(id, body, user, req.ip) };
  }

  /** Admin/publisher: update general order details (recipient, address, notes, statuses). */
  @Patch(":id")
  @Permissions("orders.update")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateOrderBodySchema)) body: UpdateOrderBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.update(id, body, user, req.ip) };
  }

  /** Admin/manager: delete or cancel an order. */
  @Delete(":id")
  @Permissions("orders.update")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.orders.remove(id, user, req.ip) };
  }
}
