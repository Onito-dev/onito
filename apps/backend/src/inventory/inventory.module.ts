import { Module } from "@nestjs/common";
import { InventoryController } from "./inventory.controller";
import { InventoryService } from "./inventory.service";

/**
 * Inventory domain — Phase 3/4.
 * Current/reserved/available stock, inventory transactions (added, removed,
 * reserved, released, manual adjustment), low-stock notifications.
 */
@Module({
  controllers: [InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}
