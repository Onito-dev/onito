import { NextResponse, type NextRequest } from 'next/server';
import { authHeader, backendFetch } from '@/src/lib/backend-proxy';
import { maintenanceResponse } from '@/src/lib/maintenance-response';
import { STOREFRONT_SESSION_COOKIE } from '@/src/lib/storefront-session';

const publicReads = new Set([
  '/maintenance-login',
  '/brand/onito-mark.png',
  '/fonts/vazirmatn-arabic.woff2',
  '/api/health',
  '/api/auth/me',
  '/api/payments/digipay/callback',
]);
const publicPosts = new Set([
  '/api/auth/login',
  '/api/auth/request-otp',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/payments/digipay/callback',
  '/api/payments/torob-pay/callback',
]);
const authNoStore = { 'Cache-Control': 'private, no-store' };

interface MaintenanceAccess {
  enabled: boolean;
  allowed: boolean;
  reason?: string;
}

async function readAccess(token?: string) {
  const result = await backendFetch<{ data: MaintenanceAccess }>(
    '/api/v1/storefront-maintenance/access',
    { headers: token ? authHeader(token) : undefined, cache: 'no-store', signal: AbortSignal.timeout(2500) },
  );
  if (typeof result?.data?.enabled !== 'boolean' || typeof result.data.allowed !== 'boolean') {
    throw new Error('Invalid storefront maintenance response');
  }
  return result.data;
}

// Coalesce anonymous status checks within each storefront process. Signed-in
// access is always verified against the current list when maintenance is on.
let publicAccess: { result: Promise<MaintenanceAccess>; expiresAt: number } | undefined;
function readPublicAccess() {
  if (publicAccess && publicAccess.expiresAt > Date.now()) return publicAccess.result;
  const next = { result: readAccess(), expiresAt: Infinity };
  publicAccess = next;
  const expireSoon = () => { next.expiresAt = Date.now() + 1000; };
  void next.result.then(expireSoon, expireSoon);
  return next.result;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const method = request.method;
  const read = method === 'GET' || method === 'HEAD';
  if ((read && publicReads.has(pathname)) || (method === 'POST' && publicPosts.has(pathname))) {
    return NextResponse.next();
  }

  let access: MaintenanceAccess | undefined;
  try {
    access = await readPublicAccess();
    if (!access.enabled) return NextResponse.next({ headers: authNoStore });

    const authorization = pathname.startsWith('/api/') ? request.headers.get('authorization') : null;
    const token = authorization?.startsWith('Bearer ')
      ? authorization.slice(7)
      : request.cookies.get(STOREFRONT_SESSION_COOKIE)?.value;
    if (token && (await readAccess(token)).allowed) {
      return NextResponse.next({ headers: authNoStore });
    }
    if (read && pathname === '/login') {
      return NextResponse.redirect(new URL('/maintenance-login', request.url), { headers: authNoStore });
    }
  } catch {
    // The local storefront can run against its demo catalog without a backend.
    if (!access && process.env.NODE_ENV === 'development' && !process.env.BACKEND_URL) {
      return NextResponse.next({ headers: authNoStore });
    }
    // A backend outage must not make a restricted storefront public.
  }

  return maintenanceResponse(method, pathname, access?.enabled
    ? { reason: typeof access.reason === 'string' ? access.reason : '' }
    : undefined);
}

export const config = {
  matcher: ['/((?!_next/static(?:/|$)|_next/webpack-hmr(?:/|$)).*)'],
};
