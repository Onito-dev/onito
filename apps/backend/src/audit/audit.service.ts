import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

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
}