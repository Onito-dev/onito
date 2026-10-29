import { NextResponse } from "next/server";
import { backendFetch } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/shipping/methods/public — active shipping methods for the
 * checkout page. No auth required (the backend endpoint is public).
 */
export async function GET(request: Request) {
  try {
    const productId = new URL(request.url).searchParams.get("productId");
    const query = productId ? `?productId=${encodeURIComponent(productId)}` : "";
    const result = (await backendFetch(`/api/v1/shipping/methods/public${query}`)) as {
      success?: boolean;
      data?: unknown;
    };
    const list = Array.isArray(result?.data) ? result.data : [];
    return NextResponse.json({ success: true, data: list });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      {
        success: false,
        data: [],
        message: (err as { message?: string }).message || "خطا در دریافت روش‌های ارسال",
      },
      { status },
    );
  }
}
