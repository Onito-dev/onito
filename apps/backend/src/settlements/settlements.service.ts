import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, parsePagination } from "../common/utils/pagination";

/**
 * Historical settlement rows — READ-ONLY.
 *
 * The payout flow this module was built around does NOT exist in Onito: the
 * customer pays card-to-card directly into the publisher's own card and the
 * PUBLISHER confirms the receipt (money never passes through the platform), so
 * there is nothing for finance to "create" or "pay". The write methods and the
 * `settlements.create` / `settlements.approve` permissions were removed;
 * `list`/`get` remain only so the rows that already exist stay queryable.
 *
 * Do not reintroduce a payout mutation here without a product decision — the
 * code would compute a payment the customer already made.
 */
@Injectable()
export class SettlementsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.SettlementWhereInput = {};
    if (user.publisherId && user.roles.includes("publisher")) {
      where.publisherId = user.publisherId;
    } else if (typeof query.publisherId === "string" && query.publisherId) {
      where.publisherId = query.publisherId;
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;

    const [data, total] = await Promise.all([
      this.prisma.settlement.findMany({
        where,
        orderBy: params.orderBy as Prisma.SettlementOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { publisher: { select: { id: true, nameFa: true, slug: true } } },
      }),
      this.prisma.settlement.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    const settlement = await this.prisma.settlement.findUnique({
      where: { id },
      include: {
        publisher: { select: { id: true, nameFa: true, slug: true } },
        items: { include: { order: { select: { orderNumber: true, createdAt: true } } } },
      },
    });
    if (!settlement) throw new NotFoundException("تسویه یافت نشد.");

    if (user.publisherId && user.roles.includes("publisher")) {
      if (settlement.publisherId !== user.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }

    return settlement;
  }
}
