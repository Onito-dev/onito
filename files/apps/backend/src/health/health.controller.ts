import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, UseGuards } from "@nestjs/common";
import { OTP_LENGTH, OTP_PATTERN } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard } from "../common/guards/auth.guard";
import type { AuthUser } from "../common/decorators/current-user.decorator";

/** Staff only: database errors and process details are not for customers. */
@Injectable()
export class StaffGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const staff = user?.roles.some((r) => r === "admin" || r === "super_admin") || (user?.permissions.length ?? 0) > 0;
    if (!staff) throw new ForbiddenException("دسترسی غیرمجاز.");
    return true;
  }
}

/**
 * Health endpoints.
 *
 * `/health` stays public and cheap (liveness for Docker/Arvan probes), while
 * `/health/system` requires a valid session and actually pings the database, so
 * connection problems are visible immediately instead of surfacing as
 * mysterious 500s on data pages.
 */
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  health() {
    return {
      status: "ok",
      service: "Onito Commerce API",
      version: "0.3.0",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("system")
  @UseGuards(AuthGuard, StaffGuard)
  async system() {
    return this.deepHealth();
  }

  /** Database and process diagnostics for the authenticated system endpoint. */
  private async deepHealth() {
    let dbStatus: "ok" | "unreachable" = "ok";
    let dbLatencyMs = 0;
    let dbError: string | null = null;

    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - startedAt;
    } catch (err) {
      dbStatus = "unreachable";
      dbLatencyMs = Date.now() - startedAt;
      dbError = (err as Error).message;
    }

    const memory = process.memoryUsage();

    return {
      status: dbStatus === "ok" ? "ok" : "degraded",
      service: "Onito Commerce API",
      version: "0.3.0",
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: {
        status: dbStatus,
        latencyMs: dbLatencyMs,
        error: dbError,
      },
      // Report this build's OTP contract for authenticated diagnostics.
      auth: {
        otpLength: OTP_LENGTH,
        otpPattern: OTP_PATTERN.source,
      },
      memory: {
        rssMb: Math.round(memory.rss / 1048576),
        heapUsedMb: Math.round(memory.heapUsed / 1048576),
      },
    };
  }
}
