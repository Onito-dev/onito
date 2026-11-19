import { NextResponse } from "next/server";
import { backendFetch } from "@/src/lib/backend-proxy";
import { setStorefrontSession } from "@/src/lib/storefront-session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await backendFetch<{ data?: { accessToken?: string } }>("/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const response = NextResponse.json(result);
    // The JSON request header requires CORS preflight for cross-origin writes.
    if (result?.data?.accessToken && request.headers.get("content-type")?.startsWith("application/json")) {
      return setStorefrontSession(response, result.data.accessToken);
    }
    return response;
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message || "خطا در تمدید توکن" },
      { status },
    );
  }
}
