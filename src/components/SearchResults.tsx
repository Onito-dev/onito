'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Item = { id: string; slug: string; titleFa?: string; titleEn?: string | null; nameFa?: string; nameEn?: string | null };
type Results = { products: Item[]; campaigns: Item[]; publishers: Item[]; totals: { products: number; campaigns: number; publishers: number }; page: number; pageSize: number };
const groups = [ ['products', 'بازی‌ها', '/shop'], ['campaigns', 'کمپین‌ها', '/kickstarter'], ['publishers', 'ناشران', '/vendors'] ] as const;

export function useSearch(query: string, page = 1) {
  const [data, setData] = useState<Results | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  useEffect(() => {
    const q = query.trim();
    if (!q) { setData(null); setStatus('idle'); return; }
    const controller = new AbortController();
    setData(null); setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?${new URLSearchParams({ q, page: String(page) })}`, { signal: controller.signal });
        if (!response.ok) throw new Error('search failed');
        const body = await response.json();
        if (!body.success) throw new Error('search failed');
        setData(body.data); setStatus('ready');
      } catch (error) { if (!controller.signal.aborted) setStatus('error'); }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, page]);
  return { data, status };
}

export function SearchResults({ query, compact = false }: { query: string; compact?: boolean }) {
  const [page, setPage] = useState(1);
  const { data, status } = useSearch(query, page);
  const count = data ? Object.values(data.totals).reduce((a, b) => a + b, 0) : 0;
  return <div aria-live="polite" className={compact ? 'text-xs' : 'text-sm'}>
    {status === 'idle' && <p className="p-4 text-[var(--cs-text-muted)]">عبارتی برای جستجو وارد کنید.</p>}
    {status === 'loading' && <p className="p-4 text-[var(--cs-text-muted)]">در حال جستجو…</p>}
    {status === 'error' && <p className="p-4 text-rose-500">دریافت نتایج ممکن نشد. دوباره تلاش کنید.</p>}
    {status === 'ready' && data && <>
      {!count && <p className="p-4 text-[var(--cs-text-muted)]">نتیجه‌ای پیدا نشد.</p>}
      {groups.map(([key, label, path]) => data[key].length > 0 && <section key={key} className="p-3">
        <h2 className="font-bold text-[var(--cs-text-muted)] mb-2">{label} {!compact && `(${data.totals[key].toLocaleString('fa-IR')})`}</h2>
        {(compact ? data[key].slice(0, 3) : data[key]).map(item => <Link key={item.id} href={`${path}/${encodeURIComponent(item.slug || item.id)}`} className="block rounded-xl px-3 py-2 hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)]">
          <span className="font-bold">{item.titleFa || item.nameFa}</span>{(item.titleEn || item.nameEn) && <span className="mr-2 text-[var(--cs-text-muted)]" dir="auto">{item.titleEn || item.nameEn}</span>}
        </Link>)}
      </section>)}
      {!compact && Math.max(...Object.values(data.totals)) > data.pageSize && <div className="flex items-center justify-center gap-4 p-4">
        <button disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">صفحه قبل</button><span>صفحه {page.toLocaleString('fa-IR')}</span><button disabled={page * data.pageSize >= Math.max(...Object.values(data.totals))} onClick={() => setPage(page + 1)} className="disabled:opacity-40">صفحه بعد</button>
      </div>}
    </>}
  </div>;
}
