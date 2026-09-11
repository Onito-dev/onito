import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Same-origin backend proxy for the panel.
 *
 * The browser calls `/backend-api/v1/...` on the panel's own origin; this
 * handler forwards the request to the backend at BACKEND_INTERNAL_URL
 * (default http://localhost:4000 — the docker-compose service name in
 * production). The env var is read on EVERY invocation, so it is a pure
 * runtime setting: changing the backend address only needs a container
 * restart, never a rebuild (a `rewrites()` destination would be frozen at
 * build time in standalone output).
 *
 * Benefits: no CORS (same origin), and the panel never depends on the public
 * `api.onito.ir` domain being reachable from the browser.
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
  const base = (
    process.env.BACKEND_INTERNAL_URL ?? "http://localhost:4200"
  ).replace(/\/+$/, "");
  const url = `${base}/api/${path.map(encodeURIComponent).join("/")}${
    req.nextUrl.search
  }`;

  const headers = new Headers();
  for (const [key, value] of req.headers.entries()) {
    if (!SKIP_REQUEST_HEADERS.has(key)) headers.set(key, value);
  }

  const init: RequestInit = {
    method: req.method,
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  try {
    const upstream = await fetch(url, init);
    const respHeaders = new Headers();
    for (const [key, value] of upstream.headers.entries()) {
      if (!SKIP_RESPONSE_HEADERS.has(key)) respHeaders.append(key, value);
    }
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "UPSTREAM_UNREACHABLE",
          message: "خطا در برقراری ارتباط با سرور. لطفاً دوباره تلاش کنید.",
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
