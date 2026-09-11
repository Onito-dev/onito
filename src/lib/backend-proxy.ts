/**
 * Server-side proxy helper — calls the NestJS backend from Next.js route
 * handlers.  Kept deliberately thin so each route handler can tweak the
 * request / response shape when the backend contract diverges from the
 * store's expectations.
 */

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:4200";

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
  const url = `${BACKEND_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    const msg =
      (body as Record<string, unknown>)?.message?.toString() ||
      `Backend returned ${res.status}`;
    throw new BackendError(res.status, msg, body);
  }

  return (body as T) ?? (undefined as T);
}

/**
 * Build an Authorization header from a Bearer token, or return undefined
 * when no token is provided (for public / unauthenticated routes).
 */
export function authHeader(token?: string): Record<string, string> | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}
