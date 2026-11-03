import { notFound } from 'next/navigation';
import DesignPreview from '../../preview';
import { vendors } from '../vendor-data';
export const metadata = { title: 'ویترین ناشر | پیش‌نمایش اونیتو', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <DesignPreview vendorsPage vendorSlug={slug} />;
}
