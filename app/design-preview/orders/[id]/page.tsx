import { notFound } from 'next/navigation';
import DesignPreview from '../../preview';
import { previewOrders } from '../order-data';
export const metadata = { title: 'جزئیات سفارش | پیش‌نمایش اونیتو', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DesignPreview ordersPage orderId={id} />;
}
