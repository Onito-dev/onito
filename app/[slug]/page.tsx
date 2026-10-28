import { notFound } from 'next/navigation';
import ContentShell from '@/src/components/ContentShell';
import { RichText } from '@/src/components/RichText';
import { getContent, RESERVED_PAGE_SLUGS } from '@/src/lib/public-content';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };
async function pageData(params: Props['params']) { const { slug } = await params; if (RESERVED_PAGE_SLUGS.has(slug)) notFound(); const page = await getContent('pages', slug); if (!page) notFound(); return page; }

export async function generateMetadata({ params }: Props) {
  const page = await pageData(params);
  const metadata = pageMetadata(page.seoTitle || `${page.titleFa} | اونیتو`, page.seoDescription || page.bodyFa || page.titleFa, `/${encodeURIComponent(page.slug)}`, page.ogImageUrl || undefined);
  if (page.robots?.includes('noindex')) metadata.robots = { index: false, follow: true };
  return metadata;
}

export default async function Page({ params }: Props) {
  const page = await pageData(params);
  return <ContentShell title={page.titleFa} crumbs={[{ name: 'راهنمای فروشگاه', path: '/pages' }, { name: page.titleFa, path: `/${encodeURIComponent(page.slug)}` }]}>
    <article className="max-w-3xl"><RichText text={page.bodyFa || ''} /></article>
  </ContentShell>;
}
