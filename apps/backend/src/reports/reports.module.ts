import { Module } from "@nestjs/common";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { CashbackModule } from "../cashback/cashback.module";

@Module({
  // The cashback report needs the live policy; the engine itself is exported by
  // CashbackModule and shared with orders/payments/installments.
  imports: [CashbackModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}