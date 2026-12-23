import { post } from './client';
import type { GameCover } from './game-covers';

export const getGameCoverCandidates = (ids: number[]) =>
  post<Record<number, GameCover>>('games/cover-candidates', ids);

export async function storeGameImage(url: string, cache?: Map<string, string>) {
  if (!url || /^https:\/\/api\.onito\.ir\/api\/v1\/uploads\/\d{8}-[a-f0-9]{12}\.avif$/.test(url) ||
    (/^\/images\/[a-zA-Z0-9/_.-]+$/.test(url) && !url.includes('..'))) return url;
  if (!url.startsWith('https://')) throw Error('نشانی تصویر باید لینک مستقیم HTTPS باشد.');
  const cached = cache?.get(url);
  if (cached) return cached;
  const stored = await post<{ url: string }>('games/import-image', { url });
  cache?.set(url, stored.url);
  return stored.url;
}

export async function importGameCover(game: { title: string; sources?: GameCover['source'][] }, candidate: GameCover, cache?: Map<string, string>) {
  const sources = Array.isArray(game.sources) ? game.sources : [];
  const missing = [candidate.source, ...(candidate.permission ? [candidate.permission] : [])]
    .filter(reference => !sources.some(source => source?.url === reference.url));
  if (sources.length + missing.length > 30) throw Error('در فهرست منابع برای ثبت منبع جلد جای کافی نیست.');
  return {
    cover: await storeGameImage(candidate.url, cache),
    coverAlt: `جعبهٔ بازی ${game.title}`.slice(0, 500),
    sources: [...sources, ...missing],
  };
}
