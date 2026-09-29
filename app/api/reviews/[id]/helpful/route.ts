import { NextRequest } from "next/server";
import { forward } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/** POST /api/reviews/:id/helpful — toggle the caller's "was this helpful?" vote. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return forward(request, `/api/v1/reviews/${id}/helpful`, { method: "POST" });
}
