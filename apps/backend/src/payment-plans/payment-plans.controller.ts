import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

@Controller("v1/payment-plans")
export class PaymentPlansController {
  constructor(private readonly prisma: PrismaService) {}

  // Public read — needed by the storefront checkout to render installment options.
  @Get()
  async list() {
    const data = await this.prisma.paymentPlan.findMany({
      where: { isActive: true },
      orderBy: { installmentCount: "asc" },
    });
    return { success: true, data };
  }
}