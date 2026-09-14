import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getExpectedToken, isRequestAuthorized } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const expectedToken = getExpectedToken();
  const configured = Boolean(expectedToken);
  const authenticated = await isRequestAuthorized(req);

  return NextResponse.json({
    configured,
    authenticated,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    const expectedToken = getExpectedToken();

    if (!expectedToken) {
      // If no token is set in env, notify user
      return NextResponse.json(
        {
          success: false,
          error: "متغیر MONITOR_AUTH_TOKEN در محیط (env) سرور تعریف نشده است. لطفاً ابتدا آن را در تنظیمات سرویس تنظیم کنید.",
        },
        { status: 400 }
      );
    }

    if (!token || token !== expectedToken) {
      return NextResponse.json(
        {
          success: false,
          error: "توکن وارد شده معتبر نمی‌باشد. لطفاً توکن صحیح را وارد کنید.",
        },
        { status: 401 }
      );
    }

    const response = NextResponse.json({
      success: true,
      message: "احراز هویت با موفقیت انجام شد.",
    });

    // Set secure HttpOnly session cookie
    response.cookies.set({
      name: "monitor_session",
      value: expectedToken,
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });

    return response;
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "خطای ناشناخته در ورود" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({
    success: true,
    message: "با موفقیت خارج شدید.",
  });

  response.cookies.set({
    name: "monitor_session",
    value: "",
    httpOnly: true,
    path: "/",
    maxAge: 0,
  });

  return response;
}
