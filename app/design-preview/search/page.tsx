import DesignPreview from '../preview';
export const metadata = { title: 'جستجو | پیش‌نمایش اونیتو', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <DesignPreview catalogMode="search" initialQuery={q || ''} />;
}
