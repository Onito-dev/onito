import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeGame, normalizeCampaign, normalizeVendor, type RawRecord } from '@/src/lib/store-shapes';
import { devCampaign, devCatalogEnabled, devGame } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

/**
 * GET /api/games/:slug — game detail from the backend catalog, enriched with
 * its linked kickstarter campaign (like the old in-memory store did).
 * Normalized defensively before returning.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { slug } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/products/${slug}`)) as {
      success: boolean;
      data?: RawRecord;
    };
    const raw = result.data;
    if (!raw) {
      return NextResponse.json(
        { success: false, message: 'بازی مورد نظر یافت نشد.' },
        { status: 404 },
      );
    }
    // Resolve the publisher too, so panel-created products (which carry only
    // a bare publisherId and no storefront payload) still render their
    // vendor block instead of crashing on `game.vendor.nameFa`.
    let publishers: RawRecord[] = [];
    try {
      const pubRes = (await backendFetch('/api/v1/catalog/publishers')) as {
        success: boolean;
        data?: RawRecord[];
      };
      publishers = (pubRes.data ?? []).map(normalizeVendor);
    } catch {
      publishers = [];
    }
    const game = normalizeGame(raw, publishers);

    let campaign: RawRecord | undefined;
    if (game.campaignId) {
      const campRes = (await backendFetch('/api/v1/catalog/campaigns')) as {
        success: boolean;
        data?: RawRecord[];
      };
      const found = (campRes.data ?? []).find((c) => c.id === game.campaignId);
      if (found) campaign = normalizeCampaign(found);
    }

    return NextResponse.json({
      success: true,
      data: { ...game, campaign },
    });
  } catch (err: unknown) {
    // Dev: no backend here — resolve the slug from the demo fixtures so the
    // detail page can still be reviewed (see src/lib/dev-catalog.ts).
    if (devCatalogEnabled()) {
      const game = devGame(slug);
      if (game) {
        const campaign = game.campaignId ? devCampaign(String(game.campaignId)) : undefined;
        return NextResponse.json({
          success: true,
          data: { ...game, campaign },
          demo: true,
        });
      }
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت بازی' },
      { status },
    );
  }
}
