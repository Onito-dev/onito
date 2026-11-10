"use client";

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from '@onito/shared-types';
import {
  analyzeCategorySeo, analyzeProductSeo, productSeoPreview, seoGrade, seoIsNoindex, seoIssueCounts,
  seoNormalize, seoScore, type SeoIssue,
} from '@onito/shared-types/seo';
import type { Paginated } from '@onito/api-client';
import { useAuth } from '@/context/AuthContext';
import { ErrorBox, Spinner, inputCls, ghostBtn } from '@/components/ui';

const severityName = { error: 'خطای جدی', warning: 'نیازمند اصلاح', suggestion: 'پیشنهاد تحریری' } as const;
const scoreTone = {
  good: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  fair: 'border-amber-200 bg-amber-50 text-amber-900',
  weak: 'border-rose-200 bg-rose-50 text-rose-900',
};

export default function SeoPage() {
  const { api, me } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('active');
  const [selected, setSelected] = useState<string | null>(null);
  const canRead = me?.permissions.includes('products.read');
  const canEdit = me?.permissions.includes('products.update');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const first = await api.products.list({ page: 1, pageSize: 100 }) as unknown as Paginated<Product>;
      const all = [...first.data];
      for (let page = 2; page <= first.totalPages; page += 3) {
        const pages = await Promise.all(Array.from({ length: Math.min(3, first.totalPages - page + 1) }, (_, i) => api.products.list({ page: page + i, pageSize: 100 })));
        for (const result of pages) all.push(...(result as unknown as Paginated<Product>).data);
      }
      setProducts(all);
    } catch (err) { setError(err instanceof Error ? err.message : 'دریافت کاتالوگ کامل نشد.'); }
    finally { setLoading(false); }
  }, [api]);
  useEffect(() => { if (canRead) void load(); }, [load, canRead]);

  const rows = useMemo(() => products.map(product => {
    const issues = analyzeProductSeo(product, products);
    const score = seoScore(issues);
    return { product, issues, score, grade: seoGrade(score), counts: seoIssueCounts(issues) };
  }), [products]);
  const visible = rows.filter(({ product, counts, issues }) => (!status || product.status === status) &&
    (!query || seoNormalize(`${product.titleFa} ${product.titleEn || ''} ${product.slug}`).includes(seoNormalize(query))) &&
    (!severity || (severity === 'ready' ? !issues.length : counts[severity as keyof typeof counts] > 0)));
  const detail = rows.find(row => row.product.id === selected);
  const activeProducts = products.filter(product => product.status === 'active');
  const categoryAudits = analyzeCategorySeo(activeProducts);
  const thinCategories = categoryAudits.filter(category => category.thin);
  const scored = rows.filter(row => !seoIsNoindex(row.product.robots));
  const average = scored.length ? Math.round(scored.reduce((total, row) => total + row.score, 0) / scored.length) : 0;
  const totals = {
    error: rows.filter(row => row.counts.error).length,
    warning: rows.filter(row => row.counts.warning).length,
    noindex: rows.filter(row => seoIsNoindex(row.product.robots)).length,
  };

  if (!me) return <Spinner />;
  if (!canRead) return <p>برای مشاهده این گزارش، دسترسی خواندن محصولات لازم است.</p>;
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-bold">سئو و محتوای محصولات</h1><p className="mt-2 text-sm text-slate-500">بررسی تحریری متا، محتوا و ایندکس‌پذیری؛ این گزارش رتبه یا داده واقعی گوگل را اندازه‌گیری نمی‌کند.</p></div><button className={ghostBtn} onClick={() => void load()} disabled={loading}>بازخوانی گزارش</button></header>
    {error && <ErrorBox message={error} />}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ['کل محصولات', products.length, 'text-slate-900'],
        ['دارای خطای جدی', totals.error, 'text-rose-700'],
        ['دارای هشدار', totals.warning, 'text-amber-700'],
        ['خارج از ایندکس', totals.noindex, 'text-slate-700'],
      ].map(([label, value, tone]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className={`mt-2 text-2xl font-bold ${tone}`}>{loading || error ? '—' : Number(value).toLocaleString('fa-IR')}</p></div>)}
    </div>

    <section className={`rounded-xl border p-5 ${scoreTone[seoGrade(average).tone]}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-bold">میانگین آمادگی سئوی محصولات ایندکس‌شده</h2><p className="mt-1 text-xs opacity-80">امتیاز تحریری از ۱۰۰؛ بر اساس مشکلات همین گزارش، نه نمرهٔ گوگل.</p></div>
        <div className="text-left"><p className="text-3xl font-black">{loading || error ? '—' : average.toLocaleString('fa-IR')}<span className="text-sm font-normal"> / ۱۰۰</span></p><p className="mt-1 text-xs font-bold">{seoGrade(average).label}</p></div>
      </div>
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><h2 className="font-bold">بررسی خروجی منتشرشده</h2><p className="text-xs leading-6 text-slate-500">این لینک‌ها ابزار بررسی‌اند. سالم‌بودن فرم محصول به معنی ایندکس‌شدن آن نیست. برای داده واقعی جست‌وجو، گزارش Search Console لازم است.</p><div className="flex flex-wrap gap-5 text-sm text-indigo-700"><a href="https://onito.ir/sitemap.xml" target="_blank" rel="noreferrer">نقشه سایت</a><a href="https://onito.ir/robots.txt" target="_blank" rel="noreferrer">robots</a><a href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Search Console</a><Link href="/content">مدیریت مقاله‌ها و صفحات راهنما</Link></div></section>

    {thinCategories.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="font-bold text-amber-900">دسته‌های نازک ({thinCategories.length.toLocaleString('fa-IR')})</h2>
      <p className="mt-1 text-xs leading-6 text-amber-800">این دسته‌ها کمتر از ۳ محصول فعال دارند؛ صفحه‌شان noindex می‌شود و از sitemap حذف می‌شود. یا محتوای یکتا اضافه کنید یا محصولات را در دسته‌های بزرگ‌تر ادغام کنید.</p>
      <ul className="mt-3 flex flex-wrap gap-2">{thinCategories.map(category => <li key={category.name} className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs text-amber-900">{category.name} · {category.count.toLocaleString('fa-IR')} محصول</li>)}</ul>
    </section>}

    <div className="flex flex-wrap gap-3">
      <input aria-label="جستجوی محصول" className={inputCls + ' max-w-sm'} value={query} onChange={e => setQuery(e.target.value)} placeholder="نام یا اسلاگ محصول…" />
      <select aria-label="نوع مشکل" className={inputCls + ' max-w-xs'} value={severity} onChange={e => setSeverity(e.target.value)}><option value="">همه وضعیت‌ها</option><option value="error">خطای جدی</option><option value="warning">هشدار</option><option value="suggestion">پیشنهاد تحریری</option><option value="ready">بدون مورد گزارش‌شده</option></select>
      <select aria-label="وضعیت انتشار" className={inputCls + ' max-w-xs'} value={status} onChange={e => setStatus(e.target.value)}><option value="active">محصولات فعال</option><option value="draft">پیش‌نویس‌ها</option><option value="archived">بایگانی‌شده</option><option value="">همه محصولات</option></select>
    </div>

    {detail && !error && <ProductDetails row={detail} close={() => setSelected(null)} canEdit={Boolean(canEdit)} />}
    {loading ? <div className="flex justify-center py-12"><Spinner /></div> : !error && <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-right text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-4">محصول</th><th className="p-4">انتشار</th><th className="p-4">امتیاز</th><th className="p-4">مشکلات</th><th className="p-4">اقدام</th></tr></thead>
        <tbody>{visible.map(({ product, issues, score, grade, counts }) => <tr key={product.id} className="border-t border-slate-100">
          <td className="p-4"><button className="font-semibold text-indigo-700" aria-expanded={selected === product.id} aria-controls="seo-product-details" onClick={() => setSelected(product.id)}>{product.titleFa}</button><p className="mt-1 text-xs text-slate-400">{product.slug}</p></td>
          <td className="p-4"><p>{product.status === 'active' ? 'فعال' : product.status === 'draft' ? 'پیش‌نویس' : 'بایگانی'}</p>{seoIsNoindex(product.robots) && <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">noindex</span>}</td>
          <td className="p-4"><span className={`inline-block rounded-full border px-2.5 py-1 text-xs font-bold ${scoreTone[grade.tone]}`}>{score.toLocaleString('fa-IR')} · {grade.label}</span></td>
          <td className="p-4">{issues.length ? <span className="space-x-3 space-x-reverse">{(['error', 'warning', 'suggestion'] as const).map(level => <span key={level} className={level === 'error' ? 'text-rose-700' : level === 'warning' ? 'text-amber-700' : 'text-slate-500'}>{severityName[level]}: {counts[level].toLocaleString('fa-IR')}</span>)}</span> : 'بدون مورد گزارش‌شده'}</td>
          <td className="p-4">{canEdit && <Link className="text-indigo-700 underline" href={`/products/${product.id}/edit`}>ویرایش</Link>}</td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p className="p-8 text-center text-slate-500">محصولی با این فیلتر پیدا نشد.</p>}
    </div>}
  </div>;
}

function ProductDetails({ row, close, canEdit }: { row: { product: Product; issues: SeoIssue[]; score: number; grade: ReturnType<typeof seoGrade> }; close: () => void; canEdit: boolean }) {
  const { product, issues, score, grade } = row;
  const preview = productSeoPreview(product);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { section.current?.focus(); }, [product.id]);
  return <section id="seo-product-details" ref={section} tabIndex={-1} aria-label={`جزئیات سئو: ${product.titleFa}`} className="scroll-mt-20 rounded-2xl border border-indigo-200 bg-white p-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{product.titleFa}</h2><p className="mt-1 text-xs text-slate-500">{seoIsNoindex(product.robots) ? 'این محصول noindex است و در sitemap نیست.' : 'این محصول اجازه ایندکس دارد.'}</p></div><div className="flex items-center gap-3"><span className={`rounded-full border px-3 py-1 text-xs font-bold ${scoreTone[grade.tone]}`}>{score.toLocaleString('fa-IR')} · {grade.label}</span><button className={ghostBtn} onClick={close}>بستن</button></div></div>
    <ul className="space-y-3">{issues.map(issue => <li key={issue.code} className="rounded-xl bg-slate-50 p-4"><p className="font-semibold">{severityName[issue.severity]}: {issue.title}</p><p className="mt-1 text-sm leading-7 text-slate-600">{issue.action}</p></li>)}</ul>
    <div className="rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-400">پیش‌نمایش پیشنهادی؛ گوگل ممکن است متن دیگری نمایش دهد</p><p className="mt-2 text-lg text-blue-800">{preview.title}</p><p className="mt-2 text-sm leading-7 text-slate-600">{preview.description}</p></div>
    <div className="flex flex-wrap gap-5 text-sm text-indigo-700">{canEdit && <Link href={`/products/${product.id}/edit`}>ویرایش و پیشنهاد AI</Link>}{product.status === 'active' && <a href={`https://onito.ir${preview.path}`} target="_blank" rel="noreferrer">مشاهده صفحه واقعی</a>}{product.status === 'active' && <a href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(`https://onito.ir${preview.path}`)}`} target="_blank" rel="noreferrer">بررسی اسکیما در ابزار گوگل</a>}</div>
  </section>;
}
