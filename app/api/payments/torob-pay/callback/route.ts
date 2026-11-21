import { backendFetch } from '@/src/lib/backend-proxy';

export async function POST(request: Request) {
  const resultParams = new URLSearchParams();
  try {
    const form = await request.formData();
    const result = await backendFetch<{ data: { orderId: string } }>('/api/v1/payments/torob-pay/callback', {
      method: 'POST', body: JSON.stringify({ transactionId: form.get('transactionId') }),
    });
    resultParams.set('orderId', result.data.orderId);
  } catch { resultParams.set('error', 'callback'); }
  // A 303 converts the provider's cross-site form POST into a normal GET.
  // A relative Location keeps the public storefront origin behind a reverse proxy.
  return new Response(null, {
    status: 303,
    headers: {
      Location: `/checkout/result/torobpay?${resultParams}`,
      'Cache-Control': 'no-store',
    },
  });
}
