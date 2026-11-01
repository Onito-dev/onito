import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, BackendError } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  const params = new URLSearchParams({ q: (request.nextUrl.searchParams.get('q') || '').slice(0, 100), page: request.nextUrl.searchParams.get('page') || '1', limit: request.nextUrl.searchParams.get('limit') || '20' });
  try {
    const data = await backendFetch(`/api/v1/catalog/search?${params}`, { cache: 'no-store' });
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'خطا در دریافت نتایج جستجو' }, { status: error instanceof BackendError ? error.status : 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
