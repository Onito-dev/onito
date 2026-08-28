import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, parsePagination } from "../common/utils/pagination";

export interface AuditInput {
  actor?: AuthUser;
  ip?: string;
  action: string;
  entityKind: string;
  entityId?: string;
  previousValue?: unknown;
  newValue?: unknown;
}

/** JSON-safe clone: strips undefined and keeps only serializable values. */
function clean(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  } catch {
    return String(value);
  }
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.AuditLogWhereInput = {};
    if (typeof query.action === "string" && query.action) where.action = query.action;
    if (typeof query.entityKind === "string" && query.entityKind) where.entityKind = query.entityKind;
    if (typeof query.roleSlug === "string" && query.roleSlug) where.roleSlug = query.roleSlug;
    if (typeof query.userId === "string" && query.userId) where.userId = query.userId;
    if (typeof query.search === "string" && query.search) {
      where.OR = [
        { action: { contains: query.search, mode: "insensitive" } },
        { entityKind: { contains: query.search, mode: "insensitive" } },
        { entityId: query.search },
        { ip: { contains: query.search, mode: "insensitive" } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { user: { select: { displayName: true, phone: true } } },
        orderBy: { createdAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async write(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: input.actor?.id,
          roleSlug: input.actor?.roles?.[0],
          action: input.action,
          entityKind: input.entityKind,
          entityId: input.entityId,
          previousValue: clean(input.previousValue),
          newValue: clean(input.newValue),
          ip: input.ip,
        },
      });
    } catch (err) {
      // Auditing must never break the main operation.
      this.logger.error(`audit log write failed: ${String(err)}`);
    }
  }
}