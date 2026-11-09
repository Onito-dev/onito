import type { MetadataRoute } from 'next';
import { backendFetch } from '@/src/lib/backend-proxy';
import { siteIsIndexable, siteUrl } from '@/src/lib/site-config';
import { getGames } from '@/src/lib/catalog-data';
import { categorySlug } from '@/src/lib/storefront-paths';
import { RESERVED_PAGE_SLUGS } from '@/src/lib/public-content';
import { SEO_LIMITS } from '@onito/shared-types/seo';

export const dynamic = 'force-dynamic';

type CatalogEntry = { slug?: string; updatedAt?: string; createdAt?: string; robots?: string | null };
type CatalogResponse = { success?: boolean; data?: CatalogEntry[] };

async function entries(endpoint: string, prefix: string): Promise<MetadataRoute.Sitemap> {
  const result = await backendFetch<CatalogResponse>(endpoint);
  if (!result.success || !Array.isArray(result.data)) {
    // An outage must not publish an empty catalog as a successful sitemap.
    throw new Error(`Unable to read sitemap catalog: ${endpoint}`);
  }

  return result.data.flatMap((entry) => {
    const slug = entry.slug?.trim();
    if (!slug || entry.robots?.toLowerCase().includes('noindex') || (prefix === '' && RESERVED_PAGE_SLUGS.has(slug))) return [];
    const modified = entry.updatedAt || entry.createdAt;
    const date = modified ? new Date(modified) : undefined;
    return [{
      url: siteUrl(`${prefix}/${encodeURIComponent(slug)}`),
      ...(date && Number.isFinite(date.getTime()) ? { lastModified: date } : {}),
    }];
  });
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!siteIsIndexable()) return [];

  // These public endpoints already exclude inactive products/publishers and
  // cancelled campaigns. Live preorders belong to their campaign URL.
  const [products, publishers, campaigns, posts, pages] = await Promise.all([
    entries('/api/v1/catalog/products', '/shop'),
    entries('/api/v1/catalog/publishers', '/vendors'),
    entries('/api/v1/catalog/campaigns', '/kickstarter'),
    entries('/api/v1/catalog/posts', '/blog'),
    entries('/api/v1/catalog/pages', ''),
  ]);
  // Categories with one or two products are thin duplicate listings; they stay
  // reachable for navigation but are noindex and must not compete in the sitemap.
  const categoryCounts = new Map<string, number>();
  for (const game of await getGames()) {
    for (const name of game.categories) categoryCounts.set(name, (categoryCounts.get(name) ?? 0) + 1);
  }
  const categories = [...categoryCounts.entries()]
    .filter(([name, count]) => categorySlug(name) && count >= SEO_LIMITS.categoryMinProducts)
    .map(([name]) => ({ url: siteUrl(`/categories/${encodeURIComponent(categorySlug(name))}`) }));
  const urls: MetadataRoute.Sitemap = [
    ...['/', '/shop', '/kickstarter', '/vendors'].map((path) => ({ url: siteUrl(path) })),
    ...products,
    ...publishers,
    ...campaigns,
    ...(posts.length ? [{ url: siteUrl('/blog') }] : []),
    ...(pages.length ? [{ url: siteUrl('/pages') }] : []),
    ...(categories.length ? [{ url: siteUrl('/categories') }] : []),
    ...posts, ...pages, ...categories,
  ];
  const unique = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const entry of urls) {
    const previous = unique.get(entry.url);
    if (!previous || (entry.lastModified instanceof Date && (
      !(previous.lastModified instanceof Date) || entry.lastModified.getTime() > previous.lastModified.getTime()
    ))) {
      unique.set(entry.url, entry);
    }
  }
  return Array.from(unique.values());
}
