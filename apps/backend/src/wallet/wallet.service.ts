import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async customer(user: AuthUser) {
    const customer = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("پروفایل مشتری یافت نشد.");
    return customer;
  }

  async mine(user: AuthUser) {
    const customer = await this.customer(user);
    const wallet = await this.prisma.wallet.findUnique({ where: { customerId: customer.id } });
    const transactions = await this.prisma.walletTransaction.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: "desc" }, take: 100 });
    return { balanceToman: wallet?.balanceToman ?? 0n, blockedToman: wallet?.blockedToman ?? 0n, cashbackToman: wallet?.cashbackToman ?? 0n, transactions };
  }

  async adjust(customerId: string, body: { amountToman: number; type?: "deposit" | "withdraw" | "cashback"; titleFa?: string }, actor: AuthUser, ip?: string) {
    if (!actor.roles.includes("super_admin")) throw new ForbiddenException("فقط مدیر کل می‌تواند موجودی را تغییر دهد.");
    if (!Number.isSafeInteger(body.amountToman) || body.amountToman === 0) throw new BadRequestException("مبلغ باید یک عدد صحیح غیرصفر باشد.");
    const amount = BigInt(body.amountToman);
    const type = body.type ?? (amount > 0n ? "deposit" : "withdraw");
    const result = await this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.upsert({ where: { customerId }, update: {}, create: { customerId } });
      if (amount < 0n && wallet.balanceToman < -amount) throw new BadRequestException("موجودی کافی نیست.");
      const updated = await tx.wallet.update({ where: { customerId }, data: { balanceToman: { increment: amount }, ...(type === "cashback" && amount > 0n ? { cashbackToman: { increment: amount } } : {}) } });
      const transaction = await tx.walletTransaction.create({ data: { customerId, type, amountToman: amount > 0n ? amount : -amount, status: "succeeded", titleFa: body.titleFa ?? "تعدیل موجودی توسط مدیر کل" } });
      return { updated, transaction };
    });
    await this.audit.write({ actor, ip, action: "ADJUST_WALLET", entityKind: "Wallet", entityId: customerId, newValue: { amountToman: body.amountToman, type } });
    return result;
  }
}
