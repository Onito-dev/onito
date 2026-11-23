import { Module } from "@nestjs/common";
import { DigipayModule } from '../digipay/digipay.module';
import { TorobPayModule } from '../torob-pay/torob-pay.module';
import { NotificationsModule } from "../notifications/notifications.module";
import { CashbackModule } from "../cashback/cashback.module";
import { InventoryModule } from "../inventory/inventory.module";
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
 * CashbackModule provides the policy the wallet summary reports, and reverses a
 * payment's cashback when that payment is refunded.
 */
@Module({
  imports: [NotificationsModule, CashbackModule, InventoryModule, TorobPayModule, DigipayModule],
  controllers: [PaymentsController, WalletController],
  providers: [PaymentsService, WalletService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
