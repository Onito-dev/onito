'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Save, ExternalLink, Copy, Link2, Send, ShieldCheck } from 'lucide-react';
import type { TorobClick, TorobConnection, TorobRemotePage, TorobRemoteProduct, TorobReport, TorobSettingsInput, TorobShop, TorobStatus } from '@onito/shared-types';
import { torobStatuses } from '@onito/shared-types';
import { useAuth } from '@/context/AuthContext';
import { Badge, ErrorBox, Spinner, StatCard } from '@/components/ui';
import { formatDateFa, formatNumberFa, formatToman } from '@/lib/format';
const tabs = ['اتصال و تنظیمات', 'محصولات ترب', 'کلیک‌ها', 'گزارش قیمت', 'صف همگام‌سازی', 'انتقال شارژ'] as const;
const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100';
const buttonBase = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50';
const buttonClass = `${buttonBase} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const primaryClass = `${buttonBase} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`;
const panelClass = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const statusLabels: Record<string, string> = { no_problem: 'بدون مشکل', page_deleted_permanent_content: 'حذف دائم محتوایی', page_deleted_temporary_content: 'حذف موقت محتوایی', page_deleted_temporary_technical: 'حذف موقت فنی', page_not_active: 'غیرفعال', page_not_accessible: 'صفحه در دسترس نیست', in_progress_add: 'در حال افزودن', page_not_available: 'ناموجود', base_not_confirmed: 'در انتظار تأیید دسته', price_not_valid: 'قیمت نامعتبر', base_not_merged: 'ادغام نشده', base_image_rejected: 'تصویر رد شده', active: 'فعال', blocked: 'مسدود', crawler_check: 'در انتظار بررسی فنی', crawler_active: 'در حال بروزرسانی قیمت', pending: 'در صف', sent: 'اعلان پذیرفته شد', failed: 'ناموفق', received: 'بی‌پاسخ', claimed_to_be_corrected: 'اصلاح شده', claimed_to_be_invalid: 'گزارش نادرست', invalidated_by_torob: 'رد شده توسط ترب', approved: 'تأیید فروشگاه', revoked: 'قطع شده', expired: 'منقضی' };
const label = (value: string) => statusLabels[value] || value;
const todayTehran = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date());
const cursorFrom = (link?: string | null) => link ? new URL(link, 'https://api.torob.com').searchParams.get('cursor') || undefined : undefined;
export default function TorobPage() {
    const { api, me } = useAuth();
    const isAdmin = me?.roles?.some(role => ['admin', 'super_admin'].includes(role));
    const [status, setStatus] = useState<TorobStatus | null>(null);
    const [form, setForm] = useState<TorobSettingsInput | null>(null);
    const [tab, setTab] = useState<typeof tabs[number]>(tabs[0]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [shop, setShop] = useState<TorobShop | null>(null);
    const [remote, setRemote] = useState<TorobRemotePage<TorobRemoteProduct> | null>(null);
    const [productStatus, setProductStatus] = useState('');
    const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
    const [clicks, setClicks] = useState<TorobRemotePage<TorobClick> | null>(null);
    const [clickDate, setClickDate] = useState(todayTehran);
    const [clickType, setClickType] = useState('');
    const [guaranteed, setGuaranteed] = useState(false);
    const [clickPage, setClickPage] = useState(1);
    const [reports, setReports] = useState<TorobRemotePage<TorobReport> | null>(null);
    const [reportsPage, setReportsPage] = useState(1);
    const [reportScope, setReportScope] = useState('active');
    const [selectedReports, setSelectedReports] = useState<number[]>([]);
    const [description, setDescription] = useState('');
    const [answerStatus, setAnswerStatus] = useState<'claimed_to_be_corrected' | 'claimed_to_be_invalid'>('claimed_to_be_corrected');
    const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.torob.preview>> | null>(null);
    const [connection, setConnection] = useState<TorobConnection | null>(null);
    const [destination, setDestination] = useState('');
    const [amount, setAmount] = useState('');
    const [transferPreview, setTransferPreview] = useState<Awaited<ReturnType<typeof api.torob.transferPreview>> | null>(null);
    const transferId = useRef<string | null>(null);
    const transferBody = useRef<string | null>(null);
    const callbackHandled = useRef(false);
    const actionLock = useRef(false);
    const load = useCallback(async (replaceForm = false) => {
        const result = await api.torob.status();
        setStatus(result);
        if (replaceForm) {
            const { hasShopToken: _s, hasWebhookToken: _w, ...settings } = result.settings;
            setForm(settings);
        }
    }, [api]);
    const run = useCallback(async (work: () => Promise<void>) => {
        if (actionLock.current)
            return;
        actionLock.current = true;
        setBusy(true);
        setError(null);
        setMessage(null);
        try {
            await work();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'عملیات ناموفق بود.');
        }
        finally {
            actionLock.current = false;
            setBusy(false);
        }
    }, []);
    useEffect(() => { if (isAdmin)
        void run(() => load(true)); }, [isAdmin, run, load]);
    useEffect(() => {
        if (!isAdmin)
            return;
        const timer = setInterval(() => { if (document.visibilityState === 'visible' && !actionLock.current)
            void load().catch(() => undefined); }, 15000);
        return () => clearInterval(timer);
    }, [isAdmin, load]);
    useEffect(() => {
        if (!status || callbackHandled.current)
            return;
        const query = new URLSearchParams(window.location.search);
        const connection_id = query.get('connection_id'), code = query.get('code'), state = query.get('state');
        if (!connection_id)
            return;
        callbackHandled.current = true;
        if (query.get('error')) {
            setError('درخواست اتصال در ترب تأیید نشد.');
            window.history.replaceState(null, '', '/torob');
            return;
        }
        const pending = sessionStorage.getItem('onito_torob_connection');
        if (!code || !state || pending !== JSON.stringify({ connection_id, state })) {
            setError('نشست مرورگر با درخواست اتصال مطابقت ندارد؛ اتصال را دوباره شروع کنید.');
            return;
        }
        void run(async () => {
            const result = await api.torob.confirm({ connection_id, code, state });
            setConnection(result);
            sessionStorage.removeItem('onito_torob_connection');
            window.history.replaceState(null, '', '/torob');
            setMessage('اتصال فروشگاه تأیید شد.');
        });
    }, [status, api, run]);
    const loadProducts = async (cursor?: string) => {
        const result = await api.torob.products({ ...(productStatus ? { status: productStatus } : {}), ...(cursor ? { cursor } : {}), page_size: 50 });
        setRemote(result);
        setSelectedProducts([]);
    };
    const loadClicks = async (page: number) => { const result = await api.torob.clicks({ date: clickDate, page, page_size: 50, ...(clickType ? { click_type: clickType } : {}), ...(guaranteed ? { is_guaranteed: 'true' } : {}) }); setClicks(result); setClickPage(page); };
    const loadReports = async (page: number) => { const result = await api.torob.reports({ active_reports: reportScope, page, page_size: 50 }); setReports(result); setReportsPage(page); setSelectedReports([]); };
    function toggle<T>(values: T[], value: T): T[] { return values.includes(value) ? values.filter(item => item !== value) : [...values, value]; }
    if (!isAdmin)
        return <ErrorBox message="بخش ترب فقط برای مدیر فروشگاه در دسترس است."/>;
    if (!form || !status)
        return <div className="space-y-4">{error ? <ErrorBox message={error}/> : <Spinner />}<button className={buttonClass} onClick={() => void run(() => load(true))}>تلاش مجدد</button></div>;
    const saved = status.settings;
    return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="mb-2 flex items-center gap-3"><h1 className="text-2xl font-bold text-slate-900">ترب</h1><Badge tone={saved.enabled ? 'green' : 'slate'}>{saved.enabled ? 'اتصال فعال در سایت' : 'اتصال غیرفعال'}</Badge></div><p className="text-sm text-slate-500">اتصال فروشگاه، همگام‌سازی محصولات و بررسی عملکرد در ترب</p></div><a className={buttonClass} href="https://github.com/torob/Torob-Sync" target="_blank" rel="noreferrer">راهنمای رسمی <ExternalLink size={16}/></a></div>
    {error && <ErrorBox message={error}/>}{message && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="محصول قابل ارائه" value={formatNumberFa(status.productCount)}/><StatCard label="سفارش منتسب به ترب" value={formatNumberFa(status.attributedOrderCount)}/><StatCard label="بسته در صف ارسال" value={formatNumberFa(status.pendingJobs)}/><StatCard label="بسته ناموفق" value={formatNumberFa(status.failedJobs)}/></div>
    <nav aria-label="بخش‌های ترب" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">{tabs.map(item => <button key={item} type="button" aria-current={tab === item ? 'page' : undefined} className={tab === item ? `${buttonBase} border-indigo-300 bg-indigo-50 text-indigo-700` : buttonClass} onClick={() => setTab(item)}>{item}</button>)}</nav>
    {tab === tabs[0] && <>
      <form className={panelClass} onSubmit={event => { event.preventDefault(); void run(async () => { await api.torob.save(form); await load(true); setShop(null); setMessage('تنظیمات اتصال ذخیره شد.'); }); }}>
        <h2 className="mb-5 flex items-center gap-2 text-lg font-bold"><Link2 size={20}/> تنظیمات اتصال</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {([['storeUrl', 'نشانی فروشگاه'], ['apiUrl', 'نشانی عمومی API'], ['adminUrl', 'نشانی پنل ادمین']] as const).map(([key, title]) => <label key={key} className="space-y-2 text-sm font-medium">{title}<input required type="url" dir="ltr" className={inputClass} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })}/><span className="block text-xs font-normal text-slate-500">فقط پروتکل و دامنه، بدون مسیر اضافی</span></label>)}
          <label className="space-y-2 text-sm font-medium">نوع اتصال<select className={inputClass} value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value as 'shop' | 'generator' })}><option value="shop">فروشگاه مستقل</option><option value="generator">فروشگاه‌ساز (توکن همکاری)</option></select></label>
          {([['shopToken', 'توکن Shop API', saved.hasShopToken], ['webhookToken', 'توکن وب‌هوک', saved.hasWebhookToken]] as const).map(([key, title, exists]) => <label key={key} className="space-y-2 text-sm font-medium">{title}<input type="password" autoComplete="new-password" dir="ltr" className={inputClass} value={form[key] ?? ''} placeholder={exists ? 'توکن ثبت شده؛ برای تغییر وارد کنید' : 'توکن را وارد کنید'} onChange={e => setForm({ ...form, [key]: e.target.value || undefined })}/><span className="block text-xs font-normal text-slate-500">{exists ? <><span>توکن به‌صورت رمزگذاری‌شده ذخیره شده است. </span><button type="button" className="text-red-700 underline" onClick={() => setForm({ ...form, [key]: '' })}>{form[key] === '' ? 'حذف هنگام ذخیره' : 'حذف توکن'}</button></> : 'این توکن را از ترب دریافت کنید؛ دو توکن مستقل هستند.'}</span></label>)}
        </div>
        <div className="my-5 grid gap-3 md:grid-cols-2">{([['enabled', 'فعال‌سازی اتصال ترب'], ['autoSync', 'ارسال خودکار تغییرات محصول و موجودی'], ['orderTracking', 'اجازه دسترسی ترب به سفارش‌های ارجاعی'], ['actionTracking', 'اجازه دسترسی به رویداد خرید ارجاعی']] as const).map(([key, title]) => <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form[key]} onChange={e => setForm({ ...form, [key]: e.target.checked })}/>{title}</label>)}</div>
        <p className="mb-4 text-xs leading-6 text-slate-500">تغییرات خودکار حداکثر هر یک دقیقه بررسی می‌شوند. انتساب خرید تا ۷ روز پس از کلیک معتبر است. فقط سفارش‌های ارجاعی پرداخت‌شده یا تأییدشده و لغوشده در اختیار ترب قرار می‌گیرند.</p>
        <div className="flex flex-wrap gap-3"><button type="submit" disabled={busy} className={primaryClass}>{busy ? <Spinner /> : <Save size={16}/>}ذخیره تنظیمات</button><button type="button" disabled={busy || !saved.hasShopToken || !saved.enabled} className={buttonClass} onClick={() => void run(async () => { setShop(await api.torob.shop()); setMessage('ارتباط با Shop API ترب برقرار است.'); })}><ShieldCheck size={16}/> بررسی اتصال به ترب</button></div>
        <p className="mt-4 text-sm text-slate-500">توکن فروشگاه از <a className="text-indigo-700 underline" href="https://panel.torob.com/s/apiAccess" target="_blank" rel="noreferrer">صفحه دسترسی API پنل ترب</a> و توکن وب‌هوک از پشتیبانی ترب دریافت می‌شود.</p>
      </form>
      {shop && <section className={panelClass}><h2 className="mb-3 text-lg font-bold">{shop.name} <Badge tone={shop.shop_status === 'active' ? 'green' : 'amber'}>{label(shop.shop_status)}</Badge></h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{([['کل محصولات', shop.product_summary.total], ['موجود', shop.product_summary.available], ['ناموجود', shop.product_summary.not_available], ['غیرفعال', shop.product_summary.not_active], ['غیرقابل دسترسی', shop.product_summary.not_accessible], ['حذف شده', shop.product_summary.deleted]] as const).map(([title, value]) => <StatCard key={title} label={title} value={formatNumberFa(value)}/>)}</div><p className="mt-4 text-xs text-slate-500">زمان محاسبه آمار ترب: {shop.product_summary.calculated_at ? formatDateFa(shop.product_summary.calculated_at) : 'هنوز محاسبه نشده'}؛ این آمار لحظه‌ای نیست.</p>{shop.product_summary.not_accessible_errors.map(item => <p key={item.error_title} className="mt-2 break-words text-sm">{item.error_title}: {formatNumberFa(item.count)}</p>)}</section>}
      <section className={panelClass}><h2 className="mb-4 text-lg font-bold">نشانی‌های قابل ثبت در ترب</h2><p className="mb-4 text-sm text-slate-500">Product API v3 با امضای Ed25519 محافظت می‌شود. نشانی‌ها را به پشتیبانی ترب بدهید تا دریافت اطلاعات فعال شود.</p>{Object.entries(status.endpoints).map(([key, url]) => <div key={key} className="mb-3 flex flex-wrap items-center gap-3"><span className="w-24 text-sm">{key === 'products' ? 'محصولات' : key === 'orders' ? 'سفارش‌ها' : 'رویداد خرید'}</span><code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-slate-50 p-3 text-xs">{url}</code><button className={buttonClass} aria-label={`کپی نشانی ${key}`} onClick={() => void run(async () => { await navigator.clipboard.writeText(url); setMessage('نشانی کپی شد.'); })}><Copy size={16}/></button></div>)}<button className={buttonClass} disabled={busy} onClick={() => void run(async () => setPreview(await api.torob.preview()))}>پیش‌نمایش خروجی محصولات</button>{preview && <div className="mt-4 max-h-96 space-y-2 overflow-y-auto">{preview.products.length === 0 && <p className="text-sm text-slate-500">محصول فعالی وجود ندارد.</p>}{preview.products.map(product => <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 text-sm" key={product.page_unique}><a className="text-indigo-700" href={product.page_url} target="_blank" rel="noreferrer">{product.title}</a><span>{formatToman(product.current_price)} · {product.availability ? 'موجود' : 'ناموجود'} · {formatNumberFa(product.image_links.length)} تصویر</span></div>)}</div>}</section>
      {saved.mode === 'generator' && <section className={panelClass}><h2 className="mb-3 text-lg font-bold">اتصال فروشگاه‌ساز</h2><p className="mb-4 text-sm text-slate-500">فقط برای توکن همکاری ترب با IP ثبت‌شده؛ مالک فروشگاه باید اتصال را در ترب تأیید کند. این درخواست ۱۵ دقیقه اعتبار دارد.</p>{connection && <p className="mb-3 text-sm">وضعیت: {label(connection.status)}</p>}<div className="flex flex-wrap gap-3"><button disabled={busy} className={primaryClass} onClick={() => void run(async () => { const result = await api.torob.connect(); setConnection(result); if (result.approve_url) {
            const url = new URL(result.approve_url);
            if (url.protocol !== 'https:' || url.hostname !== 'api.torob.com')
                throw new Error('نشانی تأیید نامعتبر است.');
            sessionStorage.setItem('onito_torob_connection', JSON.stringify({ connection_id: result.connection_id, state: result.state }));
            window.location.assign(url.href);
        } })}>درخواست اتصال</button><button disabled={busy} className={buttonClass} onClick={() => void run(async () => setConnection(await api.torob.connection()))}>بررسی وضعیت اتصال</button><button disabled={busy} className={buttonClass} onClick={() => void run(async () => { await api.torob.disconnect(); setConnection(null); setMessage('اتصال قطع شد.'); })}>قطع اتصال</button></div></section>}
    </>}
    {tab === tabs[1] && <section className={panelClass}><div className="mb-4 flex flex-wrap items-end gap-3"><label className="min-w-48 space-y-2 text-sm">وضعیت محصول<select className={inputClass} value={productStatus} onChange={e => { setProductStatus(e.target.value); setRemote(null); setSelectedProducts([]); }}><option value="">همه وضعیت‌ها</option>{torobStatuses.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><button disabled={busy} className={primaryClass} onClick={() => void run(() => loadProducts())}>دریافت محصولات</button><button disabled={busy || !selectedProducts.length} className={buttonClass} onClick={() => void run(async () => { await api.torob.setActive(selectedProducts, true); await loadProducts(); setMessage('درخواست فعال‌سازی ثبت شد.'); })}>فعال‌سازی انتخاب‌ها</button><button disabled={busy || !selectedProducts.length} className={buttonClass} onClick={() => void run(async () => { await api.torob.setActive(selectedProducts, false); await loadProducts(); setMessage('درخواست غیرفعال‌سازی ثبت شد.'); })}>غیرفعال‌سازی انتخاب‌ها</button></div>
      {!remote ? <p className="text-sm text-slate-500">محصولات را از ترب دریافت کنید تا قیمت و خطاهای خزش نمایش داده شوند.</p> : <><div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3"><input aria-label="انتخاب همه محصولات این صفحه" type="checkbox" checked={remote.results.length > 0 && selectedProducts.length === remote.results.length} onChange={e => setSelectedProducts(e.target.checked ? remote.results.map(p => p.product_id) : [])}/></th><th className="p-3">محصول</th><th className="p-3">قیمت ترب</th><th className="p-3">وضعیت و خطا</th><th className="p-3">آخرین تغییر</th></tr></thead><tbody>{remote.results.map(product => <tr key={product.product_id} className="border-t border-slate-100"><td className="p-3"><input type="checkbox" aria-label={`انتخاب ${product.product_id}`} checked={selectedProducts.includes(product.product_id)} onChange={() => setSelectedProducts(toggle(selectedProducts, product.product_id))}/></td><td className="max-w-64 break-all p-3"><a className="text-indigo-700" href={product.page_url} target="_blank" rel="noreferrer">{product.product_id}</a></td><td className="whitespace-nowrap p-3">{formatToman(product.price)}</td><td className="p-3">{product.statuses.length ? product.statuses.map(label).join('، ') : 'بدون مشکل'}{product.error_title && <p dir="ltr" className="mt-1 break-all text-xs text-red-700">{product.error_title}</p>}</td><td className="whitespace-nowrap p-3">{formatDateFa(product.updated_at)}</td></tr>)}</tbody></table></div>{!remote.results.length && <p className="py-6 text-center text-sm text-slate-500">محصولی یافت نشد.</p>}<div className="mt-4 flex gap-3"><button className={buttonClass} disabled={busy || !remote.previous} onClick={() => void run(() => loadProducts(cursorFrom(remote.previous)))}>قبلی</button><button className={buttonClass} disabled={busy || !remote.next} onClick={() => void run(() => loadProducts(cursorFrom(remote.next)))}>بعدی</button></div></>}
    </section>}
    {tab === tabs[2] && <section className={panelClass}><div className="mb-4 flex flex-wrap items-end gap-3"><label className="space-y-2 text-sm">تاریخ به وقت تهران<input className={inputClass} type="date" max={todayTehran()} value={clickDate} onChange={e => { setClickDate(e.target.value); setClicks(null); }}/></label><label className="space-y-2 text-sm">نوع کلیک<select className={inputClass} value={clickType} onChange={e => { setClickType(e.target.value); setClicks(null); }}><option value="">همه</option><option value="normal">عادی</option><option value="adv_click_bid">ویژه</option><option value="torobpay">ترب‌پی</option></select></label><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={guaranteed} onChange={e => { setGuaranteed(e.target.checked); setClicks(null); }}/>فقط کلیک دارای هزینه ضمانت</label><button disabled={busy || !clickDate} className={primaryClass} onClick={() => void run(() => loadClicks(1))}>دریافت کلیک‌ها</button></div><p className="mb-4 text-xs text-slate-500">کلیک‌های ۶ ساعت اخیر پس از پالایش ترب نمایش داده می‌شوند.</p>{clicks && <><p className="mb-3 text-sm">تعداد کل: {formatNumberFa(clicks.count || 0)}</p><div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr><th className="p-3">محصول</th><th className="p-3">زمان</th><th className="p-3">نوع</th><th className="p-3">هزینه کلیک</th><th className="p-3">هزینه ضمانت</th></tr></thead><tbody>{clicks.results.map((click, index) => <tr className="border-t border-slate-100" key={`${click.product_id}-${click.clicked_at}-${index}`}><td className="max-w-64 break-all p-3">{click.product_id}</td><td className="whitespace-nowrap p-3">{formatDateFa(click.clicked_at)}</td><td className="p-3">{click.click_type}</td><td className="whitespace-nowrap p-3">{formatToman(click.click_price)}</td><td className="whitespace-nowrap p-3">{formatToman(click.buybox_click_price)}</td></tr>)}</tbody></table></div>{!clicks.results.length && <p className="py-6 text-center text-sm text-slate-500">کلیکی برای این فیلتر وجود ندارد.</p>}<div className="mt-4 flex items-center gap-3"><button className={buttonClass} disabled={busy || clickPage <= 1} onClick={() => void run(() => loadClicks(clickPage - 1))}>قبلی</button><span className="text-sm">صفحه {formatNumberFa(clickPage)}</span><button className={buttonClass} disabled={busy || clickPage * 50 >= (clicks.count || 0)} onClick={() => void run(() => loadClicks(clickPage + 1))}>بعدی</button></div></>}</section>}
    {tab === tabs[3] && <section className={panelClass}><div className="mb-4 flex flex-wrap items-end gap-3"><label className="space-y-2 text-sm">گزارش‌ها<select className={inputClass} value={reportScope} onChange={e => { setReportScope(e.target.value); setReports(null); setSelectedReports([]); }}><option value="active">فعال</option><option value="inactive">قدیمی</option></select></label><button className={primaryClass} disabled={busy} onClick={() => void run(() => loadReports(1))}>دریافت گزارش‌ها</button></div>{reports && <><p className="mb-4 text-sm">گزارش بی‌پاسخ: {formatNumberFa(reports.unanswered_count || 0)}</p><div className="space-y-3">{reports.results.map(report => <label key={report.report_id} className="flex gap-3 rounded-lg border border-slate-200 p-4"><input className="mt-1 h-4 w-4" type="checkbox" disabled={!report.is_open || report.status !== 'received'} checked={selectedReports.includes(report.report_id)} onChange={() => setSelectedReports(toggle(selectedReports, report.report_id))}/><span className="min-w-0 flex-1"><span className="font-medium">{report.product_name}</span><span className="mx-2 text-xs text-slate-500">{label(report.status)}</span><span className="mt-2 block text-sm">قیمت فعلی: {formatToman(report.current_price)} · {formatDateFa(report.reported_at)}</span>{report.user_descriptions.map((text, i) => <span className="mt-1 block text-sm text-slate-600" key={i}>{text}</span>)}</span></label>)}</div>{!reports.results.length && <p className="py-6 text-center text-sm text-slate-500">گزارشی وجود ندارد.</p>}<div className="my-4 flex items-center gap-3"><button className={buttonClass} disabled={busy || reportsPage <= 1} onClick={() => void run(() => loadReports(reportsPage - 1))}>قبلی</button><span className="text-sm">صفحه {formatNumberFa(reportsPage)}</span><button className={buttonClass} disabled={busy || reportsPage * 50 >= (reports.count || 0)} onClick={() => void run(() => loadReports(reportsPage + 1))}>بعدی</button></div><form className="grid gap-3 border-t border-slate-200 pt-4 md:grid-cols-2" onSubmit={e => { e.preventDefault(); void run(async () => { const result = await api.torob.answer(selectedReports, answerStatus, description); await loadReports(reportsPage); setMessage(`پاسخ برای ${formatNumberFa(result.answered_report_ids.length)} گزارش ثبت شد.`); }); }}><label className="space-y-2 text-sm">نوع پاسخ<select className={inputClass} value={answerStatus} onChange={e => setAnswerStatus(e.target.value as typeof answerStatus)}><option value="claimed_to_be_corrected">قیمت یا موجودی اصلاح شد</option><option value="claimed_to_be_invalid">گزارش نادرست است</option></select></label><label className="space-y-2 text-sm">توضیح پاسخ<input className={inputClass} maxLength={200} value={description} onChange={e => setDescription(e.target.value)}/></label><button className={primaryClass} disabled={busy || !selectedReports.length}>ثبت پاسخ انتخاب‌ها</button></form></>}</section>}
    {tab === tabs[4] && <section className={panelClass}><div className="mb-4 flex flex-wrap gap-3"><button className={primaryClass} disabled={busy || !saved.enabled || !saved.hasWebhookToken || status.pendingJobs > 0} onClick={() => void run(async () => { const result = await api.torob.sync(); await load(); setMessage(`${formatNumberFa(result.queued)} محصول برای ارسال اعلان در صف قرار گرفت.`); })}><Send size={16}/>همگام‌سازی همه محصولات</button><button className={buttonClass} disabled={busy || !status.failedJobs} onClick={() => void run(async () => { await api.torob.retry(); await load(); setMessage('ارسال بسته‌های ناموفق دوباره در صف قرار گرفت.'); })}><RefreshCw size={16}/>تلاش مجدد خطاها</button><button className={buttonClass} disabled={busy} onClick={() => void run(() => load())}>تازه‌سازی</button></div><p className="mb-4 text-sm leading-7 text-slate-500">هر بسته حداکثر ۱۰۰ محصول دارد. تأیید ارسال فقط به معنی پذیرش اعلان توسط ترب است؛ بروزرسانی نهایی پس از خزش انجام می‌شود. درخواست‌های ناموفق تا ۸ بار با فاصله افزایشی تکرار می‌شوند.</p><p className="mb-4 text-xs text-slate-500">آخرین بررسی تغییرات: {status.lastScanAt ? formatDateFa(status.lastScanAt) : 'هنوز اجرا نشده'}</p><div className="space-y-3">{status.jobs.map(job => <div key={job.id} className="rounded-lg border border-slate-200 p-4"><div className="flex flex-wrap items-center gap-3"><Badge tone={job.status === 'sent' ? 'green' : job.status === 'failed' ? 'red' : 'amber'}>{label(job.status)}</Badge><span className="text-sm">{formatNumberFa(job.itemCount)} محصول · {formatNumberFa(job.attempts)} تلاش</span><time className="text-xs text-slate-500">{formatDateFa(job.createdAt)}</time></div>{job.error && <p className="mt-2 text-sm text-red-700">{job.error}</p>}{job.status === 'pending' && job.attempts > 0 && <p className="mt-2 text-xs text-slate-500">تلاش بعدی: {formatDateFa(job.nextAttemptAt)}</p>}</div>)}{!status.jobs.length && <p className="py-6 text-center text-sm text-slate-500">هنوز اعلانی در صف ثبت نشده است.</p>}</div></section>}
    {tab === tabs[5] && <section className={panelClass}><h2 className="mb-3 text-lg font-bold">انتقال شارژ ترب</h2><p className="mb-5 text-sm text-slate-600">این قابلیت مخصوص توکن فروشگاه است. انتقال شارژ قابل برگشت نیست؛ ابتدا مقصد و اعتبار قابل انتقال را بررسی کنید.</p><form className="max-w-xl space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { setTransferPreview(await api.torob.transferPreview(destination)); }); }}><label className="block space-y-2 text-sm">دامنه فروشگاه مقصد<input className={inputClass} dir="ltr" required pattern="(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}" placeholder="example.ir" value={destination} onChange={e => { setDestination(e.target.value.toLowerCase().trim()); setTransferPreview(null); transferId.current = null; }}/></label><button className={buttonClass} disabled={busy || saved.mode !== 'shop'}>بررسی مقصد و اعتبار</button></form>{transferPreview && <div className="mt-6 max-w-xl space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm">مقصد: <strong>{transferPreview.destination.name}</strong> <bdi>({transferPreview.destination.domain})</bdi></p><p className="text-sm">اعتبار قابل انتقال: {formatToman(transferPreview.transferable_cash)}</p><label className="block space-y-2 text-sm">مبلغ انتقال به تومان<input type="number" min={1} max={Math.min(10000000, transferPreview.transferable_cash)} className={inputClass} value={amount} onChange={e => { setAmount(e.target.value); transferId.current = null; }}/></label><button className={primaryClass} disabled={busy || !Number.isInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > Math.min(10000000, transferPreview.transferable_cash)} onClick={() => {
                    if (!window.confirm(`انتقال غیرقابل برگشت ${formatToman(Number(amount))} به ${transferPreview.destination.name} را تأیید می‌کنید؟`))
                        return;
                    void run(async () => {
                        const fingerprint = JSON.stringify({ destination, amount: Number(amount) });
                        const storageKey = `onito_torob_transfer_${me?.user.id}`;
                        const stored = JSON.parse(localStorage.getItem(storageKey) || 'null') as {
                            fingerprint: string;
                            requestId: string;
                        } | null;
                        if (!transferId.current || transferBody.current !== fingerprint) {
                            transferId.current = stored?.fingerprint === fingerprint ? stored.requestId : crypto.randomUUID();
                            transferBody.current = fingerprint;
                        }
                        localStorage.setItem(storageKey, JSON.stringify({ fingerprint, requestId: transferId.current }));
                        const result = await api.torob.transfer({ destination, amount: Number(amount), request_id: transferId.current });
                        localStorage.removeItem(storageKey);
                        setTransferPreview(null);
                        transferId.current = null;
                        setAmount('');
                        setMessage(`انتقال انجام شد. مانده شارژ: ${formatToman(result.balance)}`);
                    });
                }}>تأیید و انتقال شارژ</button></div>}</section>}
  </div>;
}
