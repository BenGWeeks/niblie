import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  apiError,
  household,
  HttpError,
  requireAdmin,
  sameOrigin,
} from "@/lib/access";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { member } from "@/lib/schema";
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const [target] = await db
      .select()
      .from(member)
      .where(
        and(
          eq(member.id, (await params).id),
          eq(member.organizationId, ctx.householdId),
        ),
      );
    if (!target) throw new HttpError(404, "Member not found.");
    if (target.role.split(",").includes("owner"))
      throw new HttpError(403, "Ownership cannot be changed here.");
    const data = z
      .object({ role: z.enum(["admin", "editor", "viewer"]) })
      .parse(await request.json());
    await auth.api.updateMemberRole({
      headers: request.headers,
      body: {
        memberId: target.id,
        role: data.role,
        organizationId: ctx.householdId,
      },
    });
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
