import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * POST /api/coupons/validate — ask the backend to validate a coupon code
 * against the current cart and return the SERVER-computed discount (usage is
 * not consumed). The cart only identifies products — prices stay on the server.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return NextResponse.json(
      { success: false, message: "برای اعتبارسنجی کد تخفیف ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const result = await backendFetch("/api/v1/coupons/validate", {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 400;
    const message =
      (err as { message?: string }).message || "کد تخفیف نامعتبر است";
    return NextResponse.json({ success: false, message }, { status });
  }
}
