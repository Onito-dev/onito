import DesignPreview from '@/app/design-preview/preview';
export const metadata = { title: 'پرداخت سفارش | اونیتو', robots: { index: false, follow: false } };
export default function Page() { return <DesignPreview commerceMode="payment" />; }
