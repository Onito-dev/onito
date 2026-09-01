import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'Onito Kickstarter & E-Commerce Core',
    timestamp: new Date().toISOString(),
  });
}
