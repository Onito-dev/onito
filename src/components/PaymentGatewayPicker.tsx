import type { CheckoutModel } from './CheckoutView';
import { formatToman } from '../lib/utils';
import { PaymentGatewayCard } from './PaymentGatewayCard';

export type PaymentGatewayModel = Pick<CheckoutModel,
  'paymentGateway' | 'setPaymentGateway' | 'isTorobPay' | 'isDigipay' |
  'isSubmitting' | 'gatewayPendingOrderId' | 'cardPayable' | 'torobLoading' |
  'hasInstallmentItems' | 'torobQuote' | 'setPayWithWallet' | 'digiLoading' |
  'digiQuote' | 'finalPayable'> & { gatewaySelectionNotice?: string };

export function PaymentGatewayPicker({ model: m }: { model: PaymentGatewayModel }) {
  const radio = { name: 'payment-gateway', disabled: m.isSubmitting || !!m.gatewayPendingOrderId };

  return <fieldset className="my-3 min-w-0 space-y-2 rounded-xl border border-[var(--cs-border-subtle)] p-2 sm:p-4">
    <legend className="px-2 font-bold">روش پرداخت</legend>
    {m.gatewaySelectionNotice && <p role="status" className="text-sm leading-7">{m.gatewaySelectionNotice}</p>}
    <PaymentGatewayCard
      gateway="card_to_card"
      selected={m.paymentGateway ? m.paymentGateway === 'card_to_card' : !m.isTorobPay && !m.isDigipay}
      totalToman={m.cardPayable}
      radio={radio}
      onSelect={() => m.setPaymentGateway('card_to_card')}
    />
    {m.torobLoading && <p role="status" className="text-sm">در حال بررسی امکان پرداخت با ترب‌پی…</p>}
    {m.hasInstallmentItems ? <p className="text-sm leading-7">برای پرداخت کل سفارش با ترب‌پی یا دیجی‌پی، کالاهای دارای اقساط فروشگاه را با روش پرداخت دلخواه از صفحهٔ محصول به سبد اضافه کنید.</p> : m.torobQuote?.eligible && (
      <PaymentGatewayCard
        gateway="torob_pay"
        selected={m.isTorobPay}
        totalToman={m.torobQuote.totalToman}
        fee={{ percent: m.torobQuote.priceIncreasePercent, amountToman: m.torobQuote.feeToman }}
        radio={radio}
        onSelect={() => { m.setPaymentGateway('torob_pay'); m.setPayWithWallet(false); }}
      />
    )}
    {m.digiLoading && <p role="status" className="text-sm">در حال بررسی دسترسی دیجی‌پی…</p>}
    {!m.hasInstallmentItems && m.digiQuote?.eligible && (
      <PaymentGatewayCard
        gateway="digipay"
        selected={m.isDigipay}
        totalToman={m.digiQuote.totalToman}
        fee={{ percent: m.digiQuote.priceIncreasePercent, amountToman: m.digiQuote.feeToman }}
        radio={radio}
        onSelect={() => { m.setPaymentGateway('digipay'); m.setPayWithWallet(false); }}
      />
    )}
    {m.isDigipay && <p role="status" aria-live="polite" className="text-sm leading-7">مبلغ کل سفارش با دیجی‌پی {formatToman(m.finalPayable)} است. برای ادامه به دیجی‌پی منتقل می‌شوید؛ بارگذاری رسید لازم نیست.</p>}
    {m.isTorobPay && <p role="status" aria-live="polite" className="text-sm leading-7">مبلغ کل سفارش با ترب‌پی {formatToman(m.finalPayable)} است. برای ادامه به ترب‌پی منتقل می‌شوید؛ بارگذاری رسید لازم نیست.</p>}
    {m.gatewayPendingOrderId && <p role="status" className="text-sm leading-7">سفارش درگاه ثبت شده است. ادامه پرداخت برای همین سفارش انجام می‌شود؛ وضعیت آن را در سفارش‌های خود نیز می‌توانید بررسی کنید.</p>}
  </fieldset>;
}
