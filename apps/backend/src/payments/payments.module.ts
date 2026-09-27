import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { PaymentsController } from "./payments.controller";
import { PaymentsService } from "./payments.service";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

/**
 * Payments domain — Phase 4.
 * Payment records per order (gateway / wallet / card-to-card), verification by
 * finance, refunds. Card-to-card always requires an uploaded receipt image.
 * Customer wallets live here too: balance/ledger reads and the admin-only
 * credit that is the sole manual way money enters a wallet.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [PaymentsController, WalletController],
  providers: [PaymentsService, WalletService],
})
export class PaymentsModule {}
