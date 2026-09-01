import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

type StoreCampaign = { id: string; slug: string; titleFa: string };

/**
 * GET /api/campaigns/:slug — campaign detail. The backend payload already
 * embeds the linked game and vendor, so this is a straight passthrough.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { slug } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/campaigns/${slug}`)) as {
      success: boolean;
      data?: StoreCampaign;
    };
    if (!result.data) {
      return NextResponse.json(
        { success: false, message: 'کمپین کیک‌استارتر یافت نشد.' },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true, data: result.data });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت کمپین' },
      { status },
    );
  }
}
