"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Printer, Save, FolderOpen, Search, Trash2 } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import type { Product } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman } from "@/lib/format";
import { inputCls } from "@/components/ui";

type Line = { key: string; productId?: string; titleFa: string; titleEn: string; quantity: string; unitPrice?: number };
type SavedList = { id: string; name: string; savedAt: string; date: string; phone: string; address: string; lines: Line[] };
function isSavedList(value: unknown): value is SavedList {
  if (!value || typeof value !== "object") return false;
  const item = value as SavedList;
  return [item.id, item.name, item.savedAt, item.date, item.phone, item.address].every(v => typeof v === "string") && Array.isArray(item.lines) && item.lines.every(line =>
    line && typeof line.key === "string" && typeof line.titleFa === "string" && typeof line.titleEn === "string" && typeof line.quantity === "string" &&
    (line.productId === undefined || typeof line.productId === "string") && (line.unitPrice === undefined || (typeof line.unitPrice === "number" && Number.isFinite(line.unitPrice) && line.unitPrice >= 0)));
}
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors";
const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";

export default function PurchaseListPage() {
  const { api, me } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [lines, setLines] = useState<Line[]>([]);

  const [savedLists, setSavedLists] = useState<SavedList[]>([]);
  const [listName, setListName] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState("");
  const [baseline, setBaseline] = useState<string | null>(null);
  const storageKey = me?.user.id ? `onito-purchase-lists-v1:${me.user.id}` : null;
  const snapshot = JSON.stringify({ name: listName, date, phone, address, lines });
  const dirty = baseline === null ? Boolean(listName || phone || address || lines.length) : baseline !== snapshot;

  useEffect(() => {
    setStorageReady(false);
    setSavedLists([]);
    setStorageError("");
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed) || !parsed.every(isSavedList)) throw new Error("invalid");
      setSavedLists(parsed);
      setStorageReady(true);
    } catch { setStorageError("خواندن لیست‌های ذخیره‌شده ممکن نشد. برای جلوگیری از حذف اطلاعات قبلی، ذخیره‌سازی غیرفعال است."); }
  }, [storageKey]);

  function persist(next: SavedList[]) {
    if (!storageKey || !storageReady) return false;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSavedLists(next);
      setStorageError("");
      return true;
    } catch { setStorageError("ذخیره‌سازی انجام نشد؛ فضای مرورگر یا دسترسی ذخیره‌سازی را بررسی کنید."); return false; }
  }
  function save(asNew = false) {
    if (!listName.trim()) { setStorageError("برای لیست یک نام وارد کنید."); return; }
    const id = asNew || !activeId ? crypto.randomUUID() : activeId;
    const item: SavedList = { id, name: listName.trim(), savedAt: new Date().toISOString(), date, phone, address, lines };
    if (!persist([item, ...savedLists.filter(list => list.id !== id)])) return;
    setActiveId(id);
    setListName(item.name);
    setBaseline(JSON.stringify({ name: item.name, date, phone, address, lines }));
    setNotice(`«${item.name}» ذخیره شد.`);
  }
  function load(item: SavedList) {
    if (dirty && !window.confirm("تغییرات فعلی ذخیره نشده است. لیست انتخاب‌شده بارگذاری شود؟")) return;
    setActiveId(item.id); setListName(item.name); setDate(item.date); setPhone(item.phone); setAddress(item.address); setLines(item.lines); setQuery("");
    setBaseline(JSON.stringify({ name: item.name, date: item.date, phone: item.phone, address: item.address, lines: item.lines }));
    setNotice(`«${item.name}» بارگذاری شد.`);
  }
  function newList() {
    if (dirty && !window.confirm("تغییرات فعلی ذخیره نشده است. لیست جدید ایجاد شود؟")) return;
    const today = new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    setActiveId(null); setListName(""); setDate(today); setPhone(""); setAddress(""); setLines([]); setQuery(""); setBaseline(null); setNotice("");
  }
  function removeList(item: SavedList) {
    if (!window.confirm(`لیست «${item.name}» از ذخیره‌های مرورگر حذف شود؟`)) return;
    if (!persist(savedLists.filter(list => list.id !== item.id))) return;
    if (activeId === item.id) { setActiveId(null); setBaseline(null); }
    setNotice(`«${item.name}» حذف شد.`);
  }

  useEffect(() => { setDate(new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const all: Product[] = [];
        for (let page = 1; !cancelled; page++) {
          const result = await api.products.list({ page, pageSize: 100 }) as unknown as Paginated<Product>;
          all.push(...(result.data ?? []));
          if (page >= (result.totalPages ?? 1)) break;
        }
        if (!cancelled) setProducts(all);
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "دریافت بازی‌ها ناموفق بود."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [api]);

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return q ? products.filter(p => `${p.titleFa} ${p.titleEn ?? ""}`.toLocaleLowerCase().includes(q)).slice(0, 20) : [];
  }, [products, query]);
  const update = (key: string, changes: Partial<Line>) => setLines(previous => previous.map(line => line.key === key ? { ...line, ...changes } : line));
  const addProduct = (product: Product) => {
    setLines(previous => {
      const existing = previous.find(line => line.productId === product.id);
      if (existing) return previous.map(line => line.key === existing.key ? { ...line, quantity: String((Number(line.quantity) || 0) + 1) } : line);
      return [...previous, { key: crypto.randomUUID(), productId: product.id, titleFa: product.titleFa, titleEn: product.titleEn ?? "", quantity: "1", unitPrice: product.originalPriceToman ?? product.priceToman }];
    });
    setQuery("");
  };
  const valid = lines.length > 0 && lines.every(line => line.titleFa.trim() && Number.isSafeInteger(Number(line.quantity)) && Number(line.quantity) > 0);

  const total = lines.reduce((sum, line) => sum + (line.unitPrice ?? 0) * (Number.isSafeInteger(Number(line.quantity)) && Number(line.quantity) > 0 ? Number(line.quantity) : 0), 0);
  const unpriced = lines.filter(line => line.unitPrice === undefined).length;

  return <div className="mx-auto max-w-6xl space-y-6 pb-12">
    <style>{`
      #purchase-print { border-top: 4px solid #7c3aed; }
      #purchase-print table { table-layout: fixed; width: 100%; border-collapse: collapse; font-size: 13px; line-height: 1.9; }
      #purchase-print th { background: #ede9fe; color: #4c1d95; font-weight: 700; padding: 12px 10px; border: 1px solid #ddd6fe; }
      #purchase-print td { padding: 11px 10px; border: 1px solid #e5e1ee; vertical-align: middle; overflow-wrap: anywhere; }
      #purchase-print tbody tr:nth-child(even) td { background: #f5f0ff; }
      #purchase-print tbody tr:nth-child(odd) td { background: #fff; }
      #purchase-print th:first-child { width: 9%; }
      #purchase-print th:last-child { width: 12%; }
      #purchase-print th:nth-child(2) { width: 39%; }
      #purchase-print th:nth-child(3) { width: 40%; }
      @media print {
        @page { size: A4; margin: 14mm; }
        body { background: white !important; }
        body *:has(#purchase-print) { display: block !important; position: static !important; width: auto !important; max-width: none !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; }
        body *:has(#purchase-print) > :not(:has(#purchase-print)):not(#purchase-print) { display: none !important; }
        #purchase-print { width: 100%; margin: 0; border: 0; border-top: 4px solid #7c3aed; border-radius: 0; box-shadow: none; padding: 20px 0 0; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        #purchase-print thead { display: table-header-group; }
        #purchase-print tr { break-inside: avoid; page-break-inside: avoid; }
        #purchase-print .document-header { break-inside: avoid; }
      }
    `}</style>
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-xl font-bold text-slate-900">لیست سفارش بازی</h1><p className="mt-2 text-sm text-slate-500">لیست بدون قیمت برای ارسال به تأمین‌کننده تهیه کنید.</p></div>
      <button type="button" onClick={() => window.print()} disabled={!valid} className={`${button} bg-indigo-600 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50`}><Printer className="h-4 w-4" /> چاپ یا ذخیره PDF</button>
    </header>
    <section className={card}>
      <h2 className="font-bold text-slate-900">ذخیره و بارگذاری لیست‌ها</h2>
      <p className="mt-2 text-sm text-slate-500">لیست‌ها برای همین حساب ادمین در این مرورگر ذخیره می‌شوند. با پاک کردن داده‌های مرورگر حذف می‌شوند و در دستگاه‌های دیگر در دسترس نیستند.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-60 text-sm font-medium text-slate-700">نام لیست<input className={`${inputCls} mt-2`} maxLength={120} value={listName} onChange={e => { setListName(e.target.value); setNotice(""); }} placeholder="مثلاً سفارش آبان" /></label>
        <button type="button" disabled={!storageReady} onClick={() => save()} className={`${button} bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50`}><Save className="h-4 w-4" />{activeId ? "ذخیره تغییرات" : "ذخیره لیست"}</button>
        {activeId && <button type="button" disabled={!storageReady} onClick={() => save(true)} className={`${button} border border-slate-300 text-slate-700 hover:bg-slate-50`}>ذخیره نسخه جدید</button>}
        <button type="button" onClick={newList} className={`${button} border border-slate-300 text-slate-700 hover:bg-slate-50`}><Plus className="h-4 w-4" />لیست جدید</button>
      </div>
      {storageError && <p role="alert" className="mt-3 text-sm text-red-700">{storageError}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
      {dirty && <p className="mt-3 text-xs text-amber-700">تغییرات فعلی هنوز ذخیره نشده‌اند.</p>}
      <div className="mt-4 max-h-72 space-y-2 overflow-auto">
        {savedLists.map(item => <div key={item.id} className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 ${activeId === item.id ? "border-violet-300 bg-violet-50" : "border-slate-200"}`}>
          <div className="min-w-0 flex-1 basis-48"><p className="break-words text-sm font-bold text-slate-800">{item.name}{activeId === item.id ? " · لیست فعلی" : ""}</p><p className="mt-1 text-xs text-slate-500">{item.lines.length.toLocaleString("fa-IR")} ردیف · آخرین ذخیره: {new Date(item.savedAt).toLocaleString("fa-IR")}</p></div>
          <button type="button" onClick={() => load(item)} className={`${button} text-indigo-700 hover:bg-indigo-50`}><FolderOpen className="h-4 w-4" />بارگذاری</button>
          <button type="button" onClick={() => removeList(item)} aria-label={`حذف لیست ${item.name}`} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
        </div>)}
        {storageReady && !savedLists.length && <p className="py-3 text-sm text-slate-500">هنوز لیستی ذخیره نشده است.</p>}
      </div>
    </section>
    <section className={card}>
      <h2 className="mb-4 font-bold text-slate-900">اطلاعات لیست</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-medium text-slate-700">تاریخ<input className={`${inputCls} mt-2`} value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="text-sm font-medium text-slate-700">شماره تماس<input className={`${inputCls} mt-2`} dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} /></label>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">آدرس<input className={`${inputCls} mt-2`} value={address} onChange={e => setAddress(e.target.value)} /></label>
      </div>
    </section>
    <section className={card}>
      <h2 className="font-bold text-slate-900">افزودن بازی</h2>
      <p className="mt-1 text-sm text-slate-500">نام بازی را در محصولات سایت جستجو کنید یا یک ردیف دستی اضافه کنید.</p>
      <div className="mt-4 flex flex-wrap gap-3"><div className="relative min-w-0 flex-1 basis-64"><Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-slate-400" /><input aria-label="جستجوی بازی‌های سایت" className={`${inputCls} pr-10`} value={query} onChange={e => setQuery(e.target.value)} placeholder="جستجوی نام فارسی یا انگلیسی بازی" />
        {query.trim() && <div className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">{loading ? <p className="p-3 text-sm text-slate-500">در حال دریافت بازی‌ها…</p> : results.length ? results.map(product => <button type="button" key={product.id} onClick={() => addProduct(product)} className="block w-full border-b border-slate-100 px-3 py-3 text-right text-sm hover:bg-indigo-50"><span className="font-medium">{product.titleFa}</span>{product.titleEn && <span className="mr-2 text-slate-500" dir="ltr">{product.titleEn}</span>}</button>) : <p className="p-3 text-sm text-slate-500">بازی‌ای پیدا نشد.</p>}</div>}</div>
        <button type="button" onClick={() => setLines(previous => [...previous, { key: crypto.randomUUID(), titleFa: "", titleEn: "", quantity: "1" }])} className={`${button} border border-slate-300 text-slate-700 hover:bg-slate-50`}><Plus className="h-4 w-4" /> افزودن دستی</button></div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">خطا در دریافت بازی‌های سایت: {error}؛ همچنان می‌توانید بازی را دستی اضافه کنید.</p>}
      <div className="mt-5 space-y-3">{lines.map((line, index) => <div key={line.key} className="grid items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_90px_auto]"><label className="text-sm text-slate-700">نام فارسی *<input className={`${inputCls} mt-1 bg-white`} value={line.titleFa} onChange={e => update(line.key, { titleFa: e.target.value })} /></label><label className="text-sm text-slate-700">نام انگلیسی<input dir="ltr" className={`${inputCls} mt-1 bg-white`} value={line.titleEn} onChange={e => update(line.key, { titleEn: e.target.value })} /></label><label className="text-sm text-slate-700">تعداد *<input type="number" min="1" step="1" className={`${inputCls} mt-1 bg-white`} value={line.quantity} onChange={e => update(line.key, { quantity: e.target.value })} /></label><button type="button" aria-label={`حذف ردیف ${index + 1}`} onClick={() => setLines(previous => previous.filter(item => item.key !== line.key))} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button></div>)}
        {!lines.length && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">هنوز بازی‌ای به لیست اضافه نشده است.</p>}</div>
      {lines.length > 0 && !valid && <p className="mt-3 text-sm text-amber-700">برای چاپ، نام فارسی و تعداد صحیح و بزرگ‌تر از صفر را برای همه ردیف‌ها وارد کنید.</p>}
    </section>
    <section className="rounded-xl border border-violet-200 bg-violet-50 p-5" aria-live="polite">
      <p className="text-sm font-medium text-violet-900">جمع قیمت تمام محصولات انتخاب‌شده (بدون تخفیف)</p>
      <p className="mt-2 text-2xl font-bold text-violet-950">{formatToman(total)}</p>
      <p className="mt-2 text-xs text-violet-800">با احتساب تعداد هر بازی · فقط برای ادمین؛ در چاپ و PDF نمایش داده نمی‌شود.</p>
      {unpriced > 0 && <p className="mt-2 text-sm text-amber-800">{unpriced.toLocaleString("fa-IR")} ردیف دستی قیمت ندارد و در جمع محاسبه نشده است.</p>}
    </section>
    <section id="purchase-print" dir="rtl" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-8">
      <div className="document-header flex items-start justify-between gap-4 border-b border-violet-200 pb-5"><div><h2 className="text-xl font-bold text-violet-950">لیست سفارش بازی</h2><p className="mt-2 text-sm">تاریخ: {date || "................"}</p></div><img src="/brand/onito-wordmark.png" alt="اونیتو" className="h-auto w-28 object-contain" /></div>
      <div className="space-y-2 py-5 text-sm"><p>شماره تماس: <bdi>{phone || "................"}</bdi></p><p className="whitespace-pre-wrap break-words">آدرس: {address || "................"}</p></div>
      <table className="w-full border-collapse text-sm"><thead><tr className="bg-slate-100"><th className="w-12 border border-slate-300 p-3">ردیف</th><th className="border border-slate-300 p-3 text-right">نام فارسی</th><th className="border border-slate-300 p-3 text-right">نام انگلیسی</th><th className="w-20 border border-slate-300 p-3">تعداد</th></tr></thead><tbody>{lines.map((line, index) => <tr key={line.key}><td className="border border-slate-300 p-3 text-center">{(index + 1).toLocaleString("fa-IR")}</td><td className="border border-slate-300 p-3">{line.titleFa || "—"}</td><td dir="ltr" className="border border-slate-300 p-3 text-left">{line.titleEn || "—"}</td><td className="border border-slate-300 p-3 text-center">{line.quantity ? Number(line.quantity).toLocaleString("fa-IR") : "—"}</td></tr>)}</tbody></table>
      {!lines.length && <p className="py-8 text-center text-sm text-slate-400">پیش‌نمایش بازی‌های انتخاب‌شده در این قسمت نمایش داده می‌شود.</p>}
    </section>
    <p className="text-sm text-slate-500">برای دریافت فایل، در پنجره چاپ گزینه «ذخیره به صورت PDF» را انتخاب کنید.</p>
  </div>;
}
