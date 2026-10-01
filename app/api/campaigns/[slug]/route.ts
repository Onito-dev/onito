import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeCampaign, type RawRecord } from '@/src/lib/store-shapes';
import { devCampaign, devCatalogEnabled } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

/**
 * GET /api/campaigns/:slug — campaign detail. The backend payload already
 * embeds the linked game and vendor; the whole record is normalized
 * defensively (including the nested game/vendor) before returning.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { slug } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/campaigns/${slug}`)) as {
      success: boolean;
      data?: RawRecord;
    };
    if (!result.data) {
      return NextResponse.json(
        { success: false, message: 'کمپین کیک‌استارتر یافت نشد.' },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true, data: normalizeCampaign(result.data) });
  } catch (err: unknown) {
    // Dev: no backend here — resolve the slug from the demo fixtures so the
    // pre-order page can still be reviewed (see src/lib/dev-catalog.ts).
    if (devCatalogEnabled()) {
      const campaign = devCampaign(slug);
      if (campaign) {
        return NextResponse.json({ success: true, data: campaign, demo: true });
      }
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت کمپین' },
      { status },
    );
  }
}
