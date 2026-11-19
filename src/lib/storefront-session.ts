import type { NextResponse } from 'next/server';

export const STOREFRONT_SESSION_COOKIE =
  process.env.NODE_ENV === 'production' ? '__Host-onito-store-session' : 'onito-store-session';

export function setStorefrontSession(response: NextResponse, token: string) {
  response.headers.set('Cache-Control', 'private, no-store');
  response.cookies.set(STOREFRONT_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: token ? 900 : 0,
  });
  return response;
}
