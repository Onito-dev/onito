import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CashbackModule } from '../cashback/cashback.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TorobPayClient } from './torob-pay.client';
import { TorobPayService } from './torob-pay.service';
import { TorobPayController } from './torob-pay.controller';

@Module({
  imports: [InventoryModule, CashbackModule, NotificationsModule],
  controllers: [TorobPayController], providers: [TorobPayClient, TorobPayService], exports: [TorobPayService],
})
export class TorobPayModule {}
