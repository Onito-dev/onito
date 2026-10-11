import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '../../../../src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const result = await backendFetch('/api/v1/customers/me/addresses', {
      headers: { Authorization: request.headers.get('authorization') || '' },
    });
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message = (err as { message?: string }).message || 'خطا در دریافت آدرس‌ها';
    return NextResponse.json({ success: false, data: [], message }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = await backendFetch('/api/v1/customers/me/addresses', {
      method: 'POST',
      headers: {
        Authorization: request.headers.get('authorization') || '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message = (err as { message?: string }).message || 'ثبت آدرس ناموفق بود';
    return NextResponse.json({ success: false, message }, { status });
  }
}
