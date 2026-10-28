export function catalogPath(kind: 'shop' | 'kickstarter' | 'vendors', item: { slug?: string; id: string }) {
  return `/${kind}/${encodeURIComponent(item.slug || item.id)}`;
}

export function navPath(tab: string) {
  return tab === 'home' ? '/' : tab === 'games' ? '/shop' : `/${tab}`;
}

export function categorySlug(name: string) {
  return name.trim().normalize('NFKC').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}
