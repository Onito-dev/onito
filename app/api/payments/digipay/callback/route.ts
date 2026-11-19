import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

async function callback(request: Request) {
  const url = new URL(request.url);
  const destination = new URL('/checkout/result/digipay', url);
  try {
    let fields: Record<string, unknown> = Object.fromEntries(url.searchParams);
    if (request.method === 'POST') {
      const body = request.headers.get('content-type')?.includes('application/json') ? await request.json() : Object.fromEntries(await request.formData());
      fields = { ...fields, ...body };
    }
    // Whitelist fields. Identifiers must remain strings, including large codes.
    const result = await backendFetch<{ data: { orderId: string } }>('/api/v1/payments/digipay/callback', { method: 'POST', body: JSON.stringify({
      purchaseId: url.searchParams.get('purchaseId'), state: url.searchParams.get('state'),
      providerId: fields.providerId, amount: fields.amount, trackingCode: fields.trackingCode, type: fields.type, result: fields.result,
    }) });
    destination.searchParams.set('orderId', result.data.orderId);
  } catch { destination.searchParams.set('error', 'callback'); }
  const response = NextResponse.redirect(destination, 303);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
export const GET = callback;
export const POST = callback;
