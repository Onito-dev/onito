import type { MetadataRoute } from 'next';
import { siteIsIndexable, siteUrl } from '@/src/lib/site-config';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  if (!siteIsIndexable()) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }

  return {
    // Keep rendering dependencies (including public catalog APIs) crawlable.
    // API responses and account pages carry their own noindex directives.
    rules: { userAgent: '*', allow: '/' },
    sitemap: siteUrl('/sitemap.xml'),
  };
}
