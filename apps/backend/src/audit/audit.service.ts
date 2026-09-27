import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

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

  /**
   * Read the audit trail (finance / admin only — `audit.read`).
   *
   * Filters: `action`, `entityKind`, `entityId`, `userId`, `from`/`to` (ISO
   * dates), plus `search` over action/entity and the usual pagination/sort.
   * Each row is enriched with the actor's display name so a log line is
   * readable without a second lookup.
   */
  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.AuditLogWhereInput = {};

    if (typeof query.action === "string" && query.action) where.action = query.action;
    if (typeof query.entityKind === "string" && query.entityKind) {
      where.entityKind = query.entityKind;
    }
    if (typeof query.entityId === "string" && query.entityId) where.entityId = query.entityId;
    if (typeof query.userId === "string" && query.userId) where.userId = query.userId;

    const createdAt: Prisma.DateTimeFilter = {};
    if (typeof query.from === "string" && query.from) {
      const from = new Date(query.from);
      if (!Number.isNaN(from.getTime())) createdAt.gte = from;
    }
    if (typeof query.to === "string" && query.to) {
      const to = new Date(query.to);
      if (!Number.isNaN(to.getTime())) createdAt.lte = to;
    }
    if (createdAt.gte || createdAt.lte) where.createdAt = createdAt;

    if (params.search) {
      where.OR = [
        { action: contains(params.search) },
        { entityKind: contains(params.search) },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: params.orderBy as Prisma.AuditLogOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          user: { select: { id: true, displayName: true, phone: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /** One audit entry with its actor. */
  async get(id: string) {
    const entry = await this.prisma.auditLog.findUnique({
      where: { id },
      include: { user: { select: { id: true, displayName: true, phone: true } } },
    });
    if (!entry) throw new NotFoundException("رکورد لاگ یافت نشد.");
    return entry;
  }
}