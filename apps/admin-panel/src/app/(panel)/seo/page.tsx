"use client";

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from '@onito/shared-types';
import { analyzeProductSeo, productSeoPreview, seoNormalize, type SeoIssue } from '@onito/shared-types/seo';
import type { Paginated } from '@onito/api-client';
import { useAuth } from '@/context/AuthContext';
import { ErrorBox, Spinner, inputCls, ghostBtn } from '@/components/ui';

const severityName = { error: 'خطای جدی', warning: 'نیازمند اصلاح', suggestion: 'پیشنهاد تحریری' };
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
  const rows = useMemo(() => products.map(product => ({ product, issues: analyzeProductSeo(product, products) })), [products]);
  const visible = rows.filter(({ product, issues }) => (!status || product.status === status) &&
    (!query || seoNormalize(`${product.titleFa} ${product.titleEn || ''} ${product.slug}`).includes(seoNormalize(query))) &&
    (!severity || (severity === 'ready' ? !issues.length : issues.some(issue => issue.severity === severity))));
  const detail = rows.find(row => row.product.id === selected);
  const totals = { error: rows.filter(row => row.issues.some(i => i.severity === 'error')).length, warning: rows.filter(row => row.issues.some(i => i.severity === 'warning')).length };
  if (!me) return <Spinner />;
  if (!canRead) return <p>برای مشاهده این گزارش، دسترسی خواندن محصولات لازم است.</p>;
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-bold">سئو و محتوای محصولات</h1><p className="mt-2 text-sm text-slate-500">بررسی تکمیل اطلاعات و خطاهای قابل اصلاح؛ رتبه و وضعیت ایندکس گوگل در این گزارش اندازه‌گیری نمی‌شود.</p></div><button className={ghostBtn} onClick={() => void load()} disabled={loading}>بازخوانی گزارش</button></header>
    {error && <ErrorBox message={error} />}
    <div className="grid gap-4 sm:grid-cols-3">{[['کل محصولات', products.length], ['دارای خطای جدی', totals.error], ['دارای هشدار', totals.warning]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold">{loading || error ? '—' : Number(value).toLocaleString('fa-IR')}</p></div>)}</div>
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><h2 className="font-bold">بررسی خروجی منتشرشده</h2><p className="text-xs leading-6 text-slate-500">این لینک‌ها ابزار بررسی‌اند. سالم‌بودن فرم محصول به معنی ایندکس‌شدن آن نیست. برای داده واقعی جست‌وجو، گزارش Search Console لازم است.</p><div className="flex flex-wrap gap-5 text-sm text-indigo-700"><a href="https://onito.ir/sitemap.xml" target="_blank" rel="noreferrer">نقشه سایت</a><a href="https://onito.ir/robots.txt" target="_blank" rel="noreferrer">robots</a><a href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Search Console</a><Link href="/content">مدیریت مقاله‌ها و صفحات راهنما</Link></div></section>
    <div className="flex flex-wrap gap-3"><input aria-label="جستجوی محصول" className={inputCls + ' max-w-sm'} value={query} onChange={e => setQuery(e.target.value)} placeholder="نام یا اسلاگ محصول…" /><select aria-label="نوع مشکل" className={inputCls + ' max-w-xs'} value={severity} onChange={e => setSeverity(e.target.value)}><option value="">همه وضعیت‌ها</option><option value="error">خطای جدی</option><option value="warning">هشدار</option><option value="suggestion">پیشنهاد تحریری</option><option value="ready">بدون مورد گزارش‌شده</option></select><select aria-label="وضعیت انتشار" className={inputCls + ' max-w-xs'} value={status} onChange={e => setStatus(e.target.value)}><option value="active">محصولات فعال</option><option value="draft">پیش‌نویس‌ها</option><option value="archived">بایگانی‌شده</option><option value="">همه محصولات</option></select></div>
    {detail && !error && <ProductDetails product={detail.product} issues={detail.issues} close={() => setSelected(null)} canEdit={Boolean(canEdit)} />}
    {loading ? <div className="flex justify-center py-12"><Spinner /></div> : !error && <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-right text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-4">محصول</th><th className="p-4">انتشار</th><th className="p-4">مشکلات</th><th className="p-4">اقدام</th></tr></thead><tbody>{visible.map(({ product, issues }) => <tr key={product.id} className="border-t border-slate-100"><td className="p-4"><button className="text-indigo-700 font-semibold" aria-expanded={selected === product.id} aria-controls="seo-product-details" onClick={() => setSelected(product.id)}>{product.titleFa}</button><p className="mt-1 text-xs text-slate-400">{product.slug}</p></td><td className="p-4">{product.status === 'active' ? 'فعال؛ نیازمند بررسی خروجی' : product.status === 'draft' ? 'پیش‌نویس' : 'بایگانی'}</td><td className="p-4">{issues.length ? (['error', 'warning', 'suggestion'] as const).map(level => <span key={level} className={`ml-3 inline-block ${level === 'error' ? 'text-rose-700' : level === 'warning' ? 'text-amber-700' : 'text-slate-500'}`}>{severityName[level]}: {issues.filter(i => i.severity === level).length.toLocaleString('fa-IR')}</span>) : 'بدون مورد گزارش‌شده'}</td><td className="p-4">{canEdit && <Link className="text-indigo-700 underline" href={`/products/${product.id}/edit`}>ویرایش محصول</Link>}</td></tr>)}</tbody></table>{!visible.length && <p className="p-8 text-center text-slate-500">محصولی با این فیلتر پیدا نشد.</p>}</div>}
  </div>;
}

function ProductDetails({ product, issues, close, canEdit }: { product: Product; issues: SeoIssue[]; close: () => void; canEdit: boolean }) {
  const preview = productSeoPreview(product);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { section.current?.focus(); }, [product.id]);
  return <section id="seo-product-details" ref={section} tabIndex={-1} aria-label={`جزئیات سئو: ${product.titleFa}`} className="scroll-mt-20 rounded-2xl border border-indigo-200 bg-white p-6 space-y-5"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">{product.titleFa}</h2><button className={ghostBtn} onClick={close}>بستن جزئیات</button></div><ul className="space-y-3">{issues.map(issue => <li key={issue.code} className="rounded-xl bg-slate-50 p-4"><p className="font-semibold">{severityName[issue.severity]}: {issue.title}</p><p className="mt-1 text-sm leading-7 text-slate-600">{issue.action}</p></li>)}</ul><div className="rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-400">پیش‌نمایش پیشنهادی؛ گوگل ممکن است متن دیگری نمایش دهد</p><p className="mt-2 text-lg text-blue-800">{preview.title}</p><p className="mt-2 text-sm leading-7 text-slate-600">{preview.description}</p></div><div className="flex flex-wrap gap-5 text-sm text-indigo-700">{canEdit && <Link href={`/products/${product.id}/edit`}>ویرایش این محصول</Link>}{product.status === 'active' && <a href={`https://onito.ir${preview.path}`} target="_blank" rel="noreferrer">مشاهده صفحه واقعی</a>}{product.status === 'active' && <a href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(`https://onito.ir${preview.path}`)}`} target="_blank" rel="noreferrer">بررسی اسکیما در ابزار گوگل</a>}</div></section>;
}
