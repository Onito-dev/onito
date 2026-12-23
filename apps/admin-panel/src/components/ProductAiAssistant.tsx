"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, Download, FileJson, ImagePlus, Link2, Sparkles, Star, Trash2 } from "lucide-react";
import type { Product, ProductAiImage, ProductAiResearch, ProductAiResult } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import ProductForm from "./ProductForm";
import { ErrorBox, Field, Spinner, ghostBtn, inputCls, primaryBtn } from "./ui";

type ImportedImage = ProductAiImage & { sourceUrl: string };
const actionCls = "min-h-11 cursor-pointer gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:cursor-wait";
const panelCls = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6";
const steps = ["نام و منابع", "پرامپت آماده", "پاسخ و تصاویر", "بررسی و ساخت"];
const message = (error: unknown) => error instanceof Error ? error.message : "عملیات انجام نشد. دوباره تلاش کنید.";

export default function ProductAiAssistant() {
  const { api, me, ready } = useAuth();
  const [step, setStep] = useState(0);
  const [gameName, setGameName] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [research, setResearch] = useState<ProductAiResearch | null>(null);
  const [response, setResponse] = useState("");
  const [parsed, setParsed] = useState<ProductAiResult | null>(null);
  const [images, setImages] = useState<ImportedImage[]>([]);
  const [cover, setCover] = useState("");
  const [imageErrors, setImageErrors] = useState<Record<string, string>>({});
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState<"generate" | "research" | "parse" | "images" | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [initialProduct, setInitialProduct] = useState<Partial<Product> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const operationRef = useRef(false);
  const admin = me?.roles.some(role => role === "admin" || role === "super_admin");

  const goTo = (next: number) => {
    setStep(next);
    setError("");
    setCopied(false);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  async function researchSources(event: React.FormEvent) {
    event.preventDefault();
    if (operationRef.current) return;
    const sourceUrls = [...new Set(sourceText.split(/\n+/).map(url => url.trim()).filter(Boolean))];
    if (gameName.trim().length < 2 || !sourceUrls.length || sourceUrls.length > 5) {
      setError("نام بازی و یک تا پنج لینک منبع وارد کنید؛ هر لینک در یک خط.");
      return;
    }
    if (sourceUrls.some(value => { try { return !["https:", "http:"].includes(new URL(value).protocol); } catch { return true; } })) {
      setError("لینک منابع باید آدرس کامل با https:// یا http:// باشد.");
      return;
    }
    operationRef.current = true;
    setBusy("research");
    setError("");
    try {
      const result = await api.products.ai.research({ gameName: gameName.trim(), sourceUrls });
      setResearch(result);
      setParsed(null);
      setResponse("");
      setImages([]);
      setCover("");
      setImageErrors({});
      if (result.prompt) goTo(1);
      else setError("هیچ‌کدام از منابع قابل خواندن نبود. خطای هر سایت را بررسی و لینک‌ها را اصلاح کنید.");
    } catch (err) { setError(message(err)); }
    finally { operationRef.current = false; setBusy(null); }
  }

  async function generateProduct() {
    if (!research?.prompt || operationRef.current) return;
    operationRef.current = true;
    setBusy("generate");
    setError("");
    try {
      const result = await api.request<ProductAiResult>("/v1/community/admin/ai/product", {
        method:"POST",body:JSON.stringify({prompt:research.prompt})
      });
      setResponse(JSON.stringify(result,null,2));
      setParsed(null);
      goTo(2);
    } catch (error) { setError(message(error)); }
    finally { operationRef.current=false;setBusy(null); }
  }

  async function copyPrompt() {
    if (!research?.prompt) return;
    try {
      await navigator.clipboard.writeText(research.prompt);
      setCopied(true);
      setError("");
    } catch { setError("کپی خودکار ممکن نشد؛ متن پرامپت را انتخاب و کپی کنید یا فایل آن را بگیرید."); }
  }

  function savePrompt() {
    if (!research?.prompt) return;
    const url = URL.createObjectURL(new Blob([research.prompt], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "onito-product-prompt.txt";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadImages(urls: string[]) {
    for (const [index, url] of urls.entries()) {
      setProgress(`دریافت و تبدیل تصویر ${index + 1} از ${urls.length} به AVIF…`);
      setImageErrors(previous => { const next = { ...previous }; delete next[url]; return next; });
      try {
        const image = await api.products.ai.image(url);
        setImages(previous => [...previous.filter(item => item.sourceUrl !== url), { ...image, sourceUrl: url }]);
      } catch (err) { setImageErrors(previous => ({ ...previous, [url]: message(err) })); }
    }
    setProgress("");
  }

  async function importResponse(event: React.FormEvent) {
    event.preventDefault();
    if (operationRef.current) return;
    operationRef.current = true;
    setBusy("parse");
    setError("");
    setParsed(null);
    try {
      const result = await api.products.ai.parse(response);
      setParsed(result);
      setImages([]);
      setCover("");
      setImageErrors({});
      const candidates = result.imageUrls.length ? result.imageUrls : research?.imageUrls ?? [];
      await downloadImages([...new Set(candidates)].slice(0, 8));
    } catch (err) { setError(message(err)); }
    finally { operationRef.current = false; setBusy(null); setProgress(""); }
  }

  async function addImage(url: string) {
    if (!url.trim() || operationRef.current) return;
    if (images.length >= 16) { setError("حداکثر ۱۶ تصویر قابل انتخاب است."); return; }
    if (images.some(image => image.sourceUrl === url.trim())) { setImageUrl(""); return; }
    operationRef.current = true;
    setBusy("images");
    setError("");
    try { await downloadImages([url.trim()]); setImageUrl(""); }
    finally { operationRef.current = false; setBusy(null); setProgress(""); }
  }

  function reviewProduct() {
    if (!parsed || busy) return;
    const coverUrl = images.find(image => image.url === cover)?.url || images[0]?.url;
    setInitialProduct({
      ...parsed.product, language: parsed.product.language ?? "", status: "draft", productType: "regular",
      coverUrl, galleryUrls: images.map(image => image.url).filter(url => url !== coverUrl), ogImageUrl: coverUrl,
    });
    goTo(3);
  }

  if (!ready || !me) return <div className="flex justify-center py-16"><Spinner /></div>;
  if (!admin) return <ErrorBox message="این بخش فقط برای ادمین و سوپرادمین در دسترس است." />;

  const candidates = [...new Set([...(parsed?.imageUrls ?? []), ...(research?.imageUrls ?? [])])];
  const activeCover = images.find(image => image.url === cover)?.url || images[0]?.url;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex items-start gap-3">
        <Link href="/products" aria-label="بازگشت به محصولات" className={`${ghostBtn} ${actionCls} min-w-11`}><ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-xl font-bold text-slate-900 outline-none"><Sparkles aria-hidden="true" className="h-5 w-5 text-violet-600" />ساخت محصول با هوش مصنوعی</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600">منابع را وارد کنید. پیش‌نویس را با سرویس مرکزی بسازید یا پاسخ مدل دلخواهتان را دستی وارد کنید.</p>
        </div>
      </header>

      <ol aria-label="مراحل ساخت محصول" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={`flex items-center gap-2 rounded-lg border p-3 text-xs font-semibold ${step === index ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step >= index ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600"}`}>{step > index ? <Check aria-hidden="true" className="h-3 w-3" /> : index + 1}</span>{label}
        </li>)}
      </ol>

      {error && <div role="alert"><ErrorBox message={error} /></div>}
      <div role="status" aria-live="polite" className="sr-only">{busy === "research" ? "در حال خواندن منابع" : progress || (copied ? "پرامپت کپی شد" : "")}</div>

      {step === 0 && <form onSubmit={researchSources} className={`${panelCls} space-y-5`} aria-busy={busy === "research"}>
        <div><h2 className="font-bold text-slate-900">درباره کدام بازی می‌نویسیم؟</h2><p className="mt-2 text-sm leading-7 text-slate-600">صفحه رسمی بازی، ناشر یا فروشگاه معتبر را وارد کنید. نام نسخه یا ویرایش را هم بنویسید تا اطلاعات نسخه‌ها مخلوط نشود.</p></div>
        <Field label="نام بازی و نسخه"><input required minLength={2} maxLength={200} disabled={!!busy} value={gameName} onChange={event => setGameName(event.target.value)} className={inputCls} placeholder="مثلاً Catan — نسخه پایه" /></Field>
        <Field label="لینک منابع؛ هر لینک در یک خط (حداکثر ۵ سایت)"><textarea required rows={5} dir="ltr" disabled={!!busy} maxLength={10000} value={sourceText} onChange={event => setSourceText(event.target.value)} className={`${inputCls} resize-y text-left`} placeholder={"https://publisher.com/game\nhttps://example.com/game"} /></Field>
        <p className="text-xs leading-6 text-slate-600">متن صفحات عمومی خوانده می‌شود. سایت‌های نیازمند ورود یا دارای محافظ ربات ممکن است قابل دریافت نباشند.</p>
        {research && <SourceResults research={research} />}
        <button disabled={!!busy} className={`${primaryBtn} ${actionCls}`}>{busy ? <Spinner /> : <Link2 aria-hidden="true" className="h-4 w-4" />}{busy ? "در حال خواندن منابع…" : "خواندن منابع و ساخت پرامپت"}</button>
      </form>}

      {step === 1 && research && <section className={`${panelCls} space-y-5`}>
        <div><h2 className="font-bold text-slate-900">پرامپت آماده برای {research.gameName}</h2><p className="mt-2 text-sm leading-7 text-slate-600">این پرامپت شامل متن واقعی منابع، مشخصات محصول و دستور نگارش فارسی و سئو است. آن را در هوش مصنوعی دلخواه اجرا کنید و خروجی JSON را کامل برگردانید.</p></div>
        <SourceResults research={research} />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={generateProduct} className={`${primaryBtn} ${actionCls}`}>
            {busy==="generate"?<Spinner/>:<Sparkles size={16}/>} تولید با سرویس مرکزی
          </button>
          <Link className={ghostBtn} href="/community/ai" target="_blank">تنظیمات هوش مصنوعی</Link>
          <button type="button" onClick={copyPrompt} className={`${primaryBtn} ${actionCls}`}>{copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}{copied ? "کپی شد" : "کپی پرامپت"}</button><button type="button" onClick={savePrompt} className={`${ghostBtn} ${actionCls}`}><Download aria-hidden="true" className="h-4 w-4" />دریافت فایل پرامپت</button></div>
        <Field label="متن کامل پرامپت"><textarea readOnly rows={12} value={research.prompt} className={`${inputCls} resize-y bg-slate-50 leading-7`} onFocus={event => event.target.select()} /></Field>
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4"><button type="button" disabled={!!busy} onClick={() => goTo(0)} className={`${ghostBtn} ${actionCls}`}>اصلاح منابع</button><button type="button" disabled={!!busy} onClick={() => goTo(2)} className={`${primaryBtn} ${actionCls}`}><FileJson aria-hidden="true" className="h-4 w-4" />پاسخ هوش مصنوعی را دارم</button></div>
      </section>}

      {step === 2 && <>
        <form onSubmit={importResponse} className={`${panelCls} space-y-4`} aria-busy={busy === "parse"}>
          <div><h2 className="font-bold text-slate-900">پاسخ هوش مصنوعی</h2><p className="mt-2 text-sm leading-7 text-slate-600">JSON کامل را بچسبانید. اطلاعات بررسی می‌شود و تا ۸ تصویر پیشنهادی به‌صورت خودکار دریافت و به AVIF تبدیل می‌شوند.</p></div>
          <Field label="خروجی JSON"><textarea required rows={12} maxLength={100000} dir="ltr" spellCheck={false} disabled={!!busy} value={response} onChange={event => { setResponse(event.target.value); setParsed(null); }} className={`${inputCls} resize-y font-mono text-left text-xs leading-6`} placeholder={'{"product": {"titleFa": "..."}, "imageUrls": [], "notes": []}'} /></Field>
          <div className="flex flex-wrap justify-between gap-2"><button type="button" disabled={!!busy} onClick={() => goTo(1)} className={`${ghostBtn} ${actionCls}`}>بازگشت به پرامپت</button><button disabled={!!busy || !response.trim()} className={`${primaryBtn} ${actionCls}`}>{busy === "parse" ? <Spinner /> : <FileJson aria-hidden="true" className="h-4 w-4" />}{busy === "parse" ? "بررسی پاسخ و آماده‌سازی تصاویر…" : "بررسی پاسخ و دریافت تصاویر"}</button></div>
        </form>

        {parsed && <>
          <section className={`${panelCls} space-y-4`}>
            <div className="flex items-center gap-2 font-bold text-emerald-700"><Check aria-hidden="true" className="h-5 w-5" />اطلاعات محصول آماده است</div>
            <div><h2 className="font-bold text-slate-900">{parsed.product.titleFa}</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{parsed.product.shortDescriptionFa}</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-sm font-semibold text-violet-800">{parsed.product.seoTitle}</p><p className="mt-2 text-xs leading-6 text-slate-600">{parsed.product.seoDescription}</p></div>
            {!!parsed.notes.length && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><h3 className="font-bold">نکات نیازمند بررسی</h3><ul className="mt-2 list-inside list-disc space-y-2">{parsed.notes.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
            <details><summary className="cursor-pointer py-2 text-sm font-semibold text-violet-700">مشاهده توضیحات کامل</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-slate-700">{parsed.product.descriptionFa}</p></details>
          </section>

          <section className={`${panelCls} space-y-4`} aria-busy={!!busy}>
            <div><h2 className="font-bold text-slate-900">تصاویر محصول · AVIF</h2><p className="mt-2 text-sm leading-7 text-slate-600">تصاویر دریافت‌شده روی سرور ذخیره می‌شوند. جلد را انتخاب کنید؛ بقیه در گالری قرار می‌گیرند.</p></div>
            {progress && <p className="flex items-center gap-2 text-sm text-violet-700"><Spinner />{progress}</p>}
            {!!images.length && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((image, index) => <div key={image.url} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex aspect-square items-center justify-center bg-slate-50 p-3"><img src={image.url} alt={`${parsed.product.titleFa} — تصویر ${index + 1}`} width={image.width} height={image.height} className="h-full w-full object-contain" loading="lazy" /></div>
                <div className="space-y-2 p-3"><p className="text-xs text-slate-600" dir="ltr">AVIF · {Math.ceil(image.bytes / 1024)} KB · {image.width} × {image.height}</p><div className="flex flex-wrap gap-2"><button type="button" disabled={!!busy} aria-pressed={activeCover === image.url} onClick={() => setCover(image.url)} className={`${ghostBtn} ${actionCls} flex-1 text-xs`}><Star aria-hidden="true" className={`h-4 w-4 ${activeCover === image.url ? "fill-amber-400 text-amber-600" : ""}`} />{activeCover === image.url ? "جلد اصلی" : "انتخاب جلد"}</button><button type="button" disabled={!!busy} aria-label={`حذف تصویر ${index + 1}`} onClick={() => setImages(previous => previous.filter(item => item.url !== image.url))} className={`${ghostBtn} ${actionCls} text-red-700`}><Trash2 aria-hidden="true" className="h-4 w-4" /></button></div></div>
              </div>)}
            </div>}
            {!images.length && !busy && <p className="rounded-lg bg-amber-50 p-3 text-sm leading-7 text-amber-900">هنوز تصویری دریافت نشده است. لینک مستقیم تصویر را اضافه کنید یا تصاویر را در فرم محصول بارگذاری کنید.</p>}
            {Object.entries(imageErrors).map(([url, detail]) => <div key={url} className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"><p dir="ltr" className="break-all">{url}</p><p className="mt-2 leading-6">{detail}</p><button type="button" disabled={!!busy} onClick={() => void addImage(url)} className={`${ghostBtn} ${actionCls} mt-2`}>تلاش دوباره</button></div>)}
            <form onSubmit={event => { event.preventDefault(); void addImage(imageUrl); }} className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1"><Field label="لینک مستقیم تصویر دیگر"><input type="url" required dir="ltr" maxLength={2000} disabled={!!busy} value={imageUrl} onChange={event => setImageUrl(event.target.value)} className={inputCls} placeholder="https://example.com/game.jpg" /></Field></div><button disabled={!!busy || !imageUrl.trim()} className={`${ghostBtn} ${actionCls}`}><ImagePlus aria-hidden="true" className="h-4 w-4" />دریافت و تبدیل</button></form>
            {!!candidates.length && <details><summary className="cursor-pointer py-2 text-sm font-semibold text-violet-700">تصاویر کشف‌شده در منابع ({candidates.length})</summary><ul className="mt-3 space-y-2">{candidates.map(url => <li key={url} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-2"><span dir="ltr" className="min-w-0 flex-1 break-all text-xs text-slate-600">{url}</span><button type="button" disabled={!!busy || images.some(image => image.sourceUrl === url)} onClick={() => void addImage(url)} className={`${ghostBtn} ${actionCls} text-xs`}>{images.some(image => image.sourceUrl === url) ? "دریافت شده" : "دریافت تصویر"}</button></li>)}</ul></details>}
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4"><p className="text-xs leading-6 text-slate-600">در مرحله بعد ناشر، قیمت و وضعیت انتشار را تعیین کنید.</p><button type="button" disabled={!!busy} onClick={reviewProduct} className={`${primaryBtn} ${actionCls}`}>بررسی و تکمیل محصول<ArrowRight aria-hidden="true" className="h-4 w-4 rotate-180" /></button></div>
        </>}
      </>}

      {step === 3 && initialProduct && <><p className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm leading-7 text-violet-900">محتوا و تصاویر به فرم منتقل شد. ناشر و قیمت را وارد کنید و مشخصات را بررسی کنید. وضعیت اولیه «پیش‌نویس» است؛ با ذخیره این فرم محصول ساخته می‌شود.</p><ProductForm initialProduct={initialProduct} /></>}
    </div>
  );
}

function SourceResults({ research }: { research: ProductAiResearch }) {
  return <ul className="space-y-2" aria-label="وضعیت خواندن منابع">{research.sources.map(source => <li key={source.url} className={`rounded-lg border p-3 text-xs leading-6 ${source.error ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
    <p className="font-semibold">{source.error ? "خواندن منبع انجام نشد" : source.title || "منبع خوانده شد"}</p><p dir="ltr" className="break-all">{source.url}</p><p>{source.error || `${source.text?.length ?? 0} نویسه متن · ${source.imageUrls.length} تصویر${source.truncated ? " · متن طولانی کوتاه شده است" : ""}`}</p>
  </li>)}</ul>;
}
