import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
export async function POST(request: Request) {
  try {
    return NextResponse.json(await backendFetch('/api/v1/payments/digipay/quote', { method: 'POST', body: JSON.stringify(await request.json()) }), { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ success: false, data: { eligible: false } }, { status: 503 }); }
}
