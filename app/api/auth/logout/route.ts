import { NextResponse } from "next/server";
import { backendFetch } from "@/src/lib/backend-proxy";
import { setStorefrontSession } from "@/src/lib/storefront-session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const json = (body: unknown, status = 200) => {
    const response = NextResponse.json(body, { status });
    return request.headers.get("content-type")?.startsWith("application/json")
      ? setStorefrontSession(response, "")
      : response;
  };
  try {
    const body = await request.json();
    if (!body?.refreshToken) return json({ success: true });
    const result = await backendFetch("/api/v1/auth/logout", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return json(
      { success: false, message: (err as { message?: string }).message || "خطا در خروج" },
      status,
    );
  }
}
