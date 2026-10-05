import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";
import { mapBackendOrder } from "@/src/lib/order-mapper";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/orders/:id — ONE order, mapped into the storefront's Order shape.
 *
 * The detail page renders the same shape as the list (`/api/orders`), so it must
 * not receive raw backend rows: without the mapper the page showed no add-ons,
 * no installments and no receipt. A customer only ever reads their own order —
 * the backend enforces that on the token it is given.
 */
export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return NextResponse.json(
      { success: false, message: "احراز هویت لازم است." },
      { status: 401 },
    );
  }

  try {
    const result = (await backendFetch(`/api/v1/orders/${id}`, {
      headers: authHeader(token),
    })) as { success?: boolean; data?: unknown; message?: string };
    const raw = (result?.data ?? null) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") {
      return NextResponse.json(
        { success: false, message: "سفارش یافت نشد." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ...result, data: mapBackendOrder(raw) });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 404;
    const message =
      (err as { message?: string }).message || "سفارش یافت نشد.";
    return NextResponse.json({ success: false, message }, { status });
  }
}
