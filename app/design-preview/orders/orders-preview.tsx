'use client';
import { useEffect, useRef, useState } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from '../live/storefront-navigation';
import { ArrowLeft, Check, ChevronLeft, Clock3, Copy, CreditCard, FileText, MapPin, Package, PackageCheck, Search, SearchX, ShieldCheck, Sparkles, Truck, UserRound, Wallet, X } from 'lucide-react';
import { usePreviewStore } from '../live/store-context';
import { LiveImage } from '../live/live-image';
import AccountPreview from '../account/account-preview';
import { useAuth, readStoredAccessToken } from '@/src/context/AuthContext';
import { isCustomerOrderVisible, canPayOrder } from '@/src/lib/customer-orders';
import { resolveOrderVendor } from '@/src/lib/order-mapper';
import { OrderShipments } from '@/src/components/OrderShipments';
import { ReceiptImageUploader } from '@/src/components/ReceiptImageUploader';
import type { Order } from '@/src/types';
import s from './orders.module.css';
const money = (value: number) => value.toLocaleString('fa-IR');
const statusLabels: Record<Order['orderStatus'],string> = { in_review:'در حال بررسی',processing:'در حال آماده‌سازی',production:'در حال تولید',shipped:'تحویل به شرکت ارسال',delivered:'تحویل‌شده',cancelled:'لغوشده',refunded:'بازپرداخت‌شده' };
const paymentLabels: Record<Order['paymentStatus'],string> = { refund_pending:'استرداد در حال بررسی',pending:'در انتظار پرداخت',pending_receipt:'در انتظار بررسی رسید',receipt_uploaded:'رسید ارسال‌شده',verified_paid:'پرداخت تأییدشده',paid:'پرداخت تأییدشده',rejected:'رسید ردشده',installments_active:'اقساط فعال',under_review:'در انتظار بررسی رسید',refunded:'بازپرداخت‌شده' };
function Progress({order}: {order:Order}) {
  const index = order.orderStatus === 'delivered' ? 3 : order.orderStatus === 'shipped' ? 2 : ['processing','production'].includes(order.orderStatus) ? 1 : 0;
  return <ol className={`${s.progress} ${s.compact}`} aria-label="مراحل ارسال سفارش">{['ثبت سفارش','آماده‌سازی','تحویل به پست','تحویل به شما'].map((label,i) => <li key={label} className={i < index || index === 3 ? s.completed : i === index ? s.active : ''} aria-current={i === index ? 'step' : undefined}><span>{i < index || index === 3 ? <Check size={16}/> : <Package size={18}/>}</span><strong>{label}</strong></li>)}</ol>;
}
export default function OrdersPreview({orderId}: {orderId?:string}) {
  const auth = useAuth();
  if (auth.loading) return <main className={s.main}><p role="status">در حال بررسی حساب…</p></main>;
  if (!auth.isAuthenticated) return <AccountPreview mode="login"/>;
  return orderId ? <OrderDetail key={orderId} orderId={orderId}/> : <OrderList/>;
}
function OrderList() {
  const store = usePreviewStore();
  const [filter,setFilter] = useState('all'); const [query,setQuery] = useState('');
  const orders = store.orders.filter(isCustomerOrderVisible);
  const visible = orders.filter(o => (filter === 'all' || filter === 'installments' && !!o.installmentSchedule?.length || filter === 'delivered' && o.orderStatus === 'delivered' || filter === 'current' && o.orderStatus !== 'delivered' && o.orderStatus !== 'refunded') && `${o.orderNumber} ${o.items.map(i=>i.gameTitleFa).join(' ')}`.toLocaleLowerCase('fa').includes(query.trim().toLocaleLowerCase('fa')));
  return <main className={s.main}><nav className={s.crumbs}><Link href="/design-preview/account">حساب کاربری</Link><ChevronLeft size={13}/><span>سفارش‌ها و پیگیری</span></nav><header className={s.heading}><div><span className={s.eyebrow}>از ثبت تا رسیدن به میز بازی</span><h1>بازی‌هات توی چه مرحله‌ان؟</h1><p>وضعیت سفارش، ارسال و پرداخت‌ها را یک‌جا ببین.</p></div><Link href="/design-preview/account"><UserRound size={16}/> حساب کاربری</Link></header>
    <div className={s.summaryCards}>{[{title:'سفارش در جریان',count:orders.filter(o=>!['delivered','refunded'].includes(o.orderStatus)).length,icon:Truck,filter:'current'},{title:'تحویل شده',count:orders.filter(o=>o.orderStatus==='delivered').length,icon:PackageCheck,filter:'delivered'},{title:'خرید مرحله‌ای',count:orders.filter(o=>o.installmentSchedule?.length).length,icon:CreditCard,filter:'installments'}].map(c => <button key={c.filter} onClick={()=>setFilter(filter===c.filter?'all':c.filter)} aria-pressed={filter===c.filter}><c.icon size={22}/><strong>{money(c.count)}</strong><span>{c.title}</span></button>)}</div>
    <div className={s.toolbar}><div className={s.filters}>{[['all','همه'],['current','در جریان'],['delivered','تحویل‌شده'],['installments','اقساطی']].map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</button>)}</div><label className={s.search}><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="جستجوی سفارش" placeholder="شماره سفارش یا نام بازی…"/></label></div>
    {store.ordersLoading ? <p role="status">دریافت سفارش‌ها…</p> : store.ordersError ? <div role="alert"><p>دریافت سفارش‌ها ناموفق بود.</p><button onClick={store.refreshOrders}>تلاش مجدد</button></div> : <><div className={s.resultCount} role="status">{money(visible.length)} سفارش نمایش داده می‌شود</div><div className={s.orderList}>{visible.map(order=><article className={s.orderCard} key={order.id}><div className={s.cardHeader}><div><strong dir="ltr">{order.orderNumber}</strong><span>{order.createdAtFa}</span></div><span className={order.orderStatus==='delivered'?s.deliveredBadge:s.statusBadge}>{statusLabels[order.orderStatus]}</span></div><div className={s.cardProduct}><LiveImage src={order.items[0]?.coverImage} alt={order.items[0]?.gameTitleFa || 'سفارش'} className={s.art}/><div><h2>{order.items.map(i=>i.gameTitleFa).join('، ')}</h2><span>{money(order.items.reduce((a,i)=>a+i.quantity,0))} کالا · {paymentLabels[order.paymentStatus]}</span></div><div className={s.cardPrice}><span>مبلغ سفارش</span><strong>{money(order.totalAmountToman ?? order.finalPayableToman)} <small>تومان</small></strong></div></div><Progress order={order}/><div className={s.cardFooter}><span><ShieldCheck size={15}/>{paymentLabels[order.paymentStatus]}</span><Link href={'/design-preview/orders/'+order.id}>جزئیات و پیگیری <ArrowLeft size={16}/></Link></div></article>)}</div>{!visible.length && <section className={s.empty}><SearchX size={32}/><h2>سفارشی با این مشخصات پیدا نشد.</h2><button onClick={()=>{setFilter('all');setQuery('');}}>نمایش همهٔ سفارش‌ها</button><Link href="/design-preview/shop">کشف بازی‌ها</Link></section>}</>}
    <div className={s.helpStrip}><PackageCheck size={22}/><div><strong>کد رهگیری با شماره سفارش فرق دارد.</strong><p>شماره سفارش برای پیگیری در اونیتو است؛ کد مرسوله پس از ارسال در جزئیات نمایش داده می‌شود.</p></div></div>
  </main>;
}
function OrderDetail({orderId}: {orderId:string}) {
  const base = useStorefrontBase();
  const store=usePreviewStore(); const auth=useAuth();
  const [order,setOrder]=useState<Order|null>(null); const [error,setError]=useState(''); const [retry,setRetry]=useState(0); const [copy,setCopy]=useState('');
  const [receipt,setReceipt]=useState(''); const [target,setTarget]=useState<{amount:number;installmentNumber?:number;cartItemId?:string}|null>(null); const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null); const invoice=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    let alive=true; setOrder(null);setError('');
    async function load(){
      try {
        const get=(token?:string)=>fetch('/api/orders/'+encodeURIComponent(orderId),{headers:{Authorization:'Bearer '+token}});
        let response=await get(auth.tokens?.accessToken);
        if(response.status===401 && await auth.refreshSession()) response=await get(readStoredAccessToken());
        const body=await response.json();
        if(!alive)return;
        if(!response.ok || !body.success || !body.data || !isCustomerOrderVisible(body.data)) {setError(body.message || 'این سفارش در دسترس نیست یا به حساب شما تعلق ندارد.');return;}
        setOrder(body.data);
      } catch {if(alive)setError('ارتباط با سرور برقرار نشد.');}
    }
    void load();return()=>{alive=false;};
  },[orderId,auth.tokens?.accessToken,auth.refreshSession,retry]);
  const vendor=order?resolveOrderVendor(order,store.vendors):null;
  function openReceipt(amount:number,installmentNumber?:number,cartItemId?:string){setTarget({amount,installmentNumber,cartItemId});setReceipt('');setError('');dialog.current?.showModal();}
  async function submitReceipt(){
    if(!receipt || !target || busy)return;setBusy(true);setError('');
    try{const result=await store.submitReceipt(orderId,{receiptImageUrl:receipt,installmentNumber:target.installmentNumber,cartItemId:target.cartItemId});if(!result.ok){setError(result.message);return;}dialog.current?.close();setRetry(n=>n+1);store.refreshOrders();}
    catch{setError('ثبت رسید ناموفق بود.');}finally{setBusy(false);}
  }
  if(!order)return <main className={s.main}><Link href="/design-preview/orders">بازگشت به سفارش‌ها</Link>{error?<div role="alert"><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>تلاش مجدد</button></div>:<p role="status">دریافت جزئیات سفارش…</p>}</main>;
  const address=order.user.address;
  const total=order.totalAmountToman ?? order.finalPayableToman;
  const totals=<dl className={s.totals}><div><dt>کالاها</dt><dd>{money(order.totalItemsPriceToman)} تومان</dd></div>{order.discountAmountToman>0&&<div><dt>کد تخفیف {order.couponCode}</dt><dd>−{money(order.discountAmountToman)} تومان</dd></div>}<div><dt>ارسال</dt><dd>{money(order.shippingFeeToman)} تومان</dd></div>{!!order.gatewayFeeToman&&<div><dt>افزایش قیمت درگاه</dt><dd>{money(order.gatewayFeeToman)} تومان</dd></div>}<div><dt>روش پرداخت</dt><dd>{order.paymentMethod === 'digipay' ? 'دیجی‌پی' : order.paymentMethod === 'torob_pay' ? 'اقساطی ترب‌پی' : order.paymentMethod === 'wallet' ? 'کیف پول' : 'کارت‌به‌کارت'}</dd></div><div className={s.totalRow}><dt>مبلغ کل سفارش</dt><dd>{money(total)} تومان</dd></div><div><dt>وضعیت پرداخت</dt><dd>{paymentLabels[order.paymentStatus]}</dd></div></dl>;
  return <main className={s.main}><nav className={s.crumbs}><Link href="/design-preview/orders">سفارش‌ها</Link><ChevronLeft size={13}/><span>{order.orderNumber}</span></nav><header className={s.heading}><div><span className={s.eyebrow}>جزئیات و پیگیری سفارش</span><h1>سفارش <b dir="ltr">{order.orderNumber}</b></h1><p>ثبت‌شده در {order.createdAtFa}</p></div><Link href="/design-preview/orders">همهٔ سفارش‌ها <ArrowLeft size={16}/></Link></header><div className={s.statusPanel}><div className={s.statusHeading}><span className={s.largeStatus}><Package size={28}/></span><div><h2>{statusLabels[order.orderStatus]}</h2><p>{paymentLabels[order.paymentStatus]}</p></div></div><Progress order={order}/></div>
    <div className={s.detailLayout}><div className={s.detailContent}><section className={s.panel}><div className={s.panelHeading}><h2><Package size={18}/> بازی‌های این سفارش</h2><span>{money(order.items.length)} کالا</span></div>{order.items.map(item=><div className={s.detailProduct} key={item.id}><LiveImage src={item.coverImage} alt={item.gameTitleFa} className={s.art}/><div><h3>{item.gameTitleFa}</h3><span>{item.editionName} · تعداد: {money(item.quantity)}</span>{item.selectedAddons?.map(a=><p key={a.addonId}>{a.titleFa} · {money(a.priceToman)} تومان</p>)}<Link href={'/design-preview/shop/'+encodeURIComponent(store.games.find(g=>g.id===item.gameId)?.slug || item.gameId)}>دیدن بازی</Link></div><strong>{money(item.unitPriceToman*item.quantity)} <small>تومان</small></strong></div>)}</section>
      <section className={s.panel} id="shipment"><div className={s.panelHeading}><h2><Truck size={18}/> پیگیری مرسوله</h2></div><OrderShipments shipments={order.shipments}/></section>
      <section className={s.panel}><div className={s.panelHeading}><h2><MapPin size={18}/> آدرس تحویل</h2></div><div className={s.address}><span><UserRound size={17}/>{address?.recipientName || order.user.name}</span><p>{address?.province}، {address?.city}، {address?.fullAddress}</p><div><span>موبایل: {address?.phone || order.user.phone}</span><span>کد پستی: {address?.postalCode}</span></div></div></section>
      {!!order.installmentSchedule?.length && <section className={s.panel} id="payment-schedule"><div className={s.panelHeading}><h2><CreditCard size={18}/> اقساط این سفارش</h2></div>{order.installmentSchedule.map(stage=><div className={s.installment} key={stage.id || stage.cartItemId+'-'+stage.installmentNumber}><span className={stage.status==='paid'?s.paid:s.unpaid}>{stage.status==='paid'?<Check size={16}/>:money(stage.installmentNumber)}</span><div><strong>{stage.title}</strong><small>{stage.dueDateFa} · {stage.status==='paid'?'پرداخت‌شده':['under_review','pending_review'].includes(stage.status)?'در انتظار بررسی رسید':stage.status==='rejected'?'رسید ردشده':'در انتظار پرداخت'}</small>{stage.receiptImageUrl&&<a href={stage.receiptImageUrl} target="_blank" rel="noreferrer">مشاهدهٔ رسید</a>}</div><b>{money(stage.amountToman)} <small>تومان</small></b>{canPayOrder(order)&&['pending','overdue','rejected'].includes(stage.status)&&<button onClick={()=>openReceipt(stage.amountToman,stage.installmentNumber,stage.cartItemId)}>ارسال رسید</button>}</div>)}</section>}
      {order.notes&&<section className={s.panel}><h2>یادداشت سفارش</h2><p>{order.notes}</p></section>}
    </div><aside className={s.invoiceAside}><section className={s.panel}><div className={s.panelHeading}><h2><FileText size={18}/> خلاصهٔ پرداخت</h2></div>{totals}{!!order.savedToman&&<p>تخفیف کالاها: {money(order.savedToman)} تومان</p>}{!!order.cashbackEarnedToman&&<div className={s.cashback}><Wallet size={20}/><div><span>کش‌بک این سفارش</span><strong>{money(order.cashbackEarnedToman)} تومان</strong><p>اعتبار خرید بعدی طبق وضعیت تأیید پرداخت</p></div></div>}{['torob_pay','digipay'].includes(order.paymentMethod) && order.paymentStatus === 'pending' && <Link className={s.invoiceButton} href={`${base}/checkout/result/${order.paymentMethod === 'digipay' ? 'digipay' : 'torobpay'}?orderId=${order.id}`}>بررسی وضعیت درگاه و ادامه پرداخت</Link>}<button className={s.invoiceButton} onClick={()=>invoice.current?.showModal()}><FileText size={17}/> مشاهدهٔ صورتحساب</button>{canPayOrder(order)&&(order.installmentSchedule || []).reduce((sum,stage)=>sum+stage.amountToman,0)<order.finalPayableToman&&['pending','rejected'].includes(order.paymentStatus)&&<button className={s.invoiceButton} onClick={()=>openReceipt(order.finalPayableToman)}>ارسال رسید پرداخت</button>}{(order.bankReceipt?.receiptImageUrl || order.cardToCardDetails?.receiptImageUrl)&&<a href={order.bankReceipt?.receiptImageUrl || order.cardToCardDetails?.receiptImageUrl} target="_blank" rel="noreferrer">مشاهدهٔ رسید ثبت‌شده</a>}</section></aside></div>
    <dialog ref={invoice} className={s.invoiceDialog}><button className={s.closeDialog} aria-label="بستن صورتحساب" onClick={()=>invoice.current?.close()}><X size={21}/></button><h2>صورتحساب {order.orderNumber}</h2>{totals}<button className={s.invoiceButton} onClick={()=>invoice.current?.close()}>بستن</button></dialog>
    <dialog ref={dialog} className={s.invoiceDialog} onCancel={e=>{if(busy)e.preventDefault();}} aria-labelledby="receipt-title"><button className={s.closeDialog} disabled={busy} aria-label="بستن فرم رسید" onClick={()=>dialog.current?.close()}><X size={21}/></button><h2 id="receipt-title">ارسال رسید {target?.installmentNumber?'قسط '+money(target.installmentNumber):'پرداخت'}</h2><p>مبلغ: {money(target?.amount || 0)} تومان</p><p>{vendor?.nameFa} · {vendor?.bankCardInfo.bankName} · به نام {vendor?.bankCardInfo.accountHolderName}</p>{vendor?.bankCardInfo.cardNumber?<div className={s.tracking}><code dir="ltr">{vendor.bankCardInfo.cardNumber}</code><button onClick={async()=>{try{await navigator.clipboard.writeText(vendor.bankCardInfo.cardNumber.replace(/[^0-9]/g,''));setCopy('شماره کارت کپی شد.');}catch{setCopy('شماره کارت را انتخاب و دستی کپی کنید.');}}}><Copy size={16}/> کپی</button></div>:<p role="alert">اطلاعات کارت ناشر در دسترس نیست.</p>}<p role="status">{copy}</p><ReceiptImageUploader receiptImage={receipt} onImageChange={url=>setReceipt(url || '')} label="تصویر رسید واریز"/>{error&&<p role="alert">{error}</p>}<button className={s.invoiceButton} disabled={busy || !receipt} onClick={()=>void submitReceipt()}>{busy?'در حال ثبت…':'ثبت رسید'}</button></dialog>
  </main>;
}
