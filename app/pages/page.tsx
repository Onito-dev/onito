import Link from 'next/link';
import ContentShell from '@/src/components/ContentShell';
import { getContentList, RESERVED_PAGE_SLUGS } from '@/src/lib/public-content';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const metadata = pageMetadata('راهنما و اطلاعات فروشگاه | اونیتو', 'اطلاعات، راهنما و شرایط فروشگاه اونیتو.', '/pages');
  if (!(await getContentList('pages')).some(page => !RESERVED_PAGE_SLUGS.has(page.slug))) metadata.robots = { index: false, follow: true };
  return metadata;
}

export default async function Pages() {
  const pages = (await getContentList('pages')).filter(page => !RESERVED_PAGE_SLUGS.has(page.slug));
  return <ContentShell title="راهنما و اطلاعات فروشگاه" crumbs={[{ name: 'راهنمای فروشگاه', path: '/pages' }]}>
    <ul className="space-y-4">{pages.map(page => <li key={page.slug}><Link className="text-violet-700 underline" href={`/${encodeURIComponent(page.slug)}`}>{page.titleFa}</Link></li>)}</ul>
    {!pages.length && <p>صفحات راهنما پس از انتشار در این بخش نمایش داده می‌شوند.</p>}
  </ContentShell>;
}
