'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from '../live/storefront-navigation';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowUpLeft, Award, Check, ChevronLeft, Clock3, CreditCard, Dices, LayoutDashboard, LogOut, MapPin, Package, Pencil, Plus, ShieldCheck, Smartphone, Sparkles, Trash2, UserRound, Wallet, X } from 'lucide-react';
import { OnitoLogo } from '@/src/components/OnitoLogo';
import s from './account.module.css';
import { useAuth } from '@/src/context/AuthContext';
import { usePreviewStore } from '../live/store-context';
import { useWallet } from '@/src/lib/wallet';
import { isCustomerOrderVisible } from '@/src/lib/customer-orders';
import { RewardsPanel } from '@/src/components/rewards/rewards-panel';
import { useRewardsRequest } from '@/src/lib/store-rewards';

const money = (value: number) => value.toLocaleString('fa-IR');
const digits = (value: string) => value.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
function phoneNumber(value: string) { let phone = digits(value).replace(/[\s()+.-]/g, ''); if (phone.startsWith('0098')) phone = `0${phone.slice(4)}`; else if (phone.startsWith('98')) phone = `0${phone.slice(2)}`; return phone; }
const sections = [{ id: 'overview', title: 'پیشخوان', icon: LayoutDashboard }, { id: 'orders', title: 'سفارش‌های من', icon: Package }, { id: 'rewards', title: 'مدال‌ها و جوایز', icon: Award }, { id: 'wallet', title: 'کیف پول', icon: Wallet }, { id: 'installments', title: 'اقساط', icon: CreditCard }, { id: 'addresses', title: 'آدرس‌ها', icon: MapPin }, { id: 'settings', title: 'اطلاعات حساب', icon: UserRound }] as const;
type Section = typeof sections[number]['id'];

type Address = { id: number; name: string; city: string; street: string; postal: string; recipient: string; phone: string };

export default function AccountPreview({ mode }: { mode: 'login' | 'register' | 'account' }) {
  const auth = useAuth();
  if (auth.loading) return <main className={s.authMain}><p role="status">در حال بررسی حساب…</p></main>;
  return auth.isAuthenticated ? <Dashboard /> : <AuthPreview key={mode} register={mode === 'register'} />;
}

function AuthPreview({ register }: { register: boolean }) {
  const router = useStorefrontRouter();
  const pathname = usePathname();
  const storefrontBase = useStorefrontBase();
  const auth = useAuth();
  const store = usePreviewStore();
  const [busy, setBusy] = useState(false);
  const [needsRegister, setNeedsRegister] = useState(register);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [passwordMode, setPasswordMode] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);
  const phoneInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (step === 'code') codeInput.current?.focus(); }, [step]);
  useEffect(() => { if (seconds <= 0 || step !== 'code') return; const timer = setTimeout(() => setSeconds(t => t - 1), 1000); return () => clearTimeout(timer); }, [seconds, step]);
  async function sendCode() {
    const normalized = phoneNumber(phone);
    if (!/^09\d{9}$/.test(normalized)) { setError('شماره موبایل را با ۱۱ رقم و شروع ۰۹ وارد کن.'); phoneInput.current?.focus(); return; }
    setBusy(true); setError('');
    try { const result = await auth.requestOtp(normalized); setNeedsRegister(result.needsRegister); setPhone(normalized); setStep('code'); setSeconds(60); }
    catch (err) { setError(err instanceof Error ? err.message : 'ارسال کد ناموفق بود.'); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (passwordMode) {
      const normalized = phoneNumber(phone);
      if (!/^09\d{9}$/.test(normalized)) { setError('شماره موبایل معتبر وارد کن.'); phoneInput.current?.focus(); return; }
      if (!password) { setError('رمز عبور را وارد کن.'); return; }
      setBusy(true); setError('');
      try {
        await auth.login(normalized, password);
        router.push(pathname.startsWith(storefrontBase + '/orders') ? pathname : store.items.length ? '/design-preview/checkout' : '/design-preview/account');
      } catch (err) { setError(err instanceof Error ? err.message : 'ورود ناموفق بود.'); }
      finally { setBusy(false); }
      return;
    }
    if (step === 'phone') { await sendCode(); return; }
    if (!/^\d{5}$/.test(digits(code))) { setError('کد تأیید پنج‌رقمی را وارد کن.'); return; }
    setBusy(true); setError('');
    try {
      if (needsRegister) await auth.registerWithOtp(phone, digits(code), name.trim() || undefined);
      else await auth.loginWithOtp(phone, digits(code));
      router.push(pathname.startsWith(storefrontBase + '/orders') ? pathname : store.items.length ? '/design-preview/checkout' : '/design-preview/account');
    } catch (err) { setError(err instanceof Error ? err.message : 'ورود ناموفق بود.'); }
    finally { setBusy(false); }
  }
  return <main className={s.authMain}>
    <Link href="/design-preview/shop" className={s.back}><ChevronLeft size={15} /> برگشت به بازی‌ها</Link>
    <div className={s.authLayout}>
      <section className={s.authCard} aria-labelledby="auth-title"><span className={s.authIcon}>{step === 'phone' ? <Smartphone size={24} /> : <ShieldCheck size={24} />}</span><div className={s.steps} aria-label={`مرحلهٔ ${step === 'phone' ? '۱' : '۲'} از ۲`}><span className={s.stepDone} /><span className={step === 'code' ? s.stepDone : ''} /></div><h1 id="auth-title">{step === 'code' ? 'کد تأیید را وارد کن.' : register ? 'به جمع اونیتو خوش اومدی.' : 'خوش برگشتی!'}</h1><p className={s.authIntro}>{passwordMode ? 'با شماره موبایل و رمز عبور حساب ناشرت وارد شو و خریدهایت را از همین حساب انجام بده.' : step === 'code' ? <>کد مربوط به شمارهٔ <b dir="ltr">{phone}</b> را وارد کن.</> : 'با شماره موبایلت ادامه بده؛ بدون نیاز به رمز عبور.'}</p>
        <form onSubmit={submit} noValidate>
          {step === 'phone' ? <div className={s.field}><label htmlFor="auth-phone">شماره موبایل</label><input ref={phoneInput} id="auth-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="۰۹۱۲۳۴۵۶۷۸۹" dir="ltr" value={phone} onChange={e => { setPhone(e.target.value); setError(''); }} maxLength={20} aria-invalid={!!error} aria-describedby={error ? 'auth-error auth-hint' : 'auth-hint'} /><small id="auth-hint">{passwordMode ? 'همان شمارهٔ حساب ناشر را وارد کن.' : 'کد تأیید به همین شماره پیامک می‌شود.'}</small></div> : <><div className={s.field}><label htmlFor="auth-code">کد تأیید ۵ رقمی</label><input ref={codeInput} id="auth-code" className={s.codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} maxLength={5} onChange={e => { setCode(digits(e.target.value).replace(/\D/g, '')); setError(''); }} aria-invalid={!!error} aria-describedby={error ? 'auth-error demo-code' : 'demo-code'} /><small id="demo-code">کد پیامک‌شده را وارد کن.</small></div>{needsRegister && <div className={s.field}><label htmlFor="auth-name">نام نمایشی <span>(اختیاری)</span></label><input id="auth-name" autoComplete="nickname" maxLength={50} value={name} onChange={e => setName(e.target.value)} placeholder="دوست داری چی صدات کنیم؟" /></div>}<div className={s.codeActions}><button type="button" onClick={() => { setStep('phone'); setCode(''); setError(''); }}>ویرایش شماره</button><button type="button" disabled={seconds > 0 || busy} onClick={() => { void sendCode(); }}>{seconds > 0 ? `ارسال مجدد تا ${money(seconds)} ثانیه` : 'دریافت دوبارهٔ کد تأیید'}</button></div></>}
          {passwordMode && <div className={s.field}><label htmlFor="auth-password">رمز عبور</label><input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" dir="ltr" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} aria-invalid={!!error} aria-describedby={error ? 'auth-error' : undefined} /><div className={s.codeActions}><button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}>{showPassword ? 'پنهان کردن رمز' : 'نمایش رمز'}</button></div></div>}
          {error && <p id="auth-error" className={s.error} role="alert">{error}</p>}
          <button className={s.primary} type="submit" disabled={busy}>{busy ? "در حال بررسی…" : passwordMode ? 'ورود با رمز عبور' : step === 'phone' ? 'دریافت کد تأیید' : needsRegister ? 'ساخت حساب' : 'ورود به حساب'}<ArrowLeft size={18} /></button>
        </form>
        <div className={s.codeActions}><button type="button" disabled={busy} onClick={() => { setPasswordMode(v => !v); setStep('phone'); setCode(''); setPassword(''); setShowPassword(false); setError(''); }}>{passwordMode ? 'ورود با کد پیامکی' : 'ناشر هستی؟ ورود با رمز عبور'}</button></div>
        {process.env.NODE_ENV === 'development' && <div className={s.demoLogin}>
          <button type="button" className={s.demoButton} disabled={busy} onClick={() => { auth.loginDemo(); router.push('/design-preview/account'); }}><UserRound size={18} />ورود آزمایشی بدون پیامک</button>
          <small>با حساب نمونه، پنل کاربری را بررسی کن.</small>
        </div>}
        <p className={s.switchAuth}>{register ? 'قبلاً عضو شدی؟' : 'تازه به اونیتو رسیدی؟'} <Link href={register ? '/design-preview/login' : '/design-preview/register'}>{register ? 'وارد شو' : 'ثبت‌نام کن'}</Link></p><div className={s.authNote}><ShieldCheck size={16} /><span>با ادامه، قوانین و حریم خصوصی اونیتو را می‌پذیری.</span></div>
      </section>
      <aside className={s.authStory}><OnitoLogo size={76} decorative /><span className={s.eyebrow}>بهانه‌ای برای کنار هم بودن</span><h2>بازی‌ها شروع می‌شن.<br />خاطره‌ها <span>می‌مونن.</span></h2><p>حساب تو، یک جای کوچک برای بازی‌های بزرگ؛ سفارش‌ها، اعتبار خرید و انتخاب‌های بعدی‌ات.</p><div className={s.storyFeatures}><span><Package size={19} /> سفارش‌ها، همیشه در دسترس</span><span><Wallet size={19} /> کش‌بک برای بازی بعدی</span><span><CreditCard size={19} /> پیگیری راحت اقساط</span></div><div className={s.storyDice} aria-hidden="true"><Dices size={100} strokeWidth={1} /></div></aside>
    </div>
  </main>;
}

function Dashboard() {
  const store = usePreviewStore();
  const auth = useAuth();
  const user = auth.user || store.user;
  const orders = store.orders.filter(isCustomerOrderVisible);
  const [active, setActive] = useState<Section>('overview');
  const rewardsRequest = useRewardsRequest();
  useEffect(() => {
    const showRewards = () => { if (window.location.hash === '#rewards') setActive('rewards'); };
    showRewards();
    window.addEventListener('hashchange', showRewards);
    return () => window.removeEventListener('hashchange', showRewards);
  }, []);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [fullName, setFullName] = useState(user.fullName || '');
  const [email, setEmail] = useState(user.email || '');
  const [newAddress, setNewAddress] = useState({ title: '', recipientName: '', phone: '', province: '', city: '', postalCode: '', fullAddress: '' });
  const addressDialog = useRef<HTMLDialogElement>(null);
  const {wallet: actualWallet, loading: walletLoading, refresh: refreshWallet} = useWallet();
  const wallet = { balanceToman:actualWallet.balanceToman, blockedBalanceToman:actualWallet.blockedToman, cashbackEarnedToman:actualWallet.cashbackToman, transactions:actualWallet.transactions };
  const current = orders.filter(o => !['delivered','cancelled','refunded'].includes(o.orderStatus));
  const installments = orders.flatMap(order => (order.installmentSchedule || []).map(stage => ({ order, stage })));
  async function run(action: () => Promise<unknown>, notice: string) {
    if (busy) return; setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(notice); } catch (err) { setError(err instanceof Error ? err.message : 'ذخیره ناموفق بود.'); } finally { setBusy(false); }
  }
  const orderList = <div className={s.orderList}>{store.ordersLoading ? <p role="status">دریافت سفارش‌ها…</p> : store.ordersError ? <div role="alert"><p>دریافت سفارش‌ها ناموفق بود.</p><button onClick={store.refreshOrders}>تلاش مجدد</button></div> : orders.length ? orders.map(order => <article className={s.order} key={order.id}><div className={s.orderIcon}><Package size={23}/></div><div className={s.orderInfo}><strong>{order.items.map(i => i.gameTitleFa).join('، ')}</strong><span><b dir="ltr">{order.orderNumber}</b> · {order.createdAtFa}</span></div><div className={s.orderAmount}><strong>{money(order.totalAmountToman ?? order.finalPayableToman)} <small>تومان</small></strong><span className={order.orderStatus === 'delivered' ? s.delivered : s.pending}>{order.orderStatus === 'delivered' ? 'تحویل‌شده' : 'در جریان'}</span></div><Link className={s.orderMore} aria-label={`جزئیات سفارش ${order.orderNumber}`} href={'/design-preview/orders/'+order.id}><ChevronLeft size={18}/></Link></article>) : <div className={s.empty}><Package size={30}/><h3>هنوز سفارشی ثبت نکرده‌ای.</h3><Link href="/design-preview/shop">کشف بازی‌ها</Link></div>}</div>;
  return <main className={s.dashboard}>
    {auth.isDemo && <p className={s.demoNotice} role="status">حساب آزمایشی · اطلاعات نمونه است؛ ثبت سفارش و تغییر اطلاعات به ورود واقعی نیاز دارد.</p>}
    <nav className={s.crumbs} aria-label="مسیر صفحه"><Link href="/design-preview">خانه</Link><ChevronLeft size={13}/><span>حساب کاربری</span></nav>
    <div className={s.welcome}><div><span className={s.eyebrow}>گوشهٔ خودت در اونیتو</span><h1>سلام، {user.displayName || 'دوست اونیتویی'}!</h1><p>از اینجا حواست به بازی‌ها و خریدهای بعدی‌ات هست.</p></div></div>
    <div className={s.dashboardLayout}><aside className={s.accountSidebar}><div className={s.member}><span><UserRound size={25}/></span><div><strong>{user.displayName}</strong><small dir="ltr">{user.phone}</small></div></div><nav aria-label="بخش‌های حساب کاربری">{sections.map(section => <button key={section.id} onClick={() => { setActive(section.id); setError(''); setMessage(''); }} aria-current={active === section.id ? 'page' : undefined}><section.icon size={18}/>{section.title}{section.id === 'orders' && <b>{money(orders.length)}</b>}</button>)}</nav><button className={s.logout} onClick={auth.logout}><LogOut size={16}/> خروج از حساب</button></aside>
    <section className={s.accountContent} aria-label={sections.find(x => x.id === active)?.title}>
      {active === 'overview' && <><div className={s.stats}><button className={s.balanceCard} onClick={() => setActive('wallet')}><Wallet size={22}/><span>اعتبار کیف پول</span><strong>{money(wallet?.balanceToman || 0)} <small>تومان</small></strong><span>گردش اعتبار <ArrowLeft size={14}/></span></button><button onClick={() => setActive('orders')}><Package size={22}/><span>خریدهای در جریان</span><strong>{money(current.length)} <small>سفارش</small></strong><span>پیگیری سفارش <ArrowLeft size={14}/></span></button><button onClick={() => setActive('installments')}><CreditCard size={22}/><span>اقساط پرداخت‌نشده</span><strong>{money(installments.filter(i => i.stage.status !== 'paid').reduce((a, i) => a + i.stage.amountToman, 0))} <small>تومان</small></strong><span>مشاهدهٔ برنامه <ArrowLeft size={14}/></span></button></div><div className={s.sectionHeading}><h2>آخرین سفارش‌ها</h2><Link href="/design-preview/orders">همهٔ سفارش‌ها</Link></div>{orderList}<div className={s.cashbackBanner}><span><Sparkles size={23}/></span><div><h3>خرید قبلی، همراه بازی بعدی.</h3><p>{money(wallet?.cashbackEarnedToman || 0)} تومان کش‌بک به کیف پولت برگشته.</p></div><Link href="/design-preview/shop">کشف بازی‌ها <ArrowLeft size={16}/></Link></div></>}
      {active === 'orders' && <><div className={s.sectionHeading}><h2>سفارش‌های من</h2><button onClick={store.refreshOrders}>به‌روزرسانی</button></div>{orderList}</>}
      {active === 'rewards' && <div id="rewards">
        <div className={s.sectionHeading}><h2>مدال‌ها و جوایز</h2><a href="/tools/rewards">جوایز در ابزارهای اونیتو <ArrowUpLeft size={15}/></a></div>
        {auth.isDemo ? <p>برای مشاهدهٔ مدال‌ها با حساب واقعی وارد شوید.</p> : <RewardsPanel key={user.id} request={rewardsRequest}/>}
      </div>}
      {active === 'wallet' && <><div className={s.sectionHeading}><h2>کیف پول من</h2><button disabled={walletLoading} onClick={()=>void refreshWallet()}>{walletLoading?"دریافت…":"به‌روزرسانی"}</button></div><div className={s.walletHero}><div><span>اعتبار قابل استفاده</span><strong>{money(wallet?.balanceToman || 0)} <small>تومان</small></strong><p>اعتبار قابل استفاده هنگام پرداخت</p></div><Link href="/design-preview/shop">انتخاب بازی بعدی <ArrowLeft size={17}/></Link></div><div className={s.walletFacts}><div><Sparkles size={19}/><span>مجموع کش‌بک دریافتی</span><strong>{money(wallet?.cashbackEarnedToman || 0)} تومان</strong></div><div><ShieldCheck size={19}/><span>اعتبار مسدودشده</span><strong>{money(wallet?.blockedBalanceToman || 0)} تومان</strong></div></div><div className={s.sectionHeading}><h2>گردش اعتبار</h2></div><div className={s.transactions}>{wallet?.transactions.map(t => <div key={t.id}><span className={s.transactionIn}><Wallet size={18}/></span><div><strong>{t.titleFa}</strong><small>{t.dateFa} · {t.descriptionFa}</small></div><b>{money(t.amountToman)} <small>تومان</small></b></div>)}</div>{!wallet?.transactions.length && <p className={s.smallNote}>هنوز تراکنشی ثبت نشده است.</p>}</>}
      {active === 'installments' && <><div className={s.sectionHeading}><h2>برنامهٔ اقساط</h2></div>{installments.length ? installments.map(({order, stage}) => <div className={s.installmentCard} key={stage.id || order.id+'-'+stage.cartItemId+'-'+stage.installmentNumber}><div className={s.installmentTitle}><CreditCard size={23}/><div><h3>{stage.title}</h3><p>{order.orderNumber} · {stage.dueDateFa}</p></div></div><div className={s.installmentRow}><span className={stage.status === 'paid' ? s.paidStep : s.futureStep}>{stage.status === 'paid' ? <Check size={16}/> : money(stage.installmentNumber)}</span><div><strong>{stage.status === 'paid' ? 'پرداخت‌شده' : ['under_review','pending_review'].includes(stage.status) ? 'در انتظار بررسی رسید' : stage.status === 'rejected' ? 'رسید رد شده' : 'در انتظار پرداخت'}</strong></div><b>{money(stage.amountToman)} <small>تومان</small></b></div><Link href={'/design-preview/orders/'+order.id}>جزئیات و پرداخت قسط <ArrowLeft size={16}/></Link></div>) : <p>خرید اقساطی ثبت نشده است.</p>}</>}
      {active === 'addresses' && <><div className={s.sectionHeading}><h2>آدرس‌های من</h2><button onClick={() => { setError(''); addressDialog.current?.showModal(); }}><Plus size={16}/> آدرس جدید</button></div>{!user.addresses.length ? <div className={s.empty}><MapPin size={35}/><h3>بازی بعدی‌ات کجا بیاد؟</h3><p>هنوز آدرسی ثبت نکرده‌ای.</p><button className={s.primary} onClick={() => addressDialog.current?.showModal()}>افزودن آدرس <Plus size={17}/></button></div> : <div className={s.addressList}>{user.addresses.map(a => <article key={a.id}><div><h3><MapPin size={18}/>{a.title || a.recipientName}</h3>{a.isDefault && <span className={s.delivered}>پیش‌فرض</span>}</div><p>{a.province}، {a.city}، {a.fullAddress}</p><small>گیرنده: {a.recipientName} · {a.phone}</small><small>کد پستی: {a.postalCode}</small><footer><button disabled={busy || a.isDefault} onClick={() => void run(() => auth.setDefaultAddress(a.id), 'آدرس پیش‌فرض تغییر کرد.')}>انتخاب به‌عنوان پیش‌فرض</button><button disabled={busy} aria-label={`حذف آدرس ${a.title || a.recipientName}`} onClick={() => void run(() => auth.deleteAddress(a.id), 'آدرس حذف شد.')}><Trash2 size={16}/></button></footer></article>)}</div>}</>}
      {active === 'settings' && <><div className={s.sectionHeading}><h2>اطلاعات حساب</h2><Pencil size={18}/></div><form className={s.settingsForm} onSubmit={e => { e.preventDefault(); void run(() => auth.updateProfile({displayName:displayName.trim(),fullName:fullName.trim(),email:email.trim()}),'اطلاعات حساب ذخیره شد.'); }}>{[['profile-name','نام نمایشی',displayName,setDisplayName],['profile-fullname','نام و نام خانوادگی',fullName,setFullName],['profile-email','ایمیل',email,setEmail]].map(([id,label,value,setter]) => <div className={s.field} key={String(id)}><label htmlFor={String(id)}>{String(label)}</label><input id={String(id)} value={String(value)} type={id === 'profile-email' ? 'email' : 'text'} onChange={e => (setter as (v:string)=>void)(e.target.value)} maxLength={100}/></div>)}<div className={s.profilePhone}><Smartphone size={18}/><span>شماره موبایل</span><b dir="ltr">{user.phone}</b></div><button className={s.primary} type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ تغییرات'} <Check size={17}/></button></form></>}
      {error && <p role="alert" className={s.error}>{error}</p>}
    </section></div><div className={s.feedback} role="status">{message}</div>
    <dialog ref={addressDialog} className={s.dialog} aria-labelledby="address-title"><button className={s.close} disabled={busy} aria-label="بستن فرم آدرس" onClick={() => addressDialog.current?.close()}><X size={21}/></button><h2 id="address-title">آدرس جدید</h2><form onSubmit={e => { e.preventDefault(); void run(async () => { await auth.addAddress(newAddress); addressDialog.current?.close(); }, 'آدرس ذخیره شد.'); }}>{[['title','عنوان آدرس'],['recipientName','نام گیرنده'],['phone','موبایل گیرنده'],['province','استان'],['city','شهر'],['fullAddress','نشانی کامل، پلاک و واحد'],['postalCode','کد پستی']].map(([key,label]) => <div className={s.field} key={key}><label htmlFor={'address-'+key}>{label}</label><input id={'address-'+key} required={key !== 'title'} value={newAddress[key as keyof typeof newAddress]} onChange={e => setNewAddress(a => ({...a,[key]:e.target.value}))} inputMode={key === 'phone' ? 'tel' : key === 'postalCode' ? 'numeric' : 'text'} maxLength={key === 'fullAddress' ? 500 : 100}/></div>)}{error && <p role="alert" className={s.error}>{error}</p>}<button className={s.primary} disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ آدرس'} <Check size={17}/></button></form></dialog>
  </main>;
}
