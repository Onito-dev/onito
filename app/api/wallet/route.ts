import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/wallet — the signed-in customer's OWN wallet (balance + ledger).
 *
 * Wallets are credited by admins/finance only: there is deliberately no
 * customer-facing deposit/charge endpoint, and the balance can only be spent on
 * new orders (the backend settles those in full from the wallet).
 */
export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json(
      { success: false, message: "برای مشاهده کیف پول ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  try {
    const result = await backendFetch("/api/v1/wallet/me", {
      headers: authHeader(token),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      {
        success: false,
        message: (err as { message?: string }).message || "خطا در دریافت کیف پول",
        data: { balanceToman: 0, blockedToman: 0, cashbackToman: 0, transactions: [] },
      },
      { status },
    );
  }
}
