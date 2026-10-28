"use client";

import { productSeoPreview } from '@onito/shared-types/seo';
import { Field, inputCls } from '@/components/ui';

type Values = {
  titleFa: string; slug: string; shortDescriptionFa: string; descriptionFa: string;
  seoTitle: string; seoDescription: string; ogImageUrl: string; categoriesText: string; mechanismsText: string;
};
type SeoValues = Pick<Values, 'seoTitle' | 'seoDescription' | 'ogImageUrl' | 'categoriesText' | 'mechanismsText'>;
export default function ProductSeoFields({ form, onChange }: { form: Values; onChange: (change: Partial<SeoValues>) => void }) {
  const preview = productSeoPreview(form);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
    <h2 className="text-sm font-bold text-slate-900">سئو و دسته‌بندی محصول</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="دسته‌بندی‌ها — هر مورد در یک خط"><textarea rows={3} className={inputCls} value={form.categoriesText} onChange={e => onChange({ categoriesText: e.target.value })} placeholder="خانوادگی" /></Field>
      <Field label="مکانیزم‌های بازی — هر مورد در یک خط"><textarea rows={3} className={inputCls} value={form.mechanismsText} onChange={e => onChange({ mechanismsText: e.target.value })} placeholder="مدیریت دست" /></Field>
    </div>
    <p className="text-xs leading-6 text-slate-500">دسته‌بندی و مکانیزم باید با اطلاعات واقعی بازی تطبیق داشته باشد. هر دسته دارای صفحه مستقل در فروشگاه می‌شود.</p>
    <Field label="عنوان اختصاصی سئو (اختیاری)"><input className={inputCls} value={form.seoTitle} maxLength={200} onChange={e => onChange({ seoTitle: e.target.value })} placeholder={productSeoPreview({ titleFa: form.titleFa }).title} /></Field>
    <Field label="توضیح اختصاصی سئو (اختیاری)"><textarea rows={3} className={inputCls} value={form.seoDescription} maxLength={500} onChange={e => onChange({ seoDescription: e.target.value })} /></Field>
    <Field label="آدرس تصویر اشتراک‌گذاری (اختیاری)"><input dir="ltr" className={inputCls} value={form.ogImageUrl} onChange={e => onChange({ ogImageUrl: e.target.value })} placeholder="https://…" /></Field>
    <div className="rounded-xl border border-slate-200 p-4 space-y-2">
      <p className="text-xs font-bold text-slate-500">پیش‌نمایش پیشنهادی نتیجه جست‌وجو</p>
      <p className="break-all text-xs text-slate-500" dir="ltr">onito.ir{preview.path}</p>
      <p className="text-lg text-blue-800">{preview.title}</p><p className="text-sm leading-7 text-slate-600">{preview.description}</p>
      <p className="text-xs text-slate-400">در صورت خالی‌بودن فیلدهای سئو، عنوان و توضیح از محتوای محصول ساخته می‌شوند. گوگل ممکن است متن دیگری نمایش دهد.</p>
    </div>
  </section>;
}
