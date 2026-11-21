import { randomBytes, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CashbackService, cashbackPaymentSourceKey } from '../cashback/cashback.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { DigipayApiError, DigipayClient, digipayRial } from './digipay.client';
import { digipayFee, digipaySettingsSchema } from './digipay.pricing';
import { productGatewayFees, type GatewayQuoteItems } from '../payments/product-gateway-pricing';

export interface DigipayCallback {
  purchaseId: string; state: string;
  providerId?: string; amount?: number; trackingCode?: string; type?: number; result?: string;
}
type Verified = { providerId: string; trackingCode: string; amount: number; paymentGateway: number };
const REFUND_ERRORS = new Set([1054, 1121, 6312, 6313, 9022, 9035, 9036, 10205]);

@Injectable()
export class DigipayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DigipayService.name);
  private timer?: ReturnType<typeof setInterval>;
  private checking = false;
  constructor(private readonly prisma: PrismaService, private readonly client: DigipayClient,
    private readonly inventory: InventoryService, private readonly cashback: CashbackService,
    private readonly notifications: NotificationsService) {}

  configured() { return this.client.configured(); }
  newNonce() { return randomBytes(32).toString('hex'); }
  async policy(db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const row = await db.setting.findUnique({ where: { key: 'digipay' } });
    return digipaySettingsSchema.parse(row?.value ?? {});
  }
  async quote(goods: number, shipping: number, discount: number, items?: GatewayQuoteItems) {
    const policy = await this.policy();
    const productFees = items && policy.enabled && this.configured()
      ? await productGatewayFees(this.prisma, 'digipay', policy, items.map(item => ({ ...item, baseToman: BigInt(item.baseToman) })), BigInt(discount), true)
      : null;
    const fee = items ? productFees?.total ?? 0n : digipayFee(BigInt(goods), BigInt(discount), policy.priceIncreasePercent);
    const total = BigInt(goods) + BigInt(shipping) - BigInt(discount) + fee;
    // UPG has no eligibility endpoint in its contract; actual methods are
    // selected by the customer on Digipay after ticket creation.
    return { eligible: policy.enabled && this.configured() && (!items || !!productFees) && total > 0n,
      totalToman: Number(total), feeToman: Number(fee), priceIncreasePercent: productFees?.priceIncreasePercent ?? policy.priceIncreasePercent };
  }
  private async locked<T>(id: string, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`digipay:${id}`}, 0))`;
      return run(tx);
    }, { timeout: 90000, maxWait: 10000 });
  }

  async start(orderId: string, userId: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.digipayTransaction.findUnique({ where: { orderId }, include: { order: { include: {
        customer: { include: { user: true } }, items: { include: { product: { select: { sku: true, publisher: { select: { nameFa: true } } } } } },
      } } } });
      if (!purchase || purchase.order.customer.userId !== userId) throw new NotFoundException('سفارش یافت نشد.');
      if (purchase.order.orderStatus !== 'pending_payment') throw new BadRequestException('سفارش قابل پرداخت نیست.');
      if (purchase.status === 'pending' && purchase.redirectUrl) return { paymentPageUrl: purchase.redirectUrl };
      if (purchase.status !== 'created') throw new BadRequestException('وضعیت پرداخت را از سفارش‌های خود بررسی کنید؛ درخواست تکراری صادر نمی‌شود.');
      const policy = await this.policy(tx);
      if (!policy.enabled || !this.configured()) throw new BadRequestException('درگاه دیجی‌پی در دسترس نیست.');
      const mobile = purchase.order.customer.user.phone;
      if (!mobile || !/^09\d{9}$/.test(mobile)) throw new BadRequestException('شماره همراه حساب باید با ۰۹ شروع شود و ۱۱ رقم داشته باشد.');
      const callback = new URL(process.env.DIGIPAY_RETURN_URL!);
      callback.searchParams.set('purchaseId', purchase.id);
      callback.searchParams.set('state', purchase.callbackNonce);
      try {
        const result = await this.client.request<{ ticket: string; redirectUrl: string }>('tickets/business?type=11', {
          amount: digipayRial(purchase.amountToman), cellNumber: mobile, providerId: purchase.id, callbackUrl: callback.toString(),
          basketDetailsDto: { basketId: purchase.id.replace(/-/g, '').slice(0, 30), items: purchase.order.items.map(item => ({
            productCode: item.product.sku || item.productId, brand: item.product.publisher.nameFa, productType: 1, count: item.quantity,
          })) },
        });
        const url = new URL(result.redirectUrl);
        if (!result.ticket || url.protocol !== 'https:' || url.username || url.password || (url.hostname !== 'mydigipay.com' && !url.hostname.endsWith('.mydigipay.com'))) throw new Error('Invalid redirect');
        await tx.digipayTransaction.update({ where: { orderId }, data: { ticket: result.ticket, redirectUrl: url.toString(), status: 'pending' } });
        return { paymentPageUrl: url.toString() };
      } catch (error) {
        // A documented rejection did not issue a usable ticket. A lost response
        // may have done so: retain that uncertainty instead of issuing twice.
        const rejected = error instanceof DigipayApiError && error.httpStatus >= 400 && error.httpStatus < 500 && error.code !== 6024;
        await tx.digipayTransaction.update({ where: { orderId }, data: { status: rejected ? 'created' : 'initiation_unknown' } });
        return { error: rejected ? 'دیجی‌پی درخواست را نپذیرفت؛ اطلاعات سفارش و تنظیمات پذیرندگی را بررسی کنید.' : 'پاسخ شروع پرداخت قطعی نیست؛ وضعیت سفارش را با پشتیبانی بررسی کنید.' };
      }
    });
  }

  async callback(body: DigipayCallback) {
    const orderId = await this.prisma.digipayTransaction.findUnique({ where: { id: body.purchaseId }, select: { orderId: true } });
    if (!orderId) throw new NotFoundException('تراکنش یافت نشد.');
    await this.locked(orderId.orderId, async tx => {
      const purchase = await tx.digipayTransaction.findUniqueOrThrow({ where: { id: body.purchaseId }, include: { order: true } });
      const nonce = Buffer.from(purchase.callbackNonce);
      const supplied = Buffer.from(body.state);
      if (supplied.length !== nonce.length || !timingSafeEqual(supplied, nonce)) throw new BadRequestException('اطلاعات بازگشت درگاه معتبر نیست.');
      // Empty GET cancellation and FAILURE are never evidence of money moving.
      if (body.result === 'FAILURE' || !body.providerId || !body.trackingCode || body.amount === undefined || body.type === undefined) return;
      if (body.providerId !== purchase.id || body.amount !== digipayRial(purchase.amountToman) || ![5, 11, 13, 24].includes(body.type)) throw new BadRequestException('مبلغ یا شناسه پرداخت با سفارش مطابقت ندارد.');
      if (purchase.trackingCode && (purchase.trackingCode !== body.trackingCode || purchase.purchaseType !== body.type)) throw new BadRequestException('اطلاعات بازگشت با تراکنش قبلی مطابقت ندارد.');
      if (['paid', 'refund_pending', 'refunded', 'failed'].includes(purchase.status) || ['cancelled', 'refunded'].includes(purchase.order.orderStatus)) return;
      await tx.digipayTransaction.update({ where: { id: purchase.id }, data: { trackingCode: body.trackingCode, purchaseType: body.type, status: 'verifying' } });
    });
    // Persist callback identifiers BEFORE contacting the provider. Transient
    // verify failures can then be retried within its three-minute deadline.
    try { await this.reconcile(orderId.orderId); } catch { /* Worker retries. */ }
    return orderId;
  }

  async reconcile(orderId: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.digipayTransaction.findUnique({ where: { orderId }, include: { order: true } });
      if (!purchase || purchase.status !== 'verifying' || !purchase.trackingCode || !purchase.purchaseType) return;
      if (['cancelled', 'refunded'].includes(purchase.order.orderStatus)) return; // Unverified payments auto-reverse at Digipay.
      let remote: Verified;
      try {
        remote = await this.client.request<Verified>(`purchases/verify?type=${purchase.purchaseType}`, { trackingCode: purchase.trackingCode, providerId: purchase.id });
      } catch (error) {
        if (!(error instanceof DigipayApiError) || ![9003, 9007, 9009].includes(error.code ?? -1)) throw error;
        await tx.digipayTransaction.update({ where: { orderId }, data: { status: 'failed' } });
        await tx.order.update({ where: { id: orderId }, data: { orderStatus: 'cancelled' } });
        await this.inventory.syncOrderStock(tx, orderId, 'none');
        await tx.orderEvent.create({ data: { orderId, toStatus: 'cancelled', note: 'دیجی‌پی پرداخت را ناموفق یا منقضی اعلام کرد.' } });
        return;
      }
      if (remote.providerId !== purchase.id || remote.trackingCode !== purchase.trackingCode || remote.amount !== digipayRial(purchase.amountToman)) throw new BadRequestException('تأیید دیجی‌پی با مبلغ یا شناسه سفارش مطابقت ندارد.');
      const expectedGateway = ({ 5: 4, 11: 3, 13: 10 } as Record<number, number>)[purchase.purchaseType];
      if (expectedGateway !== undefined && remote.paymentGateway !== expectedGateway) throw new BadRequestException('نوع پرداخت تأییدشده نامعتبر است.');
      const payment = await tx.payment.create({ data: { orderId, customerId: purchase.order.customerId, amountToman: purchase.amountToman,
        method: 'digipay', status: 'succeeded', trackingCode: purchase.trackingCode, referenceId: purchase.id } });
      await tx.digipayTransaction.update({ where: { orderId }, data: { status: 'paid' } });
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'paid', orderStatus: 'processing' } });
      await this.inventory.syncOrderStock(tx, orderId, 'sold');
      await this.cashback.grant({ sourceKey: cashbackPaymentSourceKey(payment.id), orderId, receivedToman: purchase.amountToman }, tx);
      await tx.orderEvent.create({ data: { orderId, fromStatus: 'pending', toStatus: 'paid', note: 'پرداخت دیجی‌پی در سرور تأیید شد.' } });
      await this.notifications.notifyForOrder(orderId, { toCustomer: true, toPublishers: true, type: 'payment_verified', titleFa: 'پرداخت دیجی‌پی تأیید شد', bodyFa: `پرداخت سفارش ${purchase.order.orderNumber} تأیید شد.`, entityKind: 'Order', entityId: orderId }, tx);
    });
  }

  async status(orderId: string, userId: string) {
    const own = await this.prisma.order.findFirst({ where: { id: orderId, customer: { userId }, paymentMethod: 'digipay' }, select: { id: true } });
    if (!own) throw new NotFoundException('سفارش یافت نشد.');
    try { await this.reconcile(orderId); } catch { /* Last persisted status remains authoritative. */ }
    return this.prisma.digipayTransaction.findUniqueOrThrow({ where: { orderId }, select: { orderId: true, status: true, amountToman: true, deliveryReportedAt: true } });
  }

  async reportDelivery(orderId: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.digipayTransaction.findUnique({ where: { orderId }, include: { order: { include: { items: true } } } });
      if (!purchase || purchase.status !== 'paid' || purchase.deliveryReportedAt || ![5, 13].includes(purchase.purchaseType ?? -1) || !['delivered', 'completed'].includes(purchase.order.orderStatus)) return;
      const date = purchase.deliveryDate ?? purchase.order.updatedAt;
      await this.client.request(`purchases/deliver?type=${purchase.purchaseType}`, {
        deliveryDate: date.getTime(), invoiceNumber: purchase.order.orderNumber, trackingCode: purchase.trackingCode,
        products: purchase.order.items.map(item => [item.titleFa, item.editionName].filter(Boolean).join(' - ')),
      });
      await tx.digipayTransaction.update({ where: { orderId }, data: { deliveryDate: date, deliveryReportedAt: new Date() } });
    });
  }

  async requestRefund(paymentId: string, actor: AuthUser) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.method !== 'digipay') throw new NotFoundException('پرداخت دیجی‌پی یافت نشد.');
    const refund = await this.locked(payment.orderId, async tx => {
      const fresh = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const purchase = await tx.digipayTransaction.findUniqueOrThrow({ where: { orderId: payment.orderId }, include: { refunds: { orderBy: { createdAt: 'desc' }, take: 1 } } });
      const previous = purchase.refunds[0];
      if (previous && ['created', 'submitted', 'unknown', 'pending', 'succeeded'].includes(previous.status)) return previous;
      if (previous && !REFUND_ERRORS.has(previous.resultCode ?? -1)) throw new BadRequestException('علت شکست استرداد باید ابتدا توسط پشتیبانی دیجی‌پی بررسی شود.');
      if (fresh.status !== 'succeeded' || purchase.status !== 'paid' || !purchase.trackingCode) throw new BadRequestException('فقط پرداخت موفق قابل استرداد است.');
      // CREDIT-CARD (24) has no documented refund type; never guess 0 or 11.
      if (![5, 11, 13].includes(purchase.purchaseType ?? -1)) throw new BadRequestException('نوع استرداد این پرداخت باید با پشتیبانی دیجی‌پی هماهنگ شود.');
      const created = await tx.digipayRefund.create({ data: { purchaseId: purchase.id, paymentId, amountToman: fresh.amountToman, refundType: purchase.purchaseType!, requestedBy: actor.id } });
      await tx.payment.update({ where: { id: paymentId }, data: { status: 'refund_pending' } });
      await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: 'refund_pending' } });
      await tx.digipayTransaction.update({ where: { id: purchase.id }, data: { status: 'refund_pending' } });
      await tx.orderEvent.create({ data: { orderId: payment.orderId, actorId: actor.id, toStatus: 'refund_pending', note: 'درخواست استرداد دیجی‌پی ثبت شد؛ نتیجه نهایی در انتظار است.' } });
      return created;
    });
    if (refund.status === 'created') await this.reconcileRefund(refund.id);
    return this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  }

  async reconcileRefund(refundId: string) {
    const row = await this.prisma.digipayRefund.findUnique({ where: { id: refundId }, include: { purchase: true } });
    if (!row) return;
    return this.locked(row.purchase.orderId, async tx => {
      const refund = await tx.digipayRefund.findUniqueOrThrow({ where: { id: refundId }, include: { purchase: true } });
      if (['succeeded', 'failed'].includes(refund.status)) return;
      const purchase = refund.purchase;
      if (refund.status === 'created') {
        try {
          const response = await this.client.request<{ trackingCode: string }>(`refunds?type=${refund.refundType}`, {
            providerId: refund.id, amount: digipayRial(refund.amountToman), saleTrackingCode: purchase.trackingCode,
          });
          if (typeof response.trackingCode !== 'string' || !response.trackingCode) throw new Error('Missing refund tracking code');
          await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'submitted', trackingCode: response.trackingCode } });
        } catch (error) {
          if (error instanceof DigipayApiError && REFUND_ERRORS.has(error.code ?? -1)) await this.failRefund(tx, refund, error.code!);
          else await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'unknown', resultCode: error instanceof DigipayApiError ? error.code : null } });
        }
        return; // HTTP 200 only acknowledges submission; inquiry follows later.
      }
      let response: { providerId: string; trackingCode: string; status: number; resultCode?: number };
      try {
        response = await this.client.request(`refunds/${encodeURIComponent(refund.trackingCode ?? refund.id)}?type=${refund.refundType}`);
      } catch (error) {
        if (error instanceof DigipayApiError && error.code === 1121) await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'created' } });
        else await tx.digipayRefund.update({ where: { id: refund.id }, data: { updatedAt: new Date() } });
        return;
      }
      if (response.providerId !== refund.id || typeof response.trackingCode !== 'string' || !response.trackingCode || (refund.trackingCode && response.trackingCode !== refund.trackingCode)) throw new BadRequestException('پاسخ استرداد با شناسه درخواست مطابقت ندارد.');
      if (refund.resultCode === 6024) {
        await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'manual_review', trackingCode: response.trackingCode } });
        await tx.orderEvent.create({ data: { orderId: purchase.orderId, toStatus: 'refund_pending', note: 'تعارض شناسه استرداد دیجی‌پی (۶۰۲۴)؛ تطبیق اطلاعات عودت قبلی توسط پشتیبانی لازم است.' } });
        return;
      }
      if (response.status === 2) { await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'pending', trackingCode: response.trackingCode } }); return; }
      if (response.status === 1) { await this.failRefund(tx, refund, response.resultCode ?? -1); return; }
      if (response.status !== 0) throw new BadRequestException('وضعیت استرداد دیجی‌پی نامعتبر است.');
      await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'succeeded', trackingCode: response.trackingCode } });
      await tx.payment.update({ where: { id: refund.paymentId }, data: { status: 'refunded', reviewedBy: refund.requestedBy, reviewedAt: new Date() } });
      await tx.order.update({ where: { id: purchase.orderId }, data: { paymentStatus: 'refunded', orderStatus: 'refunded' } });
      await tx.digipayTransaction.update({ where: { id: purchase.id }, data: { status: 'refunded' } });
      await this.cashback.reverse({ sourceKey: cashbackPaymentSourceKey(refund.paymentId), reasonFa: 'استرداد دیجی‌پی' }, tx);
      await this.inventory.syncOrderStock(tx, purchase.orderId, 'none', refund.requestedBy);
      await tx.orderEvent.create({ data: { orderId: purchase.orderId, actorId: refund.requestedBy, toStatus: 'refunded', note: 'استرداد دیجی‌پی با استعلام نهایی تأیید شد.' } });
      await this.notifications.notifyForOrder(purchase.orderId, { toCustomer: true, type: 'payment_refunded', titleFa: 'استرداد دیجی‌پی انجام شد', bodyFa: 'بازگشت وجه سفارش توسط دیجی‌پی تأیید شد.', entityKind: 'Payment', entityId: refund.paymentId }, tx);
    });
  }
  private async failRefund(tx: Prisma.TransactionClient, refund: { id: string; paymentId: string; purchaseId: string }, code: number) {
    const purchase = await tx.digipayTransaction.update({ where: { id: refund.purchaseId }, data: { status: 'paid' } });
    await tx.digipayRefund.update({ where: { id: refund.id }, data: { status: 'failed', resultCode: code } });
    await tx.payment.update({ where: { id: refund.paymentId }, data: { status: 'succeeded' } });
    await tx.order.update({ where: { id: purchase.orderId }, data: { paymentStatus: 'paid' } });
    await tx.orderEvent.create({ data: { orderId: purchase.orderId, toStatus: 'paid', note: `استرداد دیجی‌پی انجام نشد (کد ${code})؛ بررسی و رفع علت لازم است.` } });
  }
  async cancelUnpaid(orderId: string, actorId?: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.digipayTransaction.findUniqueOrThrow({ where: { orderId } });
      if (purchase.status !== 'created') throw new BadRequestException('پرداخت فعال دیجی‌پی باید تعیین تکلیف شود؛ برای پرداخت موفق از استرداد استفاده کنید.');
      await tx.digipayTransaction.update({ where: { orderId }, data: { status: 'failed' } });
      await tx.order.update({ where: { id: orderId }, data: { orderStatus: 'cancelled' } });
      await this.inventory.syncOrderStock(tx, orderId, 'none', actorId);
      return { id: orderId, cancelled: true, message: 'سفارش شروع‌نشده دیجی‌پی لغو شد.' };
    });
  }
  onModuleInit() {
    this.timer = setInterval(() => { void this.tick().catch(() => this.logger.warn('Digipay reconciliation will retry.')); }, 20000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  private async tick() {
    if (this.checking || !this.configured()) return;
    this.checking = true;
    try {
      const purchases = await this.prisma.digipayTransaction.findMany({ where: { status: 'verifying' }, orderBy: { updatedAt: 'asc' }, take: 50 });
      const queue = [...purchases];
      await Promise.all(Array.from({ length: 5 }, async () => { for (let p = queue.shift(); p; p = queue.shift()) {
        try { await this.reconcile(p.orderId); } catch { this.logger.warn(`Digipay verify will retry for order ${p.orderId}`); }
      } }));
      const refunds = await this.prisma.digipayRefund.findMany({ where: { status: { in: ['created', 'submitted', 'unknown', 'pending'] }, updatedAt: { lt: new Date(Date.now() - 120000) } }, orderBy: { updatedAt: 'asc' }, take: 20 });
      for (const r of refunds) { try { await this.reconcileRefund(r.id); } catch { this.logger.warn(`Digipay refund inquiry will retry for ${r.id}`); } }
      const delivered = await this.prisma.digipayTransaction.findMany({ where: { status: 'paid', purchaseType: { in: [5, 13] }, deliveryReportedAt: null, order: { orderStatus: { in: ['delivered', 'completed'] } } }, take: 20 });
      for (const p of delivered) { try { await this.reportDelivery(p.orderId); } catch { this.logger.warn(`Digipay delivery will retry for order ${p.orderId}`); } }
      const abandoned = await this.prisma.digipayTransaction.findMany({ where: { status: 'created', createdAt: { lt: new Date(Date.now() - 1800000) } }, take: 20 });
      for (const p of abandoned) { try { await this.cancelUnpaid(p.orderId); } catch { /* May have started since this read. */ } }
    } finally { this.checking = false; }
  }
}
