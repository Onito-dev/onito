import { NextRequest, NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";
import { forward, tokenOf } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/reviews?productId=…&page=1&pageSize=5
 *
 * The summary and the first page of reviews in ONE round trip — the product page
 * always needs both, and two sequential requests made the tab visibly pop in.
 * Reading is anonymous-friendly: an invalid/absent token simply means the caller
 * gets no `isMine`/`hasVotedHelpful` state.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const productId = params.get("productId");
  if (!productId) {
    return NextResponse.json(
      { success: false, message: "شناسهٔ محصول برای دریافت نظرها لازم است." },
      { status: 400 }
    );
  }

  const query = new URLSearchParams({ productId });
  for (const key of ["page", "pageSize", "rating", "verifiedOnly", "search"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }

  try {
    const headers = authHeader(tokenOf(request));
    const [summary, list] = await Promise.all([
      backendFetch(`/api/v1/reviews/summary?productId=${productId}`, { headers }),
      backendFetch(`/api/v1/reviews?${query.toString()}`, { headers }),
    ]);
    return NextResponse.json({
      success: true,
      data: {
        summary: (summary as { data?: unknown })?.data ?? null,
        reviews: (list as { data?: unknown })?.data ?? null,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err as { message?: string }).message || "خطا در دریافت نظرها",
        data: { summary: null, reviews: null },
      },
      { status: (err as { status?: number }).status ?? 500 }
    );
  }
}

/** POST /api/reviews — write (or rather, try to write) the caller's review. */
export async function POST(request: NextRequest) {
  return forward(request, "/api/v1/reviews", {
    method: "POST",
    body: JSON.stringify(await request.json().catch(() => ({}))),
  });
}
