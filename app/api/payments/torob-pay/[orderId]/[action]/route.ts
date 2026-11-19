import { NextResponse } from 'next/server';
import { authHeader, backendFetch } from '@/src/lib/backend-proxy';
type Context = { params: Promise<{ orderId: string; action: string }> };
async function forward(request: Request, context: Context) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ success: false, message: 'ابتدا وارد حساب شوید.' }, { status: 401 });
  const { orderId, action } = await context.params;
  if (!/^[a-f0-9-]{36}$/i.test(orderId) || (request.method === 'GET' ? action !== 'status' : action !== 'start')) return new Response(null, { status: 404 });
  try {
    return NextResponse.json(await backendFetch(`/api/v1/payments/torob-pay/${orderId}/${action}`, { method: request.method, headers: authHeader(token) }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const error = err as { message?: string; status?: number };
    return NextResponse.json({ success: false, message: error.message || 'ارتباط با ترب‌پی ناموفق بود.' }, { status: error.status || 502 });
  }
}
export const GET = forward;
export const POST = forward;
