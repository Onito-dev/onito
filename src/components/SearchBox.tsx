'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, Clock3, LoaderCircle, Search, X } from 'lucide-react';
import { rememberSearch, searchGroups, searchHref, useRecentSearches, useSearch } from '../lib/search-client';
import { SearchArtwork, SearchHighlight } from './SearchArtwork';

export function SearchBox({ mobile = false }: { mobile?: boolean }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const id = useId();
  const pathname = usePathname();
  const router = useRouter();
  const { data, status, retry } = useSearch(open ? query : '', 1, 3);
  const { recent, clear } = useRecentSearches();
  const items = data ? searchGroups.flatMap(group => data[group.key].map(item => ({ item, group, href: `${group.path}/${encodeURIComponent(item.slug || item.id)}` }))) : [];
  const options = query.trim() ? [...items.map(item => item.href), searchHref(query)] : recent.map(q => searchHref(q));
  const total = data ? Object.values(data.totals).reduce((a, b) => a + b, 0) : 0;
  useEffect(() => { setOpen(false); setActive(-1); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);
  function navigate(href: string, q = query) {
    rememberSearch(q); setOpen(false); setActive(-1); router.push(href);
  }
  return <div ref={container} className={`relative min-w-0 ${mobile ? 'w-full' : 'hidden md:block flex-1 max-w-xs'}`} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <form action="/search" method="get" onSubmit={event => { event.preventDefault(); navigate(searchHref(query)); }} className={`relative flex items-center rounded-2xl border transition-all ${open ? 'border-purple-500/60 ring-4 ring-purple-500/10 bg-[var(--cs-surface)]' : 'border-[var(--cs-border-subtle)] bg-[var(--cs-surface-high)]'}`}>
      <Search className="mr-3 h-4 w-4 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />
      <input ref={input} id={`${id}-input`} name="q" type="text" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? `${id}-results` : undefined} aria-activedescendant={open && active >= 0 && active < options.length ? `${id}-option-${active}` : undefined} maxLength={100} value={query} onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onKeyDown={event => {
        if (event.key === 'Escape') { setOpen(false); setActive(-1); }
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length) {
          event.preventDefault(); setOpen(true);
          setActive(value => event.key === 'ArrowDown' ? (value + 1) % options.length : (value <= 0 ? options.length - 1 : value - 1));
        }
        if (event.key === 'Enter' && open && active >= 0 && options[active]) { event.preventDefault(); navigate(options[active], query.trim() || recent[active]); }
      }} placeholder="دنبال چه بازی‌ای می‌گردی؟" aria-label="جستجوی بازی، ناشر یا پیش‌خرید" autoComplete="off" className="w-full min-w-0 bg-transparent px-2 py-3 text-xs text-[var(--cs-text)] outline-none placeholder:text-[var(--cs-text-muted)]" />
      {query && <button type="button" aria-label="پاک کردن جستجو" onClick={() => { setQuery(''); setActive(-1); input.current?.focus(); }} className="p-2 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]"><X className="h-3.5 w-3.5" /></button>}
      <button type="submit" aria-label="نمایش همه نتایج" className="ml-1.5 rounded-xl bg-[var(--cs-surface)] p-2 text-[var(--cs-text-secondary)] hover:text-purple-600"><ArrowLeft className="h-4 w-4" /></button>
    </form>
    {open && <div className="absolute right-0 top-full z-50 mt-3 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--cs-border-medium)] bg-[var(--cs-surface)] shadow-2xl shadow-black/15 md:w-[min(27rem,calc(100vw-2rem))]">
      <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] px-4 py-3 text-xs text-[var(--cs-text-muted)]"><span>{query.trim() ? 'پیشنهادهای جستجو' : 'جستجو در اونیتو'}</span>{status === 'loading' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <span>بازی، ناشر، پیش‌خرید</span>}</div>
      <div id={`${id}-results`} role="listbox" aria-label="پیشنهادهای جستجو" className="max-h-[min(55vh,30rem)] overflow-y-auto overscroll-contain p-2">
        {!query.trim() && recent.length === 0 && <div role="presentation" className="px-5 py-8 text-center"><Search className="mx-auto mb-3 h-7 w-7 text-purple-500" /><p className="text-sm font-bold text-[var(--cs-text)]">بازی بعدی‌ات را پیدا کن</p><p className="mt-1 text-xs leading-6 text-[var(--cs-text-muted)]">نام فارسی یا انگلیسی بازی یا ناشر را بنویس.</p></div>}
        {!query.trim() && recent.map((q, index) => <Link key={q} id={`${id}-option-${index}`} role="option" aria-selected={active === index} href={searchHref(q)} onClick={() => { rememberSearch(q); setOpen(false); }} className={`flex items-center gap-3 rounded-xl p-3 text-xs text-[var(--cs-text)] hover:bg-[var(--cs-surface-high)] ${active === index ? 'bg-[var(--cs-surface-high)] ring-1 ring-purple-500/30' : ''}`}><Clock3 className="h-4 w-4 text-[var(--cs-text-muted)]" /><span className="min-w-0 flex-1 truncate">{q}</span><ArrowLeft className="h-3.5 w-3.5" /></Link>)}
        {status === 'loading' && <div role="presentation" aria-label="در حال جستجو" className="space-y-2 p-2">{[0, 1, 2].map(n => <div key={n} className="flex animate-pulse items-center gap-3 p-2"><div className="h-12 w-12 rounded-xl bg-[var(--cs-surface-high)]" /><div className="flex-1 space-y-2"><div className="h-3 w-3/4 rounded bg-[var(--cs-surface-high)]" /><div className="h-2 w-1/2 rounded bg-[var(--cs-surface-high)]" /></div></div>)}</div>}
        {items.map(({ item, group, href }, index) => <Link key={`${group.key}-${item.id}`} id={`${id}-option-${index}`} role="option" aria-selected={active === index} href={href} onClick={() => { rememberSearch(query); setOpen(false); }} className={`group flex items-center gap-3 rounded-xl p-2.5 transition-colors hover:bg-[var(--cs-surface-high)] ${active === index ? 'bg-[var(--cs-surface-high)] ring-1 ring-purple-500/30' : ''}`}>
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-high)]"><SearchArtwork item={item} /></div>
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-[var(--cs-text)]"><SearchHighlight text={item.titleFa || item.nameFa || ''} query={query} /></p><p className="mt-1 truncate text-[11px] text-[var(--cs-text-muted)]" dir="auto">{item.titleEn || item.nameEn || item.publisherName || group.singular}</p></div>
          <span className="shrink-0 rounded-lg bg-purple-500/10 px-2 py-1 text-[10px] font-bold text-purple-700 dark:text-purple-300">{group.singular}</span>
        </Link>)}
        {query.trim() && <Link id={`${id}-option-${items.length}`} role="option" aria-selected={active === items.length} href={searchHref(query)} onClick={() => { rememberSearch(query); setOpen(false); }} className={`mt-1 flex items-center justify-between gap-3 rounded-xl bg-[var(--cs-surface-high)] p-3 text-xs font-bold text-purple-700 dark:text-purple-300 ${active === items.length ? 'ring-2 ring-purple-500/50' : ''}`}><span>{status === 'ready' && !total ? 'جستجوی عبارت دیگر در صفحه نتایج' : `همه نتایج برای «${query.trim()}»`}</span><ArrowLeft className="h-4 w-4 shrink-0" /></Link>}
      </div>
      <div className="flex items-center justify-between border-t border-[var(--cs-border-subtle)] px-4 py-2.5 text-[10px] text-[var(--cs-text-muted)]">
        <span aria-live="polite">{status === 'ready' ? `${total.toLocaleString('fa-IR')} نتیجه پیدا شد` : status === 'error' ? 'ارتباط برقرار نشد' : recent.length && !query.trim() ? 'جستجوهای اخیر' : 'با Enter جستجو کن'}</span>
        {status === 'error' ? <button type="button" onClick={retry} className="font-bold text-purple-600">تلاش مجدد</button> : !query.trim() && recent.length > 0 ? <button type="button" onClick={clear} className="hover:text-rose-500">پاک کردن سابقه</button> : <span aria-hidden="true">↑ ↓ انتخاب · Enter نمایش</span>}
      </div>
    </div>}
  </div>;
}
