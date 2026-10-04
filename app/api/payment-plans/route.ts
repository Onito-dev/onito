import { NextResponse } from "next/server";
import { authHeader, backendFetch } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/payment-plans — active installment plans for the storefront.
 * Includes interestRatePercent and fixedFeeToman so the storefront can
 * compute the SAME totals the backend will charge. The UI only ever shows
 * the resulting amounts to the customer — never the percent itself.
 *
 * Open to both guests and authenticated users. The caller's bearer token is
 * forwarded when present.
 */
export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "") || undefined;
  try {
    // activeOnly=true: a deactivated plan must never reach a picker — the
    // backend rejects orders that reference an inactive plan.
    const result = (await backendFetch(
      "/api/v1/payment-plans?activeOnly=true",
      { headers: authHeader(token) }
    )) as {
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
        message: (err as { message?: string }).message || "خطا در دریافت طرح‌های پرداخت",
      },
      { status }
    );
  }
}
