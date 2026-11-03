export type BlockKind = 'featured' | 'story' | 'spotlight' | 'collection' | 'faq';
export type VendorConfig = { template: 'immersive' | 'editorial'; accent: 'forest' | 'amber' | 'plum'; title: string; subtitle: string; blocks: { kind: BlockKind; visible: boolean }[] };
export const blockLabels: Record<BlockKind, string> = { featured: 'بازی‌های منتخب', story: 'داستان ناشر', spotlight: 'معرفی ویژه', collection: 'مجموعهٔ پیشنهادی', faq: 'پرسش‌های متداول' };
export const vendors = [
  { slug: 'himero', name: 'هیمرو', label: 'طرح مفهومی گروه هیمرو', mark: 'bird', category: 'استراتژیک', tagline: 'برای روایت‌هایی که دور میز زنده می‌شوند.', art: [2, 3], config: { template: 'immersive', accent: 'forest', title: 'هر بازی، شروع یک روایت.', subtitle: 'از تصمیم اول تا آخرین حرکت؛ اینجا برای قصه‌هایی جا هست که با هم می‌سازیم.', blocks: [{ kind: 'featured', visible: true }, { kind: 'story', visible: true }, { kind: 'spotlight', visible: true }, { kind: 'faq', visible: true }] } as VendorConfig },
  { slug: 'choobin', name: 'چوبین', label: 'ناشر فرضی برای نمایش قالب دوم', mark: 'leaf', category: 'خانوادگی', tagline: 'بازی‌های کوچک، خاطره‌های بزرگ.', art: [0, 1], config: { template: 'editorial', accent: 'amber', title: 'دور یک میز، نزدیک‌تر به هم.', subtitle: 'بهانه‌ای ساده برای کنار هم نشستن، خندیدن و ساختن یک خاطرهٔ تازه.', blocks: [{ kind: 'story', visible: true }, { kind: 'featured', visible: true }, { kind: 'collection', visible: true }, { kind: 'faq', visible: true }] } as VendorConfig },
];
export type PreviewVendor = typeof vendors[number];
export function validateVendorConfig(value: unknown, fallback: VendorConfig): VendorConfig {
  if (!value || typeof value !== 'object') return fallback;
  const candidate = value as Partial<VendorConfig>;
  const blocks: VendorConfig['blocks'] = [];
  if (Array.isArray(candidate.blocks)) for (const block of candidate.blocks) {
    if (block && Object.hasOwn(blockLabels, block.kind) && !blocks.some(b => b.kind === block.kind)) blocks.push({ kind: block.kind, visible: block.kind === 'featured' || block.visible === true });
  }
  if (!blocks.some(block => block.kind === 'featured')) blocks.unshift({ kind: 'featured', visible: true });
  return { template: candidate.template === 'editorial' || candidate.template === 'immersive' ? candidate.template : fallback.template, accent: ['forest', 'amber', 'plum'].includes(candidate.accent || '') ? candidate.accent! : fallback.accent, title: typeof candidate.title === 'string' && candidate.title.trim() ? candidate.title.slice(0, 70) : fallback.title, subtitle: typeof candidate.subtitle === 'string' ? candidate.subtitle.slice(0, 200) : fallback.subtitle, blocks: blocks.length ? blocks : fallback.blocks };
}
