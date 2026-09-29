import { NextRequest } from "next/server";
import { forward } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/**
 * POST /api/reviews/:id/comments — reply to the review, or to one of its replies
 * by sending `parentId`. The backend caps how deep a thread may go.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return forward(request, `/api/v1/reviews/${id}/comments`, {
    method: "POST",
    body: JSON.stringify(await request.json().catch(() => ({}))),
  });
}
