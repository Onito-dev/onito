'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from './storefront-navigation';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Check, Copy, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { Order } from '@/src/types';
import { useCheckout, type CheckoutModel } from '@/src/components/CheckoutView';
import { StoreRewardChoices } from '@/src/components/rewards/store-reward-choices';
import { PaymentGatewayPicker } from '@/src/components/PaymentGatewayPicker';
import { ReceiptImageUploader } from '@/src/components/ReceiptImageUploader';
import { useAuth } from '@/src/context/AuthContext';
import { validateConnectedCart } from '@/src/lib/connected-cart';
import { formatToman, formatNumberFa } from '@/src/lib/utils';
import AccountPreview from '../account/account-preview';
import { usePreviewStore, type PreviewStore } from './store-context';
import { LiveImage } from './live-image';
import s from '../commerce/commerce.module.css';
const amount = formatToman;
type Props = { setItems: PreviewStore['setItems'] };
function Progress({ step }: { step: number }) {
  const base = useStorefrontBase();
  return <ol className={s.journey} aria-label="مراحل خرید">{['سبد خرید','تحویل','پرداخت'].map((label, i) => <li key={label} className={i <= step ? s.reached : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Check size={13} /> : formatNumberFa(i+1)}</span>{i < step ? <Link href={[base+'/cart',base+'/checkout',base+'/checkout/payment'][i]}>{label}</Link> : label}</li>)}</ol>;
}
function Benefits({ model: m }: { model: CheckoutModel }) {
  return <div className={s.benefits}>{m.checkoutSavedToman + m.discountAmount > 0 && <div className={s.savedBenefit}><div><span>تخفیف این خرید</span><strong>{amount(m.checkoutSavedToman + m.discountAmount)}</strong></div></div>}{m.checkoutCashback.totalToman > 0 && <div className={s.cashback}><div><span>کش‌بک خرید بعدی</span><strong>{amount(m.checkoutCashback.totalToman)}</strong></div></div>}</div>;
}
function CartLines({ model: m, setItems }: { model: CheckoutModel; setItems: Props['setItems'] }) {
  return <>{m.itemLines.map(({ item, plan, breakdown }) => <article className={s.drawerItem} key={item.id}><div className={s.itemTop}><LiveImage className={s.art} src={item.coverImage} alt={item.gameTitleFa} /><div className={s.itemInfo}><h2>{item.gameTitleFa}</h2><span>{[item.vendorName, item.editionName, item.tierTitle].filter(Boolean).join(' · ')}</span><span>{plan.title}</span>{item.selectedAddons?.map(a => <span key={a.addonId}>{a.titleFa} · {amount(a.priceToman)}</span>)}</div><button type="button" className={s.removeItem} aria-label={`حذف ${item.gameTitleFa}`} onClick={() => setItems(previous => previous.filter(p => p.id !== item.id))}><Trash2 size={17} /></button></div><div className={s.itemBottom}><div className={s.itemPrice}><strong>{amount(breakdown.totalPayableToman)}</strong>{item.originalUnitPriceToman && item.originalUnitPriceToman > item.unitPriceToman && <del>{amount(item.originalUnitPriceToman * item.quantity)}</del>}</div><div className={s.quantity}><button type="button" disabled={item.quantity <= 1} aria-label={`کاهش تعداد ${item.gameTitleFa}`} onClick={() => setItems(p => p.map(row => row.id === item.id ? { ...row, quantity: Math.max(1,row.quantity-1) } : row))}><Minus size={15} /></button><output aria-live="polite">{formatNumberFa(item.quantity)}</output><button type="button" aria-label={`افزایش تعداد ${item.gameTitleFa}`} onClick={() => setItems(p => p.map(row => row.id === item.id ? { ...row, quantity: row.quantity+1 } : row))}><Plus size={15} /></button></div></div></article>)}</>;
}
function Coupon({ model: m }: { model: CheckoutModel }) {
  const [open, setOpen] = useState(false);
  return <details className={s.checkoutCoupon} onToggle={event => setOpen(event.currentTarget.open)}><summary>{m.couponCode ? `کد ${m.couponCode} اعمال شده` : 'کد تخفیف یا جایزه دارید؟'}<Plus size={14} /></summary>{m.appliedCoupon ? <div className={s.couponApplied}><span>{m.couponCode} · {amount(m.discountAmount)}</span><button type="button" onClick={m.handleRemoveCoupon} aria-label="حذف کد تخفیف">×</button></div> : <div className={s.couponForm}><label htmlFor="live-coupon">کد تخفیف</label><div><input id="live-coupon" dir="ltr" value={m.couponInput} onChange={e => m.setCouponInput(e.target.value)} onKeyDown={e => { if(e.key === 'Enter') {e.preventDefault(); void m.handleApplyCoupon();} }} /><button type="button" disabled={m.couponLoading} onClick={() => void m.handleApplyCoupon()}>{m.couponLoading ? 'بررسی…' : 'اعمال کد'}</button></div></div>}{open && m.isAuthenticated && !m.appliedCoupon && <StoreRewardChoices key={m.user.id} apply={m.handleApplyCoupon} disabled={m.couponLoading}/>}{m.couponMessage && <p role="status" className={s.smallNote}>{m.couponMessage.text}</p>}</details>;
}
function Card({ model: m }: { model: CheckoutModel }) {
  const [copy, setCopy] = useState('');
  useEffect(() => {setCopy('');}, [m.payeeCardNumber]);
  return <div className={s.publisherCard}><div className={s.cardCaption}><span>کارت {m.vendorName}</span><small>به نام: {m.payee?.accountHolderName}</small>{m.payee?.bankName && <small>{m.payee.bankName}</small>}</div><div className={s.cardNumberRow}><input readOnly dir="ltr" aria-label="شماره کارت ناشر" value={m.payeeCardNumber.replace(/[\s-]/g,'').replace(/(.{4})(?=.)/g,'$1 ')} onFocus={e => e.target.select()} /><button type="button" aria-label="کپی شماره کارت ناشر" onClick={async () => {try {await navigator.clipboard.writeText(m.payeeCardNumber.replace(/[^0-9]/g,''));setCopy('شماره کارت کپی شد.');}catch {setCopy('شماره را انتخاب و دستی کپی کنید.');}}}><Copy size={16} />کپی</button></div><span role="status" className={s.copyStatus}>{copy}</span></div>;
}
function MoneyDetails({ model: m }: { model: CheckoutModel }) {
  return <details className={s.priceDetails}><summary>جزئیات مبلغ<Plus size={14}/></summary><dl className={s.totals}><div><dt>کالاها و افزودنی‌ها</dt><dd>{amount(m.itemsTotal)}</dd></div>{m.discountAmount > 0 && <div><dt>کد تخفیف</dt><dd>−{amount(m.discountAmount)}</dd></div>}<div><dt>ارسال</dt><dd>{amount(m.shippingFee)}</dd></div>{m.totalInterest > 0 && <div><dt>هزینهٔ اقساط</dt><dd>{amount(m.totalInterest)}</dd></div>}{m.gatewayFeeToman > 0 && <div><dt>افزایش قیمت {m.gatewayName}</dt><dd>{amount(m.gatewayFeeToman)}</dd></div>}{m.walletApplied > 0 && <div><dt>از کیف پول</dt><dd>−{amount(m.walletApplied)}</dd></div>}<div><dt>کل تعهد سفارش</dt><dd>{amount(m.installmentCommitment + m.shippingFee + m.gatewayFeeToman)}</dd></div></dl></details>;
}
function Address({ model: m }: { model: CheckoutModel }) {
  const labels = { title: 'عنوان نشانی', recipientName: 'نام گیرنده', phone: 'شماره موبایل گیرنده', province: 'استان', city: 'شهر', postalCode: 'کد پستی', fullAddress: 'نشانی کامل، پلاک و واحد' };
  return <section className={s.panel}><div className={s.panelTitle}><h2>آدرس تحویل</h2><button type="button" onClick={() => m.setAddressFormOpen(p => !p)}>{m.addressFormOpen ? 'بستن فرم' : 'آدرس جدید'}</button></div>{m.user.addresses.map(a => <label className={s.option} key={a.id}><input type="radio" name="live-address" checked={m.selectedAddressId === a.id} onChange={() => m.setSelectedAddressId(a.id)} /><span><strong>{a.recipientName || a.title}</strong><small>{a.province}، {a.city}، {a.fullAddress}</small><small>{a.phone} · {a.postalCode}</small></span></label>)}{!m.user.addresses.length && !m.addressFormOpen && <p className={s.smallNote}>برای ادامه یک نشانی اضافه کنید.</p>}{m.addressFormOpen && <div className={s.addressGrid}>{(Object.keys(labels) as Array<keyof typeof labels>).map(key => <div className={`${s.field} ${key === 'fullAddress' ? s.wide : ''}`} key={key}><label htmlFor={`live-address-${key}`}>{labels[key]}</label><input id={`live-address-${key}`} value={m.addressForm[key]} autoComplete={key === 'phone' ? 'tel' : key === 'postalCode' ? 'postal-code' : key === 'fullAddress' ? 'street-address' : key === 'recipientName' ? 'name' : 'off'} inputMode={key === 'phone' ? 'tel' : key === 'postalCode' ? 'numeric' : 'text'} onChange={e => m.setAddressForm(p => ({...p,[key]:e.target.value}))} /></div>)}<button type="button" className={s.primary} disabled={m.addressBusy} onClick={() => void m.handleSaveAddress()}>{m.addressBusy ? 'در حال ذخیره…' : 'ذخیرهٔ آدرس'}</button></div>}{m.addressError && <p role="alert" className={s.errorText}>{m.addressError}</p>}{m.addressNotice && <p role="status" className={s.smallNote}>{m.addressNotice}</p>}</section>;
}
function Shipping({ model: m }: { model: CheckoutModel }) {
  return <section className={s.panel}>
    <div className={s.panelTitle}><h2>روش ارسال</h2></div>
    <p className={s.smallNote}>محصولات عادی یک هزینه ارسال مشترک دارند؛ فقط محصولات مشخص‌شده جداگانه ارسال می‌شوند.</p>
    {m.shippingLoading ? <p role="status">در حال دریافت روش‌های ارسال…</p> : m.shippingError ? <div role="alert"><p>{m.shippingError}</p><button type="button" className={s.textButton} onClick={() => m.setShippingRetry(n => n+1)}>تلاش مجدد</button></div> : m.shippingByGroup.map(group => <div key={group.key}>
      <h3 className={s.lineTitle}>{group.separate ? `ارسال جداگانه — ${group.line.item.gameTitleFa}` : 'ارسال مشترک محصولات'}</h3>
      <p className={s.smallNote}>{group.lines.map(item => item.gameTitleFa).join('، ')}</p>
      {!group.methods.length && <p role="alert" className={s.errorText}>برای این کالا روش ارسال فعالی وجود ندارد.</p>}
      {group.methods.map(method => <label className={s.option} key={method.id}>
        <input type="radio" name={`live-shipping-${group.key}`} checked={m.shippingMethodByGroup[group.key] === method.id} onChange={() => m.setShippingMethodByGroup(p => ({...p,[group.key]:method.id}))} />
        <span><strong>{method.nameFa}</strong></span><b>{method.pricingMode === 'free' ? 'رایگان' : method.pricingMode === 'recipient_pays' ? 'پس‌کرایه' : amount(method.baseCostToman)}</b>
      </label>)}
    </div>)}
  </section>;
}

const CheckoutContext = createContext<{ model: CheckoutModel; result: Order | null } | null>(null);
export function ConnectedCheckoutProvider({ children }: { children: ReactNode }) {
  const base = useStorefrontBase();
  const store = usePreviewStore();
  const router = useStorefrontRouter();
  const [result, setResult] = useState<Order | null>(null);
  const model = useCheckout({ items: store.items, user: store.user, paymentPlans: store.paymentPlans, onGatewayStarted: () => { store.setItems([]); store.refreshOrders(); }, onBack: () => router.push(base + '/cart'), onOrderSuccess: order => {
    setResult(order); store.orderSuccess(order); router.push(base + '/checkout/result/registered');
  }});
  return <CheckoutContext.Provider value={{ model, result }}>{children}</CheckoutContext.Provider>;
}
function useConnectedCheckout() {
  const state = useContext(CheckoutContext);
  if (!state) throw new Error('ConnectedCheckoutProvider is required');
  return state;
}
export default function ConnectedCommerce() {
  const base = useStorefrontBase();
  const store = usePreviewStore();
  const p = { ...store, onOrderSuccess: store.orderSuccess };
  const { model: m, result } = useConnectedCheckout();
  const router = useStorefrontRouter(); const path = usePathname();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [deliveryError, setDeliveryError] = useState('');
  const cartPage = path === base + '/cart';
  const checkout = path.startsWith(base + '/checkout') && !path.includes('/result/');
  const payment = path.endsWith('/payment'); const resultPage = path.includes('/result/');
  const multiplePublishers = new Set(p.items.map(i => i.vendorId)).size > 1;
  const deliveryReady = !!m.currentAddress && m.allShippingSelected;
  const unavailable = m.unresolvedInstallmentLines.length > 0 || multiplePublishers || p.catalogError || p.loading;
  const invalidCart = !validateConnectedCart(p.items, p.games, p.campaigns, p.paymentPlans).ok;
  const cashReady = m.isOnlineGateway ? !!m.gatewayQuote?.eligible && !m.gatewayLoading : m.finalPayable === 0 || (m.vendorLookupDone && m.hasPayeeCard && !!m.receiptImage);
  const goPayment = () => { if (!deliveryReady || invalidCart) { setDeliveryError('آدرس و روش ارسال همهٔ کالاها را انتخاب کنید.'); return; } setDeliveryError(''); router.push(base + '/checkout/payment'); };
  const empty = <EmptyCart />;
  const cartRows = <CartLines model={m} setItems={p.setItems} />;
  return (<main className={`${s.main} ${s.flow}`}>{!resultPage && <Progress step={cartPage ? 0 : payment ? 2 : 1}/>}{!p.cartReady ? <p role="status">در حال آماده‌کردن سبد…</p> : resultPage ? <div className={s.result}>{result && <Check size={32}/>}<h1>{result ? 'سفارش ثبت شد' : 'پیگیری سفارش'}</h1><p>{result ? `شماره سفارش: ${result.orderNumber || result.id}` : 'جزئیات و وضعیت تأیید پرداخت را در سفارش‌های خود ببینید.'}</p><p>ثبت سفارش به معنی تأیید رسید نیست؛ وضعیت پرداخت توسط سرور و بررسی مالی مشخص می‌شود.</p><Link className={s.primary} href={base+'/orders'}>مشاهده و پیگیری سفارش</Link></div> : !p.items.length ? empty : <><div className={s.heading}><h1>{cartPage ? 'سبد خرید شما' : payment ? 'پرداخت سفارش' : 'آدرس و روش تحویل'}</h1><Link href={cartPage ? base+'/shop' : payment ? base+'/checkout' : base+'/cart'}>بازگشت</Link></div>{checkout && (authLoading ? <p role="status">در حال بررسی حساب…</p> : !isAuthenticated ? <AccountPreview mode="login" /> : null)}{(!checkout || isAuthenticated) && <form className={s.layout} noValidate onSubmit={e => {e.preventDefault(); if(cartPage){router.push(base+'/checkout');return;}if(!payment){goPayment();return;}if(deliveryReady && !unavailable && !invalidCart && cashReady) void m.handleSubmitOrder(e);}}><div className={s.content}>{cartPage ? <div className={s.panel}>{cartRows}</div> : !payment ? <><Address model={m}/><Shipping model={m}/></> : <><div className={s.deliveryRecap}><div><strong>{m.currentAddress?.recipientName} · {m.currentAddress?.city}</strong><span>{m.shippingByGroup.map(row => row.method?.nameFa).filter(Boolean).join('، ')}</span></div><Link href={base+'/checkout'}>ویرایش تحویل</Link></div><section className={s.panel}><div className={s.panelTitle}><h2>طرح پرداخت کالاها</h2></div><PaymentGatewayPicker model={m}/>{m.itemLines.map(line => <div key={line.item.id} className={s.plan}><strong>{line.item.gameTitleFa}</strong><span>{line.plan.title}</span>{line.plan.installmentCount > 1 && <details><summary>زمان‌بندی اقساط</summary>{line.breakdown.stages.map(stage => <div key={stage.stageNumber}><span>{stage.stageName} · {stage.dueDateDescription}</span><b>{amount(stage.amountToman)}</b></div>)}<p className={s.smallNote}>این جدول پیش از تخصیص کد تخفیف است؛ مجموع تعهد و پرداخت امروز در خلاصه آمده است.</p></details>}</div>)}{(m.walletCoversAll || m.walletCoversAdvance) ? <label className={s.walletOption}><input type="checkbox" checked={m.payWithWallet} onChange={e=>m.setPayWithWallet(e.target.checked)}/><span><strong>{m.walletCoversAll ? 'پرداخت کامل از کیف پول' : 'قسط اول از کیف پول'}</strong><small>موجودی: {amount(m.walletBalance)}</small></span></label> : <p className={s.smallNote}>موجودی کیف پول: {amount(m.walletBalance)}؛ برای این پرداخت قابل استفاده نیست.</p>}<Link className={s.textButton} href={base+'/cart'}>ویرایش کالاها</Link></section></>}{p.catalogError && <p role="alert" className={s.errorText}>اطلاعات واقعی فروشگاه در دسترس نیست؛ ادامهٔ خرید پس از اتصال سرویس ممکن است.</p>}{invalidCart && !p.catalogError && <p role="alert" className={s.errorText}>قیمت یا شرایط یکی از کالاهای سبد تغییر کرده یا نسخهٔ انتخابی قابل سفارش نیست. آن را حذف و دوباره از فروشگاه انتخاب کنید.</p>}{multiplePublishers && <p role="alert" className={s.errorText}>پرداخت مستقیم به ناشر است؛ کالاهای ناشران مختلف را در سفارش‌های جدا ثبت کنید.</p>}{m.unresolvedInstallmentLines.length > 0 && <p role="alert" className={s.errorText}>طرح اقساط برخی کالاها در دسترس نیست. کالا را با طرح فعال دوباره انتخاب کنید.</p>}{deliveryError && <p role="alert" className={s.errorText}>{deliveryError}</p>}{m.submitError && <p role="alert" className={s.errorText}>{m.submitError}</p>}</div><aside className={s.summary}><div className={s.panel}>{payment && !m.gatewayPendingOrderId && <Coupon model={m}/>}<div className={s.payable}><span>{cartPage ? 'جمع کالاها و افزودنی‌ها' : payment ? m.isOnlineGateway ? `مبلغ کل در ${m.gatewayName}` : 'پرداخت امروز' : 'جمع با ارسال'}</span><strong>{amount(cartPage ? m.itemsTotal + m.totalInterest - m.discountAmount : payment ? m.finalPayable : m.installmentCommitment + m.shippingFee + m.gatewayFeeToman)}</strong></div>{payment && m.hasInstallmentItems && <p className={s.smallNote}>تعهد پرداخت‌های بعدی: {amount(Math.max(0,m.installmentCommitment + m.shippingFee - m.cardPayable))}</p>}{(cartPage || payment) && <Benefits model={m}/>}<MoneyDetails model={m}/>{payment && <details className={s.priceDetails}><summary>توضیحی برای سفارش دارید؟<Plus size={14}/></summary><label className={s.field}>توضیحات سفارش<textarea value={m.orderNotes} maxLength={2000} rows={3} onChange={e=>m.setOrderNotes(e.target.value)}/></label></details>}{payment && <section className={s.receiptArea}>{unavailable || invalidCart ? <p role="alert" className={s.errorText}>ابتدا خطاهای سبد و اتصال فروشگاه را برطرف کنید.</p> : !deliveryReady ? <p role="alert" className={s.errorText}>ابتدا اطلاعات تحویل را تکمیل کنید. <Link href={base+'/checkout'}>بازگشت به تحویل</Link></p> : m.isOnlineGateway ? <p className={s.smallNote}>پرداخت و انتخاب شرایط در درگاه {m.gatewayName} انجام می‌شود. مبلغ کل پیش از ادامه در بالا نمایش داده شده است.</p> : m.finalPayable > 0 ? !m.vendorLookupDone ? <p role="status">دریافت کارت ناشر…</p> : !m.hasPayeeCard ? <p role="alert" className={s.errorText}>کارت ناشر در دسترس نیست؛ ثبت سفارش تا دریافت اطلاعات معتبر ممکن نیست.</p> : <><Card model={m}/><ReceiptImageUploader receiptImage={m.receiptImage} onImageChange={url=>m.setReceiptImage(url || '')} label="تصویر رسید واریز" /><div className={s.field}><label htmlFor="live-deposit-time">ساعت واریز</label><input id="live-deposit-time" type="time" value={m.depositTime} onChange={e=>m.setDepositTime(e.target.value)}/></div></> : <p className={s.smallNote}>مبلغی برای واریز کارت‌به‌کارت باقی نمانده است.</p>}</section>}<button type="submit" className={s.primary} disabled={m.isSubmitting || unavailable || invalidCart || (payment && (!deliveryReady || !cashReady))}>{m.isSubmitting ? 'در حال ثبت سفارش…' : cartPage ? 'ادامه به تحویل' : !payment ? 'ادامه به پرداخت' : m.submitLabel}<ArrowLeft size={17}/></button>{payment && <p className={s.smallNote}>{m.isOnlineGateway ? `با ادامه، سفارش ثبت و به درگاه ${m.gatewayName} منتقل می‌شوید.` : 'با ثبت سفارش، اطلاعات و رسید برای فروشگاه ارسال می‌شوند.'}</p>}</div></aside></form>}</>}</main>
  );
}
function EmptyCart({ drawer = false, onShopNavigate }: { drawer?: boolean; onShopNavigate?: () => void }) {
  const base = useStorefrontBase();
  const Heading = drawer ? 'h2' : 'h1';
  return (
    <div className={s.empty}>
      <ShoppingBag size={32} />
      <Heading>سبد خرید شما خالی است</Heading>
      <Link className={s.primary} href={base + '/shop'} onNavigate={onShopNavigate}>انتخاب بازی</Link>
    </div>
  );
}
export function ConnectedCartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const base = useStorefrontBase();
  const p = usePreviewStore();
  const { model: m } = useConnectedCheckout();
  const dialog = useRef<HTMLDialogElement>(null);
  const cartRows = <CartLines model={m} setItems={p.setItems} />;
  const empty = <EmptyCart drawer onShopNavigate={onClose} />;
  useEffect(() => {
    if (!open) { dialog.current?.close(); return; }
    dialog.current?.showModal();
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [open]);
  return (    <dialog ref={dialog} className={`${s.drawer} ${s.main}`} aria-labelledby="live-cart-title" onClose={onClose} onClick={e=>{if(e.target === e.currentTarget) dialog.current?.close();}}><div className={s.drawerShell}><header className={s.drawerHeader}><h2 id="live-cart-title">سبد خرید شما</h2><button aria-label="بستن سبد خرید" onClick={()=>dialog.current?.close()}>×</button></header><div className={s.drawerBody}>{p.items.length ? cartRows : empty}</div>{p.items.length > 0 && <footer className={s.drawerFooter}><div className={s.drawerTotal}><span>جمع سبد</span><strong>{amount(m.itemsTotal + m.totalInterest - m.discountAmount)}</strong></div><Benefits model={m}/><Link className={s.primary} href={base+'/cart'} onClick={()=>dialog.current?.close()}>بررسی سبد و ادامه</Link></footer>}</div></dialog>

  );
}
