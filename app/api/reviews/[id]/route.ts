import { NextRequest } from "next/server";
import { forward } from "@/src/lib/review-proxy";

export const dynamic = "force-dynamic";

/** PATCH /api/reviews/:id — the author edits their own review. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return forward(request, `/api/v1/reviews/${id}`, {
    method: "PATCH",
    body: JSON.stringify(await request.json().catch(() => ({}))),
  });
}

/** DELETE /api/reviews/:id — the author, or a moderator. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return forward(request, `/api/v1/reviews/${id}`, { method: "DELETE" });
}
