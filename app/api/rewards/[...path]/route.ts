import { NextResponse } from 'next/server';
import { authHeader, backendFetch } from '@/src/lib/backend-proxy';

type Context = { params: Promise<{ path: string[] }> };
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const headers = { 'Cache-Control': 'private, no-store' };

async function forward(request: Request, { params }: Context) {
  const path = await params;
  const [scope, id, action] = path.path;
  const allowed = scope === 'me' && (
    (path.path.length === 1 && request.method === 'GET') ||
    (path.path.length === 3 && uuid.test(id) &&
      ((action === 'report' && request.method === 'GET') || (action === 'claim' && request.method === 'POST')))
  );
  if (!allowed) return NextResponse.json({ success: false, message: 'این مسیر در دسترس نیست.' }, { status: 404, headers });
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return NextResponse.json({ success: false, message: 'ابتدا وارد حساب اونیتو شوید.' }, { status: 401, headers });

  try {
    const data = await backendFetch(`/api/v1/rewards/${path.path.join('/')}`, {
      method: request.method, headers: authHeader(token), cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    return NextResponse.json(data, { headers });
  } catch (cause) {
    const status = (cause as { status?: number }).status ?? 502;
    const message = status < 500 && cause instanceof Error ? cause.message : 'خدمات جوایز موقتاً در دسترس نیست. دوباره تلاش کنید.';
    return NextResponse.json({ success: false, message }, { status, headers });
  }
}

export { forward as GET, forward as POST };
