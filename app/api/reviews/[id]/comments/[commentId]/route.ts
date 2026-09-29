import { NextRequest } from "next/server";
import { forward } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/** DELETE /api/reviews/:id/comments/:commentId — the reply's author, or a moderator. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> }
) {
  const { commentId } = await params;
  return forward(request, `/api/v1/reviews/comments/${commentId}`, { method: "DELETE" });
}

/**
 * PATCH /api/reviews/:id/comments/:commentId — hide or restore a reply
 * (`reviews.moderate`). Hiding is deliberately reversible: deleting a reply
 * destroys the rest of the conversation under it.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> }
) {
  const { commentId } = await params;
  return forward(request, `/api/v1/reviews/comments/${commentId}`, {
    method: "PATCH",
    body: JSON.stringify(await request.json().catch(() => ({}))),
  });
}
