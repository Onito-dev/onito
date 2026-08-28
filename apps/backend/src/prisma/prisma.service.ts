import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    // Try to connect eagerly, but do not crash the app when the database is
    // temporarily unreachable (local dev, CI, previews). Queries then fail per
    // request with a clear Prisma error until DATABASE_URL is reachable.
    try {
      await this.$connect();
      this.logger.log("Database connected");
    } catch (err) {
      this.logger.warn(
        `Database unavailable at boot (${(err as Error).message}). ` +
          `API will boot; DB queries will fail until DATABASE_URL is reachable.`
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}