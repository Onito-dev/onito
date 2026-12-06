"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PackageCheck, Printer, Scissors, SlidersHorizontal } from "lucide-react";
import type { ApiClient } from "@onito/api-client";
import PostalRecipientEditor, { type PostalRecipient } from "./PostalRecipientEditor";
import { contents, defaultLabelSettings, labelDocument, missingRecipient, sortPostalOrders, type PostalSort, type LabelSettings, type Placement, type PostalOrder, type Sender } from "./postal-labels";

const input = "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-indigo-600";
const button = "min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50";
const workflow = ["processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] as const;

export default function PostalLabels({ api, orders, productId, productTitle, viewerId, publisherName, canUpdate, orderLabel, paymentLabel, onStatusChanged, onRecipientChanged }: {
  api: ApiClient;
  orders: PostalOrder[];
  productId: string;
  productTitle: string;
  viewerId?: string;
  publisherName?: string;
  canUpdate: boolean;
  orderLabel: (status: string) => string;
  paymentLabel: (status: string) => string;
  onStatusChanged: (id: string, status: string) => void;
  onRecipientChanged: (id: string, recipient: PostalRecipient) => void;
}) {
  const storageKey = publisherName === undefined ? "onito-postal-preferences-v2" : `onito-postal-preferences-v2:${viewerId}`;
  const [selected, setSelected] = useState<string[]>([]);
  const selectionKey = viewerId ? `onito-postal-selection-v1:${viewerId}:${productId}` : null;
  const [loadedSelectionKey, setLoadedSelectionKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [cityFilter, setCityFilter] = useState("all");
  const [addonFilter, setAddonFilter] = useState("all");
  const [orderFilter, setOrderFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [addressFilter, setAddressFilter] = useState("all");
  const [sort, setSort] = useState<PostalSort>("date");
  const [settings, setSettings] = useState<LabelSettings>(defaultLabelSettings);
  const [sender, setSender] = useState<Sender>({ name: publisherName ?? "فروشگاه اونیتو", phone: "", address: "", postalCode: "" });
  const [targetStatus, setTargetStatus] = useState<(typeof workflow)[number]>("ready_to_ship");
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [origin, setOrigin] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState(false);
  const [editing, setEditing] = useState<PostalOrder | null>(null);
  const [senderFeedback, setSenderFeedback] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    let restored: string[] = [];
    if (selectionKey) try {
      const saved: unknown = JSON.parse(localStorage.getItem(selectionKey) || "null");
      if (Array.isArray(saved)) restored = [...new Set(saved.filter((id): id is string => typeof id === "string" && id.length > 0))];
    } catch { /* Keep working if saved data is invalid or storage is unavailable. */ }
    setSelected(restored);
    setLoadedSelectionKey(selectionKey);
  }, [selectionKey]);
  useEffect(() => {
    // Restore this account/product before writing, so mounting cannot erase saved checks.
    if (selectionKey && loadedSelectionKey === selectionKey) try {
      localStorage.setItem(selectionKey, JSON.stringify(selected));
    } catch { /* Storage is optional. */ }
  }, [selectionKey, loadedSelectionKey, selected]);

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved?.sender) setSender(prev => Object.fromEntries(Object.entries(prev).map(([key, value]) => [key, typeof saved.sender[key] === "string" ? saved.sender[key] : value])) as Sender);
      if (saved?.settings) setSettings(prev => ({
        ...prev,
        ...Object.fromEntries(["games", "addons", "notes"].filter(key => ["hidden", "inline", "tearoff"].includes(saved.settings[key])).map(key => [key, saved.settings[key]])),
        quantity: typeof saved.settings.quantity === "boolean" ? saved.settings.quantity : prev.quantity,
        orderNumber: typeof saved.settings.orderNumber === "boolean" ? saved.settings.orderNumber : prev.orderNumber,
        perPage: [1, 2, 4, 6, 8].includes(saved.settings.perPage) ? saved.settings.perPage : prev.perPage,
      }));
    } catch { /* Storage is optional. */ }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => {
    if (loaded) try { localStorage.setItem(storageKey, JSON.stringify({ sender, settings })); } catch { /* Keep working without persistence. */ }
  }, [sender, settings, loaded, storageKey]);

  function saveSender() {
    if (Object.values(sender).some(value => !value.trim())) {
      setSenderFeedback({ error: true, text: "نام، شماره تماس، نشانی و کد پستی فرستنده را کامل کنید." });
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({ sender, settings }));
      setSenderFeedback({ error: false, text: "مشخصات فرستنده ذخیره شد؛ دفعه بعد در همین مرورگر به‌صورت خودکار وارد می‌شود." });
    } catch {
      setSenderFeedback({ error: true, text: "مرورگر اجازه ذخیره اطلاعات را نمی‌دهد. تنظیمات ذخیره‌سازی مرورگر را بررسی کنید." });
    }
  }

  const eligible = useMemo(() => orders.filter(o => !["cancelled", "refunded"].includes(o.orderStatus)), [orders]);
  const addons = useMemo(() => [...new Set(eligible.flatMap(o => contents(o, productTitle).flatMap(line => line.addons.map(a => a.titleFa))))].sort((a, b) => a.localeCompare(b, "fa")), [eligible, productTitle]);
  const cities = useMemo(() => [...new Set(eligible.map(o => o.city?.trim()).filter((city): city is string => Boolean(city)))].sort((a, b) => a.localeCompare(b, "fa")), [eligible]);
  const visible = useMemo(() => sortPostalOrders(eligible.filter(o => {
    const extras = contents(o, productTitle).flatMap(line => line.addons);
    const q = search.trim().toLocaleLowerCase("fa");
    return (!q || [o.orderNumber, o.recipientName, o.customerName, o.recipientPhone, o.customerPhone, o.city, o.province, o.postalCode, ...contents(o, productTitle).map(line => line.titleFa), ...extras.map(a => a.titleFa)].some(v => v?.toLocaleLowerCase("fa").includes(q)))
      && (cityFilter === "all" || (cityFilter === "missing" ? !o.city?.trim() : `city:${o.city?.trim()}` === cityFilter))
      && (addonFilter === "all" || (addonFilter === "with" ? extras.length > 0 : addonFilter === "without" ? extras.length === 0 : extras.some(a => `addon:${a.titleFa}` === addonFilter)))
      && (orderFilter === "all" || o.orderStatus === orderFilter)
      && (paymentFilter === "all" || o.paymentStatus === paymentFilter)
      && (addressFilter === "all" || (addressFilter === "complete" ? !missingRecipient(o) : missingRecipient(o)));
  }), productTitle, sort), [eligible, search, cityFilter, addonFilter, orderFilter, paymentFilter, addressFilter, sort, productTitle]);
  // A filter always scopes bulk actions as well as printing.
  const chosen = visible.filter(o => selected.includes(o.orderId));
  const hiddenSelected = eligible.filter(o => selected.includes(o.orderId) && !visible.some(v => v.orderId === o.orderId)).length;
  const allVisible = visible.length > 0 && visible.every(o => selected.includes(o.orderId));
  const doc = useMemo(() => labelDocument(chosen.slice(0, 1), productTitle, sender, settings, origin), [chosen, productTitle, sender, settings, origin]);

  async function print() {
    setError("");
    if (Object.values(sender).some(value => !value.trim())) { setError("نام، شماره، آدرس و کد پستی فرستنده را کامل کنید."); return; }
    const missing = chosen.filter(missingRecipient);
    if (missing.length) {
      setError(`اطلاعات گیرنده ناقص است: ${missing.map(o => o.orderNumber).join("، ")}. ${canUpdate ? "اطلاعات را در فرم همین صفحه تکمیل و ذخیره کنید؛ سپس چاپ بگیرید." : "برای تکمیل اطلاعات با مسئول سفارش‌ها تماس بگیرید."}`);
      if (canUpdate) setEditing(missing[0]);
      return;
    }
    if (!chosen.length) return;
    const win = window.open("", "_blank");
    if (!win) { setError("پنجره چاپ باز نشد؛ بازشدن پنجره‌های جدید را در مرورگر مجاز کنید."); return; }
    win.document.write(labelDocument(chosen, productTitle, sender, settings, origin));
    win.document.close();
    try {
      // Trigger layout so the fonts used by the cards start loading before measuring.
      win.document.body.getBoundingClientRect();
      await Promise.all([
        win.document.fonts.load('400 12pt PostalVazirmatn', 'نشانی گیرنده'),
        win.document.fonts.load('700 12pt PostalVazirmatn', 'نام گیرنده'),
        win.document.fonts.load('400 10pt PostalVazirmatn', '0123456789'),
        win.document.fonts.ready,
        ...Array.from(win.document.images, img => img.decode()),
      ]);
      const overflowing = [...win.document.querySelectorAll("article")].some(card => card.scrollHeight > card.clientHeight + 2 || card.scrollWidth > card.clientWidth + 2);
      if (overflowing) { win.close(); setError("جزئیات بعضی کارت‌ها در اندازه انتخابی جا نمی‌شود. تعداد کارت در هر صفحه را کمتر کنید یا بخشی از جزئیات را غیرفعال کنید."); return; }
      win.focus(); win.print();
    } catch { win.close(); setError("فونت یا لوگوی کارت بارگذاری نشد. اتصال را بررسی کنید و دوباره چاپ بگیرید."); }
  }

  async function updateStatus() {
    if (operation.current || !canUpdate || !chosen.length) return;
    operation.current = true; setBusy(true); setError(""); setMessage("");
    const targets = chosen.filter(o => o.orderStatus !== targetStatus);
    const failures: string[] = [];
    let success = 0;
    try {
      for (const order of targets) {
        try {
          const result = await api.orders.updateStatus(order.orderId, { orderStatus: targetStatus, internalNote: "تغییر وضعیت از بخش برچسب پستی" });
          onStatusChanged(order.orderId, result.orderStatus || targetStatus); success++;
        } catch (err) { failures.push(`${order.orderNumber}: ${err instanceof Error ? err.message : "خطا در تغییر وضعیت"}`); }
      }
      setMessage(targets.length ? `وضعیت ${success.toLocaleString("fa-IR")} سفارش به «${orderLabel(targetStatus)}» تغییر کرد.` : "همه سفارش‌های انتخاب‌شده از قبل در همین وضعیت هستند.");
      if (failures.length) setError(`تغییر وضعیت این سفارش‌ها انجام نشد: ${failures.join("؛ ")}`);
    } finally { operation.current = false; setBusy(false); }
  }

  return <section className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 text-slate-900">
    <div><h2 className="flex items-center gap-2 font-bold"><PackageCheck size={20} aria-hidden="true" />مرکز آماده‌سازی و برچسب پستی</h2><p className="mt-1 text-xs leading-6 text-slate-600">انتخاب مرسوله، کنترل محتویات بسته و چاپ کارت روی کاغذ A4</p></div>
    <div className="space-y-5">
      <fieldset className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2"><legend className="px-2 text-sm font-bold">مشخصات فرستنده</legend>{([["name", "نام فرستنده"], ["phone", "شماره تماس"], ["address", "نشانی کامل"], ["postalCode", "کد پستی"]] as const).map(([key, label]) => <label key={key} className="text-sm">{label}<input className={input} dir={key === "phone" || key === "postalCode" ? "ltr" : "rtl"} value={sender[key]} onChange={e => { setSender({ ...sender, [key]: e.target.value }); setSenderFeedback(null); }} /></label>)}<div className="flex flex-wrap items-center gap-3 sm:col-span-2"><button type="button" onClick={saveSender} className={button}>ذخیره مشخصات فرستنده</button><p className="text-xs leading-6 text-slate-500">مشخصات فرستنده و تنظیمات چاپ در همین مرورگر برای دفعات بعد نگه داشته می‌شوند.</p></div>{senderFeedback && <p role={senderFeedback.error ? "alert" : "status"} className={`rounded-lg p-3 text-sm leading-6 sm:col-span-2 ${senderFeedback.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{senderFeedback.text}</p>}</fieldset>
      <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"><legend className="px-2 text-sm font-bold">طراحی و محتوای کارت</legend><p className="flex items-center gap-2 text-xs leading-6 text-slate-600"><Scissors size={16} aria-hidden="true" />اطلاعات «قابل برش» در پایین کارت و زیر خط‌چین قرار می‌گیرند تا بعد از کنترل بسته جدا شوند.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{([["games", "نام بازی‌ها"], ["addons", "نام افزونه‌ها"], ["notes", "یادداشت مشتری"]] as const).map(([key, label]) => <label key={key} className="text-sm">{label}<select className={input} value={settings[key]} onChange={e => setSettings({ ...settings, [key]: e.target.value as Placement })}><option value="hidden">نمایش داده نشود</option><option value="inline">داخل کارت</option><option value="tearoff">بخش قابل برش</option></select></label>)}<label className="text-sm">کارت در هر صفحه A4<select className={input} value={settings.perPage} onChange={e => setSettings({ ...settings, perPage: Number(e.target.value) })}>{[1, 2, 4, 6, 8].map(n => <option key={n} value={n}>{n.toLocaleString("fa-IR")} کارت</option>)}</select></label></div><div className="flex flex-wrap gap-4">{([["quantity", "نمایش تعداد بازی و افزونه"], ["orderNumber", "نمایش شماره سفارش"]] as const).map(([key, label]) => <label key={key} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={settings[key]} onChange={e => setSettings({ ...settings, [key]: e.target.checked })} />{label}</label>)}</div><p className="text-xs text-slate-500">{publisherName === undefined ? "محتویات همه بازی‌های سفارش نمایش داده می‌شود." : "محتویات محصولات ناشر در سفارش نمایش داده می‌شود."} برای جزئیات زیاد، ۲ یا ۴ کارت در صفحه انتخاب کنید.</p></fieldset>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 disabled:opacity-60"><legend className="mb-2 flex items-center gap-2 text-sm font-bold"><SlidersHorizontal size={16} aria-hidden="true" />فیلتر و دسته‌بندی سفارش‌ها</legend><label className="text-sm">جستجو<input className={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="سفارش، گیرنده، شهر، بازی یا افزونه" /></label><label className="text-sm">شهر گیرنده<select className={input} value={cityFilter} onChange={e => setCityFilter(e.target.value)}><option value="all">همه شهرها</option>{cities.map(city => <option key={city} value={`city:${city}`}>{city}</option>)}<option value="missing">بدون شهر</option></select></label><label className="text-sm">افزونه<select className={input} value={addonFilter} onChange={e => setAddonFilter(e.target.value)}><option value="all">همه سفارش‌ها</option><option value="with">دارای افزونه</option><option value="without">بدون افزونه</option>{addons.map(a => <option key={a} value={`addon:${a}`}>{a}</option>)}</select></label><label className="text-sm">وضعیت سفارش<select className={input} value={orderFilter} onChange={e => setOrderFilter(e.target.value)}><option value="all">همه وضعیت‌ها</option>{[...new Set(eligible.map(o => o.orderStatus))].map(s => <option key={s} value={s}>{orderLabel(s)}</option>)}</select></label><label className="text-sm">وضعیت پرداخت<select className={input} value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}><option value="all">همه پرداخت‌ها</option>{[...new Set(eligible.map(o => o.paymentStatus))].map(s => <option key={s} value={s}>{paymentLabel(s)}</option>)}</select></label><label className="text-sm">اطلاعات گیرنده<select className={input} value={addressFilter} onChange={e => setAddressFilter(e.target.value)}><option value="all">همه نشانی‌ها</option><option value="complete">کامل و قابل چاپ</option><option value="incomplete">اطلاعات ناقص</option></select></label><label className="text-sm">مرتب‌سازی<select className={input} value={sort} onChange={e => setSort(e.target.value as PostalSort)}><option value="date">جدیدترین سفارش</option><option value="city">شهر گیرنده</option><option value="recipient">نام گیرنده</option><option value="addons">دارای افزونه در ابتدا</option><option value="without-addons">بدون افزونه در ابتدا</option><option value="addon-type">نوع افزونه‌های خریداری‌شده</option></select></label></fieldset>
      <p className="text-xs leading-6 text-slate-600">برای ارسال گروهی، شهر و افزونه را با هم فیلتر کنید و «انتخاب همه نتایج» را بزنید. ترتیب برچسب‌های چاپی با ترتیب فهرست یکسان است.</p>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3"><label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" disabled={busy || !visible.length} checked={allVisible} onChange={() => setSelected(prev => allVisible ? prev.filter(id => !visible.some(o => o.orderId === id)) : [...new Set([...prev, ...visible.map(o => o.orderId)])])} />انتخاب همه نتایج ({visible.length.toLocaleString("fa-IR")})</label><button type="button" disabled={busy || !selected.length} onClick={() => setSelected([])} className="min-h-11 px-2 text-xs text-indigo-700 disabled:opacity-50">پاک کردن انتخاب‌ها</button></div><div className="max-h-80 overflow-auto">{visible.map(o => <div key={o.orderId} className={`flex items-start gap-2 border-b p-3 ${o.orderStatus === "ready_to_ship" ? "border-emerald-100 bg-emerald-50" : "border-slate-100"}`}><label className="flex min-h-11 flex-1 items-start gap-3 text-sm"><input type="checkbox" className="mt-1" disabled={busy} checked={selected.includes(o.orderId)} onChange={() => setSelected(prev => prev.includes(o.orderId) ? prev.filter(id => id !== o.orderId) : [...prev, o.orderId])} /><span className="min-w-0 space-y-1"><span className="block font-bold">{o.recipientName || o.customerName} · {o.orderNumber}</span><span className="block text-xs leading-6 text-slate-600">{[o.province, o.city, o.fullAddress].filter(Boolean).join("، ") || "بدون آدرس"}</span><span className="block text-xs leading-6 text-slate-600">شماره موبایل: <bdi dir="ltr">{o.recipientPhone?.trim() || o.customerPhone?.trim() || "—"}</bdi></span><span className="block text-xs leading-6 text-slate-600">{contents(o, productTitle).map(line => `${line.titleFa} × ${line.quantity}${line.addons.length ? ` + ${line.addons.map(a => `${a.titleFa} × ${a.quantity}`).join("، ")}` : " (بدون افزونه)"}`).join(" | ")}</span><span className="block text-xs leading-6">{orderLabel(o.orderStatus)} · {paymentLabel(o.paymentStatus)}{missingRecipient(o) && <span className="mr-2 font-bold text-red-700">اطلاعات گیرنده ناقص</span>}</span></span></label><div className="flex shrink-0 flex-col gap-1">{canUpdate && <button type="button" disabled={busy || Boolean(editing)} onClick={() => { setEditing(o); setError(""); setMessage(""); }} aria-label={`ویرایش گیرنده ${o.orderNumber}`} className="min-h-11 text-xs font-bold text-indigo-700 disabled:opacity-50">{missingRecipient(o) ? "تکمیل اطلاعات" : "ویرایش گیرنده"}</button>}<a href={`/orders/${o.orderId}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 shrink-0 items-center text-xs font-bold text-indigo-700">جزئیات سفارش</a></div></div>)}{!visible.length && <p className="p-6 text-center text-sm text-slate-500">سفارشی با این فیلترها یافت نشد.</p>}</div></div>
      <p className="text-xs leading-6 text-slate-600">{chosen.length.toLocaleString("fa-IR")} سفارش انتخاب‌شده در نتایج فعلی{hiddenSelected > 0 ? ` · ${hiddenSelected.toLocaleString("fa-IR")} انتخاب خارج از فیلتر است و در چاپ و تغییر وضعیت اعمال نمی‌شود.` : ""} · انتخاب‌ها در همین مرورگر برای این محصول ذخیره می‌شوند. سفارش‌های لغو یا مرجوع‌شده در فهرست نیستند.</p>
      {editing && <PostalRecipientEditor key={editing.orderId} updateOrder={api.orders.update} order={editing} onCancel={() => setEditing(null)} onSaved={recipient => {
        onRecipientChanged(editing.orderId, recipient);
        setMessage(`اطلاعات گیرنده سفارش ${editing.orderNumber} ذخیره شد. برای چاپ، سفارش را در نتایج فعلی انتخاب کنید.`);
        setError("");
        setEditing(null);
      }} />}
      {canUpdate && <div className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4"><div className="flex flex-wrap items-end gap-3"><label className="min-w-48 flex-1 text-sm">وضعیت جدید سفارش‌های انتخاب‌شده<select disabled={busy || Boolean(editing)} className={input} value={targetStatus} onChange={e => setTargetStatus(e.target.value as typeof targetStatus)}>{workflow.map(s => <option key={s} value={s}>{orderLabel(s)}</option>)}</select></label><button type="button" disabled={busy || Boolean(editing) || !chosen.length} onClick={updateStatus} className={button}>{busy ? "در حال ثبت وضعیت…" : `ثبت وضعیت برای ${chosen.length.toLocaleString("fa-IR")} سفارش`}</button></div><p className="text-xs leading-6 text-slate-600">این دکمه وضعیت کل سفارش را تغییر می‌دهد و در تاریخچه ثبت می‌کند. چاپ به‌تنهایی وضعیت را تغییر نمی‌دهد. پیش از ثبت، پرداخت و همه اقلام سفارش را بررسی کنید. ثبت «ارسال شد» کد رهگیری ایجاد نمی‌کند.</p></div>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm leading-7 text-red-700">{error}</p>}{message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={print} disabled={busy || Boolean(editing) || !chosen.length} className="flex min-h-11 items-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"><Printer size={18} aria-hidden="true" />چاپ یا ذخیره PDF ({chosen.length.toLocaleString("fa-IR")})</button><button type="button" className={button} disabled={!chosen.length} onClick={() => setPreview(!preview)} aria-expanded={preview}>{preview ? "بستن پیش‌نمایش" : "پیش‌نمایش اولین کارت"}</button></div>
      {preview && chosen.length > 0 && <div className="space-y-2"><p className="text-xs text-slate-600">پیش‌نمایش اولین کارت با اندازه واقعی صفحه؛ برای دیدن همه کارت‌ها پنجره چاپ را باز کنید.</p><iframe title="پیش‌نمایش برچسب پستی" sandbox="allow-same-origin" srcDoc={doc} className="h-[620px] w-full rounded-xl border border-slate-300 bg-slate-100" /></div>}
      <p className="text-xs leading-6 text-slate-500">در پنجره چاپ، کاغذ A4، مقیاس ۱۰۰٪ و حاشیه پیش‌فرض را انتخاب و سربرگ و پابرگ مرورگر را خاموش کنید. برای فایل PDF مقصد را «ذخیره به صورت PDF» قرار دهید.</p>
    </div>
  </section>;
}
