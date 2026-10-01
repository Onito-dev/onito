import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { WalletCreditBody, WalletDebitBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CashbackService } from "../cashback/cashback.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

/**
 * Customer wallets (کیف پول).
 *
 * Money enters a wallet in exactly two ways: an admin/finance credit
 * (`credit()`, type `deposit`), or system cashback (CashbackService, type
 * `cashback`, keyed per approved payment/installment so it can never be paid
 * twice). A customer can NEVER top up their own wallet — there is deliberately
 * no deposit-request endpoint — and a balance is only ever spent on NEW orders
 * (OrdersService.create with `paymentMethod: "wallet"` settles the order in
 * full inside its transaction). Because that settlement path refuses any order
 * carrying an installment plan, and InstallmentsService.pay refuses the wallet
 * method, wallet money — cashback included — can never be used to pay an
 * installment.
 */
/** Publishers hold `payments.*` scoped to their own orders — never wallets. */
function isPublisherAccount(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cashback: CashbackService
  ) {}

  /** The caller's own wallet. Reads never create a wallet row. */
  async mine(user: AuthUser) {
    const customer = await this.prisma.customer.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!customer) return this.readWallet(null);
    return this.readWallet(customer.id);
  }

  /** Admin/finance: one customer's wallet (balance + ledger) for the panel. */
  async byCustomer(customerId: string, user: AuthUser) {
    if (isPublisherAccount(user)) {
      throw new ForbiddenException("دسترسی غیرمجاز به کیف پول مشتری.");
    }
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException("مشتری یافت نشد.");
    return this.readWallet(customer.id);
  }

  /**
   * Admin/finance credits a customer's wallet (the ONLY manual way money is
   * added). The balance increase and its ledger row are one transaction.
   */
  async credit(body: WalletCreditBody, user: AuthUser, ip?: string) {
    // Publishers hold `payments.verify` (scoped to their own orders) — that
    // scope must never extend to moving wallet money.
    if (isPublisherAccount(user)) {
      throw new ForbiddenException("شارژ کیف پول تنها توسط مدیران مالی انجام می‌شود.");
    }
    if (body.amountToman <= 0) {
      throw new BadRequestException("مبلغ شارژ باید بزرگ‌تر از صفر باشد.");
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: body.customerId },
      select: { id: true, userId: true },
    });
    if (!customer) throw new NotFoundException("مشتری یافت نشد.");

    const amountToman = BigInt(body.amountToman);
    const titleFa = body.titleFa?.trim() || "افزایش موجودی توسط مدیر مالی";

    const wallet = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.upsert({
        where: { customerId: customer.id },
        update: { balanceToman: { increment: amountToman } },
        create: { customerId: customer.id, balanceToman: amountToman },
      });

      await tx.walletTransaction.create({
        data: {
          customerId: customer.id,
          type: "deposit",
          amountToman,
          status: "succeeded",
          titleFa,
        },
      });

      await tx.notification.create({
        data: {
          userId: customer.userId,
          type: "wallet_credited",
          titleFa: "کیف پول شما شارژ شد",
          bodyFa: `${titleFa} — مبلغ قابل استفاده برای سفارش‌های جدید.`,
          entityKind: "Wallet",
          entityId: customer.id,
        },
      });

      return updated;
    });

    // BigInt → Number for the JSON audit payload (same wire rule as the
    // backend's serializer).
    await this.audit.write({
      actor: user,
      ip,
      action: "CREDIT_WALLET",
      entityKind: "Wallet",
      entityId: customer.id,
      previousValue: { balanceToman: Number(wallet.balanceToman - amountToman) },
      newValue: {
        balanceToman: Number(wallet.balanceToman),
        amountToman: Number(amountToman),
        titleFa,
      },
    });

    return {
      customerId: customer.id,
      balanceToman: wallet.balanceToman,
      amountToman,
    };
  }

  /**
   * Admin/finance DEBITS a customer's wallet — the manual counterpart to
   * `credit()`. It can only remove spendable balance, never push the wallet
   * below zero: the decrement is conditional (`balance >= amount`) so two
   * concurrent debits can never overdraw. Ledgered as `withdraw` (the same
   * money-out type a cashback reversal uses) and audited as `DEBIT_WALLET`.
   */
  async debit(body: WalletDebitBody, user: AuthUser, ip?: string) {
    if (isPublisherAccount(user)) {
      throw new ForbiddenException("کاهش موجودی کیف پول تنها توسط مدیران مالی انجام می‌شود.");
    }
    if (body.amountToman <= 0) {
      throw new BadRequestException("مبلغ کاهش باید بزرگ‌تر از صفر باشد.");
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: body.customerId },
      select: { id: true, userId: true },
    });
    if (!customer) throw new NotFoundException("مشتری یافت نشد.");

    const amountToman = BigInt(body.amountToman);
    const titleFa = body.titleFa?.trim() || "کاهش موجودی توسط مدیر مالی";

    const wallet = await this.prisma.$transaction(async (tx) => {
      // Conditional decrement: the row only changes when the balance still
      // covers the amount, so a concurrent spend cannot drive it negative.
      const result = await tx.wallet.updateMany({
        where: { customerId: customer.id, balanceToman: { gte: amountToman } },
        data: { balanceToman: { decrement: amountToman } },
      });
      if (result.count === 0) {
        throw new BadRequestException(
          "موجودی کیف پول برای این کاهش کافی نیست."
        );
      }

      await tx.walletTransaction.create({
        data: {
          customerId: customer.id,
          type: "withdraw",
          amountToman,
          status: "succeeded",
          titleFa,
        },
      });

      await tx.notification.create({
        data: {
          userId: customer.userId,
          type: "wallet_debited",
          titleFa: "موجودی کیف پول شما کاهش یافت",
          bodyFa: `${titleFa} — این مبلغ از موجودی قابل استفاده کسر شد.`,
          entityKind: "Wallet",
          entityId: customer.id,
        },
      });

      return tx.wallet.findUniqueOrThrow({ where: { customerId: customer.id } });
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "DEBIT_WALLET",
      entityKind: "Wallet",
      entityId: customer.id,
      previousValue: { balanceToman: Number(wallet.balanceToman + amountToman) },
      newValue: {
        balanceToman: Number(wallet.balanceToman),
        amountToman: Number(amountToman),
        titleFa,
      },
    });

    return {
      customerId: customer.id,
      balanceToman: wallet.balanceToman,
      amountToman,
    };
  }

  /** Wallet + recent ledger for one customer (never creates a row). */
  private async readWallet(customerId: string | null) {
    // The policy travels with the wallet: the profile then states the real rate
    // (and hides the offer when cashback is off) instead of a hard-coded number.
    const cashbackPolicy = await this.cashback.policy();

    if (!customerId) {
      return {
        balanceToman: 0n,
        blockedToman: 0n,
        cashbackToman: 0n,
        cashbackPolicy,
        transactions: [],
      };
    }

    const [wallet, transactions] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { customerId } }),
      this.prisma.walletTransaction.findMany({
        where: { customerId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    return {
      balanceToman: wallet?.balanceToman ?? 0n,
      blockedToman: wallet?.blockedToman ?? 0n,
      cashbackToman: wallet?.cashbackToman ?? 0n,
      cashbackPolicy,
      transactions,
    };
  }
}
