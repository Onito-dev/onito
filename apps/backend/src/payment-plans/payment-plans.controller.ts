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
import type { SavePaymentPlanBody } from "@onito/shared-types";
import { savePaymentPlanBodySchema } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/**
 * Payment plans (طرح‌های اقساطی) — the admin-managed catalog of installment
 * options customers choose per order line. The public GET below stays open to
 * all visitors (guest & authenticated) so storefront pickers render options;
 * writes require the payment_plans.manage permission.
 */
@Controller("v1/payment-plans")
export class PaymentPlansController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    // Checkout asks for `activeOnly=true`: an inactive plan must never be
    // offered, because order creation validates `isActive` and would reject the
    // whole order. The panels omit the flag and still manage the full catalog.
    const activeOnly = query.activeOnly === "true";
    const data = await this.prisma.paymentPlan.findMany({
      where: { isOrderSpecific: false, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: [{ isActive: "desc" }, { installmentCount: "asc" }],
    });
    return { success: true, data };
  }

  @Post()
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("payment_plans.manage")
  async create(
    @Body(new ZodValidationPipe(savePaymentPlanBodySchema)) body: SavePaymentPlanBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    const slug =
      body.slug ??
      `plan-${body.installmentCount}-${Date.now().toString(36)}`;
    // `slug` is unique — a duplicate plan slug is a 409, not a 500.
    const plan = await withUniqueConflict("طرح پرداخت", () =>
      this.prisma.paymentPlan.create({
        data: {
          slug,
          cashbackEnabled: body.cashbackEnabled ?? true,
          nameFa: body.nameFa,
          installmentCount: body.installmentCount,
          interestRatePercent: body.interestRatePercent,
          fixedFeeToman: body.fixedFeeToman != null ? BigInt(body.fixedFeeToman) : null,
          descriptionFa: body.descriptionFa ?? null,
          isActive: body.isActive,
        },
      })
    );
    await this.audit.write({
      actor: user,
      ip: req.ip,
      action: "CREATE_PAYMENT_PLAN",
      entityKind: "PaymentPlan",
      entityId: plan.id,
      newValue: { slug, nameFa: plan.nameFa, installmentCount: plan.installmentCount, cashbackEnabled: plan.cashbackEnabled },
    });
    return { success: true, data: plan };
  }

  @Patch(":id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("payment_plans.manage")
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(savePaymentPlanBodySchema)) body: SavePaymentPlanBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    const existing = await this.prisma.paymentPlan.findUnique({ where: { id, isOrderSpecific: false } });
    if (!existing) {
      return {
        success: false,
        error: { code: "NOT_FOUND", message: "طرح پرداخت یافت نشد." },
      };
    }
    const plan = await this.prisma.paymentPlan.update({
      where: { id },
      data: {
        cashbackEnabled: body.cashbackEnabled,
        nameFa: body.nameFa,
        installmentCount: body.installmentCount,
        interestRatePercent: body.interestRatePercent,
        fixedFeeToman: body.fixedFeeToman != null ? BigInt(body.fixedFeeToman) : null,
        descriptionFa: body.descriptionFa ?? null,
        isActive: body.isActive,
      },
    });
    await this.audit.write({
      actor: user,
      ip: req.ip,
      action: "UPDATE_PAYMENT_PLAN",
      entityKind: "PaymentPlan",
      entityId: id,
      previousValue: { nameFa: existing.nameFa, isActive: existing.isActive, cashbackEnabled: existing.cashbackEnabled },
      newValue: { nameFa: plan.nameFa, isActive: plan.isActive, cashbackEnabled: plan.cashbackEnabled },
    });
    return { success: true, data: plan };
  }

  @Delete(":id")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("payment_plans.manage")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    const existing = await this.prisma.paymentPlan.findUnique({ where: { id, isOrderSpecific: false } });
    if (!existing) return { success: true, data: { id } };
    const inUse = await this.prisma.orderItem.count({
      where: { installmentPlanId: id },
    });
    if (inUse > 0) {
      // Soft-deactivate instead of deleting — past orders keep their schedule.
      const plan = await this.prisma.paymentPlan.update({
        where: { id },
        data: { isActive: false },
      });
      await this.audit.write({
        actor: user,
        ip: req.ip,
        action: "DEACTIVATE_PAYMENT_PLAN",
        entityKind: "PaymentPlan",
        entityId: id,
        newValue: { reason: "in_use", orderItems: inUse },
      });
      return { success: true, data: plan };
    }
    await this.prisma.paymentPlan.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip: req.ip,
      action: "DELETE_PAYMENT_PLAN",
      entityKind: "PaymentPlan",
      entityId: id,
      previousValue: { slug: existing.slug },
    });
    return { success: true, data: { id } };
  }
}
