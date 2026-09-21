import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeGame, type RawRecord } from '@/src/lib/store-shapes';

export const dynamic = 'force-dynamic';

/**
 * GET /api/games — the store's board-game catalog, served from the backend's
 * public catalog (products with their storefront payload merged). Every row
 * is normalized defensively so imported/history-only products can't crash
 * the UI on missing fields.
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const category = searchParams.get('category');
  const mechanism = searchParams.get('mechanism');
  const isKickstarter = searchParams.get('isKickstarter');
  const vendorId = searchParams.get('vendorId');
  const search = searchParams.get('search')?.toLowerCase();

  try {
    const result = (await backendFetch('/api/v1/catalog/products')) as {
      success: boolean;
      data?: RawRecord[];
    };
    let games = (result.data ?? []).map(normalizeGame);

    if (category) games = games.filter((g) => (g.categories as string[])?.includes(category));
    if (mechanism) games = games.filter((g) => (g.mechanisms as string[])?.includes(mechanism));
    if (isKickstarter === 'true') games = games.filter((g) => g.isKickstarter === true);
    if (vendorId) games = games.filter((g) => g.vendorId === vendorId);
    if (search) {
      games = games.filter(
        (g) =>
          (g.titleFa as string)?.toLowerCase().includes(search) ||
          (g.titleEn as string)?.toLowerCase().includes(search),
      );
    }

    return NextResponse.json(
      { success: true, count: games.length, data: games },
      // Catalog changes the moment a product is archived/created in the panel
      // — never let CDN or browser cache a stale list.
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت بازی‌ها' },
      { status },
    );
  }
}
