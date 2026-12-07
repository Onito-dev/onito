import { NextResponse } from "next/server";
import { backendFetch, forwardedFor } from "@/src/lib/backend-proxy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await backendFetch("/api/v1/auth/login", {
      method: "POST",
      headers: forwardedFor(request),
      body: JSON.stringify(body),
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message =
      (err as { message?: string }).message || "خطا در ورود به سیستم";
    return NextResponse.json({ success: false, message }, { status });
  }
}
