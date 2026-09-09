import { Controller, Get, UseGuards } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard } from "../common/guards/auth.guard";

/**
 * Deep system health for the admin panel's Settings page.
 *
 * `/health` stays public and cheap (liveness for Docker/Arvan probes);
 * `/health/system` requires a valid session and actually pings the
 * database, so connection problems are visible immediately instead of
 * surfacing as mysterious 500s on data pages.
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
  @UseGuards(AuthGuard)
  async system() {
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
    };
  }
}
