import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';
import { normalizeGame, normalizeVendor, type RawRecord } from '@/src/lib/store-shapes';
import { devCatalogEnabled, devGames } from '@/src/lib/dev-catalog';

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
    // Fetch products and publishers in parallel; the publishers list lets the
    // normalizer embed a `vendor` object for panel-created products that only
    // carry a bare publisherId (GameDetailView renders game.vendor.nameFa).
    const [result, pubRes] = await Promise.all([
      backendFetch('/api/v1/catalog/products') as Promise<{
        success: boolean;
        data?: RawRecord[];
      }>,
      backendFetch('/api/v1/catalog/publishers') as Promise<{
        success: boolean;
        data?: RawRecord[];
      }>,
    ]);
    const publishers = (pubRes.data ?? []).map(normalizeVendor);
    let games = (result.data ?? []).map((g) => normalizeGame(g, publishers));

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
    // Dev: no backend here, so serve the repo's demo fixtures instead of an
    // empty shop (see src/lib/dev-catalog.ts — never in a production build).
    if (devCatalogEnabled()) {
      const data = devGames();
      return NextResponse.json(
        { success: true, count: data.length, data, demo: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت بازی‌ها' },
      { status },
    );
  }
}
