import GatewayPaymentResult from '@/src/components/GatewayPaymentResult';
export const metadata = { title: 'نتیجه پرداخت دیجی‌پی | اونیتو', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ orderId?: string }> }) {
  const { orderId } = await searchParams;
  return <GatewayPaymentResult gateway="digipay" orderId={typeof orderId === 'string' && /^[a-f0-9-]{36}$/i.test(orderId) ? orderId : undefined} />;
}
