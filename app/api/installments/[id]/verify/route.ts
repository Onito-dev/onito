import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/installments/:id/verify — finance / publisher approves or rejects the
 * receipt attached to ONE installment. Forwards to the backend installments
 * module (POST /api/v1/installments/:id/verify), which owns the permission check
 * (`payments.verify`) and the publisher isolation: this route is only a proxy, so
 * the storefront admin view can never approve a receipt "successfully" without
 * the server actually recording it.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return NextResponse.json(
      { success: false, message: "احراز هویت لازم است." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const result = await backendFetch(`/api/v1/installments/${id}/verify`, {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 400;
    const message =
      (err as { message?: string }).message || "خطا در بررسی رسید قسط";
    return NextResponse.json({ success: false, message }, { status });
  }
}
