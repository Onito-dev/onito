'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpLeft, BadgeCheck, ChevronDown, ClipboardList, HelpCircle, ImageIcon, MessageSquare, Package, Search, ShieldCheck } from 'lucide-react';
import { KickstarterCampaign } from '../types';
import { formatNumberFa } from '../lib/utils';
import { CatalogImage } from './CatalogImage';
import { ImageLightboxModal } from './ImageLightboxModal';
import { RichText } from './RichText';
import { StoreLink } from './StoreLink';

const stages = { preorders: 'جمع‌آوری پیش‌سفارش', design: 'طراحی و آماده‌سازی', production: 'تولید', quality: 'کنترل کیفیت', shipping: 'آماده‌سازی و ارسال' };
const dateFa = (date?: string) => date && Number.isFinite(Date.parse(date))
  ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'long', timeZone: 'Asia/Tehran' }).format(new Date(date)) : date || 'تاریخ اعلام نشده';
const mediaUrl = (url?: string) => url && /^https?:\/\//i.test(url) ? url : undefined;
const panel = 'scroll-mt-28 rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-5 sm:p-8 space-y-6';

export function CampaignCommunity({ campaign }: { campaign: KickstarterCampaign }) {
  const [search, setSearch] = useState('');
  const [gallery, setGallery] = useState<string[]>([]);
  const [imageIndex, setImageIndex] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const updates = useMemo(() => [...(campaign.updates ?? [])]
    .filter(u => !u.isBackersOnly && (!u.publishedAt || Date.parse(u.publishedAt) <= Date.now()))
    .sort((a, b) => (Date.parse(b.publishedAt || b.date) || 0) - (Date.parse(a.publishedAt || a.date) || 0)), [campaign.updates]);
  const commonFaqs = [
    { id: 'quota', questionFa: 'حد نصاب تولید چگونه محاسبه می‌شود؟', answerFa: 'ملاک، تعداد نسخه‌های پیش‌سفارش‌شده است؛ تعداد نسخه‌ها با تعداد خریداران متفاوت است. هدف اعلام‌شده ناشر و تعداد سفارش‌ها در بخش حد نصاب نمایش داده می‌شود.' },
    { id: 'delivery', questionFa: 'سفارش من چه زمانی تحویل می‌شود؟', answerFa: campaign.estimatedDelivery ? `زمان تخمینی تحویل: ${dateFa(campaign.estimatedDelivery)}. آخرین تغییرات زمان‌بندی را در گزارش‌های تولیدکننده ببینید.` : 'هنوز تاریخ تحویل مشخصی اعلام نشده است. پیش از خرید، زمان‌بندی را از ناشر بررسی کنید و گزارش‌های تولید را دنبال کنید.' },
    { id: 'payment', questionFa: 'پیش‌پرداخت و اقساط را از کجا ببینم؟', answerFa: 'در بخش خرید، روش پرداخت را انتخاب کنید تا پیش‌پرداخت امروز و برنامه اقساط همان انتخاب نمایش داده شود. پیش از پرداخت، جزئیات سفارش را در سبد خرید بررسی کنید.' },
    { id: 'refund', questionFa: 'اگر حد نصاب تکمیل نشود یا بخواهم انصراف بدهم چه می‌شود؟', answerFa: 'شرایط انصراف، عدم تکمیل حد نصاب و بازگشت وجه باید در قوانین همین کمپین توسط ناشر مشخص شود. اگر این موارد اعلام نشده، پیش از پرداخت از ناشر یا پشتیبانی سؤال کنید.' },
    { id: 'progress', questionFa: 'چگونه از پیشرفت تولید باخبر شوم؟', answerFa: 'بخش «گزارش‌های تولیدکننده» شامل آخرین خبرها، مرحله تولید، تصاویر و ویدئوهای منتشرشده ناشر است. برای پیگیری خرید خود نیز به سفارش‌های حساب کاربری مراجعه کنید.' },
    { id: 'shipping', questionFa: 'هزینه ارسال و تغییر نشانی چگونه است؟', answerFa: 'جزئیات روش و هزینه ارسال را هنگام ثبت سفارش بررسی کنید. برای اصلاح نشانی سفارش ثبت‌شده، پیش از ارسال با پشتیبانی هماهنگ کنید.' },
  ];
  const faqs = [...(campaign.faqs ?? []), ...commonFaqs.filter(item => !(campaign.faqs ?? []).some(f => f.questionFa === item.questionFa))];
  const normalize = (value: string) => value.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').toLowerCase().trim();
  const filtered = faqs.filter(f => normalize(`${f.questionFa} ${f.answerFa}`).includes(normalize(search)));

  return <div className="space-y-6">
    <ImageLightboxModal isOpen={gallery.length > 0} onClose={() => setGallery([])} images={gallery} initialIndex={imageIndex} title="تصاویر گزارش تولید" />
    <section id="campaign-updates" className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><span className="text-xs font-bold text-violet-600 dark:text-violet-400">از ایده تا رسیدن به دست شما</span><h2 className="mt-2 flex items-center gap-2 text-lg font-black text-[var(--cs-text)]"><Package aria-hidden className="h-5 w-5 text-violet-500" />گزارش‌های تولیدکننده</h2></div>
        <span className="rounded-full bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-600 dark:text-violet-300">{formatNumberFa(updates.length)} گزارش</span>
      </div>
      <p className="text-sm leading-7 text-[var(--cs-text-muted)]">خبرها، پشت‌صحنه و مسیر ساخت این پروژه؛ مستقیم از {campaign.vendor?.nameFa || 'تولیدکننده'}.</p>
      {campaign.estimatedDelivery && <div className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-4 text-sm text-[var(--cs-text-secondary)]">تحویل تخمینی: <strong>{dateFa(campaign.estimatedDelivery)}</strong><span className="mt-1 block text-xs text-[var(--cs-text-muted)]">این تاریخ تخمینی است؛ تغییرات احتمالی باید در گزارش‌های ناشر اعلام شود.</span></div>}
      {updates.length === 0 ? <div className="rounded-2xl border border-dashed border-[var(--cs-border-medium)] p-8 text-center"><ImageIcon aria-hidden className="mx-auto mb-3 h-8 w-8 text-[var(--cs-text-muted)]" /><p className="font-bold text-[var(--cs-text)]">اولین گزارش هنوز منتشر نشده</p><p className="mt-2 text-sm leading-7 text-[var(--cs-text-muted)]">گزارش‌های متنی، عکس‌ها و ویدئوهای تولیدکننده پس از انتشار در این بخش قرار می‌گیرند.</p></div> : <div className="space-y-5">
        {(showAll ? updates : updates.slice(0, 3)).map((update, i) => {
          const images = (update.imageUrls ?? []).filter(url => mediaUrl(url));
          const video = mediaUrl(update.videoUrl);
          return <details key={update.id} className="group rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] open:border-violet-500/40">
            <summary className="flex min-h-20 cursor-pointer list-none items-center gap-4 p-4 sm:p-5 [&::-webkit-details-marker]:hidden"><span className="flex-1 min-w-0"><span className="mb-1 block text-xs text-[var(--cs-text-muted)]">{dateFa(update.publishedAt || update.date)} · {campaign.vendor?.nameFa || update.authorName || 'تولیدکننده'}{i === 0 ? ' · تازه‌ترین گزارش' : ''}</span><strong className="block text-sm sm:text-base leading-7 text-[var(--cs-text)]">{update.titleFa}</strong></span><ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-violet-500 transition-transform group-open:rotate-180" /></summary>
            <div className="space-y-4 border-t border-[var(--cs-border-subtle)] p-4 sm:p-5">
            {update.productionStage && stages[update.productionStage] && <span className="inline-flex rounded-lg bg-violet-500/10 px-3 py-1 text-xs font-bold text-violet-600 dark:text-violet-300">مرحله: {stages[update.productionStage]}</span>}
            {update.contentFa && <RichText text={update.contentFa} />}
            {images.length > 0 && <div className="grid grid-cols-2 gap-2">{images.map((url, index) => <button key={`${url}-${index}`} type="button" onClick={() => { setGallery(images); setImageIndex(index); }} aria-label={`بزرگ‌نمایی تصویر ${formatNumberFa(index + 1)} گزارش ${update.titleFa}`} className="overflow-hidden rounded-xl border border-[var(--cs-border-subtle)] focus-visible:outline-2 focus-visible:outline-violet-500"><CatalogImage src={url} alt={`${update.titleFa}؛ تصویر ${formatNumberFa(index + 1)}`} width={600} height={400} loading="lazy" className="aspect-[3/2] w-full object-cover" /></button>)}</div>}
            {video && (/\.(mp4|webm|ogg)(\?|$)/i.test(video) ? <video controls preload="metadata" playsInline src={video} aria-label={`ویدئوی ${update.titleFa}`} className="aspect-video w-full rounded-xl bg-black">مرورگر شما از پخش ویدئو پشتیبانی نمی‌کند. <a href={video}>مشاهده ویدئو</a></video> : <a href={video} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-between rounded-xl border border-violet-500/25 bg-violet-500/10 p-4 text-sm font-bold text-violet-600 dark:text-violet-300">تماشای ویدئوی گزارش<ArrowUpLeft aria-hidden className="h-4 w-4" /></a>)}
            </div>
          </details>;
        })}
        {updates.length > 3 && <button type="button" onClick={() => setShowAll(v => !v)} className="min-h-11 w-full rounded-xl border border-[var(--cs-border-subtle)] text-sm font-bold text-violet-600 dark:text-violet-300">{showAll ? 'نمایش کمتر' : `نمایش همه ${formatNumberFa(updates.length)} گزارش`}</button>}
      </div>}
    </section>

    <section id="campaign-terms" className={panel}>
      <h2 className="flex items-center gap-2 text-lg font-black text-[var(--cs-text)]"><ShieldCheck aria-hidden className="h-5 w-5 text-violet-500" />شرایط و قوانین پیش‌خرید</h2>
      <div className="grid gap-3 sm:grid-cols-2">{[
        ['ماهیت پیش‌خرید', 'این محصول در مسیر تولید است. مشخصات نهایی و زمان‌بندی را از توضیحات و گزارش‌های ناشر بررسی کنید.'],
        ['حد نصاب و آغاز تولید', 'تعداد نسخه‌های لازم را ناشر تعیین می‌کند. رسیدن به حد نصاب، به‌تنهایی تأیید آغاز تولید نیست؛ خبر شروع تولید را در گزارش‌ها ببینید.'],
        ['پرداخت و تعهدات', 'پیش‌پرداخت و اقساط مطابق روش انتخابی شماست. افزودنی‌ها و تعداد نسخه‌ها بر مبلغ سفارش شما اثر دارند.'],
        ['تحویل و تغییرات', 'زمان تحویل تخمینی است. جزئیات ارسال، تغییر مشخصات و تأخیر احتمالی باید توسط ناشر اعلام شود.'],
      ].map(([title, body]) => <div key={title} className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4"><h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-[var(--cs-text)]"><ClipboardList aria-hidden className="h-4 w-4 shrink-0 text-violet-500" />{title}</h3><p className="text-sm leading-7 text-[var(--cs-text-secondary)]">{body}</p></div>)}</div>
      <div className="border-t border-[var(--cs-border-subtle)] pt-5"><h3 className="mb-3 text-sm font-bold text-[var(--cs-text)]">قوانین اختصاصی ناشر · انصراف و بازگشت وجه</h3>{campaign.termsFa?.trim() ? <RichText text={campaign.termsFa} /> : <p className="rounded-xl bg-amber-500/10 p-4 text-sm leading-7 text-amber-800 dark:text-amber-200">قوانین اختصاصی این کمپین هنوز توسط ناشر ثبت نشده است. شرایط انصراف، بازگشت وجه و عدم تکمیل حد نصاب را پیش از پرداخت از ناشر یا پشتیبانی دریافت کنید.</p>}</div>
      {campaign.risksFa?.trim() && <div className="border-t border-[var(--cs-border-subtle)] pt-5"><h3 className="mb-3 text-sm font-bold text-[var(--cs-text)]">ریسک‌ها و ملاحظات تولید</h3><RichText text={campaign.risksFa} /></div>}
    </section>

    <section id="campaign-faq" className={panel}>
      <div><h2 className="flex items-center gap-2 text-lg font-black text-[var(--cs-text)]"><HelpCircle aria-hidden className="h-5 w-5 text-violet-500" />پرسش و پاسخ</h2><p className="mt-2 text-sm text-[var(--cs-text-muted)]">پاسخ‌های ناشر و راهنمای پیش‌خرید، در یک جا.</p></div>
      <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-4 focus-within:ring-2 focus-within:ring-violet-500"><Search aria-hidden className="h-4 w-4 shrink-0 text-[var(--cs-text-muted)]" /><span className="sr-only">جست‌وجو در پرسش‌ها و پاسخ‌ها</span><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="سؤال شما درباره چیست؟" className="min-w-0 w-full bg-transparent py-3 text-sm text-[var(--cs-text)] outline-none" /></label>
      <p role="status" className="text-xs text-[var(--cs-text-muted)]">{formatNumberFa(filtered.length)} پرسش</p>
      <div className="space-y-3">{filtered.map(faq => <details key={faq.id} className="group rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)]"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold text-[var(--cs-text)] focus-visible:outline-2 focus-visible:outline-violet-500 [&::-webkit-details-marker]:hidden">{faq.questionFa}<ChevronDown aria-hidden className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary><div className="border-t border-[var(--cs-border-subtle)] p-4"><RichText text={faq.answerFa} /></div></details>)}</div>
      {filtered.length === 0 && <p className="py-4 text-center text-sm text-[var(--cs-text-muted)]">پرسشی پیدا نشد؛ عبارت کوتاه‌تری را جست‌وجو کنید.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-violet-500/10 p-4"><div><h3 className="flex items-center gap-2 text-sm font-bold text-[var(--cs-text)]"><MessageSquare aria-hidden className="h-4 w-4" />هنوز سؤالی دارید؟</h3><p className="mt-1 text-xs leading-6 text-[var(--cs-text-secondary)]">برای جزئیات این پروژه، با ناشر در ارتباط باشید.</p></div>{campaign.vendor && <StoreLink href={ '/vendors/' + encodeURIComponent(campaign.vendor.slug || campaign.vendorId) } className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-bold text-white">صفحه ناشر<ArrowUpLeft aria-hidden className="h-4 w-4" /></StoreLink>}</div>
    </section>
  </div>;
}
