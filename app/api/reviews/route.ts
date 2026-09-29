import { NextRequest, NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";
import { forward, tokenOf } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/**
 * The product a review request is about.
 *
 * The backend keys reviews by product ID, but the STOREFRONT usually knows only
 * the slug from the URL (and a page whose product data came from a payload may
 * carry no id at all). Accepting both here is what keeps the reviews tab usable
 * instead of answering «شناسهٔ محصول … لازم است» on a page that clearly shows a
 * product. `slug` is resolved through the public catalog, which returns the id.
 */
async function resolveProductId(
  productId: string | null,
  slug: string | null
): Promise<string | null> {
  if (productId) return productId;
  if (!slug) return null;
  try {
    const found = (await backendFetch(
      `/api/v1/catalog/products/${encodeURIComponent(slug)}`
    )) as { data?: { id?: string } };
    return found?.data?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * GET /api/reviews?productId=…&page=1&pageSize=5   (or ?slug=…)
 *
 * The summary and the first page of reviews in ONE round trip — the product page
 * always needs both, and two sequential requests made the tab visibly pop in.
 * Reading is anonymous-friendly: an invalid/absent token simply means the caller
 * gets no `isMine`/`hasVotedHelpful` state. The response always carries the
 * canonical `productId` so the UI can write with the id the server uses.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const productId = await resolveProductId(
    params.get("productId"),
    params.get("slug")
  );
  if (!productId) {
    return NextResponse.json(
      {
        success: false,
        // Actionable: the id could not be derived because the slug is unknown.
        message: "محصول برای دریافت نظرها پیدا نشد. لطفاً صفحه را دوباره باز کنید.",
      },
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
        productId,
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

/**
 * POST /api/reviews — write the caller's review.
 *
 * The body must carry the product; when the page could only offer a slug, it is
 * resolved here so the form cannot fail on a technicality the customer cannot
 * see or fix.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const productId = await resolveProductId(
    typeof body.productId === "string" ? body.productId : null,
    typeof body.slug === "string" ? body.slug : null
  );
  if (productId) body.productId = productId;

  return forward(request, "/api/v1/reviews", {
    method: "POST",
    body: JSON.stringify(body),
  });
}
