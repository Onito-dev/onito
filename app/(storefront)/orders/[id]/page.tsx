import DesignPreview from '@/app/design-preview/preview';
export const metadata = { title: 'جزئیات سفارش | اونیتو', robots: { index: false, follow: false } };
export default async function Page({params}: {params: Promise<{id: string}>}) {
 const {id} = await params;
 return <DesignPreview ordersPage orderId={id} />;
}
