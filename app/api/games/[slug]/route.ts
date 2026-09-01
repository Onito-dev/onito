import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

type StoreGame = { id: string; campaignId?: string };
type StoreCampaign = { id: string; slug: string };

/**
 * GET /api/games/:slug — game detail from the backend catalog, enriched with
 * its linked kickstarter campaign (like the old in-memory store did).
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { slug } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/products/${slug}`)) as {
      success: boolean;
      data?: StoreGame;
    };
    const game = result.data;
    if (!game) {
      return NextResponse.json(
        { success: false, message: 'بازی مورد نظر یافت نشد.' },
        { status: 404 },
      );
    }

    let campaign: StoreCampaign | undefined;
    if (game.campaignId) {
      const campRes = (await backendFetch('/api/v1/catalog/campaigns')) as {
        success: boolean;
        data?: StoreCampaign[];
      };
      campaign = (campRes.data ?? []).find((c) => c.id === game.campaignId);
    }

    return NextResponse.json({
      success: true,
      data: { ...game, campaign },
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت بازی' },
      { status },
    );
  }
}
