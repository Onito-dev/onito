import { Global, Module } from "@nestjs/common";
import { AuditController } from "./audit.controller";
import { AuditService } from "./audit.service";

/**
 * Audit domain: every mutation writes through `AuditService` (global), and the
 * read-only trail is exposed under `GET /api/v1/audit-logs` with `audit.read`.
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}