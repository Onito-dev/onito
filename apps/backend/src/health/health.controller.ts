import { Controller, Get, Headers, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OTP_LENGTH, OTP_PATTERN } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard } from "../common/guards/auth.guard";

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService
  ) {}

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
  @UseGuards(AuthGuard)
  async system() {
    return this.deepHealth();
  }

  /**
   * Deep health for the monitoring service, which is a separate deployment
   * with no staff session: it authenticates with the shared monitor token that
   * the logger already uses (`MONITOR_AUTH_TOKEN`).
   *
   * Without this the monitor could only see liveness, so a backend that was up
   * while its database was unreachable looked perfectly healthy.
   */
  @Get("monitor")
  async monitor(
    @Headers("authorization") authorization?: string,
    @Headers("x-monitor-token") monitorToken?: string
  ) {
    const expected = this.config.get<string>("monitorAuthToken") || "";
    if (!expected) {
      throw new UnauthorizedException(
        "MONITOR_AUTH_TOKEN is not configured on this backend (needed for the monitor health check)"
      );
    }
    const bearer = authorization?.toLowerCase().startsWith("bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (bearer !== expected && monitorToken?.trim() !== expected) {
      throw new UnauthorizedException("Invalid or missing monitor token");
    }

    return this.deepHealth();
  }

  /** Liveness + database round-trip, shared by the two deep endpoints. */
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
      // The OTP contract this build enforces. The monitor compares it with the
      // storefront's expectation, so a backend left on the old fixed-length
      // rule is flagged instead of silently rejecting every real code.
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
