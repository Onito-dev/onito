import 'server-only';
import { cache } from 'react';
import { BackendError, backendFetch } from './backend-proxy';
import { normalizeCampaign, normalizeGame, normalizeVendor, type RawRecord } from './store-shapes';
import { devCampaigns, devCatalogEnabled, devGame, devGames, devVendors } from './dev-catalog';
import type { BoardGame, KickstarterCampaign, Vendor } from '../types';
import { routeSlug } from './route-slug';

export interface StorefrontCatalog {
  games: BoardGame[];
  campaigns: KickstarterCampaign[];
  vendors: Vendor[];
}

async function list(path: string, fallback: () => RawRecord[]) {
  try {
    const result = await backendFetch<{ success: boolean; data: RawRecord[] }>(path);
    if (!result.success || !Array.isArray(result.data)) throw new Error('Invalid public catalog response');
    return result.data;
  } catch (error) {
    if (devCatalogEnabled()) return fallback();
    throw error;
  }
}

export const getVendors = cache(async (): Promise<Vendor[]> =>
  (await list('/api/v1/catalog/publishers', devVendors)).map(normalizeVendor) as unknown as Vendor[]);

export const getGames = cache(async (): Promise<BoardGame[]> => {
  const [games, vendors] = await Promise.all([list('/api/v1/catalog/products', devGames), getVendors()]);
  return games.map((game) => normalizeGame(game, vendors as unknown as RawRecord[])) as unknown as BoardGame[];
});

export const getCampaigns = cache(async (): Promise<KickstarterCampaign[]> =>
  (await list('/api/v1/catalog/campaigns', devCampaigns)).map(normalizeCampaign) as unknown as KickstarterCampaign[]);

export const getCatalog = cache(async (): Promise<StorefrontCatalog> => {
  const [games, campaigns, vendors] = await Promise.all([getGames(), getCampaigns(), getVendors()]);
  return { games, campaigns, vendors };
});

export const getGame = cache(async (slug: string): Promise<BoardGame | null> => {
  slug = routeSlug(slug);
  let raw: RawRecord | undefined;
  try {
    const result = await backendFetch<{ success: boolean; data?: RawRecord }>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`);
    if (!result.success) throw new Error('Invalid product response');
    raw = result.data;
  } catch (error) {
    if (error instanceof BackendError && error.status === 404) return null;
    if (devCatalogEnabled()) raw = devGame(slug);
    else throw error;
  }
  if (!raw) return null;
  return normalizeGame(raw, await getVendors() as unknown as RawRecord[]) as unknown as BoardGame;
});

export const getCampaign = cache(async (slug: string) => {
  slug = routeSlug(slug);
  return (await getCampaigns()).find((campaign) => campaign.slug === slug || campaign.id === slug) ?? null;
});

export const getVendor = cache(async (slug: string) => {
  slug = routeSlug(slug);
  return (await getVendors()).find((vendor) => vendor.slug === slug || vendor.id === slug) ?? null;
});

export const getPublicReviews = cache(async (productId: string): Promise<import('./reviews').InitialReviews | undefined> => {
  try {
    const query = new URLSearchParams({ productId, page: '1', pageSize: '5' });
    const [summary, reviews] = await Promise.all([
      backendFetch<{ data: import('./reviews').ReviewSummary }>(`/api/v1/reviews/summary?productId=${encodeURIComponent(productId)}`),
      backendFetch<{ data: import('./reviews').InitialReviews['reviews'] }>(`/api/v1/reviews?${query}`),
    ]);
    if (summary.data && Array.isArray(reviews.data?.data)) return { summary: summary.data, reviews: reviews.data };
  } catch { /* Reviews failing independently must not remove the product page. */ }
});
