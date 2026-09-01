import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    // The order transaction writes the order, items, shipment, timeline event
    // and publisher notifications in one go; against Aiven's cloud latency the
    // default 5000 ms interactive-transaction timeout is too tight (observed
    // P2028 "Transaction already closed" at 5.6 s). Give it headroom.
    super({
      transactionOptions: { maxWait: 2000, timeout: 15000 },
    });
  }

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