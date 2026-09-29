import { Module } from "@nestjs/common";
import { CashbackService } from "./cashback.service";

/**
 * Cashback domain.
 *
 * There is no controller: cashback has no endpoint of its own. It is a system
 * ledger writer that the money-in paths call inside their own transactions
 * (order receipts, installment approvals, wallet settlements) and that the
 * wallet summary reads for its policy. The rate lives in content settings
 * (`PUT /v1/content/settings/cashback`), so enabling or changing it needs no
 * deploy. Exported for OrdersModule, PaymentsModule and InstallmentsModule.
 */
@Module({
  providers: [CashbackService],
  exports: [CashbackService],
})
export class CashbackModule {}
