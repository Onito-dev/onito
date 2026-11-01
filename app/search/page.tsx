import StorefrontPage from '@/src/components/StorefrontPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'جستجو | اونیتو', robots: { index: false, follow: true } };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  return <StorefrontPage route={{ view: 'home', search: typeof q === 'string' ? q.slice(0, 100) : '' }} />;
}
