import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { contains, buildPaginated, parsePagination } from "../common/utils/pagination";

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where = params.search
      ? {
          OR: [
            { displayName: contains(params.search) },
            { phone: contains(params.search) },
            { email: contains(params.search) },
          ],
        }
      : {};

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: params.orderBy,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          phone: true,
          email: true,
          displayName: true,
          username: true,
          status: true,
          createdAt: true,
          lastLoginAt: true,
          roles: { include: { role: { select: { slug: true, nameFa: true } } } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }
}