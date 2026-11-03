import { notFound } from 'next/navigation';
import DesignPreview from '../../preview';

export const metadata = { title: 'بازی‌های دسته‌بندی | پیش‌نمایش اونیتو', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <DesignPreview catalogMode="category" catalogCategory={decodeURIComponent(slug)} />;
}
