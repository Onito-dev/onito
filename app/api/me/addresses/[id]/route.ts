import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '../../../../../src/lib/backend-proxy';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const { id } = await context.params;
  return NextResponse.json(await backendFetch(`/api/v1/customers/me/addresses/${id}`, { method: 'PATCH', headers: { Authorization: request.headers.get('authorization') || '' }, body: JSON.stringify(await request.json()) }));
}

export async function DELETE(request: NextRequest, context: Context) {
  const { id } = await context.params;
  return NextResponse.json(await backendFetch(`/api/v1/customers/me/addresses/${id}`, { method: 'DELETE', headers: { Authorization: request.headers.get('authorization') || '' } }));
}
