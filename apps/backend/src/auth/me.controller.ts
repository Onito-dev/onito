import { Controller, Get, NotFoundException, UseGuards } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";

@Controller("v1/me")
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: AuthUser) {
    const found = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        phone: true,
        email: true,
        displayName: true,
        username: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        customer: { select: { id: true, totalOrders: true, totalSpentToman: true } },
      },
    });

    if (!found) throw new NotFoundException("کاربر یافت نشد.");

    return {
      success: true,
      data: {
        user: found,
        roles: user.roles,
        permissions: user.permissions,
        publisherId: user.publisherId ?? null,
      },
    };
  }
}