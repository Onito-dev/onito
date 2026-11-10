"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { analyzeMetaSeo, buildSeoPrompt, parseSeoSuggestions, productSeoPreview, seoIsNoindex, seoMetaDescription, seoMetaTitle, type SeoParseResult } from "@onito/shared-types/seo";
import { Field, inputCls } from "@/components/ui";

type Values = {
  titleFa: string; titleEn: string; slug: string; status: string; productType: string;
  robots: string; coverUrl: string;
  shortDescriptionFa: string; descriptionFa: string;
  seoTitle: string; seoDescription: string; ogImageUrl: string; categoriesText: string; mechanismsText: string;
};
type SeoValues = Pick<Values, 'seoTitle' | 'seoDescription' | 'ogImageUrl' | 'categoriesText' | 'mechanismsText' | 'robots'>;

const severityName = { error: 'خطای جدی', warning: 'نیازمند اصلاح', suggestion: 'پیشنهاد تحریری' };
const severityClass = {
  error: 'border-rose-200 bg-rose-50 text-rose-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  suggestion: 'border-slate-200 bg-slate-50 text-slate-700',
};

export default function ProductSeoFields({ form, onChange, productId }: { form: Values; onChange: (change: Partial<SeoValues>) => void; productId?: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'error'>('idle');
  const [manualResponse, setManualResponse] = useState("");
  const [manualError, setManualError] = useState("");
  const [manualResult, setManualResult] = useState<SeoParseResult | null>(null);
  const [appliedIndex, setAppliedIndex] = useState<number | null>(null);
  const preview = productSeoPreview(form);
  const issues = analyzeMetaSeo({
    id: productId, titleFa: form.titleFa, titleEn: form.titleEn, slug: form.slug, status: form.status,
    productType: form.productType, robots: form.robots, coverUrl: form.coverUrl,
    shortDescriptionFa: form.shortDescriptionFa, descriptionFa: form.descriptionFa,
    seoTitle: form.seoTitle, seoDescription: form.seoDescription,
    categories: form.categoriesText.split(/\n+/).map(value => value.trim()).filter(Boolean),
  });
  const rawDescription = form.seoDescription.trim();
  const weakDescription = !rawDescription || rawDescription.length < 70 ||
    issues.some(issue => issue.code === 'seo-description-placeholder');
  const countTone = (length: number, min: number, max: number) =>
    length < min || length > max ? 'text-amber-700' : 'text-emerald-700';

  const prompt = buildSeoPrompt({
    product: {
      titleFa: form.titleFa, titleEn: form.titleEn,
      categories: form.categoriesText.split(/\n+/).map(value => value.trim()).filter(Boolean),
      shortDescriptionFa: form.shortDescriptionFa, descriptionFa: form.descriptionFa,
    },
    current: preview,
    issues,
    count: 3,
  });

  useEffect(() => {
    setCopyState('idle');
  }, [prompt]);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopyState('ok');
    } catch {
      setCopyState('error');
    }
  }

  function parseManualResponse() {
    setManualError("");
    setManualResult(null);
    setAppliedIndex(null);
    try {
      setManualResult(parseSeoSuggestions(manualResponse));
    } catch (error) {
      setManualError(error instanceof Error ? error.message : "پاسخ AI قابل خواندن نبود.");
    }
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-bold text-slate-900">سئو و دسته‌بندی محصول</h2>
        <p className="mt-1 text-xs leading-6 text-slate-500">این بررسی تحریری است و رتبه یا وضعیت ایندکس گوگل را اندازه‌گیری نمی‌کند.</p>
      </div>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
        <input
          type="checkbox"
          checked={!seoIsNoindex(form.robots)}
          onChange={event => onChange({ robots: event.target.checked ? '' : 'noindex, follow' })}
        />
        اجازه ایندکس در گوگل
      </label>
    </div>

    {seoIsNoindex(form.robots) && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
      این محصول noindex می‌شود و از sitemap حذف می‌شود. برای محصولات قدیمی که فقط برای تاریخچه سفارش نگه داشته شده‌اند مناسب است.
    </p>}

    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="دسته‌بندی‌ها — هر مورد در یک خط"><textarea rows={3} className={inputCls} value={form.categoriesText} onChange={e => onChange({ categoriesText: e.target.value })} placeholder="خانوادگی" /></Field>
      <Field label="مکانیزم‌های بازی — هر مورد در یک خط"><textarea rows={3} className={inputCls} value={form.mechanismsText} onChange={e => onChange({ mechanismsText: e.target.value })} placeholder="مدیریت دست" /></Field>
    </div>
    <p className="text-xs leading-6 text-slate-500">دسته‌بندی و مکانیزم باید با اطلاعات واقعی بازی تطبیق داشته باشد. هر دسته دارای صفحه مستقل در فروشگاه می‌شود؛ دسته‌های دارای کمتر از ۳ محصول noindex می‌شوند.</p>

    <Field label="عنوان اختصاصی سئو (اختیاری)"><input className={inputCls} value={form.seoTitle} maxLength={200} onChange={e => onChange({ seoTitle: e.target.value })} placeholder={seoMetaTitle({ titleFa: form.titleFa })} /></Field>
    <div className="flex flex-wrap justify-between gap-2 text-xs">
      <span className={countTone(preview.title.length, 25, 70)}>طول عنوان نمایشی: {preview.title.length.toLocaleString('fa-IR')} کاراکتر</span>
      {form.seoTitle.trim().length > 0 && form.seoTitle.trim().length < 20 && <span className="text-amber-700">عنوان ثبت‌شده کوتاه است و کنار گذاشته می‌شود.</span>}
    </div>

    <Field label="توضیح اختصاصی سئو (اختیاری)"><textarea rows={3} className={inputCls} value={form.seoDescription} maxLength={500} onChange={e => onChange({ seoDescription: e.target.value })} /></Field>
    <div className="flex flex-wrap justify-between gap-2 text-xs">
      <span className={countTone(preview.description.length, 70, 175)}>طول توضیح نمایشی: {preview.description.length.toLocaleString('fa-IR')} کاراکتر</span>
      {weakDescription && <button
        type="button"
        className="font-semibold text-indigo-700 underline"
        onClick={() => onChange({ seoDescription: seoMetaDescription(form) })}
      >استفاده از خلاصه محصول</button>}
    </div>

    {issues.length > 0 && <ul className="space-y-2" aria-label="مشکلات سئوی متا">
      {issues.map(issue => <li key={issue.code} className={`rounded-lg border p-3 text-xs leading-6 ${severityClass[issue.severity]}`}>
        <p className="font-bold">{severityName[issue.severity]}: {issue.title}</p>
        <p className="mt-1">{issue.action}</p>
      </li>)}
    </ul>}

    {!seoIsNoindex(form.robots) && <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 space-y-4">
      <div>
        <p className="text-sm font-bold text-violet-900">پیشنهاد عنوان و توضیح با هوش مصنوعی</p>
        <p className="mt-1 text-xs leading-6 text-violet-800">این بخش به API متصل نیست. پرامپت را کپی کن، در ChatGPT یا هر چت AI دیگری بفرست و پاسخ JSON را اینجا بچسبان. هیچ چیزی تا ذخیرهٔ فرم منتشر نمی‌شود.</p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-violet-900">۱. پرامپت را کپی کن</p>
          <button type="button" onClick={() => void copyPrompt()} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-violet-700 px-3 text-xs font-bold text-white">
            {copyState === 'ok' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copyState === 'ok' ? 'کپی شد' : 'کپی پرامپت'}
          </button>
        </div>
        {copyState === 'error' && <p role="alert" className="text-xs text-rose-700">کپی خودکار ممکن نشد؛ متن را دستی انتخاب و کپی کن.</p>}
        <textarea readOnly dir="rtl" rows={7} value={prompt} aria-label="پرامپت آمادهٔ هوش مصنوعی" className="w-full rounded-lg border border-violet-200 bg-white p-3 text-[11px] leading-6 text-slate-700" />
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-bold text-violet-900" htmlFor="seo-ai-response">۲. پاسخ JSON را بچسبان</label>
        <textarea id="seo-ai-response" dir="ltr" rows={5} value={manualResponse} onChange={event => { setManualResponse(event.target.value); setManualResult(null); setManualError(""); }} placeholder={'{"suggestions":[{"title":"...","description":"...","reason":"..."}]}'} className="w-full rounded-lg border border-violet-200 bg-white p-3 font-mono text-[11px] leading-6 text-slate-700" />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!manualResponse.trim()} onClick={parseManualResponse} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-700 px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            <Sparkles className="h-4 w-4" /> استخراج پیشنهادها
          </button>
          <span className="text-[11px] text-violet-800">فقط JSON معتبر پذیرفته می‌شود؛ عنوان حداقل ۲۰ و توضیح حداقل ۶۰ کاراکتر.</span>
        </div>
      </div>

      {manualError && <p role="alert" className="rounded-lg border border-rose-200 bg-white p-3 text-xs leading-6 text-rose-800">{manualError}</p>}
      {manualResult && <div className="space-y-2">
        <p className="text-xs text-violet-800">{manualResult.suggestions.length.toLocaleString('fa-IR')} پیشنهاد آماده است{manualResult.skipped > 0 ? ` · ${manualResult.skipped.toLocaleString('fa-IR')} مورد نامعتبر یا تکراری نادیده گرفته شد` : ''}.</p>
        {manualResult.suggestions.map((suggestion, index) => <article key={`${suggestion.title}-${index}`} className="rounded-lg border border-violet-200 bg-white p-3">
          <p className="text-sm font-bold text-slate-900">{suggestion.title}</p>
          <p className="mt-2 text-xs leading-6 text-slate-600">{suggestion.description}</p>
          {suggestion.reason && <p className="mt-2 text-[11px] leading-6 text-slate-500">دلیل: {suggestion.reason}</p>}
          <button type="button" onClick={() => { onChange({ seoTitle: suggestion.title, seoDescription: suggestion.description }); setAppliedIndex(index); }} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-violet-700 underline">
            <Check className="h-3.5 w-3.5" /> {appliedIndex === index ? 'اعمال شد' : 'اعمال روی فرم'}
          </button>
        </article>)}
      </div>}
    </div>}

    <Field label="آدرس تصویر اشتراک‌گذاری (اختیاری)"><input dir="ltr" className={inputCls} value={form.ogImageUrl} onChange={e => onChange({ ogImageUrl: e.target.value })} placeholder="https://…" /></Field>
    <div className="rounded-xl border border-slate-200 p-4 space-y-2">
      <p className="text-xs font-bold text-slate-500">پیش‌نمایش پیشنهادی نتیجه جست‌وجو</p>
      <p className="break-all text-xs text-slate-500" dir="ltr">onito.ir{preview.path}</p>
      <p className="text-lg text-blue-800">{preview.title}</p><p className="text-sm leading-7 text-slate-600">{preview.description}</p>
      <p className="text-xs text-slate-400">در صورت خالی‌بودن یا کوتاه‌بودن فیلدهای سئو، عنوان و توضیح از محتوای محصول ساخته می‌شوند. گوگل ممکن است متن دیگری نمایش دهد.</p>
    </div>
  </section>;
}
