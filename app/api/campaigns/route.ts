import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type StoreCampaign = { id: string; slug: string; titleFa: string };

/**
 * GET /api/campaigns — kickstarter campaigns from the backend's public
 * catalog (payload carries tiers, stretch goals, embedded game + vendor).
 */
export async function GET() {
  try {
    const result = (await backendFetch('/api/v1/catalog/campaigns')) as {
      success: boolean;
      data?: StoreCampaign[];
    };
    const data = result.data ?? [];
    return NextResponse.json({ success: true, count: data.length, data });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت کمپین‌ها' },
      { status },
    );
  }
}
