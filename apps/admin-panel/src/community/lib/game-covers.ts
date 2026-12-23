export type GameCoverSource = { label: string; url: string };
export type GameCover = { url: string; source: GameCoverSource; permission?: GameCoverSource };

const publisherCovers: Record<number, GameCover> = {
  224517: {
    url: 'https://lh3.googleusercontent.com/d/1PD1b45eRL0SxZoevOutUw9CYIzTom7bm',
    source: {
      label: 'تصویر نسخهٔ خرده‌فروشی از بستهٔ رسمی رسانه‌ای Roxley',
      url: 'https://drive.google.com/drive/folders/1M6KCYfDBLUZXoSvE_dt_aD1P5i-60j5H',
    },
    permission: { label: 'صفحهٔ رسمی منابع رسانه‌ای Roxley برای فروشگاه‌ها و تولیدکنندگان محتوا', url: 'https://roxley.com/pages/media-assets' },
  },
};

export function findGameCovers(ids: number[], products: unknown[] = []) {
  const covers: Record<number, GameCover> = {};
  const shopCovers = new Map<number, Map<string, GameCover>>();
  const requested = new Set(ids);
  for (const product of products) {
    if (!product || typeof product !== 'object') continue;
    const row = product as { bggId?: number | string; slug?: string; coverUrl?: string; images?: { cover?: string } };
    const id = Number(row.bggId);
    if (!requested.has(id) || typeof row.slug !== 'string' || !/^[a-z0-9-]+$/i.test(row.slug)) continue;
    const value = row.coverUrl || row.images?.cover;
    if (typeof value !== 'string') continue;
    const url = URL.parse(value, 'https://onito.ir');
    if (!url || url.protocol !== 'https:' || url.port || url.username || url.password) continue;
    if (url.hostname !== 'onito.ir' && !(url.hostname === 'api.onito.ir' && url.pathname.startsWith('/api/v1/uploads/'))) continue;
    url.hash = '';
    const candidates = shopCovers.get(id) ?? new Map<string, GameCover>();
    candidates.set(url.href, { url: url.href, source: { label: 'تصویر محصول در فروشگاه اونیتو', url: `https://onito.ir/shop/${row.slug}` } });
    shopCovers.set(id, candidates);
  }
  for (const id of requested) {
    const candidates = shopCovers.get(id);
    const cover = publisherCovers[id] ?? (candidates?.size === 1 ? candidates.values().next().value : undefined);
    if (cover) covers[id] = cover;
  }
  return covers;
}
