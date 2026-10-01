import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeCampaign, type RawRecord } from '@/src/lib/store-shapes';
import { devCampaigns, devCatalogEnabled } from '@/src/lib/dev-catalog';

export const dynamic = 'force-dynamic';

/**
 * GET /api/campaigns — kickstarter campaigns from the backend's public
 * catalog (payload carries tiers, stretch goals, embedded game + vendor).
 * Rows are normalized defensively before hitting the UI.
 */
export async function GET() {
  try {
    const result = (await backendFetch('/api/v1/catalog/campaigns')) as {
      success: boolean;
      data?: RawRecord[];
    };
    const data = (result.data ?? []).map(normalizeCampaign);
    return NextResponse.json(
      { success: true, count: data.length, data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err: unknown) {
    // Dev: no backend here, so serve the repo's demo fixtures (see
    // src/lib/dev-catalog.ts — never in a production build).
    if (devCatalogEnabled()) {
      const data = devCampaigns();
      return NextResponse.json(
        { success: true, count: data.length, data, demo: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت کمپین‌ها' },
      { status },
    );
  }
}
