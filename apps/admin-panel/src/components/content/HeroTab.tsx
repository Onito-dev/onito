"use client";
import React, { useEffect, useState } from "react";
import { ImageUploader } from "@/components/ImageUploader";
import { useAuth } from "@/context/AuthContext";

type Slide = { url: string; alt: string; link: string };
type Config = { mode: "products" | "image" | "slider"; layout: "classic" | "reverse" | "centered"; title: string; description: string; buttonText: string; buttonUrl: string; productIds: string[]; productImages: { url: string; alt: string }[]; images: Slide[] };
const empty: Config = { mode: "products", layout: "classic", title: "", description: "", buttonText: "", buttonUrl: "", productIds: ["", ""], productImages: [{url:"",alt:""},{url:"",alt:""}], images: [{ url: "", alt: "", link: "" }] };
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500";
export default function HeroTab() {
  const { api, me } = useAuth();
  const [config, setConfig] = useState<Config>(empty);
  const [products, setProducts] = useState<{id:string; titleFa:string}[]>([]);
  const [uploadCount, setUploadCount] = useState(0);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""), [error, setError] = useState("");
  useEffect(() => { let cancelled = false;
    Promise.all([api.content.settings.list(), api.products.list({ pageSize: 200 }).catch(() => null)]).then(([settings, result]) => {
      if (cancelled) return;
      const row = settings.find(item => item.key === "home_hero");
      if (row?.value && typeof row.value === "object" && !Array.isArray(row.value)) {
        const value = row.value as Partial<Config>;
        setConfig({ ...empty, ...value, productIds: Array.isArray(value.productIds) ? value.productIds : empty.productIds, productImages: Array.isArray(value.productImages) ? value.productImages : empty.productImages, images: Array.isArray(value.images) && value.images.length ? value.images : empty.images });
      }
      setProducts(((result as unknown as {data?: {id:string; titleFa:string}[]})?.data || []));
    }).catch(() => { if (!cancelled) setError("دریافت تنظیمات ناموفق بود؛ صفحه را دوباره بارگذاری کنید."); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api]);
  function change<K extends keyof Config>(key: K, value: Config[K]) { setConfig(c => ({...c, [key]: value})); setMessage(""); }
  function slideChange(index: number, key: keyof Slide, value: string) { change("images", config.images.map((item, i) => i === index ? {...item, [key]: value} : item)); }
  async function save(e: React.FormEvent) { e.preventDefault(); if (uploadCount > 0) return; setError(""); setMessage("");
    const activeImages = config.mode === "image" ? config.images.slice(0, 1) : config.images;
    if (config.mode === "products" && config.productImages.some(image => image?.url && (!/^(https?:\/\/|\/(?!\/))/i.test(image.url) || !image.alt?.trim()))) { setError("برای هر تصویر دلخواه، آدرس معتبر و متن جایگزین وارد کنید."); return; }
    if (config.mode !== "products" && (activeImages.some(image => !/^(https?:\/\/|\/(?!\/))/i.test(image.url) || !image.alt.trim()) || !activeImages.length)) { setError("برای هر تصویر، آدرس معتبر و متن جایگزین وارد کنید."); return; }
    if (config.buttonUrl && (!config.buttonUrl.startsWith("/") || config.buttonUrl.startsWith("//")) || activeImages.some(image => image.link && (!image.link.startsWith("/") || image.link.startsWith("//")))) { setError("لینک‌ها باید مسیر داخلی سایت باشند و با / شروع شوند."); return; }
    setBusy(true); try { await api.content.settings.set("home_hero", config); setMessage("تنظیمات هیرو ذخیره شد."); } catch (err) { setError(err instanceof Error ? err.message : "ذخیره ناموفق بود."); } finally { setBusy(false); }
  }
  if (loading) return <p role="status">در حال دریافت تنظیمات…</p>;
  return <form onSubmit={save} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
    <div><h2 className="text-lg font-bold">هیروی صفحهٔ اصلی</h2><p className="mt-1 text-sm text-slate-500">حالت نمایش، متن و تصاویر را تنظیم کنید. فیلدهای متنی خالی از متن پیش‌فرض استفاده می‌کنند.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</p>}
    <fieldset disabled={uploadCount > 0} className="space-y-5"><div className="grid gap-4 md:grid-cols-2"><label className="space-y-1 text-sm">حالت نمایش<select className={input} value={config.mode} onChange={e => change("mode", e.target.value as Config["mode"])}><option value="products">دو تصویر محصول</option><option value="image">تصویر ثابت</option><option value="slider">اسلایدر تصاویر</option></select></label><label className="space-y-1 text-sm">چیدمان<select className={input} value={config.layout} onChange={e => change("layout", e.target.value as Config["layout"])}><option value="classic">کلاسیک</option><option value="reverse">تصویر در سمت مقابل</option><option value="centered">مرکزی</option></select></label></div>
    <label className="block space-y-1 text-sm">عنوان اصلی<textarea className={input} rows={2} value={config.title} onChange={e => change("title", e.target.value)} maxLength={120} /><span className="block text-xs text-slate-500">هر بخش را در یک خط بنویسید؛ خط آخر رنگی نمایش داده می‌شود.</span></label>
    <div className="grid gap-4 md:grid-cols-2">{([ ["description", "توضیح"], ["buttonText", "متن دکمه"], ["buttonUrl", "مسیر دکمه، مثلاً /shop"] ] as const).map(([key,label]) => <label key={key} className="space-y-1 text-sm">{label}<input className={input} value={config[key]} onChange={e => change(key,e.target.value)} maxLength={key === "description" ? 240 : 120}/></label>)}</div>
    {config.mode === "products" ? <div className="grid gap-4 md:grid-cols-2">{[0,1].map(i => <fieldset key={i} className="space-y-3 rounded-lg border border-slate-200 p-4"><legend className="px-2 text-sm">تصویر {i+1}</legend><label className="block space-y-1 text-sm">انتخاب محصول<select className={input} value={config.productIds[i] || ""} onChange={e => { const ids = [...config.productIds]; ids[i] = e.target.value; change("productIds",ids); }}><option value="">تصویر پیش‌فرض</option>{config.productIds[i] && !products.some(p => p.id === config.productIds[i]) && <option value={config.productIds[i]}>محصول انتخاب‌شده</option>}{products.map(p => <option key={p.id} value={p.id}>{p.titleFa}</option>)}</select></label><ImageUploader label="یا تصویر دلخواه" multiple={false} value={config.productImages[i]?.url ? [config.productImages[i].url] : []} onUploadingChange={active => setUploadCount(n => n + (active ? 1 : -1))} onChange={urls => { const images = [...config.productImages]; images[i] = {url: urls[0] || "", alt: images[i]?.alt || ""}; change("productImages", images); }} hint="تصویر دلخواه به جای تصویر محصول نمایش داده می‌شود." />{config.productImages[i]?.url && <label className="block space-y-1 text-sm">متن جایگزین تصویر<input className={input} value={config.productImages[i]?.alt || ""} onChange={e => { const images = [...config.productImages]; images[i] = {...images[i],alt:e.target.value}; change("productImages",images); }} /></label>}</fieldset>)}<p className="text-xs text-slate-500">محصول فعال و تصویر شاخص آن نمایش داده می‌شود. برای انتخاب محصول دسترسی مشاهدهٔ محصولات لازم است.</p></div> : <div className="space-y-4"><p className="text-sm font-medium">تصاویر {config.mode === "slider" ? "اسلایدر" : "ثابت"}</p>{config.images.slice(0, config.mode === "image" ? 1 : 8).map((image,i) => <fieldset key={i} className="space-y-3 rounded-lg border border-slate-200 p-4"><legend className="px-2 text-sm">تصویر {i+1}</legend><ImageUploader label="تصویر" multiple={false} value={image.url ? [image.url] : []} onUploadingChange={active => setUploadCount(n => n + (active ? 1 : -1))} onChange={urls => slideChange(i,"url",urls[0] || "")} />{([ ["alt","متن جایگزین تصویر"],["link","مسیر مقصد (اختیاری)"] ] as const).map(([key,label]) => <label key={key} className="block space-y-1 text-sm">{label}<input className={input} dir={key === "alt" ? "rtl" : "ltr"} value={image[key] || ""} onChange={e => slideChange(i,key,e.target.value)} /></label>)}{config.mode === "slider" && i > 0 && <button type="button" className="ml-4 text-sm text-indigo-700" onClick={() => { const images = [...config.images]; [images[i-1],images[i]] = [images[i],images[i-1]]; change("images",images); }}>انتقال به قبل</button>}{config.mode === "slider" && config.images.length > 1 && <button type="button" className="text-sm text-red-700" onClick={() => change("images",config.images.filter((_,j) => j !== i))}>حذف تصویر</button>}</fieldset>)}{config.mode === "slider" && config.images.length < 8 && <button type="button" className="rounded-lg border border-indigo-300 px-4 py-2 text-sm text-indigo-700" onClick={() => change("images", [...config.images,{url:"",alt:"",link:""}])}>افزودن تصویر</button>}</div>}
    </fieldset>
    <button disabled={busy || uploadCount > 0 || !me?.permissions?.includes("content.update") || !!error && error.includes("دریافت تنظیمات")} className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50">{busy ? "در حال ذخیره…" : uploadCount > 0 ? "در حال بارگذاری تصویر…" : "ذخیرهٔ هیرو"}</button>
  </form>;
}
