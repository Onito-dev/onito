import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";
import { setStorefrontSession } from "@/src/lib/storefront-session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json(
      { success: false, message: "توکن احراز هویت یافت نشد." },
      { status: 401 },
    );
  }

  try {
    const result = await backendFetch("/api/v1/me", {
      headers: authHeader(token),
    });
    return setStorefrontSession(NextResponse.json(result), token);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      { success: false, message: (err as { message?: string }).message },
      { status },
    );
  }
}
