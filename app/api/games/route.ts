import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type StoreGame = {
  id: string;
  slug: string;
  titleFa: string;
  titleEn: string;
  categories?: string[];
  mechanisms?: string[];
  isKickstarter?: boolean;
  vendorId?: string;
  vendor?: { id?: string; slug?: string };
};

/**
 * GET /api/games — the store's board-game catalog, served from the backend's
 * public catalog (products with their storefront payload merged).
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
      data?: StoreGame[];
    };
    let games = [...(result.data ?? [])];

    if (category) games = games.filter((g) => g.categories?.includes(category));
    if (mechanism) games = games.filter((g) => g.mechanisms?.includes(mechanism));
    if (isKickstarter === 'true') games = games.filter((g) => g.isKickstarter);
    if (vendorId) games = games.filter((g) => g.vendorId === vendorId);
    if (search) {
      games = games.filter(
        (g) =>
          g.titleFa?.toLowerCase().includes(search) ||
          g.titleEn?.toLowerCase().includes(search),
      );
    }

    return NextResponse.json({ success: true, count: games.length, data: games });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, count: 0, data: [], message: (err as { message?: string }).message || 'خطا در دریافت بازی‌ها' },
      { status },
    );
  }
}
