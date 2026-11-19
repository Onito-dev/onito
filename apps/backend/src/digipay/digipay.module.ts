import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CashbackModule } from '../cashback/cashback.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DigipayClient } from './digipay.client';
import { DigipayService } from './digipay.service';
import { DigipayController } from './digipay.controller';
@Module({ imports: [InventoryModule, CashbackModule, NotificationsModule], controllers: [DigipayController], providers: [DigipayClient, DigipayService], exports: [DigipayService] })
export class DigipayModule {}
