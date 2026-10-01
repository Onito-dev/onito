import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import {
  normalizeVendor,
  normalizeGame,
  normalizeCampaign,
  type RawRecord,
} from '@/src/lib/store-shapes';
import { devCatalogEnabled, devVendor } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/vendors/:id — publisher detail (payload) plus its games and
 * campaigns, all from the backend catalog. The route param is the publisher's
 * slug (the store navigates with `slug || id`). Everything is normalized
 * defensively so missing payload fields can't break the detail page.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/publishers/${id}`)) as {
      success: boolean;
      data?: RawRecord;
    };
    const raw = result.data;
    if (!raw) {
      return NextResponse.json(
        { success: false, message: 'فروشنده / ناشر یافت نشد.' },
        { status: 404 },
      );
    }
    const vendor = normalizeVendor(raw);

    const [gamesRes, campaignsRes] = await Promise.all([
      backendFetch('/api/v1/catalog/products') as Promise<{ data?: RawRecord[] }>,
      backendFetch('/api/v1/catalog/campaigns') as Promise<{ data?: RawRecord[] }>,
    ]);

    const games = (gamesRes.data ?? [])
      .map((g) => normalizeGame(g))
      .filter((g) => g.vendorId === vendor.id);
    const campaigns = (campaignsRes.data ?? [])
      .map(normalizeCampaign)
      .filter((c) => c.vendorId === vendor.id);

    return NextResponse.json({
      success: true,
      data: { ...vendor, games, campaigns },
    });
  } catch (err: unknown) {
    // Dev: no backend here — resolve the publisher from the demo fixtures so
    // the store profile can still be reviewed (see src/lib/dev-catalog.ts).
    if (devCatalogEnabled()) {
      const vendor = devVendor(id);
      if (vendor) {
        return NextResponse.json({ success: true, data: vendor, demo: true });
      }
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت ناشر' },
      { status },
    );
  }
}
