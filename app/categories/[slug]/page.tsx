import { notFound, permanentRedirect } from 'next/navigation';
import { getGames } from '@/src/lib/catalog-data';
import { categorySlug } from '@/src/lib/storefront-paths';
import { categoryLabelFa } from '@/src/lib/utils';
import { pageMetadata } from '@/src/lib/seo';
import StorefrontPage from '@/src/components/StorefrontPage';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };
async function category(params: Props['params']) {
  let slug: string;
  try { slug = decodeURIComponent((await params).slug); } catch { notFound(); }
  const names = [...new Set((await getGames()).flatMap(game => game.categories))];
  const name = names.find(name => categorySlug(name) === slug || name === slug);
  if (!name) notFound();
  return { name, slug };
}
export async function generateMetadata({ params }: Props) {
  const { name } = await category(params);
  return pageMetadata(`خرید بازی ${categoryLabelFa(name)} | اونیتو`, `مشخصات، قیمت و موجودی بازی‌های ${categoryLabelFa(name)} در فروشگاه اونیتو.`, `/categories/${encodeURIComponent(categorySlug(name))}`);
}
export default async function Category({ params }: Props) {
  const { name, slug } = await category(params);
  if (slug !== categorySlug(name)) permanentRedirect(`/categories/${encodeURIComponent(categorySlug(name))}`);
  return <StorefrontPage route={{ view: 'shop', category: name }} />;
}
