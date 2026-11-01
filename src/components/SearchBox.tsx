'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { SearchResults } from './SearchResults';

export function SearchBox({ mobile = false }: { mobile?: boolean }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  return <div className={`relative ${mobile ? 'w-full' : 'hidden md:block flex-1 max-w-xs'}`} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <form action="/search" method="get" className="relative flex items-center">
      <input name="q" type="search" maxLength={100} value={query} onChange={event => { setQuery(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }} placeholder="جستجوی بردگیم، ناشر، کمپین..." aria-label="جستجو" autoComplete="off" className="w-full bg-[var(--cs-surface-high)] text-[var(--cs-text)] text-xs rounded-2xl pr-4 pl-12 py-3 border border-[var(--cs-border-subtle)] focus:outline-none focus:ring-2 focus:ring-purple-500/20" />
      <button type="submit" aria-label="نمایش نتایج جستجو" className="absolute left-2 p-2 text-[var(--cs-text-muted)] hover:text-purple-600"><Search className="w-4 h-4" /></button>
    </form>
    {open && query.trim() && <div className="absolute top-full inset-x-0 mt-2 z-50 max-h-[65vh] overflow-auto rounded-2xl border border-[var(--cs-border-medium)] bg-[var(--cs-surface)] shadow-xl">
      <SearchResults query={query} compact />
      <Link href={`/search?q=${encodeURIComponent(query.trim())}`} onClick={() => setOpen(false)} className="block p-3 text-center font-bold text-xs text-purple-600 border-t border-[var(--cs-border-subtle)]">مشاهده همه نتایج</Link>
    </div>}
  </div>;
}
