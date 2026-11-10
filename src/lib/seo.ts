import type { Metadata } from 'next';
import { seoPlainText, seoExcerpt, seoImageUrl } from '@onito/shared-types/seo';
import { siteIsIndexable, siteUrl } from './site-config';

export function plainText(value = ''): string {
  return seoPlainText(value);
}

export function excerpt(value = '', max = 170): string {
  return seoExcerpt(value, max);
}

export function pageMetadata(
  title: string,
  description: string,
  path: string,
  image?: string,
  options?: { index?: boolean },
): Metadata {
  const url = siteUrl(path);
  const images = [seoImageUrl(image, siteUrl()) || siteUrl('/opengraph-image')];
  return {
    title, description: excerpt(description), alternates: { canonical: url },
    robots: { index: siteIsIndexable() && options?.index !== false, follow: true },
    openGraph: { title, description: excerpt(description), url, type: 'website', locale: 'fa_IR', siteName: 'اونیتو', images },
    twitter: { card: 'summary_large_image', title, description: excerpt(description), images },
  };
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((item, index) => ({
    '@type': 'ListItem', position: index + 1, name: item.name, item: siteUrl(item.path),
  })) };
}

export function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
