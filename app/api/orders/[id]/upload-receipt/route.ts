import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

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
    const result = await backendFetch(`/api/v1/orders/${id}/receipt`, {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message =
      (err as { message?: string }).message || "خطا در بارگذاری رسید";
    return NextResponse.json({ success: false, message }, { status });
  }
}
