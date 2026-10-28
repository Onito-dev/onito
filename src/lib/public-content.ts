import 'server-only';
import { cache } from 'react';
import { BackendError, backendFetch } from './backend-proxy';
import { routeSlug } from './route-slug';

export interface PublicContent {
  slug: string;
  titleFa: string;
  bodyFa?: string | null;
  coverUrl?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImageUrl?: string | null;
  robots?: string | null;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export const getContentList = cache(async (kind: 'posts' | 'pages'): Promise<PublicContent[]> => {
  const result = await backendFetch<{ success: boolean; data: PublicContent[] }>(`/api/v1/catalog/${kind}`);
  if (!result.success || !Array.isArray(result.data)) throw new Error('Unable to load published content');
  return result.data;
});

export const getContent = cache(async (kind: 'posts' | 'pages', slug: string): Promise<PublicContent | null> => {
  slug = routeSlug(slug);
  try {
    const result = await backendFetch<{ success: boolean; data?: PublicContent }>(`/api/v1/catalog/${kind}/${encodeURIComponent(slug)}`);
    if (!result.success) throw new Error('Invalid content response');
    return result.data ?? null;
  } catch (error) {
    if (error instanceof BackendError && error.status === 404) return null;
    throw error;
  }
});

export const RESERVED_PAGE_SLUGS = new Set(['api', 'admin', 'shop', 'games', 'vendors', 'kickstarter', 'profile', 'checkout', 'orders', 'blog', 'pages', 'categories', 'robots.txt', 'sitemap.xml']);
