import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
export async function POST(request: Request) {
  const resultUrl = new URL('/checkout/result/torobpay', request.url);
  try {
    const form = await request.formData();
    const result = await backendFetch<{ data: { orderId: string } }>('/api/v1/payments/torob-pay/callback', {
      method: 'POST', body: JSON.stringify({ transactionId: form.get('transactionId') }),
    });
    resultUrl.searchParams.set('orderId', result.data.orderId);
  } catch { resultUrl.searchParams.set('error', 'callback'); }
  // A 303 converts the provider's cross-site form POST into a normal GET.
  return NextResponse.redirect(resultUrl, 303);
}
