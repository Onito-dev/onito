import { Module } from "@nestjs/common";
import { SettlementsController } from "./settlements.controller";
import { SettlementsService } from "./settlements.service";

/**
 * Settlements domain — READ-ONLY historical rows.
 *
 * Onito has no admin-side payout: the customer pays card-to-card into the
 * publisher's own card and the publisher confirms the receipt, so this module
 * exposes no create/approve/pay route (the write engine was removed).
 */
@Module({
  controllers: [SettlementsController],
  providers: [SettlementsService],
  exports: [SettlementsService],
})
export class SettlementsModule {}
