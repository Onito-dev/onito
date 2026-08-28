import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "../../../../src/lib/backend-proxy";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ success: false, message: "احراز هویت لازم است." }, { status: 401 });
  try {
    const result = await backendFetch("/api/v1/wallet/me", { headers: authHeader(token) });
    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json({ success: false, message: (err as { message?: string }).message ?? "خطا در دریافت کیف پول" }, { status });
  }
}

export async function POST() {
  return NextResponse.json({ success: false, message: "شارژ دستی کیف پول پشتیبانی نمی‌شود." }, { status: 403 });
}
