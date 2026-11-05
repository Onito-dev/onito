import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export async function POST(request: NextRequest) {
  // The public scheme/host can differ from Next's internal container URL.
  const publicHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim() || request.headers.get('host') || request.nextUrl.host;
  try {
    const origin = request.headers.get('origin');
    if (!origin || new URL(origin).host !== publicHost) return NextResponse.json({ success: false }, { status: 403 });
  } catch { return NextResponse.json({ success: false }, { status: 403 }); }
  try {
    const { clid } = await request.json();
    if (typeof clid !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(clid)) return NextResponse.json({ success: false }, { status: 400 });
    const result = await backendFetch<{ token: string | null }>('/api/v1/torob-attribution', { method: 'POST', body: JSON.stringify({ clid }) });
    const response = NextResponse.json({ success: true });
    response.headers.set('Cache-Control', 'no-store');
    const secure = request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
    if (result.token) response.cookies.set('onito_torob', result.token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 7 * 86400 });
    return response;
  } catch { return NextResponse.json({ success: false }, { status: 503 }); }
}
