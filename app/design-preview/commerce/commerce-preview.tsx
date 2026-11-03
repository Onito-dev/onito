'use client';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, CheckCircle2, Clock3, Copy, CreditCard, MapPin, Minus, Plus, RotateCcw, ShieldCheck, ShoppingBag, Sparkles, Tag, Trash2, Truck, Wallet, X, XCircle } from 'lucide-react';
import { usePreviewCart, type Outcome, type Shipping } from './cart-context';
import { priceCart } from './pricing';
import shared from '../preview.module.css';
import s from './commerce.module.css';

const money = (amount: number) => amount.toLocaleString('fa-IR');
const digits = (text: string) => text.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const initialAddress = { name: '', phone: '', province: '', city: '', street: '', postal: '' };
const fields = [{ key: 'name', label: 'نام و نام خانوادگی گیرنده', auto: 'name' }, { key: 'phone', label: 'شماره موبایل گیرنده', auto: 'tel-national' }, { key: 'province', label: 'استان', auto: 'address-level1' }, { key: 'city', label: 'شهر', auto: 'address-level2' }, { key: 'street', label: 'نشانی، پلاک و واحد', auto: 'street-address' }, { key: 'postal', label: 'کد پستی ۱۰ رقمی', auto: 'postal-code' }] as const;
type AddressKey = keyof typeof initialAddress;
function validateAddress(address: typeof initialAddress) {
  const errors: Partial<Record<AddressKey, string>> = {};
  for (const field of fields) if (!address[field.key].trim()) errors[field.key] = `${field.label} را وارد کنید.`;
  if (address.phone.trim() && !/^09\d{9}$/.test(digits(address.phone).replace(/[\s-]/g, ''))) errors.phone = 'شمارهٔ ۱۱ رقمی با شروع ۰۹ وارد کنید.';
  if (address.postal.trim() && !/^\d{10}$/.test(digits(address.postal).replace(/\s/g, ''))) errors.postal = 'کد پستی باید ۱۰ رقم باشد.';
  return errors;
}

type Totals = ReturnType<typeof priceCart>;
function Journey({ step }: { step: number }) {
  const stages = [{ label: 'سبد خرید', href: '/design-preview/cart' }, { label: 'تحویل', href: '/design-preview/checkout' }, { label: 'پرداخت', href: '/design-preview/checkout/payment' }];
  return <ol className={s.journey} aria-label="مراحل خرید">{stages.map((stage, index) => <li key={stage.label} className={index <= step ? s.reached : ''} aria-current={index === step ? 'step' : undefined}><span>{index < step ? <Check size={13} /> : money(index + 1)}</span>{index < step ? <Link href={stage.href}>{stage.label}</Link> : stage.label}</li>)}</ol>;
}

function Benefits({ totals }: { totals: Totals }) {
  const saved = totals.discount + totals.voucher;
  return <div className={s.benefits}>
    {saved > 0 && <div className={s.savedBenefit}><Tag size={20} /><div><span>تخفیف این خرید</span><strong>{money(saved)} <small>تومان</small></strong><p>از مبلغ همین خرید کم شده است.</p></div></div>}
    {totals.cashback > 0 && <div className={s.cashback}><Sparkles size={20} /><div><span>کش‌بک خرید بعدی · ۵٪</span><strong>{money(totals.cashback)} <small>تومان</small></strong><p>اعتبار خرید بعدی، پس از تأیید پرداخت؛ جدا از تخفیف امروز.</p></div></div>}
  </div>;
}

function Summary({ totals, checkout = false, installment = false, benefits = true, showToday = true }: { totals: Totals; checkout?: boolean; installment?: boolean; benefits?: boolean; showToday?: boolean }) {
  const payment = checkout && showToday;
  return <>
    {checkout && !payment && <dl className={s.totals}><div><dt>{money(totals.count)} بازی</dt><dd>{money(totals.goods)} تومان</dd></div><div><dt>ارسال انتخاب‌شده</dt><dd>{money(totals.delivery)} تومان</dd></div></dl>}
    <div className={s.payable}><span>{payment ? 'پرداخت امروز' : checkout ? 'جمع با ارسال' : 'جمع سبد'}</span><strong>{money(payment ? totals.today : totals.total)} <small>تومان</small></strong></div>
    {payment && installment && <p className={s.smallNote}>دو قسط بعدی: {money(totals.remaining)} تومان</p>}
    {benefits && <Benefits totals={totals} />}
    {(!checkout || payment) && <details className={s.priceDetails}><summary>جزئیات مبلغ <Plus size={14} /></summary><dl className={s.totals}>
      <div><dt>قیمت پیش از تخفیف</dt><dd>{money(totals.original)} تومان</dd></div>
      {totals.discount > 0 && <div className={s.saving}><dt>تخفیف کالاها</dt><dd>−{money(totals.discount)} تومان</dd></div>}
      {totals.voucher > 0 && <div className={s.saving}><dt>کد ONITO</dt><dd>−{money(totals.voucher)} تومان</dd></div>}
      <div><dt>ارسال</dt><dd>{checkout ? `${money(totals.delivery)} تومان` : 'در مرحلهٔ تحویل'}</dd></div>
      {payment && <><div><dt>کل سفارش</dt><dd>{money(totals.total)} تومان</dd></div>{totals.walletUsed > 0 && <div><dt>از کیف پول</dt><dd>−{money(totals.walletUsed)} تومان</dd></div>}</>}
    </dl>{payment && <div className={s.reviewLines}>{totals.lines.map(({product,quantity}) => <div key={product.id}><span>{product.title} × {money(quantity)}</span></div>)}</div>}</details>}
  </>;
}

function PublisherCard() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const cardNumber = '0000000000000000';
  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus('idle'), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  async function copyCard() {
    try {
      await navigator.clipboard.writeText(cardNumber);
      setStatus('copied');
    } catch { setStatus('error'); }
  }
  return <div className={s.publisherCard}>
    <div className={s.cardCaption}><span>کارت ناشر · نمونه</span><small>به نام: صاحب حساب نمونه</small></div>
    <div className={s.cardNumberRow}><input aria-label="شماره کارت نمونهٔ ناشر" readOnly dir="ltr" value="0000 0000 0000 0000" onFocus={event => event.currentTarget.select()} /><button type="button" onClick={copyCard} aria-label="کپی شماره کارت نمونهٔ ناشر">{status === 'copied' ? <Check size={16} /> : <Copy size={16} />}<span>{status === 'copied' ? 'کپی شد' : 'کپی'}</span></button></div>
    <p>شماره نمایشی است؛ به آن واریز نکنید.</p>
    <span className={s.copyStatus} role="status">{status === 'copied' ? 'شماره کارت نمونه کپی شد.' : status === 'error' ? 'کپی خودکار انجام نشد؛ شماره را انتخاب و کپی کنید.' : ''}</span>
  </div>;
}

function Coupon() {
  const { cart, coupon, setCoupon } = usePreviewCart();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const totals = priceCart(cart, coupon);
  return <details className={s.checkoutCoupon} ><summary>{coupon ? 'کد ONITO اعمال شده' : 'کد تخفیف دارید؟'} <Plus size={14} /></summary>{coupon ? <div className={s.couponApplied} role="status"><Check size={17} /><span>ONITO · {money(totals.voucher)} تومان تخفیف</span><button type="button" aria-label="حذف کد تخفیف" onClick={() => setCoupon(false)}><X size={17} /></button></div> : <div className={s.couponForm}><label htmlFor="checkout-coupon">کد تخفیف خود را وارد کنید</label><div><input id="checkout-coupon" dir="ltr" value={value} maxLength={30} aria-invalid={!!error} aria-describedby="checkout-coupon-hint" onChange={e => { setValue(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} /><button type="button" onClick={apply}>اعمال کد</button></div><p id="checkout-coupon-hint">کد نمونه: ONITO · صد هزار تومان تخفیف</p>{error && <p role="alert" className={s.errorText}>{error}</p>}</div>}</details>;
  function apply() { if (value.trim().toUpperCase() === 'ONITO') { setCoupon(true); setError(''); } else setError('کد معتبر نمونه ONITO است.'); }
}

function CartLines() {
  const { cart, setCart } = usePreviewCart();
  const [removed, setRemoved] = useState<{ id: string; quantity: number; title: string } | null>(null);
  const totals = priceCart(cart);
  return <>{removed && <div className={s.undo} role="status"><span>{removed.title} حذف شد.</span><button type="button" onClick={() => { setCart(c => ({ ...c, [removed.id]: removed.quantity })); setRemoved(null); }}>برگرداندن <RotateCcw size={14} /></button></div>}{totals.lines.map(({ product, quantity }) => {
    const discount = Math.max(0, product.old - product.price);
    return <article className={s.drawerItem} key={product.id}>
      <div className={s.itemTop}><div className={`${shared.art} ${s.art}`} role="img" aria-label={`تصویر ${product.title}`} style={{ '--art-x': product.art % 2 ? '100%' : '0%', '--art-y': product.art > 1 ? '100%' : '0%' } as CSSProperties} /><div className={s.itemInfo}><h2>{product.title}</h2><span>نسخهٔ استاندارد</span>{discount > 0 && <b className={s.discountBadge}>{money(Math.round(discount / product.old * 100))}٪ تخفیف</b>}</div><button className={s.removeItem} type="button" aria-label={`حذف ${product.title} از سبد`} onClick={() => { setRemoved({ id: product.id, quantity, title: product.title }); setCart(c => ({ ...c, [product.id]: 0 })); }}><Trash2 size={17} /></button></div>
      <div className={s.itemBottom}><div className={s.itemPrice}>{discount > 0 && <del>{money(product.old * quantity)}</del>}<strong>{money(product.price * quantity)} <small>تومان</small></strong></div><div className={s.quantity}><button type="button" aria-label={`کاهش تعداد ${product.title}`} disabled={quantity === 1} onClick={() => setCart(c => ({ ...c, [product.id]: quantity - 1 }))}><Minus size={15} /></button><output aria-live="polite" aria-label={`تعداد ${product.title}`}>{money(quantity)}</output><button type="button" aria-label={`افزایش تعداد ${product.title}`} disabled={quantity >= 5} onClick={() => setCart(c => ({ ...c, [product.id]: quantity + 1 }))}><Plus size={15} /></button></div></div>
    </article>;
  })}</>;
}

export function PreviewCartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { cart, coupon, ready } = usePreviewCart();
  const totals = priceCart(cart, coupon);
  useEffect(() => {
    if (!open) { dialog.current?.close(); return; }
    dialog.current?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  return <dialog ref={dialog} className={`${s.drawer} ${s.main}`} aria-labelledby="preview-cart-title" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
    <div className={s.drawerShell}><header className={s.drawerHeader}><div><ShoppingBag size={23} /><div><h2 id="preview-cart-title">سبد خرید شما</h2><p>{money(totals.count)} بازی در سبد</p></div></div><button type="button" aria-label="بستن سبد خرید" onClick={() => dialog.current?.close()}><X size={21} /></button></header>
    <div className={s.drawerBody}>{!ready ? <p role="status">در حال آماده‌کردن سبد…</p> : totals.count ? <><CartLines /><p className={s.smallNote}>کد تخفیف و شرایط پرداخت را در تسویه‌حساب انتخاب کنید.</p></> : <EmptyCart />}</div>
    {totals.count > 0 && <footer className={s.drawerFooter}><div className={s.drawerTotal}><span>جمع کالاها</span><strong>{money(totals.goods)} <small>تومان</small></strong></div><p className={s.smallNote}>هزینهٔ ارسال در مرحلهٔ بعد مشخص می‌شود.</p>{coupon && <p className={s.appliedHint}><Check size={14} /> کد ONITO: {money(totals.voucher)} تومان از جمع کالاها کم شد.</p>}<Benefits totals={totals} /><Link href="/design-preview/checkout" className={s.primary} onClick={() => dialog.current?.close()}>ادامه و تسویه‌حساب <ArrowLeft size={17} /></Link><button type="button" className={s.continueShopping} onClick={() => dialog.current?.close()}>ادامهٔ انتخاب بازی‌ها</button></footer>}</div>
  </dialog>;
}

export default function CommercePreview({ mode, outcome = 'success' }: { mode: 'cart' | 'checkout' | 'payment' | 'result'; outcome?: Outcome }) {
  const { ready } = usePreviewCart();
  if (!ready) return <main className={`${s.main} ${s.flow}`}><p className={s.loading} role="status">در حال آماده‌کردن سبد پیش‌نمایش…</p></main>;
  return mode === 'result' ? <Result outcome={outcome} /> : mode === 'checkout' || mode === 'payment' ? <Checkout payment={mode === 'payment'} /> : <Cart />;
}
function EmptyCart() {
  const { setCart } = usePreviewCart();
  return <div className={s.empty}><ShoppingBag size={37} /><h1>سبدت منتظر بازی بعدیه.</h1><p>از فروشگاه یک بازی انتخاب کن یا برای بررسی این مسیر، سبد نمونه را پر کن.</p><Link className={s.primary} href="/design-preview/shop">کشف بازی‌ها <ArrowLeft size={17} /></Link><button className={s.textButton} onClick={() => setCart({ cascadia: 1, azul: 1 })}>پر کردن سبد نمونه</button></div>;
}
function Cart() {
  const { cart, coupon } = usePreviewCart();
  const totals = priceCart(cart, coupon);
  return <main className={`${s.main} ${s.flow}`}><Journey step={0} />{!totals.count ? <EmptyCart /> : <><div className={s.heading}><div><h1>سبد خرید شما</h1></div><Link href="/design-preview/shop">ادامهٔ خرید <ArrowLeft size={16} /></Link></div><div className={s.layout}><section className={s.content} aria-label="کالاهای سبد"><div className={s.panel}><CartLines /></div></section><aside className={s.summary} aria-label="خلاصهٔ سبد"><div className={s.panel}><Summary totals={totals} /><Link className={s.primary} href="/design-preview/checkout">ادامه و تسویه‌حساب <ArrowLeft size={17} /></Link><p className={s.smallNote}>ارسال و روش پرداخت در دو قدم بعد انتخاب می‌شوند.</p></div></aside></div></>}</main>;
}

function Checkout({ payment }: { payment: boolean }) {
  const { cart, coupon, setCart, setCoupon, setAttempt, draft, setDraft } = usePreviewCart();
  const router = useRouter();
  const [address, setAddress] = useState(draft?.address || initialAddress);
  const [editingAddress, setEditingAddress] = useState(!draft?.address.name);
  const [errors, setErrors] = useState<Partial<Record<AddressKey, string>>>({});
  const [shipping, setShipping] = useState<Shipping>(draft?.shipping || 'post');
  const [installment, setInstallment] = useState(draft?.installment || false);
  const [wallet, setWallet] = useState(draft?.wallet || false);
  const [outcome, setOutcome] = useState<Outcome>('success');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(draft?.receipt || false);
  const [receiptError, setReceiptError] = useState(false);
  const errorSummary = useRef<HTMLDivElement>(null);
  const totals = priceCart(cart, coupon, shipping, payment && installment, payment && wallet);
  useEffect(() => { setDraft({ address, shipping, installment, wallet, receipt }); }, [address, shipping, installment, wallet, receipt, setDraft]);
  function confirm(event: FormEvent) {
    event.preventDefault(); if (submitting) return;
    const next = validateAddress(address);
    setReceiptError(false);
    setErrors(next);
    if (Object.keys(next).length) {
      if (payment) { router.push('/design-preview/checkout'); return; }
      setEditingAddress(true);
      requestAnimationFrame(() => errorSummary.current?.focus());
      return;
    }
    setDraft({ address, shipping, installment, wallet, receipt });
    if (!payment) { router.push('/design-preview/checkout/payment'); return; }
    if (totals.today > 0 && !receipt) { setReceiptError(true); document.getElementById('preview-receipt-button')?.focus(); return; }
    setSubmitting(true);
    setAttempt({ id: `DEMO-${Date.now()}`, cart: { ...cart }, coupon, shipping, installment, wallet, outcome });
    if (outcome !== 'failed') { setCart({}); setCoupon(false); setDraft(null); }
    router.push(`/design-preview/checkout/result/${outcome}`);
  }
  if (!totals.count) return <main className={`${s.main} ${s.flow}`}><Journey step={payment ? 2 : 1} /><EmptyCart /></main>;
  if (payment && Object.keys(validateAddress(address)).length) return <main className={`${s.main} ${s.flow}`}><Journey step={1} /><div className={s.empty}><MapPin size={32} /><h1>ابتدا اطلاعات تحویل را تکمیل کنید</h1><p>نشانی تحویل را انتخاب کنید تا به پرداخت برسید.</p><Link className={s.primary} href="/design-preview/checkout">انتخاب آدرس و ارسال <ArrowLeft size={16} /></Link></div></main>;
  return <main className={`${s.main} ${s.flow}`}><Journey step={payment ? 2 : 1} /><div className={s.heading}><div><h1>{payment ? 'پرداخت سفارش' : 'سفارش کجا ارسال شود؟'}</h1></div><Link href={payment ? "/design-preview/checkout" : "/design-preview/cart"}>بازگشت</Link></div><form id="preview-checkout-form" noValidate onSubmit={confirm} className={s.layout}>
    <div className={s.content}>{!payment && <>{Object.values(errors).some(Boolean) && <div ref={errorSummary} tabIndex={-1} className={s.errorSummary} role="alert" aria-labelledby="checkout-error-title"><h2 id="checkout-error-title">این موارد را کامل کن:</h2><ul>{fields.filter(field => errors[field.key]).map(field => <li key={field.key}><a href={`#checkout-${field.key}`} onClick={e => { e.preventDefault(); document.getElementById(`checkout-${field.key}`)?.focus(); }}>{errors[field.key]}</a></li>)}</ul></div>}
    <section className={s.panel}><div className={s.panelTitle}><h2><MapPin size={18} /> آدرس تحویل</h2><button type="button" onClick={() => { setEditingAddress(false); setAddress({ name: 'گیرندهٔ نمونه', phone: '09123456789', province: 'تهران', city: 'تهران', street: 'خیابان آزمایشی، پلاک ۱، واحد ۲', postal: '1234567890' }); setErrors({}); }}>انتخاب آدرس نمونه</button></div>{!editingAddress && address.name ? <div className={s.selectedAddress}><MapPin size={22} /><div><strong>{address.name}</strong><p>{address.province}، {address.city}، {address.street}</p><span>موبایل: <bdi>{address.phone}</bdi> · کد پستی: <bdi>{address.postal}</bdi></span></div><button type="button" onClick={() => setEditingAddress(true)}>ویرایش نشانی</button></div> : <div className={s.addressGrid}>{fields.map(field => <div className={`${s.field} ${field.key === 'street' ? s.wide : ''}`} key={field.key}><label htmlFor={`checkout-${field.key}`}>{field.label}</label><input id={`checkout-${field.key}`} autoComplete={field.auto} inputMode={field.key === 'phone' ? 'tel' : field.key === 'postal' ? 'numeric' : 'text'} dir={field.key === 'phone' || field.key === 'postal' ? 'ltr' : 'rtl'} maxLength={field.key === 'street' ? 220 : 70} value={address[field.key]} onChange={e => { setAddress(a => ({ ...a, [field.key]: e.target.value })); setErrors(e => ({ ...e, [field.key]: undefined })); }} aria-invalid={!!errors[field.key]} aria-describedby={errors[field.key] ? `error-${field.key}` : undefined} required />{errors[field.key] && <small id={`error-${field.key}`} className={s.errorText}>{errors[field.key]}</small>}</div>)}</div>}</section>
    <section className={s.panel}><div className={s.panelTitle}><h2><Truck size={18} /> روش ارسال</h2></div>{[{ id: 'post', title: 'پست پیشتاز', note: 'تحویل به شرکت ارسال پس از آماده‌سازی', fee: 75000 }, { id: 'express', title: 'ارسال ویژه', note: 'روش ارسال جایگزین', fee: 125000 }].map(method => <label className={s.option} key={method.id}><input type="radio" name="shipping" checked={shipping === method.id} onChange={() => setShipping(method.id as Shipping)} /><span><strong>{method.title}</strong><small>{method.note}</small></span><b>{money(method.fee)} <small>تومان</small></b></label>)}</section>
    </>}{payment && <><div className={s.deliveryRecap}><MapPin size={19} /><div><strong>{address.name} · {address.city}</strong><span>{shipping === 'express' ? 'ارسال ویژه' : 'پست پیشتاز'} · {money(totals.delivery)} تومان</span></div></div>
    <section className={s.panel}><div className={s.panelTitle}><h2><CreditCard size={18} /> طرح پرداخت</h2></div><label className={s.option}><input type="radio" name="payment" checked={!installment} onChange={() => setInstallment(false)} /><span><strong>پرداخت یکجا</strong><small>تسویهٔ مبلغ کالاها و ارسال</small></span></label><label className={s.option}><input type="radio" name="payment" checked={installment} onChange={() => setInstallment(true)} /><span><strong>سه قسط، بدون کارمزد</strong><small>قسط اول و ارسال امروز؛ دو مرحلهٔ بعد طبق قرارداد</small></span></label>{installment && <div className={s.schedule}>{totals.stages.map((amount, index) => <div key={index}><span>{index === 0 ? 'قسط اول · امروز' : `قسط ${money(index + 1)} · بعداً`}</span><strong>{money(amount)} <small>تومان</small></strong></div>)}<p>هزینهٔ ارسال فقط به پرداخت امروز اضافه می‌شود.</p></div>}<label className={s.walletOption}><input type="checkbox" checked={wallet} onChange={e => setWallet(e.target.checked)} /><Wallet size={19} /><span><strong>استفاده از اعتبار کیف پول</strong><small>موجودی نمونه: ۲۵۰٬۰۰۰ تومان</small></span></label></section>

</>}
    </div><aside className={s.summary} aria-label="خلاصهٔ پرداخت"><div className={s.panel}>{payment && <Coupon />}<Summary totals={totals} checkout installment={installment} showToday={payment} benefits={payment} />{payment && <section className={s.receiptArea}><div className={s.panelTitle}><h2><ShieldCheck size={18} /> رسید واریز</h2></div>{totals.today === 0 ? <p className={s.smallNote}>پرداخت امروز با اعتبار کیف پول پوشش داده شده؛ نیازی به رسید نیست.</p> : <><PublisherCard /><button id="preview-receipt-button" type="button" className={receipt ? s.receiptSelected : s.receiptButton} aria-describedby="preview-receipt-note" onClick={() => { setReceipt(r => !r); setReceiptError(false); }}>{receipt ? <CheckCircle2 size={22} /> : <Plus size={22} />}<span><strong>{receipt ? 'رسید نمونه انتخاب شد' : 'انتخاب رسید نمونه'}</strong><small>{receipt ? 'برای حذف رسید کلیک کنید' : 'بدون بارگذاری فایل یا واریز وجه'}</small></span></button><p id="preview-receipt-note" className={s.smallNote}>تأیید رسید پس از بررسی مالی انجام می‌شود.</p>{receiptError && <p className={s.errorText} role="alert">برای بررسی ادامهٔ مسیر، رسید نمونه را انتخاب کنید.</p>}</>}</section>}<button type="submit" className={s.primary} disabled={submitting}>{submitting ? 'در حال نمایش نتیجه…' : !payment ? 'ادامه به پرداخت' : totals.today === 0 ? 'ثبت سفارش آزمایشی با کیف پول' : 'ثبت سفارش و ارسال رسید نمونه'}<ArrowLeft size={17} /></button></div></aside>
    </form>{payment && <details className={s.demoControls}><summary>تنظیم نتیجهٔ آزمایشی</summary><div className={s.scenario}><label htmlFor="demo-outcome">سناریوی نتیجه، فقط برای بررسی طراحی</label><select id="demo-outcome" value={outcome} onChange={e => setOutcome(e.target.value as Outcome)}><option value="success">پرداخت موفق</option><option value="failed">پرداخت ناموفق</option><option value="pending">در انتظار تأیید</option></select></div></details>}</main>;
}

function Result({ outcome }: { outcome: Outcome }) {
  const { attempt } = usePreviewCart();
  if (!attempt) return <main className={`${s.main} ${s.flow}`}><div className={s.empty}><ShoppingBag size={35} /><h1>هنوز خرید آزمایشی انجام ندادی.</h1><p>اول سبد و تسویه‌حساب را امتحان کن تا نتیجه و خلاصهٔ همان خرید را ببینی.</p><Link href="/design-preview/cart" className={s.primary}>رفتن به سبد خرید <ArrowLeft size={17} /></Link></div></main>;
  const totals = priceCart(attempt.cart, attempt.coupon, attempt.shipping, attempt.installment, attempt.wallet);
  const failed = outcome === 'failed'; const pending = outcome === 'pending';
  return <main className={`${s.main} ${s.flow}`}><section className={`${s.result} ${failed ? s.failure : pending ? s.pending : s.success}`}><span className={s.resultIcon}>{failed ? <XCircle size={40} /> : pending ? <Clock3 size={40} /> : <CheckCircle2 size={40} />}</span><h1>{failed ? 'این بار پرداخت کامل نشد.' : pending ? 'پرداخت در انتظار تأیید است.' : 'خرید آزمایشی با موفقیت کامل شد.'}</h1><p>{failed ? 'کالاها در سبدت مانده‌اند. اطلاعات را بررسی کن و مسیر پرداخت را دوباره امتحان کن.' : pending ? 'در خرید واقعی، نتیجه پس از بررسی به‌روزرسانی می‌شود. اینجا نیازی به پرداخت دوباره نیست.' : 'خلاصهٔ انتخاب‌هایت اینجاست؛ حالا می‌توانی ظاهر پیگیری سفارش را هم ببینی.'}</p><div className={s.resultNumbers}><div><span>شناسهٔ آزمایشی</span><strong dir="ltr">{attempt.id}</strong></div><div><span>{failed ? 'مبلغ تلاش برای پرداخت' : pending ? 'مبلغ در انتظار تأیید' : 'پرداخت امروز در این سناریو'}</span><strong>{money(totals.today)} <small>تومان</small></strong></div></div><div className={s.resultActions}>{failed ? <Link className={s.primary} href="/design-preview/checkout/payment">بازگشت و تلاش دوباره <RotateCcw size={16} /></Link> : <Link className={s.primary} href="/design-preview/orders">دیدن صفحهٔ پیگیری نمونه <ArrowLeft size={17} /></Link>}<Link className={s.secondary} href={failed ? '/design-preview/cart' : '/design-preview/shop'}>{failed ? 'ویرایش سبد' : 'برگشت به فروشگاه'}</Link></div><details className={s.resultDetails}><summary>جزئیات سفارش <Plus size={16} /></summary><div className={s.reviewLines}>{totals.lines.map(({ product, quantity }) => <div key={product.id}><span>{product.title} · {money(quantity)} نسخه</span><strong>{money(product.price * quantity)} <small>تومان</small></strong></div>)}</div><Summary totals={totals} checkout installment={attempt.installment} /><p className={s.smallNote}>آدرس و اطلاعات تماس در این خلاصه ذخیره نشده‌اند. این شناسه در سامانهٔ سفارش‌های واقعی وجود ندارد.</p></details></section></main>;
}
