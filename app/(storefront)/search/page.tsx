import StorefrontPage from '@/src/components/StorefrontPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'جستجو | اونیتو', robots: { index: false, follow: true } };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[]; type?: string | string[]; page?: string | string[] }> }) {
  const { q, type, page } = await searchParams;
  const searchFilter = type === 'products' || type === 'campaigns' || type === 'publishers' ? type : 'all';
  const searchPage = Math.max(1, Math.min(10000, Number.parseInt(typeof page === 'string' ? page : '1', 10) || 1));
  return <StorefrontPage route={{ view: 'home', search: typeof q === 'string' ? q.trim().slice(0, 100) : '', searchFilter, searchPage }} />;
}
