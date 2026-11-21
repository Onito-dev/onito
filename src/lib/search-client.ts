'use client';

import { useCallback, useEffect, useState } from 'react';
import { Dices, Flame, Building2 } from 'lucide-react';

export type SearchItem = {
  id: string; slug: string; titleFa?: string; titleEn?: string | null;
  nameFa?: string; nameEn?: string | null; coverUrl?: string | null;
  heroBannerUrl?: string | null; logoUrl?: string | null; priceToman?: number;
  inStock?: boolean; isComingSoon?: boolean;
  publisherName?: string; minPlayers?: number | null; maxPlayers?: number | null;
};
export const searchGroups = [
  { key: 'products', label: 'بازی‌ها', singular: 'بازی رومیزی', path: '/shop', icon: Dices },
  { key: 'campaigns', label: 'پیش‌خریدها', singular: 'پیش‌خرید', path: '/kickstarter', icon: Flame },
  { key: 'publishers', label: 'ناشران', singular: 'ناشر', path: '/vendors', icon: Building2 },
] as const;
export type SearchKind = typeof searchGroups[number]['key'];
export type SearchFilter = 'all' | SearchKind;
export type SearchData = Record<SearchKind, SearchItem[]> & { totals: Record<SearchKind, number>; page: number; pageSize: number };
export function searchHref(query: string, type: SearchFilter = 'all', page = 1) {
  const params = new URLSearchParams({ q: query.trim() });
  if (type !== 'all') params.set('type', type);
  if (page > 1) params.set('page', String(page));
  return `/search?${params}`;
}
export function useSearch(query: string, page = 1, limit = 20) {
  const key = `${query.trim()}:${page}:${limit}`;
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; data: SearchData | null; status: 'loading' | 'ready' | 'error' }>({ key: '', data: null, status: 'loading' });
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const controller = new AbortController();
    setState({ key, data: null, status: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?${new URLSearchParams({ q, page: String(page), limit: String(limit) })}`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Search failed');
        const body = await response.json();
        if (!body.success) throw new Error('Search failed');
        if (!controller.signal.aborted) setState({ key, data: body.data, status: 'ready' });
      } catch {
        if (!controller.signal.aborted) setState({ key, data: null, status: 'error' });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, query, page, limit, retry]);
  return {
    data: state.key === key && query.trim() ? state.data : null,
    status: !query.trim() ? 'idle' as const : state.key === key ? state.status : 'loading' as const,
    retry: () => setRetry(value => value + 1),
  };
}

const HISTORY_KEY = 'onito-search-history-v1';
const HISTORY_EVENT = 'onito-search-history';
function readHistory(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= 100).slice(0, 6) : [];
  } catch { return []; }
}
export function rememberSearch(query: string) {
  const q = query.trim().slice(0, 100);
  if (!q) return;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([q, ...readHistory().filter(item => item !== q)].slice(0, 6)));
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch { /* Search remains available when browser storage is disabled. */ }
}
export function useRecentSearches() {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    const update = () => setRecent(readHistory());
    update();
    window.addEventListener(HISTORY_EVENT, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(HISTORY_EVENT, update); window.removeEventListener('storage', update); };
  }, []);
  const clear = useCallback(() => {
    try { localStorage.removeItem(HISTORY_KEY); } catch { /* Optional storage. */ }
    setRecent([]);
    window.dispatchEvent(new Event(HISTORY_EVENT));
  }, []);
  return { recent, clear };
}
