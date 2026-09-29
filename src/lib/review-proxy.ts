import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "./backend-proxy";

/**
 * Reviews are PUBLIC to read but answer differently to a signed-in caller, so
 * every route here forwards the caller's token WHEN THERE IS ONE and never
 * requires it. The backend's `OptionalAuthGuard` does the same on its side.
 */
export function tokenOf(request: Request): string | undefined {
  const header = request.headers.get("authorization");
  if (!header) return undefined;
  return header.startsWith("Bearer ") ? header.slice(7) : header;
}

/**
 * Forward one call to the backend and mirror its answer. The NestJS error
 * envelope carries the real Persian reason, so it is passed through with its
 * original status instead of a generic 500 (a 409 "you already reviewed this"
 * must reach the form as a 409).
 */
export async function forward(
  request: Request,
  path: string,
  init: RequestInit = {}
): Promise<NextResponse> {
  try {
    const result = await backendFetch(path, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), ...authHeader(tokenOf(request)) },
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      {
        success: false,
        message: (err as { message?: string }).message || "خطا در ارتباط با سرور",
      },
      { status }
    );
  }
}
