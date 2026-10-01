import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { asNumber, asString, type RawRecord } from '@/src/lib/store-shapes';
import { devAddonsForProduct, devCatalogEnabled } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slugOrId: string }> };

/**
 * GET /api/products/:slugOrId/addons — ACTIVE purchasable addons of a product.
 * Powers the «افزودنی‌های اختیاری» list on the campaign pre-order page: real
 * rows from `product_addons` (managed in the admin/publisher panels), never a
 * client-side demo list. Prices are re-validated server-side at order time.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { slugOrId } = await params;

  try {
    const result = (await backendFetch(
      `/api/v1/catalog/products/${encodeURIComponent(slugOrId)}/addons`,
    )) as { success: boolean; data?: RawRecord[] };
    const data = (result.data ?? []).map((raw) => ({
      id: asString(raw.id),
      titleFa: asString(raw.titleFa, 'افزودنی'),
      descriptionFa: asString(raw.descriptionFa),
      priceToman: asNumber(raw.priceToman),
      sortOrder: asNumber(raw.sortOrder),
    }));
    return NextResponse.json(
      { success: true, count: data.length, data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    // Dev: no backend here — the demo product carries its own add-ons
    // (see src/lib/dev-catalog.ts — never in a production build).
    if (devCatalogEnabled()) {
      const addons = devAddonsForProduct(slugOrId);
      if (addons.length) {
        const data = addons.map((raw) => ({
          id: asString(raw.id),
          titleFa: asString(raw.titleFa, 'افزودنی'),
          descriptionFa: asString(raw.descriptionFa),
          priceToman: asNumber(raw.priceToman),
          sortOrder: asNumber(raw.sortOrder),
        }));
        return NextResponse.json(
          { success: true, count: data.length, data, demo: true },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      {
        success: false,
        count: 0,
        data: [],
        message: (err as { message?: string }).message || 'خطا در دریافت افزودنی‌ها',
      },
      { status },
    );
  }
}
