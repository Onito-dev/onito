import { NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

type StoreVendor = { id: string; slug: string; nameFa: string };
type StoreGame = { id: string; vendorId?: string; slug: string };
type StoreCampaign = { id: string; vendorId?: string; slug: string };

/**
 * GET /api/vendors/:id — publisher detail (payload) plus its games and
 * campaigns, all from the backend catalog. The route param is the publisher's
 * slug (the store navigates with `slug || id`).
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;

  try {
    const result = (await backendFetch(`/api/v1/catalog/publishers/${id}`)) as {
      success: boolean;
      data?: StoreVendor;
    };
    const vendor = result.data;
    if (!vendor) {
      return NextResponse.json(
        { success: false, message: 'فروشنده / ناشر یافت نشد.' },
        { status: 404 },
      );
    }

    const [gamesRes, campaignsRes] = await Promise.all([
      backendFetch('/api/v1/catalog/products') as Promise<{ data?: StoreGame[] }>,
      backendFetch('/api/v1/catalog/campaigns') as Promise<{ data?: StoreCampaign[] }>,
    ]);

    const games = (gamesRes.data ?? []).filter((g) => g.vendorId === vendor.id);
    const campaigns = (campaignsRes.data ?? []).filter((c) => c.vendorId === vendor.id);

    return NextResponse.json({
      success: true,
      data: { ...vendor, games, campaigns },
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || 'خطا در دریافت ناشر' },
      { status },
    );
  }
}
