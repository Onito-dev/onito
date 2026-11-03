'use client';

import React from 'react';
import { ImageUploader } from './ImageUploader';
import { FileText, Plus, Trash2 } from 'lucide-react';
import type { CampaignUpdateBody } from '@onito/shared-types';

const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100';

export function CampaignContentEditor({ updates, onChange, termsFa, onTermsChange }: {
  updates: CampaignUpdateBody[];
  onChange: (updates: CampaignUpdateBody[]) => void;
  termsFa: string;
  onTermsChange: (value: string) => void;
}) {
  const change = (index: number, patch: Partial<CampaignUpdateBody>) => onChange(updates.map((u, i) => i === index ? { ...u, ...patch } : u));
  return <>
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><FileText aria-hidden className="h-5 w-5 text-violet-600" />شرایط و قوانین اختصاصی پیش‌خرید</h2>
      <p className="text-sm leading-7 text-slate-500">شرایط عدم تکمیل حد نصاب، لغو و انصراف، روش و مهلت بازگشت وجه، تأخیر تولید، تغییر مشخصات، ارسال و ضمانت را شفاف بنویسید. این متن در صفحه عمومی کمپین نمایش داده می‌شود.</p>
      <label className="block space-y-2 text-sm font-medium text-slate-700"><span>متن شرایط و قوانین</span><textarea value={termsFa} onChange={e => onTermsChange(e.target.value)} rows={9} maxLength={30000} className={input} placeholder="### شرایط شروع تولید&#10;...&#10;### انصراف و بازگشت وجه&#10;..." /></label>
      <p className="text-xs text-slate-500">برای عنوان از ### و برای فهرست از - استفاده کنید.</p>
    </section>
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-bold text-slate-900">گزارش‌ها و روند تولید</h2><p className="mt-2 text-sm text-slate-500">هر مرحله را با متن، عکس و ویدئو برای خریداران روایت کنید.</p></div><button type="button" onClick={() => onChange([{ titleFa: '', contentFa: '', imageUrls: [], productionStage: 'preorders', publishedAt: new Date().toISOString(), isBackersOnly: false }, ...updates])} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-700"><Plus aria-hidden className="h-4 w-4" />افزودن گزارش</button></div>
      {updates.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">گزارشی ثبت نشده است. اولین خبر از مسیر تولید را اضافه کنید.</p>}
      {updates.map((update, index) => <fieldset key={update.id || `new-${index}`} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <legend className="px-2 text-sm font-bold text-slate-800">گزارش {new Intl.NumberFormat('fa-IR').format(index + 1)}</legend>
        <label className="block space-y-2 text-sm font-medium text-slate-700"><span>عنوان گزارش</span><input required value={update.titleFa} onChange={e => change(index, { titleFa: e.target.value })} className={input} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2 text-sm font-medium text-slate-700"><span>مرحله تولید</span><select value={update.productionStage ?? ''} onChange={e => change(index, { productionStage: (e.target.value || null) as CampaignUpdateBody['productionStage'] })} className={input}><option value="">بدون مرحله</option><option value="preorders">جمع‌آوری پیش‌سفارش</option><option value="design">طراحی و آماده‌سازی</option><option value="production">تولید</option><option value="quality">کنترل کیفیت</option><option value="shipping">آماده‌سازی و ارسال</option></select></label>
          <label className="block space-y-2 text-sm font-medium text-slate-700"><span>تاریخ انتشار (میلادی، ساعت تهران)</span><input required type="date" value={update.publishedAt ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(update.publishedAt)) : ''} onChange={e => change(index, { publishedAt: e.target.value ? new Date(`${e.target.value}T00:00:00+03:30`).toISOString() : undefined })} className={input} /><span className="block text-xs text-slate-500">تاریخ آینده برای انتشار زمان‌بندی‌شده؛ با ذخیره، گزارش‌های عمومیِ موعدرسیده منتشر می‌شوند.</span></label>
        </div>
        <label className="block space-y-2 text-sm font-medium text-slate-700"><span>متن گزارش</span><textarea rows={5} value={update.contentFa ?? ''} onChange={e => change(index, { contentFa: e.target.value })} className={input} /></label>
        <ImageUploader value={update.imageUrls ?? []} onChange={imageUrls => change(index, { imageUrls })} label="عکس‌های گزارش تولید" hint="عکس را از دستگاه بارگذاری کنید یا پیوند وارد کنید؛ حداکثر ۱۲ عکس." />
        <label className="block space-y-2 text-sm font-medium text-slate-700"><span>پیوند ویدئو (MP4، WebM یا صفحه سرویس ویدئو)</span><input type="url" pattern="https?://.*" dir="ltr" value={update.videoUrl ?? ''} onChange={e => change(index, { videoUrl: e.target.value || null })} className={input} placeholder="https://example.com/production.mp4" /></label>
        <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!update.isBackersOnly} onChange={e => change(index, { isBackersOnly: !e.target.checked })} className="h-4 w-4 accent-violet-600" />نمایش عمومی در صفحه کمپین</label><button type="button" onClick={() => onChange(updates.filter((_, i) => i !== index))} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-red-600 hover:bg-red-50"><Trash2 aria-hidden className="h-4 w-4" />حذف گزارش</button></div>
        {update.isBackersOnly && <p className="text-xs leading-6 text-amber-800">این گزارش در صفحه عمومی نمایش داده نمی‌شود.</p>}
      </fieldset>)}
    </section>
  </>;
}
