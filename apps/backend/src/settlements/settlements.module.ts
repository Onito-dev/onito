import { Module } from "@nestjs/common";
import { SettlementsController } from "./settlements.controller";
import { SettlementsService } from "./settlements.service";

/**
 * Settlements domain — publisher payouts per period:
 * gross − discounts − refunds = net, publisher share vs store share.
 * Publishers only ever see their own settlements (server-enforced).
 */
@Module({
  controllers: [SettlementsController],
  providers: [SettlementsService],
  exports: [SettlementsService],
})
export class SettlementsModule {}
