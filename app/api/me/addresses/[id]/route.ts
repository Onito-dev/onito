import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '../../../../../src/lib/backend-proxy';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const result = await backendFetch(`/api/v1/customers/me/addresses/${id}`, {
      method: 'PATCH',
      headers: {
        Authorization: request.headers.get('authorization') || '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message = (err as { message?: string }).message || 'ویرایش آدرس ناموفق بود';
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const result = await backendFetch(`/api/v1/customers/me/addresses/${id}`, {
      method: 'DELETE',
      headers: { Authorization: request.headers.get('authorization') || '' },
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message = (err as { message?: string }).message || 'حذف آدرس ناموفق بود';
    return NextResponse.json({ success: false, message }, { status });
  }
}
