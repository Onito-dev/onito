import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CashbackService, cashbackPaymentSourceKey } from '../cashback/cashback.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TorobPayClient, tomanToRial } from './torob-pay.client';
import { torobPayFee, torobPaySettingsSchema } from './torob-pay.pricing';
import { productGatewayFees, type GatewayQuoteItems } from '../payments/product-gateway-pricing';

type RemoteStatus = { status: 'PENDING' | 'VERIFY' | 'SETTLE' | 'REVERT'; amount: number; transactionId: string };

@Injectable()
export class TorobPayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TorobPayService.name);
  private timer?: ReturnType<typeof setInterval>;
  private checking = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: TorobPayClient,
    private readonly inventory: InventoryService,
    private readonly cashback: CashbackService,
    private readonly notifications: NotificationsService,
  ) {}

  configured() { return this.client.configured(); }

  async policy(db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const setting = await db.setting.findUnique({ where: { key: 'torob_pay' } });
    return torobPaySettingsSchema.parse(setting?.value ?? {});
  }

  async eligible(goods: number, shipping: number, discount: number, items?: GatewayQuoteItems) {
    const policy = await this.policy();
    const productFees = items && policy.enabled && this.configured()
      ? await productGatewayFees(this.prisma, 'torob_pay', policy, items.map(item => ({ ...item, baseToman: BigInt(item.baseToman) })), BigInt(discount), true)
      : null;
    const fee = items ? productFees?.total ?? 0n : torobPayFee(BigInt(goods), BigInt(discount), policy.priceIncreasePercent);
    const total = BigInt(goods) + BigInt(shipping) - BigInt(discount) + fee;
    const quote = { feeToman: Number(fee), totalToman: Number(total), priceIncreasePercent: productFees?.priceIncreasePercent ?? policy.priceIncreasePercent };
    if (!policy.enabled || !this.configured() || (items && !productFees) || total < 20000n || total > 100000000n) return { ...quote, eligible: false };
    try {
      const offer = await this.client.request<{ eligible: boolean; title_message?: string; description?: string }>(`offer/v1/eligible?amount=${tomanToRial(total)}`);
      return { ...quote, eligible: offer.eligible === true, title: offer.title_message, description: offer.description };
    } catch { return { ...quote, eligible: false }; }
  }

  /** A database lock serializes callbacks, retries, refunds and workers across replicas. */
  private async locked<T>(orderId: string, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`torob-pay:${orderId}`}, 0))`;
      return run(tx);
    }, { timeout: 90000, maxWait: 10000 });
  }

  async start(orderId: string, userId: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.torobPayTransaction.findUnique({ where: { orderId }, include: { order: { include: {
        address: true, customer: { include: { user: true } }, items: { orderBy: { id: 'asc' } },
      } } } });
      if (!purchase || purchase.order.customer.userId !== userId) throw new NotFoundException('سفارش یافت نشد.');
      const order = purchase.order;
      if (purchase.status === 'pending' && purchase.paymentPageUrl) return { paymentPageUrl: purchase.paymentPageUrl };
      if (purchase.status !== 'created' || order.orderStatus !== 'pending_payment') throw new BadRequestException('این پرداخت قابل شروع مجدد نیست؛ وضعیت سفارش را بررسی کنید.');
      const policy = await this.policy(tx);
      if (!policy.enabled || !this.client.configured()) throw new BadRequestException('درگاه ترب‌پی در دسترس نیست.');
      const address = order.address;
      if (!address?.postalCode || !address.city || !address.province || !address.fullAddress) throw new BadRequestException('نشانی و کدپستی برای ترب‌پی الزامی است.');
      const amount = tomanToRial(purchase.amountToman);
      const discountAmount = tomanToRial(order.discountToman);
      const shippingAmount = tomanToRial(order.shippingFeeToman);
      const cartItems = torobPayCartItems(order.items, order.gatewayFeeToman);
      const goodsAmount = cartItems.reduce((sum, item) => sum + item.amount * item.count, 0);
      if (goodsAmount + shippingAmount - discountAmount !== amount) {
        throw new BadRequestException('جمع اقلام ترب‌پی با مبلغ سفارش مطابقت ندارد.');
      }
      const offer = await this.client.request<{ eligible: boolean }>(`offer/v1/eligible?amount=${amount}`);
      if (offer.eligible !== true) throw new BadRequestException('ترب‌پی برای این مبلغ قابل استفاده نیست.');
      const returnUrl = new URL(process.env.TOROB_PAY_RETURN_URL!);
      if (returnUrl.protocol !== 'https:' || returnUrl.pathname !== '/api/payments/torob-pay/callback') throw new BadRequestException('آدرس بازگشت ترب‌پی باید HTTPS و مسیر /api/payments/torob-pay/callback باشد.');
      // If the remote accepts the token request but its response is lost, never
      // create a second purchase with another transaction id.
      await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'initiating' } });
      try {
        const result = await this.client.request<{ paymentToken: string; paymentPageUrl: string }>('payment/v1/token', {
          amount, discountAmount, externalSourceAmount: 0,
          mobile: order.customer.user.phone, paymentMethodTypeDto: 'ONLINE_CREDIT',
          returnURL: returnUrl.toString(), transactionId: purchase.id,
          address: address.fullAddress, postalCode: address.postalCode,
          city: address.city, province: address.province,
          customer_full_name: order.recipientName || address.recipientName,
          registration_phone_number: order.customer.user.phone,
          cartList: [{ cartId: order.id, totalAmount: amount, taxAmount: 0,
            shippingAmount, isTaxIncluded: true, isShipmentIncluded: true, cartItems,
          }],
        });
        const url = new URL(result.paymentPageUrl);
        if (!result.paymentToken || url.protocol !== 'https:' || (url.hostname !== 'torobpay.com' && !url.hostname.endsWith('.torobpay.com'))) throw new Error('Invalid gateway response');
        await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'pending', paymentToken: result.paymentToken, paymentPageUrl: url.toString() } });
        return { paymentPageUrl: url.toString() };
      } catch {
        // Commit the uncertainty so a retry cannot issue a second remote token.
        await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'initiation_unknown' } });
        return { error: 'شروع پرداخت قطعی نشد؛ برای بررسی سفارش با پشتیبانی تماس بگیرید.' };
      }
    });
  }

  async callback(transactionId: string) {
    const purchase = await this.prisma.torobPayTransaction.findUnique({ where: { id: transactionId } });
    if (!purchase) throw new NotFoundException('تراکنش یافت نشد.');
    try { await this.reconcile(purchase.orderId); } catch { /* The worker retries transient failures. */ }
    return { orderId: purchase.orderId };
  }

  async status(orderId: string, userId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, customer: { userId }, paymentMethod: 'torob_pay' }, select: { id: true } });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');
    try { await this.reconcile(orderId); } catch { /* Return the last persisted state. */ }
    const purchase = await this.prisma.torobPayTransaction.findUniqueOrThrow({ where: { orderId }, select: { status: true, amountToman: true } });
    return { ...purchase, orderId };
  }

  private assertRemote(remote: RemoteStatus, purchase: { id: string; amountToman: bigint }) {
    if (remote.transactionId !== purchase.id || remote.amount !== tomanToRial(purchase.amountToman)) throw new BadRequestException('شناسه یا مبلغ تأییدشده با سفارش تطابق ندارد.');
  }

  async reconcile(orderId: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.torobPayTransaction.findUnique({ where: { orderId }, include: { order: true } });
      if (!purchase?.paymentToken || ['settled', 'reverted', 'cancelled'].includes(purchase.status)) return;
      const payload = { paymentToken: purchase.paymentToken };
      let remote = await this.client.request<RemoteStatus>(`payment/v1/status?paymentToken=${encodeURIComponent(purchase.paymentToken)}`);
      this.assertRemote(remote, purchase);
      if (['cancelled', 'refunded'].includes(purchase.order.orderStatus) && remote.status !== 'REVERT') {
        const cancelled = await this.client.request<{ transactionId: string }>(`payment/v1/${remote.status === 'PENDING' ? 'revert' : 'cancel'}`, payload);
        if (cancelled.transactionId !== purchase.id) throw new BadRequestException('شناسه لغو تراکنش نامعتبر است.');
        remote = { ...remote, status: 'REVERT' };
      }
      if (remote.status === 'REVERT') {
        await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'reverted' } });
        await tx.order.update({ where: { id: orderId }, data: { orderStatus: 'cancelled', paymentStatus: 'pending' } });
        await this.inventory.syncOrderStock(tx, orderId, 'none');
        await tx.orderEvent.create({ data: { orderId, toStatus: 'cancelled', note: 'پرداخت ترب‌پی ناموفق یا برگشت داده شد.' } });
        return;
      }
      if (remote.status === 'PENDING') {
        // PENDING includes W_FOR_VERIFY; /verify is the authoritative check.
        const verified = await this.client.request<{ transactionId: string }>('payment/v1/verify', payload);
        if (verified.transactionId !== purchase.id) throw new BadRequestException('شناسه تراکنش نامعتبر است.');
      }
      if (remote.status !== 'SETTLE') {
        const settled = await this.client.request<{ transactionId: string }>('payment/v1/settle', payload);
        if (settled.transactionId !== purchase.id) throw new BadRequestException('شناسه تراکنش نامعتبر است.');
        remote = await this.client.request<RemoteStatus>(`payment/v1/status?paymentToken=${encodeURIComponent(purchase.paymentToken)}`);
        this.assertRemote(remote, purchase);
        if (remote.status !== 'SETTLE') throw new BadRequestException('پرداخت هنوز نهایی نشده است.');
      }
      const payment = await tx.payment.create({ data: { orderId, customerId: purchase.order.customerId,
        amountToman: purchase.amountToman, method: 'torob_pay', status: 'succeeded', referenceId: purchase.id } });
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'paid', orderStatus: 'processing' } });
      await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'settled' } });
      await this.inventory.syncOrderStock(tx, orderId, 'sold');
      await this.cashback.grant({ sourceKey: cashbackPaymentSourceKey(payment.id), orderId, receivedToman: purchase.amountToman }, tx);
      await tx.orderEvent.create({ data: { orderId, fromStatus: 'pending', toStatus: 'paid', note: 'پرداخت ترب‌پی تأیید و نهایی شد.' } });
      await this.notifications.notifyForOrder(orderId, { toCustomer: true, toPublishers: true, type: 'payment_verified', titleFa: 'پرداخت ترب‌پی تأیید شد', bodyFa: `پرداخت سفارش ${purchase.order.orderNumber} با موفقیت نهایی شد.`, entityKind: 'Order', entityId: orderId }, tx);
    });
  }

  async refund<T>(orderId: string, complete: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.locked(orderId, async tx => {
      const purchase = await tx.torobPayTransaction.findUnique({ where: { orderId } });
      if (!purchase?.paymentToken) throw new BadRequestException('تراکنش ترب‌پی یافت نشد.');
      if (purchase.status === 'cancelled') return complete(tx);
      const remote = await this.client.request<RemoteStatus>(`payment/v1/status?paymentToken=${encodeURIComponent(purchase.paymentToken)}`);
      this.assertRemote(remote, purchase);
      if (remote.status !== 'REVERT') {
        const result = await this.client.request<{ transactionId: string }>('payment/v1/cancel', { paymentToken: purchase.paymentToken });
        if (result.transactionId !== purchase.id) throw new BadRequestException('شناسه استرداد نامعتبر است.');
      }
      await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'cancelled' } });
      return complete(tx);
    });
  }

  async cancelUnpaid(orderId: string, actorId?: string) {
    return this.locked(orderId, async tx => {
      const purchase = await tx.torobPayTransaction.findUnique({ where: { orderId }, include: { order: true } });
      if (!purchase) throw new NotFoundException('تراکنش یافت نشد.');
      if (['settled', 'cancelled'].includes(purchase.status) || purchase.order.paymentStatus === 'paid') throw new BadRequestException('برای سفارش پرداخت‌شده ترب‌پی از استرداد پرداخت استفاده کنید.');
      if (['initiating', 'initiation_unknown'].includes(purchase.status)) throw new BadRequestException('وضعیت شروع پرداخت قطعی نیست؛ ابتدا تراکنش باید توسط پشتیبانی ترب‌پی بررسی شود.');
      let refunded = false;
      if (purchase.paymentToken && purchase.status !== 'reverted') {
        const remote = await this.client.request<RemoteStatus>(`payment/v1/status?paymentToken=${encodeURIComponent(purchase.paymentToken)}`);
        this.assertRemote(remote, purchase);
        if (remote.status === 'SETTLE') throw new BadRequestException('پرداخت نهایی شده است؛ ابتدا وضعیت پرداخت را بررسی و سپس از استرداد استفاده کنید.');
        if (remote.status !== 'REVERT') {
          const response = await this.client.request<{ transactionId: string }>(`payment/v1/${remote.status === 'PENDING' ? 'revert' : 'cancel'}`, { paymentToken: purchase.paymentToken });
          if (response.transactionId !== purchase.id) throw new BadRequestException('شناسه لغو تراکنش نامعتبر است.');
          refunded = remote.status === 'VERIFY';
        }
      }
      await tx.torobPayTransaction.update({ where: { orderId }, data: { status: 'reverted' } });
      await tx.order.update({ where: { id: orderId }, data: { orderStatus: 'cancelled', ...(refunded ? { paymentStatus: 'refunded' } : {}) } });
      await this.inventory.syncOrderStock(tx, orderId, 'none', actorId);
      await tx.orderEvent.create({ data: { orderId, actorId, toStatus: 'cancelled', note: 'سفارش پرداخت‌نشده ترب‌پی لغو شد.' } });
      return { id: orderId, cancelled: true, message: 'سفارش ترب‌پی لغو و موجودی آزاد شد.' };
    });
  }

  onModuleInit() {
    this.timer = setInterval(() => { void this.reconcilePending().catch(() => this.logger.warn('TorobPay background reconciliation failed; will retry.')); }, 30000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  private async reconcilePending() {
    if (this.checking || !this.client.configured()) return;
    this.checking = true;
    try {
      const abandoned = await this.prisma.torobPayTransaction.findMany({ where: { status: 'created', createdAt: { lt: new Date(Date.now() - 30 * 60000) } }, take: 20 });
      for (const purchase of abandoned) await this.cancelUnpaid(purchase.orderId);
      const purchases = await this.prisma.torobPayTransaction.findMany({ where: { status: 'pending' }, orderBy: { updatedAt: 'asc' }, take: 20 });
      for (const purchase of purchases) {
        try { await this.reconcile(purchase.orderId); }
        catch { this.logger.warn(`TorobPay reconciliation will retry for order ${purchase.orderId}`); }
        // Rotate pending rows so an abandoned purchase cannot starve newer ones.
        await this.prisma.torobPayTransaction.update({ where: { id: purchase.id }, data: { updatedAt: new Date() } });
      }
    } finally { this.checking = false; }
  }
}

function torobPayCartItems(
  items: { id: string; titleFa: string; quantity: number; lineTotalToman: bigint; gatewayFeeToman?: bigint | null }[],
  gatewayFeeToman: bigint,
) {
  const goodsToman = items.reduce((sum, item) => sum + item.lineTotalToman, 0n);
  // Work in whole rials. The cumulative shares assign every rial of the saved price increase.
  const feeRial = BigInt(tomanToRial(gatewayFeeToman));
  let cumulativeGoods = 0n;
  let assignedFee = 0n;
  return items.flatMap(item => {
    cumulativeGoods += item.lineTotalToman;
    const cumulativeFee = goodsToman > 0n ? feeRial * cumulativeGoods / goodsToman : 0n;
    const lineFee = item.gatewayFeeToman == null ? cumulativeFee - assignedFee : item.gatewayFeeToman * 10n;
    const lineRial = BigInt(tomanToRial(item.lineTotalToman)) + lineFee;
    assignedFee = cumulativeFee;

    const quantity = BigInt(item.quantity);
    const unitRial = lineRial / quantity;
    const remainder = Number(lineRial % quantity);
    const row = { id: item.id, name: item.titleFa, category: 'بازی رومیزی', commissionType: 0,
      count: item.quantity - remainder, amount: Number(unitRial) };
    // Group units of the same product by price when their line total does not divide evenly.
    return remainder === 0 ? [row] : [row, { ...row, id: `${item.id}-remainder`, count: remainder, amount: row.amount + 1 }];
  });
}
