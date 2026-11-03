import Link from 'next/link';
import DesignPreview from '@/app/design-preview/preview';
import { getGames } from '@/src/lib/catalog-data';
import { categorySlug } from '@/src/lib/storefront-paths';
import { categoryLabelFa } from '@/src/lib/utils';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const metadata = pageMetadata('دسته‌بندی بازی‌های رومیزی | اونیتو', 'انتخاب بازی رومیزی و بردگیم بر اساس دسته‌بندی و سبک بازی.', '/categories');
  if (!(await getGames()).some(game => game.categories.length)) metadata.robots = { index: false, follow: true };
  return metadata;
}
export default function Categories() { return <DesignPreview catalogMode="categories" />; }
