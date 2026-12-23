import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { adminLogger } from "@onito/logger";

/**
 * Same-origin backend proxy for the panel.
 *
 * The browser calls `/backend-api/v1/...` on the panel's own origin; this
 * handler forwards the request to the backend at BACKEND_URL, BACKEND_INTERNAL_URL,
 * API_URL, or NEXT_PUBLIC_API_URL (default http://backend:4000 or fallback to https://api.onito.ir).
 * The env var is read on EVERY invocation, so it is a pure runtime setting:
 * changing the backend address only needs a container restart, never a rebuild.
 *
 * Benefits: no CORS (same origin), and the panel never depends on complex browser cross-origin setup.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Hop-by-hop / recomputed headers that must not be forwarded verbatim.
const SKIP_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "accept-encoding",
  "transfer-encoding",
  "keep-alive",
]);
const SKIP_RESPONSE_HEADERS = new Set([
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "connection",
  "keep-alive",
]);

async function proxy(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const { path } = await ctx.params;
  const rawBase = (
    process.env.BACKEND_URL ||
    process.env.BACKEND_INTERNAL_URL ||
    process.env.API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === "production" ? "http://backend:4000" : "http://localhost:4200")
  )
    .trim()
    .replace(/\/+$/, "");

  // Clean trailing /api if user specified it in env (e.g. https://api.onito.ir/api)
  const baseWithoutApi = rawBase.endsWith("/api") ? rawBase.slice(0, -4) : rawBase;
  const primaryUrl = `${baseWithoutApi}/api/${path.map(encodeURIComponent).join("/")}${
    req.nextUrl.search
  }`;

  const headers = new Headers();
  for (const [key, value] of req.headers.entries()) {
    if (!SKIP_REQUEST_HEADERS.has(key)) headers.set(key, value);
  }

  // Ensure body buffer is cloned if present
  const bodyBuffer = req.method !== "GET" && req.method !== "HEAD" ? await req.arrayBuffer() : null;

  const init: RequestInit = {
    method: req.method,
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(path[1]==="community" ? 160_000 : 30_000),
    body: bodyBuffer,
  };

  let targetUrl = primaryUrl;

  try {
    let upstream: Response;
    try {
      upstream = await fetch(primaryUrl, init);
    } catch (primaryErr) {
      // Automatic Fallback: If primary was an internal address (like http://backend:4000) that failed,
      // and public domain is different, try public domain fallback https://api.onito.ir
      const publicFallback = "https://api.onito.ir";
      if (path[1]!=="community" && !baseWithoutApi.includes("api.onito.ir")) {
        const fallbackUrl = `${publicFallback}/api/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;
        // eslint-disable-next-line no-console
        console.warn(`[Admin Proxy] Primary ${primaryUrl} failed (${(primaryErr as Error).message}), attempting fallback to ${fallbackUrl}...`);
        targetUrl = fallbackUrl;
        upstream = await fetch(fallbackUrl, init);
      } else {
        throw primaryErr;
      }
    }

    const respHeaders = new Headers();
    for (const [key, value] of upstream.headers.entries()) {
      if (!SKIP_RESPONSE_HEADERS.has(key)) respHeaders.append(key, value);
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[Admin Proxy Error] Failed to reach upstream ${targetUrl}:`, err);
    const errInfo = err instanceof Error ? { message: err.message, name: err.name } : { message: String(err) };
    adminLogger.error(`[Proxy Fail] ${req.method} ${targetUrl} - ${errInfo.message}`, err instanceof Error ? err.stack : undefined, {
      targetUrl,
      details: errInfo,
      req: {
        method: req.method,
        url: req.nextUrl.pathname,
      },
    });

    return NextResponse.json(
      {
        error: {
          code: "UPSTREAM_UNREACHABLE",
          message: "خطا در برقراری ارتباط با سرور. لطفاً از روشن بودن کانتینر بکند و تنظیم پورت ۴۰۰۰ در Coolify مطمئن شوید.",
          targetUrl,
          details: errInfo,
        },
      },
      { status: 502 },
    );
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as PUT,
  proxy as DELETE,
};
