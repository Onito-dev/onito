import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeVendor, type RawRecord } from '@/src/lib/store-shapes';
import { devCatalogEnabled, devVendors } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

/**
 * GET /api/vendors — the store's publishers, served from the backend's public
 * catalog (publishers with their storefront payload merged). Normalized
 * defensively: several publishers have no logo/banner in their payload.
 */
export async function GET() {
  try {
    const result = (await backendFetch('/api/v1/catalog/publishers')) as {
      success: boolean;
      data?: RawRecord[];
    };
    const data = (result.data ?? []).map(normalizeVendor);
    return NextResponse.json(
      { success: true, count: data.length, data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err: unknown) {
    // Dev: no backend here, so serve the demo publishers (see
    // src/lib/dev-catalog.ts — never in a production build).
    if (devCatalogEnabled()) {
      const data = devVendors();
      return NextResponse.json(
        { success: true, count: data.length, data, demo: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت ناشران' },
      { status },
    );
  }
}
