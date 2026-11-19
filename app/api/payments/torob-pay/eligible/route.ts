import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
export async function POST(request: Request) {
  try {
    const result = await backendFetch('/api/v1/payments/torob-pay/eligible', { method: 'POST', body: JSON.stringify(await request.json()) });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ success: false, data: { eligible: false } }, { status: 503 }); }
}
