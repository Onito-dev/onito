/** Public origin used in crawlable URLs. Never derive it from an untrusted Host header. */
export function siteUrl(path = '/'): string {
  const origin = new URL(process.env.SITE_URL || 'https://onito.ir');
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('SITE_URL must be a public HTTP(S) origin without credentials.');
  }
  return new URL(path, origin.origin).href;
}

/** Production previews can explicitly opt out without changing storefront code. */
export function siteIsIndexable(): boolean {
  const value = process.env.SITE_INDEXABLE?.trim().toLowerCase();
  if (value) {
    if (value !== 'true' && value !== 'false') {
      throw new Error('SITE_INDEXABLE must be true or false.');
    }
    return value === 'true';
  }
  return process.env.NODE_ENV === 'production';
}
