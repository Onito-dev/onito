import { CatalogImage } from '@/src/components/CatalogImage';
import { notFound } from 'next/navigation';
import ContentShell from '@/src/components/ContentShell';
import { RichText } from '@/src/components/RichText';
import { getContent } from '@/src/lib/public-content';
import { jsonLd, pageMetadata, plainText } from '@/src/lib/seo';
import { siteUrl } from '@/src/lib/site-config';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };
async function postData(params: Props['params']) { const post = await getContent('posts', (await params).slug); if (!post) notFound(); return post; }

export async function generateMetadata({ params }: Props) {
  const post = await postData(params);
  const metadata = pageMetadata(post.seoTitle || `${post.titleFa} | مجله اونیتو`, post.seoDescription || post.bodyFa || post.titleFa, `/blog/${encodeURIComponent(post.slug)}`, post.ogImageUrl || post.coverUrl || undefined);
  if (post.robots?.includes('noindex')) metadata.robots = { index: false, follow: true };
  return metadata;
}

export default async function Post({ params }: Props) {
  const post = await postData(params);
  const url = siteUrl(`/blog/${encodeURIComponent(post.slug)}`);
  const schema = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.titleFa, url, mainEntityOfPage: url,
    inLanguage: 'fa-IR', description: plainText(post.seoDescription || post.bodyFa || ''),
    ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
    publisher: { '@type': 'Organization', name: 'اونیتو', url: siteUrl() },
  };
  return <ContentShell title={post.titleFa} crumbs={[{ name: 'مجله', path: '/blog' }, { name: post.titleFa, path: `/blog/${encodeURIComponent(post.slug)}` }]}>
    <article className="max-w-3xl space-y-7">
      {post.coverUrl && <CatalogImage src={post.coverUrl} alt={post.titleFa} width={1200} height={630} className="w-full rounded-2xl object-cover" />}
      <RichText text={post.bodyFa || ''} />
    </article>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />
  </ContentShell>;
}
