import TorobPayResult from '@/src/components/TorobPayResult';
export const metadata = { title: 'نتیجه پرداخت ترب‌پی | اونیتو', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ orderId?: string }> }) {
  const { orderId } = await searchParams;
  return <TorobPayResult orderId={typeof orderId === 'string' && /^[a-f0-9-]{36}$/i.test(orderId) ? orderId : undefined} />;
}
