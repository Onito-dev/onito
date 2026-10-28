import Link from 'next/link';
import ContentShell from '@/src/components/ContentShell';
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
export default async function Categories() {
  const games = await getGames();
  const categories = [...new Set(games.flatMap(game => game.categories))];
  return <ContentShell title="دسته‌بندی بازی‌های رومیزی" crumbs={[{ name: 'دسته‌بندی‌ها', path: '/categories' }]}>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{categories.map(name => <li key={name} className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-5">
      <Link href={`/categories/${encodeURIComponent(categorySlug(name))}`}>{categoryLabelFa(name)} ({games.filter(game => game.categories.includes(name)).length.toLocaleString('fa-IR')} بازی)</Link>
    </li>)}</ul>
    {!categories.length && <p>دسته‌بندی بازی‌ها در حال تکمیل است. <Link href="/shop" className="underline">همه بازی‌ها</Link> را ببینید.</p>}
  </ContentShell>;
}
