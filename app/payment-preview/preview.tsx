'use client';
import { useState } from 'react';
import { ArrowLeft, Check, CreditCard, Package, ShieldCheck } from 'lucide-react';
import { PaymentGatewayPicker, type PaymentGatewayModel } from '@/src/components/PaymentGatewayPicker';
import { OnitoLogo } from '@/src/components/OnitoLogo';
import { formatToman } from '@/src/lib/utils';
import theme from '@/app/design-preview/preview.module.css';
import s from '@/app/design-preview/commerce/commerce.module.css';

const goods = 1350000;
const discount = 150000;
const shipping = 80000;
const cardTotal = goods - discount + shipping;
const quote = (percent: number) => {
  const fee = Math.round((goods - discount) * percent / 100);
  return { key: 'preview', eligible: true, totalToman: cardTotal + fee, feeToman: fee, priceIncreasePercent: percent };
};

export default function PaymentPreview() {
  const [gateway, setGateway] = useState<'card_to_card' | 'torob_pay' | 'digipay'>('card_to_card');
  const [notice, setNotice] = useState('');
  const torobQuote = quote(5), digiQuote = quote(7);
  const selected = gateway === 'digipay' ? digiQuote : gateway === 'torob_pay' ? torobQuote : null;
  const gatewayName = gateway === 'digipay' ? 'دیجی‌پی' : gateway === 'torob_pay' ? 'ترب‌پی' : 'کارت‌به‌کارت';
  const model: PaymentGatewayModel = {
    paymentGateway: gateway, setPaymentGateway: value => { setGateway(value); setNotice(''); },
    isTorobPay: gateway === 'torob_pay', isDigipay: gateway === 'digipay',
    isSubmitting: false, hasInstallmentItems: false, torobLoading: false, digiLoading: false,
    torobQuote, digiQuote, cardPayable: cardTotal, finalPayable: selected?.totalToman ?? cardTotal,
    setPayWithWallet: () => {}, gatewayPendingOrderId: null,
  };

  return <div className={theme.page}>
    <header className="mx-auto flex max-w-[1240px] items-center justify-between border-b border-[var(--line)] px-6 py-5">
      <div className="flex items-center gap-3"><OnitoLogo size={42}/><span className="font-bold">اونیتو</span></div>
      <span className="rounded-full bg-[var(--tint-bg)] px-4 py-2 text-sm text-[var(--purple)]">پیش‌نمایش تعاملی</span>
    </header>
    <main className={`${s.main} ${s.flow}`}>
      <ol className={s.journey} aria-label="مراحل خرید">{['سبد خرید','تحویل','پرداخت'].map((label, index) => <li className={s.reached} key={label} aria-current={index === 2 ? 'step' : undefined}><span>{index < 2 ? <Check size={13} aria-hidden="true"/> : '۳'}</span>{label}</li>)}</ol>
      <div className={s.heading}><div><span className={s.eyebrow}>آخرین قدم خرید</span><h1>پرداخت سفارش</h1></div><span className="text-sm text-[var(--muted)]">انتخاب درگاه و مشاهده مبلغ نهایی</span></div>
      <p className="mb-6 rounded-xl border border-[var(--line)] bg-[var(--tint-bg)] px-4 py-3 text-sm leading-7 text-[var(--ink)]">این صفحه برای نمایش ظاهر پرداخت است. مبلغ‌ها و نرخ‌های ۵٪ ترب‌پی و ۷٪ دیجی‌پی نمونه‌اند؛ نرخ واقعی از پنل مدیریت تعیین می‌شود.</p>
      <div className={s.layout}>
        <div className={s.content}>
          <div className={s.deliveryRecap}><div><strong>آدرس و روش تحویل</strong><span>تهران · نشانی نمونه · ارسال پستی</span></div><span className="text-sm text-[var(--purple)]">تکمیل شده</span></div>
          <section className={s.panel}>
            <div className={s.panelTitle}><h2><CreditCard size={20} aria-hidden="true"/>انتخاب روش پرداخت</h2></div>
            <PaymentGatewayPicker model={model}/>
          </section>
          <section className={s.panel}>
            <div className={s.panelTitle}><h2><Package size={20} aria-hidden="true"/>کالاهای این سفارش</h2><span>۱ بازی و افزودنی</span></div>
            <div className="flex flex-wrap items-center justify-between gap-4 py-3"><div><h3 className="font-bold">بازی رومیزی کاتان</h3><p className="mt-2 text-sm text-[var(--muted)]">نسخه فارسی · یک عدد · طرح نقدی</p><p className="mt-2 text-sm text-[var(--muted)]">افزودنی: محافظ کارت‌ها</p></div><strong>{formatToman(goods)}</strong></div>
          </section>
        </div>
        <aside className={s.summary}>
          <section className={s.panel}>
            <h2 className={s.summaryTitle}>خلاصه سفارش</h2>
            <dl className={s.totals}><div><dt>کالا و افزودنی</dt><dd>{formatToman(goods)}</dd></div><div><dt>تخفیف خرید</dt><dd>− {formatToman(discount)}</dd></div><div><dt>ارسال</dt><dd>{formatToman(shipping)}</dd></div>{selected && <div><dt>افزایش قیمت {gatewayName}</dt><dd>{formatToman(selected.feeToman)}</dd></div>}<div><dt>روش پرداخت</dt><dd>{gatewayName}</dd></div></dl>
            <div className={s.payable} aria-live="polite"><span>{selected ? `مبلغ کل در ${gatewayName}` : 'مبلغ کارت‌به‌کارت'}</span><strong>{formatToman(model.finalPayable)}</strong></div>
            <div className={s.receiptArea}>{selected ? <p className={s.smallNote}>شرایط و مراحل پرداخت را در درگاه {gatewayName} تکمیل می‌کنید. نیازی به ارسال رسید نیست.</p> : <><p className={s.smallNote}>در پرداخت کارت‌به‌کارت، شماره کارت ناشر و فرم بارگذاری رسید در این بخش نمایش داده می‌شود.</p><label className="mt-3 block rounded-xl border border-dashed border-[var(--line)] p-4 text-sm">تصویر رسید واریز<input type="file" accept="image/*" className="mt-3 block w-full text-xs" /></label></>}</div>
            <button type="button" className={s.primary} onClick={() => setNotice(`پیش‌نمایش انتخاب ${gatewayName}؛ مبلغ نهایی ${formatToman(model.finalPayable)}`)}>{selected ? `ادامه پرداخت با ${gatewayName}` : 'ثبت سفارش و ارسال رسید'}<ArrowLeft size={17} aria-hidden="true"/></button>
            {notice && <p role="status" className="mt-4 text-sm leading-7 text-[var(--purple)]">{notice}</p>}
            <p className={s.smallNote}><ShieldCheck size={16} className="ml-1 inline" aria-hidden="true"/>این دکمه فقط پیش‌نمایش را نشان می‌دهد؛ سفارش یا پرداختی ثبت نمی‌شود.</p>
          </section>
        </aside>
      </div>
    </main>
  </div>;
}
