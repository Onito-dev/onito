import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { logStorage } from "@/lib/storage";
import { isRequestAuthorized } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json(
      { success: false, error: "دسترسی غیرمجاز. لطفاً توکن مانیتورینگ را ارائه دهید." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const app = searchParams.get("app") || undefined;
  const level = searchParams.get("level") || undefined;
  const search = searchParams.get("search") || undefined;
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  // Rolling window for the KPI/stat numbers (0 = all history).
  const windowMinutes = parseInt(searchParams.get("windowMinutes") || "0", 10);

  const result = logStorage.query({ app, level, search, page, limit, sinceMinutes: windowMinutes });
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json(
      { success: false, error: "دسترسی غیرمجاز برای ارسال لاگ." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    if (!body) {
      return NextResponse.json({ success: false, error: "Empty payload" }, { status: 400 });
    }

    // Malformed entries are dropped (counted in the response) instead of being
    // stored and breaking sorting/stats later.
    const result = logStorage.add(Array.isArray(body) ? body : [body]);

    return NextResponse.json({
      success: true,
      count: result.accepted,
      rejected: result.rejected,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json(
      { success: false, error: "دسترسی غیرمجاز." },
      { status: 401 }
    );
  }

  logStorage.clear();
  return NextResponse.json({ success: true, message: "Logs cleared successfully" });
}
