import Link from 'next/link';
import { notFound } from 'next/navigation';
import ContentShell from '@/src/components/ContentShell';
import { getContentList } from '@/src/lib/public-content';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<{ page?: string }> };
const PAGE_SIZE = 12;
async function data(searchParams: Props['searchParams']) {
  const value = (await searchParams).page;
  if (value && !/^[1-9]\d*$/.test(value)) notFound();
  const page = value ? Number(value) : 1;
  const posts = await getContentList('posts');
  if (!Number.isSafeInteger(page) || (page > 1 && (page - 1) * PAGE_SIZE >= posts.length)) notFound();
  return { page, posts };
}

export async function generateMetadata({ searchParams }: Props) {
  const { page, posts } = await data(searchParams);
  const metadata = pageMetadata(`مجله بردگیم${page > 1 ? `، صفحه ${page}` : ''} | اونیتو`, 'راهنمای خرید، معرفی و مقایسه بازی‌های رومیزی در مجله اونیتو.', `/blog${page > 1 ? `?page=${page}` : ''}`);
  if (!posts.length) metadata.robots = { index: false, follow: true };
  return metadata;
}

export default async function Blog({ searchParams }: Props) {
  const { page, posts } = await data(searchParams);
  return <ContentShell title="مجله بردگیم اونیتو" crumbs={[{ name: 'مجله', path: '/blog' }]}>
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {posts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(post => <article key={post.slug} className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-5 space-y-3">
        <h2 className="text-lg font-bold"><Link href={`/blog/${encodeURIComponent(post.slug)}`}>{post.titleFa}</Link></h2>
        {post.seoDescription && <p className="text-sm leading-7">{post.seoDescription}</p>}
        <Link className="text-sm text-violet-700 underline" href={`/blog/${encodeURIComponent(post.slug)}`}>خواندن مقاله</Link>
      </article>)}
    </div>
    {!posts.length && <p>مقاله‌های مجله پس از انتشار در این بخش نمایش داده می‌شوند.</p>}
    <nav aria-label="صفحه‌بندی مقالات" className="flex gap-6">
      {page > 1 && <Link rel="prev" href={page === 2 ? '/blog' : `/blog?page=${page - 1}`}>صفحه قبل</Link>}
      {page * PAGE_SIZE < posts.length && <Link rel="next" href={`/blog?page=${page + 1}`}>صفحه بعد</Link>}
    </nav>
  </ContentShell>;
}
