import {
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Patch,
  UseGuards,
} from "@nestjs/common";
import type { UpdateProfileBody } from "@onito/shared-types";
import { updateProfileBodySchema } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { RbacService } from "./rbac.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

/**
 * Columns of the account itself. `displayName` is how the customer is addressed
 * in the store; `fullName` is their real name. The name printed on an invoice or
 * a parcel is NOT part of the account — it lives on the address/order the goods
 * ship to (`recipient_name`), so it is never read from here.
 */
const PROFILE_FIELDS = {
  id: true,
  phone: true,
  email: true,
  displayName: true,
  fullName: true,
  username: true,
  status: true,
  createdAt: true,
  lastLoginAt: true,
  customer: { select: { id: true, totalOrders: true, totalSpentToman: true } },
} as const;

@Controller("v1/me")
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: AuthUser) {
    const found = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: PROFILE_FIELDS,
    });

    if (!found) throw new NotFoundException("کاربر یافت نشد.");

    const rbac = await this.rbac.loadUserRbac(user.id);

    return {
      success: true,
      data: {
        user: found,
        roles: rbac.roleSlugs,
        permissions: rbac.permissions,
        publisherId: rbac.publisherId ?? null,
      },
    };
  }

  /**
   * Update the customer's own profile. The storefront used to "save" this into
   * local React state only, so every edit vanished on reload — this is the
   * endpoint that actually stores it.
   *
   * Only fields the account OWNS are writable: display name, real name, email.
   * The phone is the login identity (and the unique key an account is found by),
   * so it is intentionally not editable from the store — changing it is a
   * support action. Shipping/invoice names stay on each address and order.
   */
  @Patch()
  @UseGuards(AuthGuard)
  async updateMe(
    @Body(new ZodValidationPipe(updateProfileBodySchema)) body: UpdateProfileBody,
    @CurrentUser() user: AuthUser
  ) {
    const data: { displayName?: string; fullName?: string; email?: string | null } = {};
    if (body.displayName !== undefined) data.displayName = body.displayName.trim();
    // An empty real name is a legitimate "I cleared it": the column is NOT NULL
    // with an empty default, so it is stored as "" rather than null.
    if (body.fullName !== undefined) data.fullName = body.fullName.trim();
    if (body.email !== undefined) data.email = body.email.trim() || null;

    let updated;
    try {
      updated = await this.prisma.user.update({
        where: { id: user.id },
        data,
        select: PROFILE_FIELDS,
      });
    } catch (err) {
      // `users.email` is unique: taking an address that belongs to another
      // account must read as a clear conflict, not a 500.
      if ((err as { code?: string }).code === "P2002") {
        throw new ConflictException("این ایمیل قبلاً برای حساب دیگری ثبت شده است.");
      }
      throw err;
    }

    return {
      success: true,
      data: {
        user: updated,
        roles: user.roles,
        permissions: user.permissions,
        publisherId: user.publisherId ?? null,
      },
    };
  }
}