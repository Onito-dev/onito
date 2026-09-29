import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '@/src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/me — save the signed-in customer's own profile.
 *
 * Display name, real name and email only: the phone is the login identity (the
 * key the account is found by) and the name on an invoice/parcel belongs to the
 * address and order it ships to, so neither is editable here.
 */
export async function PATCH(request: NextRequest) {
  try {
    const result = await backendFetch('/api/v1/me', {
      method: 'PATCH',
      headers: {
        Authorization: request.headers.get('authorization') || '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(await request.json()),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message = (err as { message?: string }).message || 'ذخیره تغییرات ناموفق بود';
    return NextResponse.json({ success: false, message }, { status });
  }
}
