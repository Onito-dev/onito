import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type StoreVendor = { id: string; slug: string; nameFa: string };

/**
 * GET /api/vendors — the store's publishers, served from the backend's public
 * catalog (publishers with their storefront payload merged).
 */
export async function GET() {
  try {
    const result = (await backendFetch('/api/v1/catalog/publishers')) as {
      success: boolean;
      data?: StoreVendor[];
    };
    const data = result.data ?? [];
    return NextResponse.json({ success: true, count: data.length, data });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت ناشران' },
      { status },
    );
  }
}
