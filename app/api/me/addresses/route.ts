import { NextRequest, NextResponse } from 'next/server';
import { backendFetch } from '../../../../src/lib/backend-proxy';

export async function GET(request: NextRequest) {
  return NextResponse.json(await backendFetch('/api/v1/customers/me/addresses', { headers: { Authorization: request.headers.get('authorization') || '' } }));
}

export async function POST(request: NextRequest) {
  return NextResponse.json(await backendFetch('/api/v1/customers/me/addresses', { method: 'POST', headers: { Authorization: request.headers.get('authorization') || '' }, body: JSON.stringify(await request.json()) }));
}
