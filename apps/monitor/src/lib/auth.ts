import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export function getExpectedToken(): string | null {
  const token = process.env.MONITOR_AUTH_TOKEN || process.env.MONITOR_TOKEN;
  return token && token.trim() ? token.trim() : null;
}

/**
 * Checks whether an incoming HTTP request has valid authentication
 * for the monitor service (either via Authorization Bearer, custom header, or cookie).
 */
export async function isRequestAuthorized(req: NextRequest | Request): Promise<boolean> {
  const expectedToken = getExpectedToken();

  // If no token is set in environment (e.g. initial dev bootstrap), require none
  if (!expectedToken) {
    return true;
  }

  // 1. Check Authorization: Bearer <token>
  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    const parts = authHeader.split(" ");
    if (parts.length === 2 && parts[0].toLowerCase() === "bearer") {
      if (parts[1].trim() === expectedToken) {
        return true;
      }
    }
  }

  // 2. Check X-Monitor-Token header
  const customHeader = req.headers.get("x-monitor-token");
  if (customHeader && customHeader.trim() === expectedToken) {
    return true;
  }

  // 3. Check session cookie
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("monitor_session")?.value;
    if (sessionCookie && sessionCookie.trim() === expectedToken) {
      return true;
    }
  } catch {
    // Cookie reading unavailable or outside Next.js request context
  }

  return false;
}
