/**
 * Server-side proxy helper — calls the NestJS backend from Next.js route
 * handlers.  Kept deliberately thin so each route handler can tweak the
 * request / response shape when the backend contract diverges from the
 * store's expectations.
 *
 * Catalog reads (`path` listed in CATALOG_CACHE_PATHS) are cached in-process
 * with SWR semantics (stale-while-revalidate): the first mobile user pays the
 * backend round-trip, everyone else gets the cached payload instantly while a
 * background refresh keeps it fresh. Mutable, user-scoped paths are never
 * cached.
 */

import { storeLogger } from "@onito/logger";

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:4000";

/** Public catalog endpoints that are safe to cache server-side. */
const CATALOG_CACHE_PATHS = new Set([
  "/api/v1/catalog/products",
  "/api/v1/catalog/publishers",
  "/api/v1/catalog/campaigns",
  "/api/v1/shipping/methods/public",
]);

/** Cache TTL: while an entry is younger than this it is served as-is. */
const CATALOG_CACHE_MS = 30_000;
/** After TTL the stale entry is still served, but refreshed in the background. */
const CATALOG_STALE_MS = 120_000;

interface CacheEntry {
  value: unknown;
  fetchedAt: number;
  /** In-flight revalidation promise, so concurrent misses share one refresh. */
  refreshing?: Promise<unknown>;
}

/** Module-level on purpose: one cache per server process. */
const catalogCache = new Map<string, CacheEntry>();

async function fetchUncached<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${BACKEND_URL}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        // Only advertise a JSON body when one EXISTS. Fastify rejects an empty
        // body sent with `Content-Type: application/json`
        // ("Body cannot be empty when content-type is set to 'application/json'")
        // which is precisely what every body-less DELETE through this proxy is —
        // deleting an address or a review reply used to fail with that error.
        ...(init?.body != null ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (err) {
    // Log transport/5xx failures locally; a 4xx is a normal business answer.
    storeLogger.error(`[Proxy Fail] ${init?.method ?? "GET"} ${path} - ${(err as Error).message}`, {
      url,
    });
    throw err;
  }

  const body = await res.json().catch(() => null);

  if (res.status >= 500) {
    storeLogger.error(`[Backend ${res.status}] ${init?.method ?? "GET"} ${path}`, {
      url,
      status: res.status,
    });
  }

  if (!res.ok) {
    // The NestJS error envelope is { success:false, statusCode, error:{ code,
    // message } }. Reading only a top-level `message` threw the Persian reason
    // away and every proxy replied “Backend returned 400” to the user.
    const envelope = body as
      | { error?: { message?: unknown }; message?: unknown }
      | null;
    const msg =
      envelope?.error?.message?.toString() ||
      envelope?.message?.toString() ||
      `Backend returned ${res.status}`;
    throw new BackendError(res.status, msg, body);
  }

  return (body as T) ?? (undefined as T);
}

export class BackendError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "BackendError";
  }
}

export async function backendFetch<T = unknown>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  // Only cache clean GETs of public catalog endpoints — anything carrying a
  // request body, auth header, or a non-cacheable path goes straight through.
  const isGet = !init?.method || init.method.toUpperCase() === "GET";
  const hasBody = init?.body != null;
  const hasAuth =
    init?.headers != null &&
    Object.keys(init.headers as Record<string, unknown>).some(
      (k) => k.toLowerCase() === "authorization",
    );
  if (
    !isGet ||
    hasBody ||
    hasAuth ||
    !CATALOG_CACHE_PATHS.has(path)
  ) {
    return fetchUncached<T>(path, init);
  }

  const now = Date.now();
  const cached = catalogCache.get(path);
  if (cached?.refreshing && (cached.value === undefined || now - cached.fetchedAt >= CATALOG_STALE_MS)) {
    return cached.refreshing as Promise<T>;
  }

  // Fresh (or stale-but-young) entry: serve immediately, refresh in background
  // once the hard TTL has passed.
  if (cached) {
    const age = now - cached.fetchedAt;
    if (age < CATALOG_CACHE_MS) return cached.value as T;
    if (age < CATALOG_STALE_MS) {
      if (!cached.refreshing) {
        cached.refreshing = fetchUncached<T>(path)
          .then((value) => {
            catalogCache.set(path, { value, fetchedAt: Date.now() });
            return value;
          })
          .catch(() => {
            // Refresh failed — keep serving the stale entry.
            cached.refreshing = undefined;
            return cached.value;
          })
          .finally(() => {
            const entry = catalogCache.get(path);
            if (entry) entry.refreshing = undefined;
          });
      }
      return cached.value as T;
    }
  }

  // Cold or fully-expired cache: block on the backend (single in-flight fetch
  // shared by concurrent requests via the refreshing promise).
  const refreshing = fetchUncached<T>(path)
    .then((value) => {
      catalogCache.set(path, { value, fetchedAt: Date.now() });
      return value;
    })
    .finally(() => {
      const entry = catalogCache.get(path);
      if (entry) entry.refreshing = undefined;
    });
  catalogCache.set(path, {
    value: cached?.value,
    fetchedAt: cached?.fetchedAt ?? 0,
    refreshing,
  });
  return refreshing as Promise<T>;
}

/**
 * Pass the visitor's X-Forwarded-For chain on to the backend, exactly as the
 * reverse proxy gave it to us. Without it every storefront visitor reaches the
 * API from this server's one address and shares a single rate-limit bucket.
 * The backend only trusts the last TRUST_PROXY_HOPS entries, so a value the
 * visitor typed themselves is ignored there.
 */
export function forwardedFor(request: Request): Record<string, string> {
  const chain = request.headers.get("x-forwarded-for");
  return chain ? { "X-Forwarded-For": chain } : {};
}

/**
 * Build an Authorization header from a Bearer token, or return undefined
 * when no token is provided (for public / unauthenticated routes).
 */
export function authHeader(token?: string): Record<string, string> | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}
