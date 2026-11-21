import type { CheckoutModel } from './CheckoutView';
import { formatToman } from '../lib/utils';

export type PaymentGatewayModel = Pick<CheckoutModel,
  'paymentGateway' | 'setPaymentGateway' | 'isTorobPay' | 'isDigipay' |
  'isSubmitting' | 'gatewayPendingOrderId' | 'cardPayable' | 'torobLoading' |
  'hasInstallmentItems' | 'torobQuote' | 'setPayWithWallet' | 'digiLoading' |
  'digiQuote' | 'finalPayable'> & { gatewaySelectionNotice?: string };

export function PaymentGatewayPicker({ model: m }: { model: PaymentGatewayModel }) {
  return <fieldset className="my-4 min-w-0 space-y-3 rounded-xl border border-[var(--cs-border-subtle)] p-4">
    <legend className="px-2 font-bold">روش پرداخت</legend>
    {m.gatewaySelectionNotice && <p role="status" className="text-sm leading-7">{m.gatewaySelectionNotice}</p>}
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="radio" name="payment-gateway" className="mt-1" checked={m.paymentGateway ? m.paymentGateway === 'card_to_card' : !m.isTorobPay} disabled={m.isSubmitting || !!m.gatewayPendingOrderId} onChange={() => m.setPaymentGateway('card_to_card')} />
      <span><strong className="block">کارت‌به‌کارت</strong><small className="block leading-6">{formatToman(m.cardPayable)}</small></span>
    </label>
    {m.torobLoading && <p role="status" className="text-sm">در حال بررسی امکان پرداخت با ترب‌پی…</p>}
    {m.hasInstallmentItems ? <p className="text-sm leading-7">برای پرداخت کل سفارش با ترب‌پی یا دیجی‌پی، کالاهای دارای اقساط فروشگاه را با روش پرداخت دلخواه از صفحهٔ محصول به سبد اضافه کنید.</p> : m.torobQuote?.eligible && <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="radio" name="payment-gateway" className="mt-1" checked={m.isTorobPay} disabled={m.isSubmitting || !!m.gatewayPendingOrderId} onChange={() => { m.setPaymentGateway('torob_pay'); m.setPayWithWallet(false); }} />
      <span><strong className="block">{m.torobQuote.title || 'پرداخت اقساطی با ترب‌پی'}</strong><small className="block leading-6">{m.torobQuote.description || 'شرایط اقساط در درگاه ترب‌پی مشخص می‌شود.'}</small><small className="block leading-6">مبلغ کل: {formatToman(m.torobQuote.totalToman)} · افزایش قیمت: {m.torobQuote.priceIncreasePercent.toLocaleString('fa-IR')}٪ ({formatToman(m.torobQuote.feeToman)})</small></span>
    </label>}
    {m.digiLoading && <p role="status" className="text-sm">در حال بررسی دسترسی دیجی‌پی…</p>}
    {!m.hasInstallmentItems && m.digiQuote?.eligible && <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="radio" name="payment-gateway" className="mt-1" checked={m.isDigipay} disabled={m.isSubmitting || !!m.gatewayPendingOrderId} onChange={() => { m.setPaymentGateway('digipay'); m.setPayWithWallet(false); }} />
      <span><strong className="block">دیجی‌پی</strong><small className="block leading-6">روش و شرایط پرداخت در درگاه دیجی‌پی انتخاب می‌شود.</small><small className="block leading-6">مبلغ کل: {formatToman(m.digiQuote.totalToman)} · افزایش قیمت: {m.digiQuote.priceIncreasePercent.toLocaleString('fa-IR')}٪ ({formatToman(m.digiQuote.feeToman)})</small></span>
    </label>}
    {m.isDigipay && <p role="status" aria-live="polite" className="text-sm leading-7">مبلغ کل سفارش با دیجی‌پی {formatToman(m.finalPayable)} است. برای ادامه به دیجی‌پی منتقل می‌شوید؛ بارگذاری رسید لازم نیست.</p>}
    {m.isTorobPay && <p role="status" aria-live="polite" className="text-sm leading-7">مبلغ کل سفارش با ترب‌پی {formatToman(m.finalPayable)} است. برای ادامه به ترب‌پی منتقل می‌شوید؛ بارگذاری رسید لازم نیست.</p>}
    {m.gatewayPendingOrderId && <p role="status" className="text-sm leading-7">سفارش درگاه ثبت شده است. ادامه پرداخت برای همین سفارش انجام می‌شود؛ وضعیت آن را در سفارش‌های خود نیز می‌توانید بررسی کنید.</p>}
  </fieldset>;
}
