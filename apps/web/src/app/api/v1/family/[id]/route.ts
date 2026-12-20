import { and, eq } from "drizzle-orm";
import {
  apiError,
  household,
  HttpError,
  requireAdmin,
  sameOrigin,
} from "@/lib/access";
import { db } from "@/lib/db";
import { pendingInvitation } from "@/lib/pending-invitation";
import { invitation } from "@/lib/schema";

export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/v1/family/[id]">,
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const { id } = await params;
    // Better Auth accepts with a pending-only update. Match it here so a
    // cancellation racing an acceptance cannot overwrite an accepted invite.
    const [cancelled] = await db
      .update(invitation)
      .set({ status: "canceled" })
      .where(
        and(
          eq(invitation.id, id),
          eq(invitation.organizationId, ctx.householdId),
          pendingInvitation(),
        ),
      )
      .returning({ id: invitation.id });
    if (!cancelled)
      throw new HttpError(404, "This invitation is no longer pending.");
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
