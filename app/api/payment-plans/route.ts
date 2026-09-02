import { NextResponse } from "next/server";
import { backendFetch } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/payment-plans — active installment plans for the checkout page.
 * Includes interestRatePercent and fixedFeeToman so the storefront can
 * compute the SAME totals the backend will charge. The UI only ever shows
 * the resulting amounts to the customer — never the percent itself.
 */
export async function GET() {
  try {
    const result = (await backendFetch("/api/v1/payment-plans")) as {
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
